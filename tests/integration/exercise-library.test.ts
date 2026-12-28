import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sql, twoWorkspaceFixture } from './harness';

/** Everything here goes through the same door the browser uses: a signed-in person and PostgREST. */
const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
type Row = {
  id: string;
  version: number;
  revision: number;
  state: string;
  payload: Record<string, unknown>;
  alternatives: string[];
  questions?: { code: string }[];
  workspace?: string;
};
type Shelf = {
  exercises: Row[];
  drafts?: Row[];
  own?: {
    id: string;
    version: number;
    payload: Record<string, unknown>;
    alternatives: string[] | null;
  }[];
  movements: { code: string; en: string; ar: string }[];
};
const tag = randomUUID().slice(0, 8);
const named = (n: string) => `${n} ${tag} ${randomUUID().slice(0, 6)}`;
const record = (en: string, more: Record<string, unknown> = {}) => ({
  name_en: en,
  name_ar: 'تمرين',
  primary_muscle_code: 'side_delts',
  secondary_muscle_codes: ['traps'],
  equipment_codes: ['cable'],
  movement: 'lateral_raise',
  traits: ['cuffed'],
  region: null,
  per_side: false,
  kind: 'strength',
  aliases: [],
  default_sets: 2,
  default_reps: { min: 8, max: 12 },
  default_seconds: null,
  default_rir: null,
  default_rir_by_set: [1, 0],
  default_rest_time: null,
  ...more,
});
const ask = (code: string, more: object = {}) => ({
  code,
  en: 'Which equipment?',
  ar: 'بأي أداة؟',
  ...more,
});
async function call<T>(
  who: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await who.rpc(name, args);
  if (error)
    throw Object.assign(new Error(error.message), {
      code: error.code,
      details: error.details,
    });
  return data as T;
}
const shelf = (who: SupabaseClient, ws: string | null = null) =>
  call<Shelf>(who, 'exercise_library_shelf', { p_workspace_id: ws });
const make = async (
  who: SupabaseClient,
  ws: string | null,
  request: object,
  movement: object | null = null,
) =>
  (
    await call<{ records: Row[] }>(who, 'exercise_library_create', {
      p_workspace_id: ws,
      p_operation_key: randomUUID(),
      p_request: request,
      p_movement: movement,
    })
  ).records[0]!;
const save = (
  who: SupabaseClient,
  ws: string | null,
  changes: object[],
  force = false,
  key = randomUUID(),
) =>
  call<{ versions: Record<string, number> }>(who, 'exercise_library_save', {
    p_workspace_id: ws,
    p_operation_key: key,
    p_changes: changes,
    p_force: force,
  });
async function draft(payload: object, questions: object[]) {
  const id = randomUUID();
  await db`insert into app_private.exercise_drafts(id,payload,questions,created_by) values (${id},${db.json(payload as never)},${db.json(questions as never)},${f.po.userId})`;
  return id;
}
const find = (s: Shelf, id: string) => s.exercises.find((e) => e.id === id);
const index = (who: SupabaseClient, ws: string) =>
  call<Record<string, unknown>[]>(who, 'workspace_exercise_index', {
    p_workspace_id: ws,
  });

let po: SupabaseClient, wo: SupabaseClient, coach: SupabaseClient;
let sales: SupabaseClient, stranger: SupabaseClient;
beforeAll(async () => {
  f = await twoWorkspaceFixture();
  po = f.po.client;
  wo = f.woA.client;
  coach = f.trainerA.client;
  sales = f.salesA.client;
  stranger = f.trainerB.client;
});
afterAll(async () => db.end());

describe('who may open what', () => {
  it('opens the shared library for the Platform Owner only', async () => {
    expect(Array.isArray((await shelf(po)).drafts)).toBe(true);
    for (const who of [wo, coach, sales, stranger])
      await expect(shelf(who)).rejects.toMatchObject({ code: '42501' });
  });
  it('opens a workspace for its owner, its coaches and the Platform Owner, and nobody else', async () => {
    for (const who of [po, wo, coach])
      expect(Object.keys(await shelf(who, f.wsA.id)).sort()).toEqual([
        'exercises',
        'movements',
        'own',
      ]);
    for (const who of [sales, stranger])
      await expect(shelf(who, f.wsA.id)).rejects.toMatchObject({
        code: '42501',
      });
  });
  it('lets only the Platform Owner create, change, answer, join or archive a shared record', async () => {
    const e = await make(po, null, record(named('Guarded')));
    const other = await make(po, null, record(named('Guarded other')));
    const d = await draft(record(named('Waiting'), { equipment_codes: [] }), [
      ask('equipment'),
    ]);
    for (const who of [wo, coach, sales, stranger]) {
      const no = { code: '42501' };
      await expect(make(who, null, record(named('No')))).rejects.toMatchObject(
        no,
      );
      await expect(
        save(who, null, [
          { id: e.id, version: 1, patch: { default_rest_time: 60 } },
        ]),
      ).rejects.toMatchObject(no);
      await expect(
        call(who, 'exercise_library_state', {
          p_workspace_id: null,
          p_id: e.id,
          p_active: false,
          p_operation_key: randomUUID(),
        }),
      ).rejects.toMatchObject(no);
      await expect(
        call(who, 'exercise_library_same', {
          p_source_id: e.id,
          p_revision: 0,
          p_target_id: other.id,
          p_operation_key: randomUUID(),
        }),
      ).rejects.toMatchObject(no);
      await expect(
        call(who, 'exercise_library_answer', {
          p_draft_id: d,
          p_revision: 1,
          p_operation_key: randomUUID(),
          p_payload: record(named('Taken over')),
          p_questions: [],
        }),
      ).rejects.toMatchObject(no);
    }
    expect(find(await shelf(po), e.id)).toMatchObject({
      version: 1,
      state: 'active',
    });
    expect((await shelf(po)).drafts!.some((x) => x.id === d)).toBe(true);
  });
  it('keeps the catalogue views read only for everyone who signs in', async () => {
    const e = await make(po, null, record(named('Not by the window')));
    for (const who of [coach, wo, stranger]) {
      const { error } = await who
        .from('catalog_exercises_safe')
        .update({ lifecycle_state: 'removed' })
        .eq('id', e.id);
      expect(error?.code).toBe('42501');
    }
    const food = await coach
      .from('catalog_foods_safe')
      .update({ lifecycle_state: 'removed' })
      .eq('id', randomUUID());
    expect(food.error?.code).toBe('42501');
    expect(find(await shelf(po), e.id)?.state).toBe('active');
  });
  it('gives nobody a direct way to the private tables or the inner functions', async () => {
    const open =
      await db`select r.role, c.relname from pg_class c, (values ('anon'),('authenticated'),('service_role')) r(role)
      where c.relnamespace = 'app_private'::regnamespace and c.relname in ('exercise_drafts','exercise_movements','exercise_library_steps')
      and has_table_privilege(r.role, c.oid, 'select,insert,update,delete')`;
    expect(open).toEqual([]);
    const inner =
      await db`select p.proname from pg_proc p, (values ('anon'),('authenticated'),('service_role')) r(role)
      where p.pronamespace = 'app_private'::regnamespace and p.proname like 'exercise\\_library\\_%' and has_function_privilege(r.role, p.oid, 'execute')`;
    expect(inner).toEqual([]);
    const anon =
      await db`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'exercise\\_library\\_%' and has_function_privilege('anon', p.oid, 'execute')`;
    expect(anon).toEqual([]);
  });
});

describe('a private record', () => {
  it('is in no list, search, count or link of anyone but the Platform Owner', async () => {
    const name = named('Zebra secret raise');
    const id = await draft(record(name, { equipment_codes: [] }), [
      ask('equipment'),
    ]);
    const seen = (x: unknown) =>
      JSON.stringify(x ?? null).includes(id) ||
      JSON.stringify(x ?? null).includes(name);
    expect(seen(await shelf(po))).toBe(true);
    for (const who of [po, wo, coach]) {
      expect(seen(await shelf(who, f.wsA.id))).toBe(false);
      expect(seen(await index(who, f.wsA.id))).toBe(false);
      expect(
        seen(
          await call(who, 'catalog_search', {
            kind: 'exercise',
            query: name,
            filters: {},
            cursor: null,
            workspace_id: f.wsA.id,
          }),
        ),
      ).toBe(false);
      expect(
        seen(
          await call(who, 'catalog_workspace_library', {
            p_workspace_id: f.wsA.id,
            p_query: name,
            p_filters: {},
            p_cursor: null,
            p_page_size: 20,
          }),
        ),
      ).toBe(false);
      const link = await who.rpc('catalog_exercise_detail', {
        p_exercise_id: id,
        p_workspace_id: f.wsA.id,
      });
      expect(link.error !== null || (link.data as unknown[]).length === 0).toBe(
        true,
      );
      const row = await who
        .from('catalog_exercises_safe')
        .select('id')
        .eq('id', id);
      expect(row.data ?? []).toEqual([]);
    }
    // Its name does not answer "taken" to a workspace either: that would tell them it exists.
    const mine = await make(coach, f.wsA.id, record(name));
    expect(mine.workspace).toBe(f.wsA.id);
    // Nor can a workspace write a value over it, or name it beside another exercise.
    await expect(
      save(coach, f.wsA.id, [
        { id, version: 0, patch: { default_rest_time: 60 } },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      save(coach, f.wsA.id, [
        { id: mine.id, version: 1, patch: { alternatives: [id] } },
      ]),
    ).rejects.toMatchObject({ code: '22023' });
  });
  it('is published by its last answer, keeps its id, and goes back to private when that is undone', async () => {
    const payload = record(named('Kelso'), { equipment_codes: [] });
    const id = await draft(payload, [ask('equipment'), ask('setup')]);
    const answer = (revision: number, p: object, q: object[], key?: string) =>
      call<{ step: string; records: Row[] }>(po, 'exercise_library_answer', {
        p_draft_id: id,
        p_revision: revision,
        p_operation_key: key ?? randomUUID(),
        p_payload: p,
        p_questions: q,
      });
    const once = await answer(1, { ...payload, equipment_codes: ['cable'] }, [
      ask('setup'),
    ]);
    expect(once.records[0]).toMatchObject({ id, revision: 2, state: 'active' });
    expect(find(await shelf(coach, f.wsA.id), id)).toBeUndefined();
    // An answer given to an older page is refused.
    await expect(answer(1, payload, [])).rejects.toMatchObject({
      code: '40001',
      details: id,
    });
    const key = randomUUID();
    const full = {
      ...payload,
      equipment_codes: ['cable'],
      notes: 'Cable at 45°.',
    };
    const last = await answer(2, full, [], key);
    expect(last.records[0]).toMatchObject({ id, version: 1, state: 'active' });
    expect(await answer(2, full, [], key)).toEqual(last);
    const everyone = find(await shelf(coach, f.wsA.id), id);
    expect(everyone?.payload).toMatchObject({
      equipment_codes: ['cable'],
      default_rir_by_set: [1, 0],
    });

    await expect(
      call(f.woA.client, 'exercise_library_undo', { p_step: last.step }),
    ).rejects.toMatchObject({ code: '42501' });
    // The earlier answer cannot be taken back under the later one.
    await expect(
      call(po, 'exercise_library_undo', { p_step: once.step }),
    ).rejects.toMatchObject({ code: '40001' });
    await call(po, 'exercise_library_undo', { p_step: last.step });
    await expect(
      call(po, 'exercise_library_undo', { p_step: last.step }),
    ).rejects.toMatchObject({ code: '40001' });
    expect(find(await shelf(coach, f.wsA.id), id)).toBeUndefined();
    const back = await shelf(po);
    expect(find(back, id)).toBeUndefined();
    const again = back.drafts!.find((d) => d.id === id)!;
    expect(again.questions?.map((q) => q.code)).toEqual(['setup']);
    const twice = await answer(again.revision, full, []);
    expect(twice.records[0]).toMatchObject({ id, version: 2, state: 'active' });
    expect(find(await shelf(coach, f.wsA.id), id)?.version).toBe(2);
  });
  it('is refused publishing without equipment, a muscle or a free name', async () => {
    const name = named('Incomplete');
    const p = record(name, { equipment_codes: [] });
    const id = await draft(p, [ask('equipment')]);
    const end = (payload: object) =>
      call(po, 'exercise_library_answer', {
        p_draft_id: id,
        p_revision: 1,
        p_operation_key: randomUUID(),
        p_payload: payload,
        p_questions: [],
      });
    await expect(end(p)).rejects.toMatchObject({ code: '22023' });
    await expect(
      end({ ...p, equipment_codes: ['cable'], primary_muscle_code: 'neck' }),
    ).rejects.toMatchObject({ code: '22023' });
    await expect(
      end({ ...p, equipment_codes: ['cable'], instructions_en: 'x' }),
    ).rejects.toMatchObject({ code: '22023' });
    expect((await shelf(po)).drafts!.find((d) => d.id === id)?.revision).toBe(
      1,
    );
  });
  it('joins an exercise as one more name, and leaves it again', async () => {
    const into = await make(
      po,
      null,
      record(named('Face away curl'), { aliases: ['bayesian'] }),
    );
    const name = named('Bayesian Cable Curl');
    const id = await draft(record(name), [ask('same_as', { other: into.id })]);
    const done = await call<{ step: string; records: Row[] }>(
      po,
      'exercise_library_same',
      {
        p_source_id: id,
        p_revision: 1,
        p_target_id: into.id,
        p_operation_key: randomUUID(),
      },
    );
    expect(
      find(await shelf(coach, f.wsA.id), into.id)?.payload.aliases,
    ).toEqual(['bayesian', name]);
    expect(done.records.map((r) => r.state)).toEqual(['archived', 'active']);
    await call(po, 'exercise_library_undo', { p_step: done.step });
    const s = await shelf(po);
    expect(find(s, into.id)?.payload.aliases).toEqual(['bayesian']);
    expect(s.drafts!.find((d) => d.id === id)?.state).toBe('active');
  });
});

describe('saving', () => {
  it('stores what was typed, keeps the rest, and answers the same request once', async () => {
    const a = await make(po, null, record(named('Save a')));
    const b = await make(
      po,
      null,
      record(named('Save b'), { alternatives: [a.id], description: 'kept' }),
    );
    const key = randomUUID();
    const changes = [
      { id: a.id, version: 1, patch: { default_rest_time: 90 } },
      {
        id: b.id,
        version: 1,
        patch: { default_reps: null, default_seconds: { min: 20, max: 30 } },
      },
    ];
    const r = await save(po, null, changes, false, key);
    expect(r.versions).toEqual({ [a.id]: 2, [b.id]: 2 });
    expect(await save(po, null, changes, false, key)).toEqual(r);
    const s = await shelf(po);
    expect(find(s, a.id)?.payload).toMatchObject({
      default_rest_time: 90,
      default_sets: 2,
      default_rir_by_set: [1, 0],
      movement: 'lateral_raise',
    });
    expect(find(s, b.id)).toMatchObject({
      version: 2,
      alternatives: [a.id],
      payload: {
        default_reps: null,
        default_seconds: { min: 20, max: 30 },
        description: 'kept',
      },
    });
    const [column] =
      await db`select default_rest_time, default_reps from public.exercise_versions where exercise_id=${a.id} and version=2`;
    expect(column).toEqual({
      default_rest_time: 90,
      default_reps: { min: 8, max: 12 },
    });
  });
  it('saves all or nothing, and names the record somebody else changed', async () => {
    const a = await make(po, null, record(named('Both a')));
    const b = await make(po, null, record(named('Both b')));
    await save(po, null, [
      { id: b.id, version: 1, patch: { default_rest_time: 180 } },
    ]);
    const mine = [
      { id: a.id, version: 1, patch: { default_rest_time: 60 } },
      { id: b.id, version: 1, patch: { default_sets: 4 } },
    ];
    await expect(save(po, null, mine)).rejects.toMatchObject({
      code: '40001',
      details: b.id,
    });
    expect(find(await shelf(po), a.id)?.version).toBe(1);
    // Keeping mine writes only what I typed: their rest stays.
    await save(po, null, mine, true);
    expect(find(await shelf(po), b.id)?.payload).toMatchObject({
      default_sets: 4,
      default_rest_time: 180,
    });
    await expect(
      save(po, null, [
        { id: a.id, version: 2, patch: { default_rest_time: 75 } },
        { id: b.id, version: 3, patch: { default_sets: 99 } },
      ]),
    ).rejects.toMatchObject({ code: '22023' });
    expect(find(await shelf(po), a.id)?.payload.default_rest_time).toBe(60);
  });
  it('refuses values that mean nothing', async () => {
    const a = await make(po, null, record(named('Strict')));
    const bad = [
      { default_sets: 0 },
      { default_sets: 2.5 },
      { default_seconds: { min: 20, max: 30 } },
      { default_reps: null, default_seconds: { min: 30, max: 20 } },
      { default_rir_by_set: [1, 9] },
      { aliases: [' '] },
      { movement: 'm-deadbeef' },
      { region: 'left_ear' },
      { kind: 'dance' },
      { default_rest_time: 50 },
      { hidden: true },
    ];
    for (const patch of bad)
      await expect(
        save(po, null, [{ id: a.id, version: 1, patch }]),
        JSON.stringify(patch),
      ).rejects.toMatchObject({ code: '22023' });
  });
  it('keeps the newer fields when an older screen writes the record', async () => {
    const a = await make(
      po,
      null,
      record(named('Old screen'), { aliases: ['kept'] }),
    );
    await call(po, 'catalog_version_exercise', {
      p_exercise_id: a.id,
      p_expected_version: 1,
      p_operation_key: randomUUID(),
      p_request: {
        name_en: named('Old screen renamed'),
        primary_muscle_code: 'side_delts',
        equipment_codes: ['cable'],
        default_reps: { min: 5, max: 10 },
        default_rir: 2,
      },
    });
    const now = find(await shelf(po), a.id)!;
    expect(now.payload).toMatchObject({
      aliases: ['kept'],
      movement: 'lateral_raise',
      default_sets: 2,
      default_rir: 2,
    });
    expect(now.payload).not.toHaveProperty('default_rir_by_set');
  });
  it('adds a new movement with its first exercise, and refuses a taken name', async () => {
    const code = `m-${randomUUID().slice(0, 8)}`;
    const name = named('Sled drag');
    await make(po, null, record(name, { movement: code }), {
      code,
      en: 'Sled drag',
      ar: 'جر زلاجة',
    });
    expect((await shelf(coach, f.wsA.id)).movements).toContainEqual({
      code,
      en: 'Sled drag',
      ar: 'جر زلاجة',
    });
    await expect(
      make(po, null, record(`  ${name.toUpperCase()} `)),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(make(coach, f.wsA.id, record(name))).rejects.toMatchObject({
      code: '23505',
    });
  });
});

describe('a workspace', () => {
  it('writes over a shared record for itself alone, follows it again, and can leave a number blank', async () => {
    const e = await make(
      po,
      null,
      record(named('Shared'), { default_rest_time: 120 }),
    );
    const first = await save(coach, f.wsA.id, [
      {
        id: e.id,
        version: 0,
        patch: { default_rest_time: 60, default_sets: 5 },
      },
    ]);
    expect(first.versions[e.id]).toBe(1);
    const a = await shelf(wo, f.wsA.id);
    expect(find(a, e.id)?.payload.default_rest_time).toBe(120);
    expect(a.own!.find((o) => o.id === e.id)?.payload).toMatchObject({
      default_rest_time: 60,
      default_sets: 5,
    });
    // Another workspace and the shared record are as they were.
    expect(
      (await shelf(stranger, f.wsB.id)).own!.some((o) => o.id === e.id),
    ).toBe(false);
    expect(
      (await index(stranger, f.wsB.id)).find((x) => x.id === e.id),
    ).toMatchObject({ rest: 120, sets: 2, rirBySet: [1, 0] });
    expect(
      (await index(coach, f.wsA.id)).find((x) => x.id === e.id),
    ).toMatchObject({ rest: 60, sets: 5, kind: 'strength', perSide: false });
    // Left empty is not the same as following. The same value as everyone's is.
    await save(coach, f.wsA.id, [
      {
        id: e.id,
        version: 1,
        patch: {
          default_rest_time: null,
          default_reps: null,
          default_seconds: null,
        },
      },
    ]);
    expect(
      (await index(coach, f.wsA.id)).find((x) => x.id === e.id),
    ).toMatchObject({ rest: null, reps: null, seconds: null, sets: 5 });
    await save(coach, f.wsA.id, [
      {
        id: e.id,
        version: 2,
        patch: {
          default_rest_time: 120,
          default_reps: { min: 8, max: 12 },
          default_seconds: null,
          default_sets: 2,
        },
      },
    ]);
    const following = (await shelf(coach, f.wsA.id)).own!.find(
      (o) => o.id === e.id,
    )!.payload;
    expect(following).toMatchObject({
      blank_fields: [],
      default_rest_time: null,
      default_reps: null,
      default_sets: null,
    });
    // So a later change for everyone reaches this workspace too.
    await save(po, null, [
      { id: e.id, version: 1, patch: { default_rest_time: 150 } },
    ]);
    expect(
      (await index(coach, f.wsA.id)).find((x) => x.id === e.id),
    ).toMatchObject({ rest: 150, reps: { min: 8, max: 12 }, sets: 2 });
    await expect(
      save(wo, f.wsA.id, [
        { id: e.id, version: 1, patch: { default_rest_time: 30 } },
      ]),
    ).rejects.toMatchObject({ code: '40001', details: e.id });
  });
  it('times a counted exercise for itself without both being true', async () => {
    const e = await make(po, null, record(named('Timed here')));
    await save(coach, f.wsA.id, [
      {
        id: e.id,
        version: 0,
        patch: {
          default_reps: null,
          default_seconds: { min: 30, max: 45 },
          default_rir: null,
          default_rir_by_set: [3, 2, 1],
        },
      },
    ]);
    expect(
      (await index(coach, f.wsA.id)).find((x) => x.id === e.id),
    ).toMatchObject({
      reps: null,
      seconds: { min: 30, max: 45 },
      rirBySet: [3, 2, 1],
      rir: null,
    });
    // An older screen that sets reps ends the time.
    await call(coach, 'catalog_write_exercise_override', {
      p_workspace_id: f.wsA.id,
      p_exercise_id: e.id,
      p_expected_version: 1,
      p_operation_key: randomUUID(),
      p_request: { default_reps: 10 },
    });
    expect(
      (await index(coach, f.wsA.id)).find((x) => x.id === e.id),
    ).toMatchObject({ reps: 10, seconds: null });
  });
  it('keeps its own exercise, movement and archive to itself', async () => {
    const code = `m-${randomUUID().slice(0, 8)}`;
    const name = named('House move');
    const mine = await make(coach, f.wsA.id, record(name, { movement: code }), {
      code,
      en: 'House',
      ar: 'بيتنا',
    });
    expect(find(await shelf(wo, f.wsA.id), mine.id)).toMatchObject({
      workspace: f.wsA.id,
      payload: { movement: code },
    });
    for (const other of [
      await shelf(stranger, f.wsB.id),
      await shelf(po, f.wsB.id),
      await shelf(po),
    ]) {
      expect(JSON.stringify(other)).not.toContain(mine.id);
      expect(JSON.stringify(other)).not.toContain(code);
    }
    // A stranger can neither change, archive nor name it, even with its id.
    await expect(
      save(stranger, f.wsB.id, [
        { id: mine.id, version: 1, patch: { default_sets: 1 } },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      save(stranger, f.wsA.id, [
        { id: mine.id, version: 1, patch: { default_sets: 1 } },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      call(stranger, 'exercise_library_state', {
        p_workspace_id: f.wsB.id,
        p_id: mine.id,
        p_active: false,
        p_operation_key: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      make(stranger, f.wsB.id, record(named('Borrowed'), { movement: code })),
    ).rejects.toMatchObject({ code: '22023' });
    // The same name is free elsewhere.
    expect((await make(stranger, f.wsB.id, record(name))).workspace).toBe(
      f.wsB.id,
    );
    const gone = await call<{ step: string }>(coach, 'exercise_library_state', {
      p_workspace_id: f.wsA.id,
      p_id: mine.id,
      p_active: false,
      p_operation_key: randomUUID(),
    });
    expect(find(await shelf(wo, f.wsA.id), mine.id)).toBeUndefined();
    await call(coach, 'exercise_library_undo', { p_step: gone.step });
    expect(find(await shelf(wo, f.wsA.id), mine.id)?.state).toBe('active');
  });
  it('cannot archive or answer for everyone through its own door', async () => {
    const e = await make(po, null, record(named('Everyone')));
    await expect(
      call(coach, 'exercise_library_state', {
        p_workspace_id: f.wsA.id,
        p_id: e.id,
        p_active: false,
        p_operation_key: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: '42501' });
    await save(coach, f.wsA.id, [
      { id: e.id, version: 0, patch: { name_en: 'Ours', name_ar: 'بتاعنا' } },
    ]);
    expect(find(await shelf(po), e.id)?.payload.name_en).toBe(
      e.payload.name_en,
    );
    for (const patch of [
      { primary_muscle_code: 'chest' },
      { aliases: ['x'] },
      { equipment_codes: ['barbell'] },
    ])
      await expect(
        save(coach, f.wsA.id, [{ id: e.id, version: 1, patch }]),
      ).rejects.toMatchObject({ code: '22023' });
  });
});

describe('joining two published exercises', () => {
  it('leaves plans their record, hides it from new picks, and can be undone with its followers', async () => {
    const [a, b, c] = [
      await make(po, null, record(named('Join a'))),
      await make(po, null, record(named('Join b'))),
      await make(po, null, record(named('Join c'))),
    ];
    const join = (from: Row, into: Row, revision = 0) =>
      call<{ step: string; records: Row[] }>(po, 'exercise_library_same', {
        p_source_id: from.id,
        p_revision: revision,
        p_target_id: into.id,
        p_operation_key: randomUUID(),
      });
    await join(a, b);
    const second = await join(b, c);
    expect(find(await shelf(coach, f.wsA.id), b.id)).toBeUndefined();
    const at = async (id: string) =>
      (
        await db`select lifecycle_state, superseded_by from public.exercises where id=${id}`
      )[0];
    expect(await at(a.id)).toEqual({
      lifecycle_state: 'merged',
      superseded_by: c.id,
    });
    await call(po, 'exercise_library_undo', { p_step: second.step });
    expect(await at(b.id)).toEqual({
      lifecycle_state: 'active',
      superseded_by: null,
    });
    expect(await at(a.id)).toEqual({
      lifecycle_state: 'merged',
      superseded_by: b.id,
    });
    const s = await shelf(coach, f.wsA.id);
    expect(find(s, c.id)?.payload.aliases).toEqual([]);
    expect(find(s, b.id)?.payload.aliases).toEqual([a.payload.name_en]);
  });
});
