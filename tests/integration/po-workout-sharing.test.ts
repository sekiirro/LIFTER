import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

/**
 * The platform owner sends a workout template to other workspaces (owner's decision, 2026-12-27; 017 FR-010 to FR-012). Every workspace gets a
 * copy of its own, nothing written in the first one goes along, and nobody gets it twice.
 */
const db = sql();
type Raw = Record<string, unknown>;
type Item = Raw & { id: string; exercise: Raw; alternatives: Raw[] };
type Doc = {
  schema_version: number;
  notes?: string;
  days: (Raw & { id: string; items: Item[] })[];
};
type Place = Raw & { id: string; state: string; fresh: boolean };
type Sharing = {
  status: string;
  version: number;
  title: string | null;
  sent_version: number | null;
  left: { count: number; lines: Raw[] };
  trouble: Raw | null;
  places: Place[];
};
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>,
  third: string,
  bench: string,
  row: string,
  mine: string;

const rpc = async <T = Raw>(who: SupabaseClient, name: string, args: Raw) => {
  const r = await who.rpc(name, args);
  if (r.error)
    throw new Error(
      `${r.error.code} ${r.error.message} ${r.error.details ?? ''}`,
    );
  return r.data as T;
};
const workspace = async (name: string) =>
  (
    await db`insert into public.workspaces(name, slug, created_by) values (${name}, ${`w${randomUUID().replaceAll('-', '').slice(0, 20)}`}, ${f.po.userId}) returning id`
  )[0]!.id as string;
const ref = (id: string, more: Raw = {}): Raw => ({
  source: 'global',
  identity_id: id,
  version: 1,
  ...more,
});
const item = (exercise: Raw, name: string, more: Raw = {}): Item => ({
  id: randomUUID(),
  exercise,
  name,
  reps: { min: 8, max: 12 },
  restSec: 90,
  rir: 2,
  alternatives: [],
  sets: [
    { id: randomUUID(), type: 'warmup', load: { mode: 'bodyweight' } },
    {
      id: randomUUID(),
      type: 'working',
      load: { mode: 'added_weight', value: '42.5', unit: 'kg' },
    },
  ],
  ...more,
});
const week = (...items: Item[]): Doc => ({
  schema_version: 1,
  days: [
    { id: randomUUID(), kind: 'session', title: 'Push', items },
    { id: randomUUID(), kind: 'rest', items: [] },
  ],
});
const write = async (title: string, doc: Doc) =>
  (
    await rpc<{ template_id: string }>(
      f.woA.client,
      'create_workout_workspace_template',
      {
        p_workspace_id: f.wsA.id,
        p_title: title,
        p_document: doc,
        p_operation_key: randomUUID(),
      },
    )
  ).template_id;
const change = (
  who: SupabaseClient,
  ws: string,
  id: string,
  version: number,
  title: string,
  doc: Doc,
) =>
  rpc(who, 'version_workout_workspace_template', {
    p_workspace_id: ws,
    p_template_id: id,
    p_expected_version: version,
    p_title: title,
    p_document: doc,
    p_operation_key: randomUUID(),
  });
const look = (id: string, who = f.po.client) =>
  rpc<Sharing>(who, 'po_workout_sharing', {
    p_workspace_id: f.wsA.id,
    p_template_id: id,
  });
const send = (id: string, to: string[], more: Raw = {}, who = f.po.client) =>
  rpc<{ status: string; sent: number; places: Place[] }>(
    who,
    'po_share_workout_template',
    {
      p_workspace_id: f.wsA.id,
      p_template_id: id,
      p_expected_version: 1,
      p_title: 'Push Pull Legs',
      p_first: false,
      p_workspaces: to,
      p_operation_key: randomUUID(),
      ...more,
    },
  );
const copyIn = async (ws: string, id: string) =>
  (
    await db`select c.id, c.current_version as version, v.title, v.document from public.workout_workspace_templates c
      join app_private.workout_template_masters m on m.global_template_id = c.origin_global_template_id
      join public.workout_workspace_template_versions v on v.workspace_id = c.workspace_id and v.template_id = c.id and v.version = c.current_version
      where c.workspace_id = ${ws} and m.template_id = ${id}`
  )[0] as { id: string; version: number; title: string; document: Doc };
const original = async (id: string) =>
  (
    await db`select v.title, v.document from public.workout_workspace_template_versions v where v.template_id = ${id} order by v.version`
  ).map((r) => ({ ...r }));

beforeAll(async () => {
  f = await twoWorkspaceFixture();
  third = await workspace('Third Gym');
  const exercise = async (name: string, notes: string) =>
    (
      await rpc<{ exercise_id: string }>(
        f.po.client,
        'catalog_create_exercise',
        {
          p_operation_key: randomUUID(),
          p_request: {
            name_en: name,
            name_ar: 'تمرين',
            primary_muscle_code: 'chest',
            equipment_codes: ['barbell'],
            notes,
          },
        },
      )
    ).exercise_id;
  bench = await exercise('Library Bench', 'Feet flat on the floor');
  row = await exercise('Library Row', 'Pull to the hip');
  mine = (
    await rpc<{ exercise_id: string }>(
      f.trainerA.client,
      'catalog_write_workspace_exercise',
      {
        p_workspace_id: f.wsA.id,
        p_exercise_id: null,
        p_expected_version: null,
        p_operation_key: randomUUID(),
        p_request: {
          name_en: 'Our Secret Press',
          name_ar: 'تمرين خاص',
          primary_muscle_code: 'chest',
          equipment_codes: ['barbell'],
        },
      },
    )
  ).exercise_id;
}, 60_000);
afterAll(async () => {
  // One of them ends with an exercise that left the library, which stops "send everything" for the suites after this one.
  await db`update public.workout_global_templates set lifecycle_state='retired', retired_at=now(), retired_by=created_by where created_by = ${f.po.userId} and lifecycle_state = 'active'`;
  await db.end();
});

describe('what leaves a workspace', () => {
  it('is the training, set for set, and nothing that was written there', async () => {
    // The workspace's own version of a library exercise: its name and notes are the workspace's too.
    await rpc(f.trainerA.client, 'catalog_write_exercise_override', {
      p_workspace_id: f.wsA.id,
      p_exercise_id: bench,
      p_expected_version: 0,
      p_operation_key: randomUUID(),
      p_request: {
        name_en: 'Gym A Bench',
        notes: 'Machine number 7 at the window',
      },
    });
    const doc = week(
      item(
        ref(bench, { overrideVersion: 1, overrideWorkspaceId: f.wsA.id }),
        'Gym A Bench',
        {
          notes: 'Machine number 7 at the window',
          description: 'Our own way',
          alternatives: [
            ref(row, { overrideVersion: 2, overrideWorkspaceId: f.wsA.id }),
          ],
        },
      ),
      item(ref(row), 'Library Row', {
        notes: 'Pull to the hip',
        description: 'Pull to the hip',
      }),
    );
    doc.notes = 'Only for the evening group';
    doc.days[0]!.notes = 'Knee pain, see the file';
    doc.days[0]!.title = 'Mona Monday';
    const id = await write('Push Pull Legs', doc),
      before = await original(id);

    const seen = await look(id);
    expect(seen).toMatchObject({
      status: 'ok',
      title: 'Push Pull Legs',
      trouble: null,
      sent_version: null,
    });
    // The owner sees each thing that stays behind, in its own words.
    expect(seen.left.lines.map((l) => [l.kind, l.day ?? 0, l.said])).toEqual([
      ['plan', 0, 'Only for the evening group'],
      ['title', 1, 'Mona Monday'],
      ['day', 1, 'Knee pain, see the file'],
      ['note', 1, 'Machine number 7 at the window'],
      ['about', 1, 'Our own way'],
      ['name', 1, 'Gym A Bench'],
      ['version', 1, 'Library Bench'],
    ]);
    expect(seen.left.count).toBe(7);

    expect(await send(id, [f.wsB.id])).toMatchObject({ status: 'ok', sent: 1 });
    const got = await copyIn(f.wsB.id, id),
      text = JSON.stringify(got);
    for (const word of [
      'Mona',
      'Gym A',
      'Machine',
      'evening',
      'Knee',
      'Our own',
      'override',
      f.wsA.id,
      doc.days[0]!.id,
      doc.days[0]!.items[0]!.id,
    ])
      expect(text).not.toContain(word);
    const [first, second] = got.document.days[0]!.items;
    const bare = (i: Item) => ({
      ...i,
      id: 0,
      sets: (i.sets as Raw[]).map((s) => ({ ...s, id: 0 })),
    });
    const training: Raw = { ...doc.days[0]!.items[0]! };
    delete training.notes;
    delete training.description;
    expect(bare(first!)).toEqual(
      bare({
        ...(training as Item),
        name: 'Library Bench',
        exercise: ref(bench),
        alternatives: [ref(row)],
      }),
    );
    // Words of the library everybody has are not private.
    expect(second).toMatchObject({
      notes: 'Pull to the hip',
      description: 'Pull to the hip',
    });
    expect(got.document.days.map((d) => d.kind)).toEqual(['session', 'rest']);
    expect(await original(id)).toEqual(before);
  });

  it('never carries an exercise only one workspace has, and says which one', async () => {
    const own = {
        source: 'workspace_private',
        identity_id: mine,
        version: 1,
        workspace_id: f.wsA.id,
      },
      main = await write('Push', week(item(own, 'Our Secret Press'))),
      instead = await write(
        'Pull',
        week(item(ref(bench), 'Library Bench', { alternatives: [own] })),
      );
    for (const id of [main, instead]) {
      expect((await look(id)).trouble).toEqual({ own: ['Our Secret Press'] });
      await expect(send(id, [f.wsB.id])).rejects.toThrow(
        /unsafe_workout_template .*Our Secret Press/,
      );
      expect(await copyIn(f.wsB.id, id)).toBeUndefined();
    }
    const empty = week(item(ref(bench), 'Library Bench'));
    empty.days.push({ id: randomUUID(), kind: 'session', items: [] });
    const id = await write('Legs', empty);
    expect((await look(id)).trouble).toEqual({ stop: 'empty_day' });
    await expect(send(id, [f.wsB.id])).rejects.toThrow(
      /unsafe_workout_template .*empty_day/,
    );
  });

  it('needs a title that is nobody’s', async () => {
    const [w] =
      await db`update public.workspaces set name = 'Falcon Gym' where id = ${f.wsA.id} returning name`;
    const [staff] =
      await db`update public.staff_profiles set display_name = 'Shahinaz Trainer' where user_id = ${f.trainerA.userId} returning display_name`;
    expect([w!.name, staff!.display_name]).toEqual([
      'Falcon Gym',
      'Shahinaz Trainer',
    ]);
    const id = await write(
      'Shahinaz strength',
      week(item(ref(bench), 'Library Bench')),
    );
    // Not offered: the owner has to write one.
    expect((await look(id)).title).toBeNull();
    for (const bad of [
      '',
      '   ',
      'Shahinaz strength',
      'Best of Falcon Gym',
      'Call 01001234567',
      'plan@example.com',
      'x'.repeat(201),
    ])
      await expect(send(id, [f.wsB.id], { p_title: bad })).rejects.toThrow(
        /unsafe_workout_template_title/,
      );
    expect(
      await send(id, [f.wsB.id], { p_title: ' Beginner strength ' }),
    ).toMatchObject({ sent: 1 });
    expect((await copyIn(f.wsB.id, id)).title).toBe('Beginner strength');
    // The next time it goes under the same title.
    expect((await look(id)).title).toBe('Beginner strength');
    expect((await original(id))[0]!.title).toBe('Shahinaz strength');
  });
});

describe('a copy of its own', () => {
  it('is changed without touching the original or another copy, and a newer original reaches only new copies', async () => {
    const id = await write(
      'Upper Lower',
      week(item(ref(bench), 'Library Bench')),
    );
    await send(id, [f.wsB.id, third], { p_title: 'Upper Lower' });
    const b = await copyIn(f.wsB.id, id),
      other = await copyIn(third, id);
    expect(b.id).not.toBe(other.id);
    await change(
      f.trainerB.client,
      f.wsB.id,
      b.id,
      1,
      'Ours now',
      week(item(ref(row), 'Library Row')),
    );
    expect(await copyIn(third, id)).toEqual(other);
    expect(await original(id)).toHaveLength(1);
    await change(
      f.woA.client,
      f.wsA.id,
      id,
      1,
      'Upper Lower',
      week(item(ref(bench), 'Library Bench'), item(ref(row), 'Library Row')),
    );
    const late = await workspace('Late Gym');
    expect(
      await send(id, [f.wsB.id, late], {
        p_expected_version: 2,
        p_title: 'Upper Lower',
      }),
    ).toMatchObject({ status: 'ok', sent: 1 });
    expect((await copyIn(late, id)).document.days[0]!.items).toHaveLength(2);
    expect(await copyIn(third, id)).toEqual(other);
    expect((await copyIn(f.wsB.id, id)).title).toBe('Ours now');
    // Both sends are told, newest first, and who changed what.
    const all = await rpc<{
        templates: (Raw & { copies: Raw[]; sends: Raw[] })[];
      }>(f.po.client, 'po_shared_workout_templates', {}),
      mineNow = all.templates.find((t) => t.id === id)!;
    expect(mineNow).toMatchObject({
      name: 'Upper Lower',
      version: 2,
      sent_version: 2,
      days: 1,
    });
    expect(mineNow.sends.map((s) => [s.sent, s.first])).toEqual([
      [1, false],
      [2, false],
    ]);
    expect(
      Object.fromEntries(mineNow.copies.map((c) => [c.ws, c.changed])),
    ).toEqual({ [f.wsB.id]: true, [third]: false, [late]: false });
  });

  it('comes once, however often and by whomever it is sent', async () => {
    const id = await write(
        'Full Body',
        week(item(ref(bench), 'Library Bench')),
      ),
      key = randomUUID(),
      args = { p_operation_key: key, p_title: 'Full Body' },
      twice = await Promise.all([
        send(id, [f.wsB.id], args),
        send(id, [f.wsB.id], args),
      ]);
    expect(twice[0]).toEqual(twice[1]);
    const second = await createStaff('platform_owner', 'second-owner'),
      both = await Promise.all([
        send(id, [f.wsB.id, third], { p_title: 'Full Body' }),
        send(id, [f.wsB.id, third], { p_title: 'Full Body' }, second.client),
      ]);
    expect(both.map((r) => r.sent).sort()).toEqual([0, 1]);
    const n = async (ws: string) =>
      (
        await db`select count(*)::int as n from public.workout_workspace_templates c join app_private.workout_template_masters m on m.global_template_id = c.origin_global_template_id
          where c.workspace_id = ${ws} and m.template_id = ${id}`
      )[0]!.n;
    expect([await n(f.wsB.id), await n(third)]).toEqual([1, 1]);
    // An archived copy still counts as having it.
    await rpc(f.trainerB.client, 'retire_workout_workspace_template', {
      p_workspace_id: f.wsB.id,
      p_template_id: (await copyIn(f.wsB.id, id)).id,
      p_expected_version: 1,
      p_operation_key: randomUUID(),
    });
    expect(await send(id, [f.wsB.id], { p_title: 'Full Body' })).toMatchObject({
      status: 'nothing',
      sent: 0,
    });
    await expect(send(id, [third], args)).rejects.toThrow(
      /operation_key|23505|22023/,
    );
    await expect(send(id, [third], { p_expected_version: 2 })).rejects.toThrow(
      /stale_version/,
    );
  });
});

describe('the first distribution', () => {
  it('reaches the workspaces that never got one, only while they are the ones that were shown', async () => {
    const one = await workspace('Fresh One'),
      two = await workspace('Fresh Two'),
      shut = await workspace('Fresh Shut');
    await db`update public.workspaces set suspended_at = now() where id = ${shut}`;
    const id = await write('Legs', week(item(ref(bench), 'Library Bench'))),
      seen = await look(id),
      fresh = seen.places
        .filter((p) => p.state === 'open' && p.fresh)
        .map((p) => p.id);
    expect(fresh).toEqual(expect.arrayContaining([one, two]));
    // Served before, closed, and where it was written.
    for (const no of [f.wsB.id, third, shut, f.wsA.id])
      expect(fresh).not.toContain(no);
    const first = { p_first: true, p_title: 'Legs' };
    await expect(send(id, [one], first)).rejects.toThrow(/stale_places/);
    await expect(send(id, [...fresh, third], first)).rejects.toThrow(
      /stale_places/,
    );
    const sent = await send(id, fresh, first);
    expect(sent).toMatchObject({ status: 'ok', sent: fresh.length });
    expect(await copyIn(third, id)).toBeUndefined();
    expect(await copyIn(shut, id)).toBeUndefined();
    const [run] =
      await db`select target_mode from public.workout_template_assignment_runs order by created_at desc limit 1`;
    expect(run!.target_mode).toBe('all_workspaces');
    // Nobody is new any more, also not for another template; choosing them one by one still works.
    const next = await write('Pull', week(item(ref(row), 'Library Row'))),
      after = await look(next);
    expect(after.places.filter((p) => fresh.includes(p.id) && p.fresh)).toEqual(
      [],
    );
    expect(await send(next, [one, third], { p_title: 'Pull' })).toMatchObject({
      sent: 2,
    });
    // A workspace made later gets nothing by itself.
    const later = await workspace('Later Gym');
    expect(await copyIn(later, id)).toBeUndefined();
  });
});

describe('global templates from before', () => {
  it('leave with the same rule, and are refused when they name an exercise of one workspace', async () => {
    const old = async (doc: Doc, title: string) =>
      db.begin(async (tx) => {
        const id = randomUUID();
        await tx`set constraints all deferred`;
        await tx`insert into public.workout_global_templates(id, created_by, current_version) values (${id}, ${f.po.userId}, 1)`;
        await tx`insert into public.workout_global_template_versions(template_id, version, title, schema_version, document, created_by)
          values (${id}, 1, ${title}, 1, ${tx.json(doc as never)}, ${f.po.userId})`;
        return id;
      });
    const target = await workspace('Old Rules Gym'),
      hand = (id: string) =>
        rpc(f.po.client, 'assign_workout_templates', {
          p_template_mode: 'specific',
          p_template_ids: [id],
          p_exclude_ids: null,
          p_workspace_mode: 'specific_workspaces',
          p_workspace_ids: [target],
          p_operation_key: randomUUID(),
        }),
      doc = week(item(ref(bench), 'Library Bench', { notes: 'Ask Hany' }));
    doc.notes = 'From Falcon';
    const good = await old(doc, 'Old one');
    await hand(good);
    const [got] =
      await db`select v.document from public.workout_workspace_template_versions v join public.workout_workspace_templates c on c.workspace_id = v.workspace_id and c.id = v.template_id
        where c.workspace_id = ${target} and c.origin_global_template_id = ${good}`;
    expect(JSON.stringify(got!.document)).not.toMatch(/Hany|Falcon/);
    const [kept] =
      await db`select document from public.workout_global_template_versions where template_id = ${good}`;
    expect(kept!.document).toEqual(doc);
    const bad = await old(
      week(
        item(
          {
            source: 'workspace_private',
            identity_id: mine,
            version: 1,
            workspace_id: f.wsA.id,
          },
          'Our Secret Press',
        ),
      ),
      'Old two',
    );
    await expect(hand(bad)).rejects.toThrow(/unsafe_workout_template/);
    const phone = await old(
      week(item(ref(bench), 'Library Bench')),
      '01001234567',
    );
    await expect(hand(phone)).rejects.toThrow(/unsafe_workout_template_title/);
    await db`update public.workout_global_templates set lifecycle_state='retired', retired_at=now(), retired_by=created_by where id in (${bad}, ${phone})`;
  });
});

describe('only the platform owner', () => {
  it('sees who has what, and sends', async () => {
    const id = await write('Arms', week(item(ref(bench), 'Library Bench')));
    for (const who of [f.woA, f.trainerA, f.salesA, f.trainerB]) {
      await expect(look(id, who.client)).rejects.toThrow(/42501/);
      await expect(send(id, [f.wsB.id], {}, who.client)).rejects.toThrow(
        /42501/,
      );
      await expect(
        rpc(who.client, 'po_shared_workout_templates', {}),
      ).rejects.toThrow(/42501/);
    }
    await expect(look(id, anonClient())).rejects.toThrow();
    // Sent or not, nobody else can read the master or where it came from.
    const { data } = await f.trainerB.client
      .from('workout_global_templates')
      .select('id');
    expect(data ?? []).toEqual([]);
    for (const to of [[], [randomUUID()]])
      await expect(send(id, to)).rejects.toThrow(/invalid_selection/);
  });
});
