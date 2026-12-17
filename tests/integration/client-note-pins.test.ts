import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from './client-notes-fixture';

let f: ClientNotesFixture;
beforeAll(async () => {
  f = await clientNotesFixture();
});
afterAll(async () => {
  await f?.close();
});

async function newNote(body: string) {
  const created = await f.createAsTrainer({ body });
  return created.id as string;
}

describe('WO client note pins', () => {
  it('lets an authorised coach pin, persist and unpin a note without touching its content', async () => {
    const id = await newNote('Pin me please');
    const pin = await f.context.trainerA.client.rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: true,
    });
    expect(pin.error).toBeNull();
    expect(typeof pin.data).toBe('string');
    const [row] = await f.db`
      select body, edited_at, pinned_at, pinned_by, created_at
      from public.client_notes where id = ${id}`;
    expect(row!.body).toBe('Pin me please');
    expect(row!.edited_at).toBeNull();
    expect(row!.pinned_at).not.toBeNull();
    expect(row!.pinned_by).not.toBeNull();

    const read = await f.readNote(f.context.trainerA, id);
    expect(
      (read.data?.[0] as { pinned_at: string | null }).pinned_at,
    ).not.toBeNull();

    const unpin = await f.context.trainerA.client.rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: false,
    });
    expect(unpin.error).toBeNull();
    const [after] = await f.db`
      select pinned_at, pinned_by from public.client_notes where id = ${id}`;
    expect(after!.pinned_at).toBeNull();
    expect(after!.pinned_by).toBeNull();
  });

  it('audits every pin change', async () => {
    const id = await newNote('Audited pin');
    await f.context.trainerA.client.rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: true,
    });
    const events = await f.db`
      select action from public.audit_events
      where target_table = 'client_notes' and target_id = ${id}
        and action like 'client_note.%pinned'`;
    expect(events.map((e) => e.action)).toEqual(['client_note.pinned']);
  });

  it('denies unauthorised roles and absent notes with the same error', async () => {
    const id = await newNote('Sales may not pin');
    const absent = randomUUID();
    const results = await Promise.all(
      [id, absent].map((noteId) =>
        f.context.salesA.client.rpc('set_client_note_pin', {
          p_note_id: noteId,
          p_pinned: true,
        }),
      ),
    );
    expect(results.map((r) => r.error?.code)).toEqual(['42501', '42501']);
    expect(results[0]!.error?.message).toBe(results[1]!.error?.message);
    const [row] =
      await f.db`select pinned_at from public.client_notes where id = ${id}`;
    expect(row!.pinned_at).toBeNull();
  });

  it('isolates workspaces: a coach of another workspace cannot pin or see the note', async () => {
    const id = await newNote('Workspace A only');
    const foreign = await f.context.trainerB.client.rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: true,
    });
    expect(foreign.error?.code).toBe('42501');
    const seen = await f.readNote(f.context.trainerB, id);
    expect(seen.data ?? []).toHaveLength(0);
    const [row] =
      await f.db`select pinned_at from public.client_notes where id = ${id}`;
    expect(row!.pinned_at).toBeNull();
  });

  it('rejects anonymous callers and non-boolean input, and exposes the RPC only to authenticated', async () => {
    const id = await newNote('Anonymous cannot pin');
    const { anonClient } = await import('./harness');
    const anon = await anonClient().rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: true,
    });
    expect(anon.error).not.toBeNull();
    const bad = await f.context.trainerA.client.rpc('set_client_note_pin', {
      p_note_id: id,
      p_pinned: null as unknown as boolean,
    });
    expect(bad.error).not.toBeNull();
    const [grants] = await f.db`
      select
        has_function_privilege('anon','public.set_client_note_pin(uuid,boolean)','execute') as anon,
        has_function_privilege('authenticated','public.set_client_note_pin(uuid,boolean)','execute') as authed,
        has_function_privilege('public','public.set_client_note_pin(uuid,boolean)','execute') as pub`;
    expect(grants).toEqual({ anon: false, authed: true, pub: false });
  });

  it('is security definer with an empty search_path', async () => {
    const [fn] = await f.db`
      select prosecdef, proconfig
      from pg_proc where oid = 'public.set_client_note_pin(uuid,boolean)'::regprocedure`;
    expect(fn!.prosecdef).toBe(true);
    expect(fn!.proconfig).toContain('search_path=""');
  });

  it('does not let a direct update forge a pin on another coach row without the RPC pair check', async () => {
    const id = await newNote('Pair check');
    await expect(
      f.db`update public.client_notes set pinned_at = now() where id = ${id}`,
    ).rejects.toThrow();
  });
});
