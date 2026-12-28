import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asUser,
  portalFixture,
  type PortalFixture,
} from './client-portal-fixture';
import { anonClient, sql, twoWorkspaceFixture } from './harness';
import { putRelease, update } from './support/releases';

/*
 * Product Tours on the real database: what the platform owner keeps, what goes to people, and which people.
 * Every caller here is signed in for real; nothing is written around the row security.
 */
const db = sql();
let fx: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
let portal: PortalFixture;
const made = { tours: [] as string[], releases: [] as string[] };

const words = (en: string) => ({ en, ar: 'خطوة' });
const step = (title: string, anchor: string | null = 'tp-today-queue') => ({
  id: `t-${title}`,
  path: '/',
  anchor,
  title: words(title),
  body: { en: '', ar: '' },
  placement: 'auto',
  spotlight: anchor !== null,
  waitForClick: false,
  optional: false,
});
type Content = ReturnType<typeof tour>;
function tour(
  title: string,
  portalName = 'trainer',
  id: string = randomUUID(),
) {
  if (!made.tours.includes(id)) made.tours.push(id);
  return {
    id,
    name: `Tour ${title}`,
    portal: portalName,
    steps: [step(title)],
    updatedAt: new Date().toISOString(),
  };
}
type Stored = Content & { revision: number; draft: Content | null };
type Answer = { status: string; revision?: number; updatedAt?: string };

const po = () => fx.po.client;
async function call(fn: string, args: Record<string, unknown>, who = po()) {
  const { data, error } = await who.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as Answer;
}
const save = (t: Content, revision: number | null, live = false) =>
  call('po_save_tour', { p_tour: t, p_revision: revision, p_live: live });
const draft = (t: Content, revision: number) =>
  call('po_save_tour_draft', { p_tour: t, p_revision: revision });
const read = async (id: string) =>
  (await call('po_read_tour', { p_id: id })) as Answer & {
    tour?: Stored;
    live?: boolean;
  };

async function release(
  tourIds: string[],
  status: 'draft' | 'published' | 'scheduled' | 'archived',
  targets: { portal: string; workspaceId: string | null }[],
  { id = randomUUID(), at = Date.now() - 60_000 } = {},
) {
  if (!made.releases.includes(id)) made.releases.push(id);
  await putRelease(
    po(),
    db,
    { ...update(targets, { tourIds }), id, version: `tours-${id.slice(0, 8)}` },
    targets,
    status,
    at,
  );
  return id;
}
/** The tours this person gets, as their app asks for them. */
async function gets(
  who: { client: ReturnType<typeof po> },
  portalName: string,
  workspace: string | null,
) {
  const { data, error } = await who.client.rpc('po_read_eligible_releases', {
    p_portal: portalName,
    p_workspace: workspace,
  });
  if (error) throw Object.assign(new Error(error.message), error);
  return (data as { tours: Stored[] }).tours;
}

beforeAll(async () => {
  fx = await twoWorkspaceFixture();
  portal = await portalFixture();
});
afterAll(async () => {
  try {
    await db`delete from public.po_releases where id = any(${made.releases}::uuid[])`;
    await db`delete from public.po_tours where id = any(${made.tours}::uuid[])`;
  } finally {
    await db.end();
    await portal?.close();
  }
});

describe('a tour nobody has yet', () => {
  it('is made, changed, read back and deleted, one revision at a time', async () => {
    const t = tour('first');
    expect(await save(t, 0)).toMatchObject({ status: 'ok', revision: 1 });
    expect(
      await save({ ...t, name: 'Renamed', steps: [step('a'), step('b')] }, 1),
    ).toMatchObject({ status: 'ok', revision: 2 });

    const back = await read(t.id);
    expect(back).toMatchObject({ status: 'ok', live: false });
    expect(back.tour).toMatchObject({
      id: t.id,
      portal: 'trainer',
      name: 'Renamed',
      revision: 2,
      draft: null,
    });
    expect(back.tour!.steps.map((s) => s.title.en)).toEqual(['a', 'b']);
    // Arabic and every setting come back as they were sent.
    expect(back.tour!.steps[0]).toEqual(step('a'));

    const { data } = await po().rpc('po_release_catalog');
    const listed = (data as { tours: Stored[] }).tours.find(
      (x) => x.id === t.id,
    );
    expect(listed).toEqual(back.tour);

    expect(await call('po_delete_tour', { p_id: t.id })).toEqual({
      status: 'ok',
    });
    expect((await read(t.id)).status).toBe('gone');
  });

  it('refuses a save made from an older one, and keeps the newer words', async () => {
    const t = tour('window');
    await save(t, 0);
    expect((await save({ ...t, name: 'Window A' }, 1)).status).toBe('ok');
    expect(await save({ ...t, name: 'Window B' }, 1)).toEqual({
      status: 'conflict',
      revision: 2,
    });
    expect((await read(t.id)).tour!.name).toBe('Window A');
    // The same new tour sent twice is the same trouble: one of them is told.
    expect((await save(t, 0)).status).toBe('conflict');
  });

  it('lets only one of many saves made at the same moment through', async () => {
    const t = tour('race');
    await save(t, 0);
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => save({ ...t, name: `Race ${i}` }, 1)),
    );
    expect(answers.filter((a) => a.status === 'ok')).toHaveLength(1);
    expect(answers.filter((a) => a.status === 'conflict')).toHaveLength(7);
    expect((await read(t.id)).tour!.revision).toBe(2);
  });

  it('says so when it was deleted meanwhile, and can be made again', async () => {
    const t = tour('deleted');
    await save(t, 0);
    await call('po_delete_tour', { p_id: t.id });
    expect((await save(t, 1)).status).toBe('gone');
    expect((await draft(t, 1)).status).toBe('gone');
    expect((await save(t, 0)).status).toBe('ok');
  });

  it('still serves a caller that knows nothing of revisions', async () => {
    const t = tour('older caller');
    const old = (body: unknown) => call('po_save_tour', { p_tour: body });
    expect((await old(t)).status).toBe('ok');
    // It sends back what the catalog gave it, revision and draft included: neither becomes part of the tour.
    const { tour: got } = await read(t.id);
    expect((await old({ ...got, name: 'Again' })).status).toBe('ok');
    const [row] = await db<
      { content: Record<string, unknown> }[]
    >`select content from public.po_tours where id = ${t.id}::uuid`;
    expect(Object.keys(row!.content).sort()).toEqual(['name', 'steps']);
  });

  it('refuses what is not a tour', async () => {
    expect((await save({ ...tour('x'), portal: 'nobody' }, 0)).status).toBe(
      'invalid',
    );
    expect((await save({ ...tour('x'), id: 'not-an-id' }, 0)).status).toBe(
      'invalid',
    );
    for (const p_tour of [null, [], 'text'])
      expect((await call('po_save_tour', { p_tour })).status).toBe('invalid');
  });
});

describe('a tour people have', () => {
  it('changes for them only when the owner sends it to everyone', async () => {
    const t = tour('live');
    await save(t, 0);
    const r = await release([t.id], 'published', [
      { portal: 'trainer', workspaceId: null },
    ]);
    expect((await read(t.id)).live).toBe(true);
    const seen = async () =>
      (await gets(fx.trainerA, 'trainer', fx.wsA.id)).find(
        (x) => x.id === t.id,
      )!;
    expect((await seen()).steps[0]!.title.en).toBe('live');

    // A window that was open before the release went out cannot push half a sentence to everyone.
    expect(await save({ ...t, steps: [step('half a sen')] }, 1)).toEqual({
      status: 'live',
      revision: 1,
    });
    // It is kept beside the tour instead.
    expect(await draft({ ...t, steps: [step('better')] }, 1)).toMatchObject({
      status: 'ok',
      revision: 2,
    });
    const kept = (await read(t.id)).tour!;
    expect(kept.steps[0]!.title.en).toBe('live');
    expect(kept.draft!.steps[0]!.title.en).toBe('better');
    // Nobody but the owner is told that there is a draft at all.
    const theirs = await seen();
    expect(theirs.steps[0]!.title.en).toBe('live');
    expect(theirs).not.toHaveProperty('draft');
    expect(theirs).not.toHaveProperty('revision');

    expect(
      await save({ ...t, steps: [step('better')] }, 2, true),
    ).toMatchObject({ status: 'ok', revision: 3 });
    expect((await seen()).steps[0]!.title.en).toBe('better');
    expect((await read(t.id)).tour!.draft).toBeNull();

    // In use: it cannot be deleted before the release lets go of it.
    expect((await call('po_delete_tour', { p_id: t.id })).status).toBe(
      'in_use',
    );
    await release(
      [t.id],
      'archived',
      [{ portal: 'trainer', workspaceId: null }],
      {
        id: r,
      },
    );
    expect((await read(t.id)).live).toBe(false);
    expect(await seen()).toBeUndefined();
    expect((await call('po_delete_tour', { p_id: t.id })).status).toBe('ok');
  });

  it('throws a draft away, and refuses one made from an older version', async () => {
    const t = tour('discard');
    await save(t, 0);
    await release([t.id], 'published', [
      { portal: 'trainer', workspaceId: null },
    ]);
    await draft({ ...t, name: 'One' }, 1);
    expect((await draft({ ...t, name: 'Two' }, 1)).status).toBe('conflict');
    expect(
      (await call('po_discard_tour_draft', { p_id: t.id, p_revision: 1 }))
        .status,
    ).toBe('conflict');
    expect(
      await call('po_discard_tour_draft', { p_id: t.id, p_revision: 2 }),
    ).toMatchObject({ status: 'ok', revision: 3 });
    expect((await read(t.id)).tour).toMatchObject({
      name: t.name,
      draft: null,
    });
    // A draft never moves a tour to other people.
    expect((await draft({ ...t, portal: 'client' }, 3)).status).toBe('invalid');
  });

  it('goes live by itself when its release does', async () => {
    const t = tour('scheduled');
    await save(t, 0);
    const targets = [{ portal: 'trainer', workspaceId: null }];
    const id = await release([t.id], 'scheduled', targets, {
      at: Date.now() + 3_600_000,
    });
    expect((await read(t.id)).live).toBe(false);
    expect(
      (await gets(fx.trainerA, 'trainer', fx.wsA.id)).some(
        (x) => x.id === t.id,
      ),
    ).toBe(false);
    expect((await save(t, 1)).status).toBe('ok');
    await release([t.id], 'scheduled', targets, { id, at: Date.now() - 1000 });
    expect((await read(t.id)).live).toBe(true);
    expect((await save(t, 2)).status).toBe('live');
    expect(
      (await gets(fx.trainerA, 'trainer', fx.wsA.id)).some(
        (x) => x.id === t.id,
      ),
    ).toBe(true);
  });
});

describe('who gets a tour, and who may touch one', () => {
  it('reaches the people a release is for, in the workspaces it is for', async () => {
    const forTrainers = tour('trainers of B');
    const forOwners = tour('owners', 'workspace_owner');
    const forSales = tour('sales', 'sales');
    const unused = tour('in no release');
    for (const t of [forTrainers, forOwners, forSales, unused])
      await save(t, 0);
    await release([forTrainers.id, forOwners.id], 'published', [
      { portal: 'trainer', workspaceId: fx.wsB.id },
      { portal: 'workspace_owner', workspaceId: fx.wsA.id },
    ]);
    await release([forSales.id], 'published', [
      { portal: 'sales', workspaceId: null },
    ]);
    const mine = made.tours;
    const ids = async (...who: Parameters<typeof gets>) =>
      (await gets(...who)).map((t) => t.id).filter((id) => mine.includes(id));

    expect(await ids(fx.trainerB, 'trainer', fx.wsB.id)).toContain(
      forTrainers.id,
    );
    expect(await ids(fx.trainerA, 'trainer', fx.wsA.id)).not.toContain(
      forTrainers.id,
    );
    const owner = await ids(fx.woA, 'workspace_owner', fx.wsA.id);
    expect(owner).toContain(forOwners.id);
    // The same release also opens a tour for trainers: an owner is not handed that one.
    expect(owner).not.toContain(forTrainers.id);
    expect(await ids(fx.salesA, 'sales', fx.wsA.id)).toEqual([forSales.id]);

    for (const [who, name, ws] of [
      [fx.trainerA, 'trainer', fx.wsA.id],
      [fx.trainerB, 'trainer', fx.wsB.id],
      [fx.woA, 'workspace_owner', fx.wsA.id],
    ] as const)
      expect(await ids(who, name, ws)).not.toContain(unused.id);

    // Asking for somebody else's role or workspace is refused, not answered with an empty list.
    await expect(ids(fx.trainerA, 'trainer', fx.wsB.id)).rejects.toMatchObject({
      code: '42501',
    });
    await expect(
      ids(fx.trainerA, 'workspace_owner', fx.wsA.id),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('reaches clients of the workspaces a release is for', async () => {
    const inside = await portal.makeClient({ activate: true, label: 'tours' });
    const [{ workspace }] = (await portal.db`
      select workspace_id as workspace from public.clients
      where auth_user_id = ${inside.authUserId}::uuid`) as unknown as [
      { workspace: string },
    ];
    const here = tour('clients here', 'client');
    const elsewhere = tour('clients elsewhere', 'client');
    await save(here, 0);
    await save(elsewhere, 0);
    await release([here.id], 'published', [
      { portal: 'client', workspaceId: workspace },
    ]);
    await release([elsewhere.id], 'published', [
      { portal: 'client', workspaceId: fx.wsB.id },
    ]);
    const answer = await portal.db.begin((tx) =>
      asUser(tx, inside.authUserId, async (inner) => {
        const [row] = await inner`
          select public.po_read_eligible_releases('client', ${workspace}::uuid) as value`;
        return row!.value as { tours: Stored[] };
      }),
    );
    const ids = answer.tours.map((t) => t.id);
    expect(ids).toContain(here.id);
    expect(ids).not.toContain(elsewhere.id);
    expect(answer.tours.every((t) => t.portal === 'client')).toBe(true);
  });

  it('belongs to the platform owner alone', async () => {
    const t = tour('private');
    await save(t, 0);
    const calls: [string, Record<string, unknown>][] = [
      ['po_release_catalog', {}],
      ['po_read_tour', { p_id: t.id }],
      ['po_save_tour', { p_tour: t }],
      ['po_save_tour', { p_tour: t, p_revision: 1, p_live: true }],
      ['po_save_tour_draft', { p_tour: t, p_revision: 1 }],
      ['po_discard_tour_draft', { p_id: t.id, p_revision: 1 }],
      ['po_delete_tour', { p_id: t.id }],
    ];
    for (const [name, who] of [
      ['workspace owner', fx.woA.client],
      ['trainer', fx.trainerA.client],
      ['sales', fx.salesA.client],
      ['nobody', anonClient()],
    ] as const) {
      for (const [fn, args] of calls)
        expect((await who.rpc(fn, args)).error?.code, `${name} ${fn}`).toBe(
          '42501',
        );
      // Nor around the functions, straight at the table.
      const rows = await who.from('po_tours').select('id,draft').eq('id', t.id);
      expect(rows.data ?? [], `${name} reads the table`).toEqual([]);
      await who.from('po_tours').update({ portal: 'client' }).eq('id', t.id);
      await who.from('po_tours').delete().eq('id', t.id);
    }
    expect((await read(t.id)).tour).toMatchObject({
      portal: 'trainer',
      revision: 1,
    });
  });

  it('keeps the inner helpers out of everybody’s reach', async () => {
    const rows = await db<{ name: string; roles: string[] }[]>`
      select p.oid::regprocedure::text as name,
        array(select r from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r, p.oid, 'execute')) as roles
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname, p.proname) in (('app_private','po_tour_is_live'),('app_private','po_tour_json'),
        ('public','po_save_tour'),('public','po_save_tour_draft'),('public','po_discard_tour_draft'),('public','po_read_tour'),('public','po_release_catalog'))`;
    expect(rows).toHaveLength(7);
    for (const { name, roles } of rows)
      expect(roles, name).toEqual(
        name.startsWith('app_private') ? [] : ['authenticated'],
      );
  });
});
