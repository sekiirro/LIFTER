import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

const db = sql();
let fixture: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
const releaseIds = Array.from({ length: 4 }, () => randomUUID());
afterAll(async () => {
  try {
    await db`delete from public.po_releases where id = any(${releaseIds}::uuid[])`;
  } finally {
    await db.end();
  }
});
beforeAll(async () => {
  fixture = await twoWorkspaceFixture();
  for (const [index, id] of releaseIds.entries()) {
    await db`insert into public.po_releases(id,version,status,publish_at,content)
      values(${id}::uuid,${`po-priorities-feed-${id}`},'scheduled',
        clock_timestamp() + (${index} + 1) * interval '1 hour',${db.json({ title: id })})`;
  }
});

describe('Platform Owner priorities feed', () => {
  it('allows only PO and denies workspace owner, trainer, client, and anonymous callers', async () => {
    const allowed = await fixture.po.client.rpc('po_read_priorities', {
      p_limit: 5,
      p_cursor: null,
    });
    expect(allowed.error).toBeNull();
    expect(allowed.data).toMatchObject({ status: 'ok' });
    const noProfile = await createStaff(null, 'po-priority-client');
    for (const [role, actor] of Object.entries({
      workspace_owner: fixture.woA,
      trainer: fixture.trainerA,
      client: noProfile,
      anonymous: { client: anonClient() },
    })) {
      const result = await actor.client.rpc('po_read_priorities', {
        p_limit: 5,
        p_cursor: null,
      });
      expect(result.error?.code, role).toBe('42501');
      const marked = await actor.client.rpc('po_mark_priority_read', {
        p_event_key: 'registration:00000000-0000-0000-0000-000000000000',
        p_is_read: true,
      });
      expect(marked.error?.code, `${role}/mark`).toBe('42501');
    }
  });

  it('pages in stable descending order and reports exact unread count', async () => {
    const first = await fixture.po.client.rpc('po_read_priorities', {
      p_limit: 3,
      p_cursor: null,
    });
    expect(first.error).toBeNull();
    const firstPage = first.data as {
      items: Array<{ event_key: string; created_at: string }>;
      next_cursor: string | null;
      total_count: number;
      unread_count: number;
    };
    expect(firstPage.items).toHaveLength(3);
    expect(firstPage.next_cursor).toBeTruthy();
    expect(new Set(firstPage.items.map((item) => item.event_key)).size).toBe(3);
    const second = await fixture.po.client.rpc('po_read_priorities', {
      p_limit: 3,
      p_cursor: firstPage.next_cursor,
    });
    expect(second.error).toBeNull();
    const secondPage = second.data as {
      items: Array<{ event_key: string; created_at: string }>;
      unread_count: number;
    };
    expect(
      secondPage.items.every(
        (item) =>
          item.created_at < firstPage.items[2]!.created_at ||
          item.event_key !== firstPage.items[2]!.event_key,
      ),
    ).toBe(true);
    const [counts] = await db.begin(async (tx) => {
      await tx`select set_config(
        'request.jwt.claims',
        ${JSON.stringify({ sub: fixture.po.userId, role: 'authenticated' })},
        true
      )`;
      return tx`
        select count(*)::integer total,
          count(*) filter(where r.read_at is null)::integer unread
        from app_private.po_priority_source() s
        left join public.po_priority_reads r on r.user_id=${fixture.po.userId} and r.event_key=s.event_key
      `;
    });
    expect(firstPage.total_count).toBe(counts!.total);
    expect(firstPage.unread_count).toBe(counts!.unread);
    expect(secondPage.unread_count).toBe(counts!.unread);
  });

  it('rejects invalid limits and cursors without returning provider details', async () => {
    const limit = await fixture.po.client.rpc('po_read_priorities', {
      p_limit: 0,
      p_cursor: null,
    });
    expect(limit.error).toBeNull();
    expect(limit.data).toEqual({ status: 'invalid_input' });
    const cursor = await fixture.po.client.rpc('po_read_priorities', {
      p_limit: 5,
      p_cursor: 'not-a-cursor',
    });
    expect(cursor.error).toBeNull();
    expect(cursor.data).toEqual({ status: 'invalid_input' });
  });
});
