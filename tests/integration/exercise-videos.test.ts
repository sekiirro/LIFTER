import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql, twoWorkspaceFixture } from './harness';

/* What a workspace sees = its own video, or else the shared one. Every reader is asked, not only the function. */
const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
let po: SupabaseClient, woA: SupabaseClient, woB: SupabaseClient;
const link = (n: string) => `https://youtu.be/${n.repeat(11).slice(0, 11)}`;
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(link) as [
  string,
  string,
  string,
  string,
];

async function call<T>(who: SupabaseClient, name: string, args: object) {
  const { data, error } = await who.rpc(name, args);
  if (error)
    throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}
type Seen = { id: string; name: string; version: number; video: string | null };
const videos = (who: SupabaseClient, id: string) =>
  call<Seen[]>(who, 'exercise_library_videos', { p_exercise_id: id });
const own = async (id: string, ws: string) => {
  const [row] = await db<
    { version: number; payload: Record<string, unknown> }[]
  >`
    select v.version, v.payload from public.exercise_overrides o join public.exercise_override_versions v
      on v.workspace_id = o.workspace_id and v.exercise_id = o.exercise_id and v.version = o.current_version
    where o.workspace_id = ${ws} and o.exercise_id = ${id}`;
  return row ?? { version: 0, payload: {} as Record<string, unknown> };
};
/** Saves as the Library does. Without a version it is the current one, so a test only says it when it matters. */
async function save(
  who: SupabaseClient,
  ws: string | null,
  id: string,
  patch: object,
  version?: number,
) {
  const [shared] = await db<
    { v: number }[]
  >`select current_version as v from public.exercises where id = ${id}`;
  return call(who, 'exercise_library_save', {
    p_workspace_id: ws,
    p_operation_key: randomUUID(),
    p_force: false,
    p_changes: [
      {
        id,
        version: version ?? (ws ? (await own(id, ws)).version : shared!.v),
        patch,
      },
    ],
  });
}
/** The same question through every door that answers it. */
async function sees(id: string, ws: string) {
  const [who, trainer] =
    ws === f.wsA.id ? [woA, f.trainerA.client] : [woB, f.trainerB.client];
  const row = (
    await call<Record<string, unknown>[]>(who, 'workspace_exercise_index', {
      p_workspace_id: ws,
    })
  ).find((e) => e.id === id)!;
  type Detail = {
    variation: { video_url: string | null };
    payload: { effective_fields: { video: { value: string | null } } };
  };
  const [detail] = await call<Detail[]>(trainer, 'catalog_exercise_detail', {
    p_exercise_id: id,
    p_workspace_id: ws,
  });
  const [client] = await db<{ video_url: string | null; source: string }[]>`
    select video_url, source from app_private.catalog_resolve_exercise_video(${id}, ${ws}, true)`;
  const all = [
    (row.overrideVideo ?? row.ownVideo ?? null) as string | null,
    detail!.variation.video_url,
    detail!.payload.effective_fields.video.value,
    client!.video_url,
  ];
  expect(new Set(all).size, `every reader agrees: ${all}`).toBe(1);
  expect((row.overridden as string[]).includes('video')).toBe(
    client!.source === 'override',
  );
  return client!.video_url;
}

let id: string;
beforeAll(async () => {
  f = await twoWorkspaceFixture();
  po = f.po.client;
  woA = f.woA.client;
  woB = f.trainerB.client;
});
beforeEach(async () => {
  const made = await call<{ records: { id: string }[] }>(
    po,
    'exercise_library_create',
    {
      p_workspace_id: null,
      p_operation_key: randomUUID(),
      p_movement: null,
      p_request: {
        name_en: `Video press ${randomUUID().slice(0, 8)}`,
        name_ar: 'تمرين فيديو',
        primary_muscle_code: 'chest',
        secondary_muscle_codes: [],
        equipment_codes: ['cable'],
        movement: 'chest_press',
        traits: [],
        aliases: [],
        region: null,
        per_side: false,
        kind: 'strength',
        notes: 'Shared note',
        video_url: A,
      },
    },
  );
  id = made.records[0]!.id;
});
afterAll(async () => db.end());

describe('one shared video, and a workspace’s own in its place', () => {
  it('follows the shared one, keeps its own when that changes, and follows again when its own is removed', async () => {
    const [cairo, alex] = [f.wsA.id, f.wsB.id];
    expect([await sees(id, cairo), await sees(id, alex)]).toEqual([A, A]);
    await save(po, cairo, id, { video_url: B });
    expect([await sees(id, cairo), await sees(id, alex)]).toEqual([B, A]);
    await save(po, null, id, { video_url: D });
    expect([await sees(id, cairo), await sees(id, alex)]).toEqual([B, D]);
    await save(po, cairo, id, { video_url: null });
    expect([await sees(id, cairo), await sees(id, alex)]).toEqual([D, D]);
    expect((await own(id, cairo)).payload.blank_fields).toEqual([]);
  });

  it('has one video for a workspace, whoever saved it last', async () => {
    await save(po, f.wsA.id, id, { video_url: B });
    const seen = (await own(id, f.wsA.id)).version;
    await save(woA, f.wsA.id, id, { video_url: C });
    expect(await sees(id, f.wsA.id)).toBe(C);
    // Somebody who still looks at the older one is told, not silently put on top.
    await expect(
      save(po, f.wsA.id, id, { video_url: B }, seen),
    ).rejects.toMatchObject({ code: '40001' });
    await save(po, f.wsA.id, id, { video_url: B });
    expect(await sees(id, f.wsA.id)).toBe(B);
    await save(woA, f.wsA.id, id, { video_url: null });
    expect(await sees(id, f.wsA.id)).toBe(A);
  });

  it('shows nothing only when there is neither, and an own video works without a shared one', async () => {
    await save(po, null, id, { video_url: null });
    expect(await sees(id, f.wsA.id)).toBeNull();
    await save(woA, f.wsA.id, id, { video_url: C });
    expect([await sees(id, f.wsA.id), await sees(id, f.wsB.id)]).toEqual([
      C,
      null,
    ]);
    await save(woA, f.wsA.id, id, { video_url: null });
    expect(await sees(id, f.wsA.id)).toBeNull();
  });

  it('keeps a link that is also the shared one when the shared one changes', async () => {
    await save(woA, f.wsA.id, id, { video_url: A });
    await save(po, null, id, { video_url: D });
    expect([await sees(id, f.wsA.id), await sees(id, f.wsB.id)]).toEqual([
      A,
      D,
    ]);
  });

  it('leaves the workspace’s note and numbers alone when its video goes', async () => {
    await save(woA, f.wsA.id, id, {
      video_url: B,
      notes: 'Our own note',
      default_rest_time: 120,
    });
    await save(woA, f.wsA.id, id, { video_url: null });
    expect((await own(id, f.wsA.id)).payload).toMatchObject({
      video_url: null,
      notes: 'Our own note',
      default_rest_time: 120,
    });
    expect(await sees(id, f.wsA.id)).toBe(A);
  });
});

describe('a video that was marked blank before', () => {
  const mark = async (payload: object) => {
    const ws = f.wsA.id;
    const { version } = await own(id, ws);
    await db.begin(async (tx) => {
      await tx`set constraints all deferred`;
      if (!version)
        await tx`insert into public.exercise_overrides(workspace_id, exercise_id, current_version) values (${ws}, ${id}, 1)`;
      await tx`insert into public.exercise_override_versions(workspace_id, exercise_id, version, payload, created_by) values (${ws}, ${id}, ${version + 1}, ${tx.json(payload as never)}, ${f.woA.userId})`;
      await tx`update public.exercise_overrides set current_version = ${version + 1} where workspace_id = ${ws} and exercise_id = ${id}`;
    });
  };
  it('is read as the shared one, and the next save drops the mark and nothing else', async () => {
    await mark({
      video_url: null,
      notes: 'Kept',
      blank_fields: ['video_url', 'default_rest_time'],
    });
    expect(await sees(id, f.wsA.id)).toBe(A);
    await save(woA, f.wsA.id, id, { default_sets: 4 });
    expect((await own(id, f.wsA.id)).payload).toMatchObject({
      notes: 'Kept',
      default_sets: 4,
      blank_fields: ['default_rest_time'],
    });
    expect(await sees(id, f.wsA.id)).toBe(A);
  });
  it('cannot be asked for any more, through either door', async () => {
    const { error } = await woA.rpc('catalog_write_exercise_override', {
      p_workspace_id: f.wsA.id,
      p_exercise_id: id,
      p_expected_version: 0,
      p_operation_key: randomUUID(),
      p_request: { video_url: null, blank_fields: ['video_url'] },
    });
    expect(error?.code).toBe('22023');
    await save(woA, f.wsA.id, id, { video_url: null });
    expect(await sees(id, f.wsA.id)).toBe(A);
  });
});

describe('who may', () => {
  it('lets a workspace owner and a coach change their own workspace, never the shared video or another workspace', async () => {
    for (const who of [woA, f.trainerA.client]) {
      await save(who, f.wsA.id, id, { video_url: B });
      await expect(save(who, null, id, { video_url: C })).rejects.toMatchObject(
        { code: '42501' },
      );
      await expect(
        save(who, f.wsB.id, id, { video_url: C }),
      ).rejects.toMatchObject({ code: '42501' });
    }
    await expect(
      save(f.salesA.client, f.wsA.id, id, { video_url: C }),
    ).rejects.toMatchObject({ code: '42501' });
    expect([await sees(id, f.wsA.id), await sees(id, f.wsB.id)]).toEqual([
      B,
      A,
    ]);
  });
  it('shows every workspace to the Platform Owner only', async () => {
    await save(woA, f.wsA.id, id, { video_url: C });
    const all = await videos(po, id);
    expect(all.find((w) => w.id === f.wsA.id)).toMatchObject({
      video: C,
      version: 1,
    });
    expect(all.find((w) => w.id === f.wsB.id)).toMatchObject({
      video: null,
      version: 0,
    });
    for (const who of [woA, f.trainerA.client, f.salesA.client, woB])
      await expect(videos(who, id)).rejects.toMatchObject({ code: '42501' });
    const shelf = await call<{ videos: Record<string, number> }>(
      po,
      'exercise_library_shelf',
      { p_workspace_id: null },
    );
    expect(shelf.videos[id]).toBe(1);
    expect(
      await call<object>(woA, 'exercise_library_shelf', {
        p_workspace_id: f.wsA.id,
      }),
    ).not.toHaveProperty('videos');
  });
  it('refuses a link the product cannot play', async () => {
    await expect(
      save(woA, f.wsA.id, id, { video_url: 'https://vimeo.com/1' }),
    ).rejects.toMatchObject({ code: '22023' });
  });
});
