import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type postgres from 'postgres';

/*
 * An update as the Releases page writes it, through the functions the page uses. Only time is moved directly in the
 * database: an update can be planned for later, never for a minute that has passed.
 */
export type Target = { portal: string; workspaceId: string | null };
export type Answer = Record<string, unknown> & {
  status: string;
  revision?: number;
};
export const words = (en: string, ar = 'تحديث') => ({ en, ar });

export function update(
  targets: readonly Target[],
  more: Record<string, unknown> = {},
) {
  const id = randomUUID();
  return {
    id,
    version: `t-${id.slice(0, 8)}`,
    title: words('Synthetic update'),
    summary: words('Synthetic'),
    portals: [...new Set(targets.map((t) => t.portal))],
    contentMode: 'shared',
    screens: [
      {
        id: 's1',
        blocks: [{ id: 'b1', type: 'heading', text: words('Synthetic') }],
      },
    ],
    screensByPortal: {},
    audience: { scope: 'all' },
    presentation: 'modal',
    delivery: 'automatic',
    dismissal: 'once',
    tourIds: [] as string[],
    template: 'simple',
    ...more,
  };
}
export type Update = ReturnType<typeof update>;

/** One window of the Releases page: its writes are numbered. */
export function desk(client: SupabaseClient, writer = randomUUID()) {
  let seq = 0;
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw Object.assign(new Error(error.message), error);
    return data as Answer;
  };
  return {
    writer,
    next: () => (seq += 1),
    save: (
      r: Update,
      targets: readonly Target[],
      revision: number,
      at = (seq += 1),
    ) =>
      call('po_save_release_draft', {
        p_release: r,
        p_targets: targets,
        p_revision: revision,
        p_writer: writer,
        p_seq: at,
      }),
    publish: (
      r: Update,
      targets: readonly Target[],
      revision: number,
      {
        key = randomUUID(),
        when = null as string | null,
        at = (seq += 1),
      } = {},
    ) =>
      call('po_publish_release', {
        p_release: r,
        p_targets: targets,
        p_revision: revision,
        p_writer: writer,
        p_seq: at,
        p_key: key,
        p_at: when,
      }),
    check: (id: string, key: string) =>
      call('po_check_release_publish', { p_id: id, p_key: key }),
    move: (id: string, to: 'draft' | 'archived', revision: number) =>
      call('po_move_release', { p_id: id, p_to: to, p_revision: revision }),
    call,
  };
}

/** Puts one into the state a test needs. */
export async function putRelease(
  client: SupabaseClient,
  db: postgres.Sql,
  r: Update,
  targets: readonly Target[],
  status: 'draft' | 'scheduled' | 'published' | 'archived',
  at: number = Date.now() - 60_000,
) {
  const d = desk(client);
  const ok = (a: Answer) => {
    if (a.status !== 'ok') throw new Error(`release: ${JSON.stringify(a)}`);
    return a.revision!;
  };
  // One that is there already is made again in the new state.
  await db`delete from public.po_releases where id = ${r.id}::uuid`;
  let revision = ok(await d.save(r, targets, 0));
  if (status === 'draft') return revision;
  const later = new Date(Date.now() + 3_600_000).toISOString();
  revision = ok(
    await d.publish(r, targets, revision, {
      when: status === 'scheduled' ? later : null,
    }),
  );
  await db`update public.po_releases set publish_at = ${new Date(at).toISOString()}::timestamptz where id = ${r.id}::uuid`;
  if (status === 'archived')
    revision = ok(await d.move(r.id, 'archived', revision));
  return revision;
}
