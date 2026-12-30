/* The feed is one function since 20270329001000; the readers ask it. What is proven about the source is proven there. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  call,
  clientContext,
  request,
  sql,
  type Context,
} from './registration-approval-payment-fixture';
import { pending } from './client-accounts-fixture';
import { checked, issue } from './registration-links-fixture';

const db = sql();
let f: Context;
let pendingClient: { id: string };
let secondPendingClient: { id: string };
beforeAll(async () => {
  f = await clientContext();
  const row = await db.begin((tx) => pending(tx, f));
  pendingClient = { id: row.id as string };
  const extraLink = checked(await issue(f)) as string;
  const second = await db.begin((tx) => pending(tx, { ...f, link: extraLink }));
  secondPendingClient = { id: second.id as string };
});
afterAll(() => db.end());

async function expectMutantToFail(
  assertion: () => Promise<void>,
  label: string,
) {
  let failure: unknown;
  try {
    await assertion();
  } catch (error) {
    failure = error;
  }
  expect(failure, label).toBeDefined();
}

it('T002/T003 exposes an owned canonical feed with exact recipient read state', async () => {
  const first = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 50,
  });
  expect(first.error).toBeNull();
  expect(first.data.status).toBe('ok');
  expect(Number.isInteger(first.data.unread_count)).toBe(true);
  expect(Number.isInteger(first.data.total_count)).toBe(true);
  const row = first.data.items.find(
    (item: { event_key: string }) =>
      item.event_key === `approval:${pendingClient.id}`,
  ) as
    | {
        event_key: string;
        workspace_id: string;
        read_at: string | null;
        work_state: string;
      }
    | undefined;
  expect(row).toBeDefined();
  expect(row!.workspace_id).toBe(f.wsA.id);
  expect(row!.work_state).toBe('open');
  const wasRead = row!.read_at !== null;
  const unreadBefore = first.data.unread_count as number;

  try {
    const marked = await f.actors.woA.client.rpc('set_priority_read_state', {
      p_workspace_id: f.wsA.id,
      p_event_key: row!.event_key,
      p_is_read: !wasRead,
    });
    expect(marked.error).toBeNull();
    expect(marked.data).toEqual({ status: 'ok' });
    const updated = await f.actors.woA.client.rpc('read_priorities', {
      p_workspace_id: f.wsA.id,
      p_cursor: null,
      p_page_size: 50,
    });
    const updatedRow = updated.data.items.find(
      (item: { event_key: string }) => item.event_key === row!.event_key,
    );
    expect(updatedRow.read_at !== null).toBe(!wasRead);
    expect(updated.data.unread_count).toBe(unreadBefore + (wasRead ? 1 : -1));
  } finally {
    await f.actors.woA.client.rpc('set_priority_read_state', {
      p_workspace_id: f.wsA.id,
      p_event_key: row!.event_key,
      p_is_read: wasRead,
    });
  }
});

it('T003 counts unread rows across cursor pages without duplicate keys', async () => {
  const first = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 1,
  });
  expect(first.error).toBeNull();
  expect(first.data.status).toBe('ok');
  expect(first.data.items).toHaveLength(1);
  expect(first.data.unread_count).toBeGreaterThan(1);
  expect(typeof first.data.next_cursor).toBe('string');
  const cursor = JSON.parse(
    Buffer.from(first.data.next_cursor, 'base64url').toString('utf8'),
  );
  const second = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: cursor,
    p_page_size: 1,
  });
  expect(second.error).toBeNull();
  expect(second.data.status).toBe('ok');
  expect(second.data.items).toHaveLength(1);
  expect(second.data.items[0].event_key).not.toBe(
    first.data.items[0].event_key,
  );
  expect(second.data.unread_count).toBe(first.data.unread_count);
  expect(second.data.total_count).toBe(first.data.total_count);
  expect([
    first.data.items[0].event_key,
    second.data.items[0].event_key,
  ]).toContain(`approval:${pendingClient.id}`);
  expect([
    first.data.items[0].event_key,
    second.data.items[0].event_key,
  ]).toContain(`approval:${secondPendingClient.id}`);
});

it('T006 marks every unread canonical item in one idempotent workspace call', async () => {
  const all = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 1,
  });
  expect(all.error).toBeNull();
  expect(all.data.total_count).toBeGreaterThan(1);
  const changedItems: string[] = [];
  let cursor = all.data.next_cursor as string | null;
  const unreadKeys = all.data.items
    .filter((item: { read_at: string | null }) => item.read_at === null)
    .map((item: { event_key: string }) => item.event_key);
  while (cursor) {
    const pageCursor = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    const page = await f.actors.woA.client.rpc('read_priorities', {
      p_workspace_id: f.wsA.id,
      p_cursor: pageCursor,
      p_page_size: 1,
    });
    expect(page.error).toBeNull();
    expect(page.data.total_count).toBe(all.data.total_count);
    unreadKeys.push(
      ...page.data.items
        .filter((item: { read_at: string | null }) => item.read_at === null)
        .map((item: { event_key: string }) => item.event_key),
    );
    cursor = page.data.next_cursor;
  }
  try {
    const marked = await f.actors.woA.client.rpc('mark_all_priorities_read', {
      p_workspace_id: f.wsA.id,
    });
    expect(marked.error).toBeNull();
    expect(marked.data).toEqual({
      status: 'ok',
      affected_count: unreadKeys.length,
    });
    const repeated = await f.actors.woA.client.rpc('mark_all_priorities_read', {
      p_workspace_id: f.wsA.id,
    });
    expect(repeated.error).toBeNull();
    expect(repeated.data).toEqual({ status: 'ok', affected_count: 0 });
    const verify = await f.actors.woA.client.rpc('read_priorities', {
      p_workspace_id: f.wsA.id,
      p_cursor: null,
      p_page_size: 100,
    });
    expect(verify.data.unread_count).toBe(0);
  } finally {
    for (const eventKey of unreadKeys) {
      await f.actors.woA.client.rpc('set_priority_read_state', {
        p_workspace_id: f.wsA.id,
        p_event_key: eventKey,
        p_is_read: false,
      });
      changedItems.push(eventKey);
    }
  }
  expect(changedItems.length).toBe(unreadKeys.length);
});

it('T006 denies bulk mutations outside the caller workspace and WO boundary', async () => {
  const foreign = await f.actors.woA.client.rpc('mark_all_priorities_read', {
    p_workspace_id: f.wsB.id,
  });
  expect(foreign.error).toBeNull();
  expect(foreign.data).toEqual({ status: 'not_permitted' });
  const nonOwner = await f.po.client.rpc('mark_all_priorities_read', {
    p_workspace_id: f.wsA.id,
  });
  expect(nonOwner.error).toBeNull();
  expect(nonOwner.data).toEqual({ status: 'not_permitted' });
  const anonymous = await f.actors.anon.client.rpc('mark_all_priorities_read', {
    p_workspace_id: f.wsA.id,
  });
  expect(anonymous.error).not.toBeNull();
});

it('T004 denies foreign workspace, forged item, non-WO, and anonymous access generically', async () => {
  const foreign = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsB.id,
    p_cursor: null,
    p_page_size: 50,
  });
  expect(foreign.error).toBeNull();
  expect(foreign.data).toEqual({ status: 'not_permitted' });

  const forged = await f.actors.woA.client.rpc('set_priority_read_state', {
    p_workspace_id: f.wsA.id,
    p_event_key: 'approval:00000000-0000-4000-8000-000000000000',
    p_is_read: true,
  });
  expect(forged.error).toBeNull();
  expect(forged.data).toEqual({ status: 'not_found' });

  const nonOwner = await f.po.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 50,
  });
  expect(nonOwner.error).toBeNull();
  expect(nonOwner.data).toEqual({ status: 'not_permitted' });

  const anonymous = await f.actors.anon.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 50,
  });
  expect(anonymous.error).not.toBeNull();
});

it('T004 mutation probe kills role expansion', async () => {
  const rollback = new Error('priority mutation rollback');
  try {
    await db.begin(async (tx) => {
      const [definition] = await tx`
        select pg_get_functiondef('public.read_priorities(uuid,jsonb,integer)'::regprocedure) as body`;
      const original = definition!.body as string;
      const mutant = original.replace(
        "app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role",
        'false',
      );
      expect(mutant).not.toBe(original);
      await tx.unsafe(mutant);
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      const [result] = await tx`
        select public.read_priorities(${f.wsA.id},null,100) as value`;
      await expectMutantToFail(async () => {
        expect((result!.value as { status: string }).status).toBe(
          'not_permitted',
        );
      }, 'allowing a non-WO role must fail the reader authorization assertion');
      await tx`reset role`;
      throw rollback;
    });
  } catch (error) {
    expect(error).toBe(rollback);
  }
});

it('T003 removes an approval after the authorized source lifecycle resolves', async () => {
  const clientId = secondPendingClient.id;
  const rejected = await call(
    f.actors.woA.client,
    'reject',
    request(
      f,
      { id: clientId, userId: '', link: f.link, rows: null },
      'reject',
    ),
  );
  expect(rejected.status).toBe('ok');
  const feed = await f.actors.woA.client.rpc('read_priorities', {
    p_workspace_id: f.wsA.id,
    p_cursor: null,
    p_page_size: 100,
  });
  expect(feed.error).toBeNull();
  expect(feed.data.status).toBe('ok');
  expect(
    feed.data.items.some(
      (item: { event_key: string }) =>
        item.event_key === `approval:${clientId}`,
    ),
  ).toBe(false);
});

it('T003 reports a source failure instead of returning an empty feed', async () => {
  const rollback = new Error('priority source failure rollback');
  try {
    await db.begin(async (tx) => {
      const [definition] =
        await tx`select pg_get_functiondef('app_private.wo_priorities_feed(uuid,uuid,boolean)'::regprocedure) as body`;
      const original = definition!.body as string;
      const mutant = original.replace(
        'return query',
        "raise exception 'priority_source_unavailable' using errcode='P0001';\n  return query",
      );
      expect(mutant).not.toBe(original);
      await tx.unsafe(mutant);
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.woA.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      await tx`savepoint source_failure_probe`;
      let sourceError: unknown;
      try {
        await tx`select public.read_priorities(${f.wsA.id}::uuid,null,100)`;
      } catch (error) {
        sourceError = error;
      }
      expect(sourceError).toBeDefined();
      expect((sourceError as Error).message).toContain(
        'priority_source_unavailable',
      );
      await tx`rollback to savepoint source_failure_probe`;
      await tx`reset role`;
      throw rollback;
    });
  } catch (error) {
    expect(error).toBe(rollback);
  }
});

it('T004 denies a workspace owner whose membership is revoked', async () => {
  const rollback = new Error('revoked actor rollback');
  try {
    await db.begin(async (tx) => {
      await tx`update public.workspace_memberships
        set revoked_at=clock_timestamp(), revoked_by=${f.po.userId}::uuid
        where workspace_id=${f.wsA.id}::uuid and user_id=${f.actors.woA.userId}::uuid and revoked_at is null`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.woA.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      const [result] =
        await tx`select public.read_priorities(${f.wsA.id}::uuid,null,50) as value`;
      expect(result!.value).toEqual({ status: 'not_permitted' });
      await tx`reset role`;
      throw rollback;
    });
  } catch (error) {
    expect(error).toBe(rollback);
  }
});

it.each([
  ['recipient', 's.recipient_user_id = p_actor'],
  ['workspace', 's.workspace_id = p_workspace_id'],
])(
  'T004 executable %s predicate-removal mutant is detected',
  async (_label, needle) => {
    const rollback = new Error('priority predicate mutant rollback');
    try {
      await db.begin(async (tx) => {
        const [definition] =
          await tx`select pg_get_functiondef('app_private.wo_priorities_feed(uuid,uuid,boolean)'::regprocedure) as body`;
        const original = definition!.body as string;
        const mutant = original.replace(needle, 'true');
        expect(mutant).not.toBe(original);
        const otherWorkspace = _label === 'workspace' ? f.wsB.id : f.wsA.id;
        const otherRecipient =
          _label === 'recipient' ? f.actors.po.userId : f.actors.woA.userId;
        await tx`insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at)
        values(${otherRecipient}::uuid,${otherWorkspace}::uuid,${`approval:${pendingClient.id}`},clock_timestamp())
        on conflict(recipient_user_id,workspace_id,event_key) do update set read_at=excluded.read_at`;
        await tx.unsafe(mutant);
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.woA.userId, role: 'authenticated' })},true)`;
        await tx`set local role authenticated`;
        const [result] =
          await tx`select public.read_priorities(${f.wsA.id}::uuid,null,100) as value`;
        const feed = result!.value as { items: Array<{ event_key: string }> };
        await expectMutantToFail(async () => {
          expect(
            feed.items.filter(
              (item) => item.event_key === `approval:${pendingClient.id}`,
            ),
          ).toHaveLength(1);
        }, `${_label} predicate removal must violate the one-row recipient/workspace assertion`);
        await tx`reset role`;
        throw rollback;
      });
    } catch (error) {
      expect(error).toBe(rollback);
    }
  },
);

it('T006 bulk RPC is security-definer, WO/workspace scoped, and not default-executable', async () => {
  const [fn] = await db`
    select p.prosecdef as definer, p.proconfig as config,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
      pg_get_functiondef(p.oid) as body
    from pg_proc p where p.oid='public.mark_all_priorities_read(uuid)'::regprocedure`;
  expect(fn).toMatchObject({
    definer: true,
    config: ['search_path=""'],
    anon_exec: false,
    auth_exec: true,
  });
  expect(fn!.body).toContain(
    "current_staff_role() is distinct from 'workspace_owner'::public.staff_role",
  );
  expect(fn!.body).toContain(
    "has_workspace_access(p_workspace_id,'coaching_work')",
  );
  expect(fn!.body).toContain('recipient_user_id=actor');
  /* The feed is read once, not again for every hundred items (20270330034000). */
  expect(fn!.body.match(/wo_priorities_feed\(/g)).toHaveLength(1);
  expect(fn!.body).not.toMatch(/read_priorities\(|\bloop\b/);
  expect(fn!.body).not.toContain('detail=sqlstate');
});

it('T004 keeps read-state storage private and recipient-scoped', async () => {
  const [reader] = await db`
    select pg_get_functiondef('app_private.wo_priorities_feed(uuid,uuid,boolean)'::regprocedure) as body`;
  expect(reader!.body).toContain('s.recipient_user_id = p_actor');
  expect(reader!.body).toContain('s.workspace_id = p_workspace_id');
  const [state] = await db`
    select c.relrowsecurity as rls, c.relforcerowsecurity as forced
    from pg_class c where c.oid='app_private.priority_read_states'::regclass`;
  expect(state).toEqual({ rls: true, forced: true });
  const [fn] = await db`
    select p.prosecdef as definer, p.proconfig as config,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
      p.prosrc like '%read_priorities(%' as pages,
      p.prosrc like '%wo_priorities_feed(p_workspace_id,actor%' as feed
    from pg_proc p where p.oid='public.set_priority_read_state(uuid,text,boolean)'::regprocedure`;
  expect(fn).toEqual({
    /* One look at the feed, however far down the item stands (20270330034100). */
    pages: false,
    feed: true,
    definer: true,
    config: ['search_path=""'],
    anon_exec: false,
    auth_exec: true,
  });
});
