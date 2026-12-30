import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
} from '../../lib/workout-planner/document';
import { hear, linesOf } from '../../lib/workout-lab/spoken';
import type { Item } from '../../lib/workout-lab/types';
import { seedSubmittedIntake } from './f17-plan-publish-fixture';
import { clientContext, graph, sql } from './registration-approval-fixture';
import type { Context } from './registration-approval-fixture';

/* What a workout plan may carry to another client, and what may be published. Asked of the database, as a direct call would. */
let c: Context,
  db: ReturnType<typeof sql>,
  seeded: Awaited<ReturnType<typeof graph>>;
let other: string, press: string, fly: string, own: string;
const PERSON = 'Karim Mansour Private';
const secret = 'SECRET-knee surgery in 2019';
const coach = () => c.trainerA.client;

type Doc = Record<string, unknown>;
const set = (type: 'warmup' | 'working' = 'working') => ({
  id: randomUUID(),
  type,
  load: { mode: 'added_weight', value: '40', unit: 'kg' },
});
const item = (exercise: string, name: string, more: Doc = {}) => ({
  id: randomUUID(),
  exercise: { source: 'global', identity_id: exercise, version: 1 },
  name,
  alternatives: [],
  sets: [set('warmup'), set(), set()],
  ...more,
});
const day = (items: Doc[], more: Doc = {}) => ({
  id: randomUUID(),
  kind: 'session',
  items,
  ...more,
});
const rest = () => ({ id: randomUUID(), kind: 'rest', items: [] });
const plan = (days: Doc[], more: Doc = {}) => ({
  schema_version: 1,
  days,
  ...more,
});

async function exercise(name: string, notes: string) {
  const { data, error } = await c.po.client.rpc('exercise_library_create', {
    p_workspace_id: null,
    p_operation_key: randomUUID(),
    p_movement: null,
    p_request: {
      name_en: name,
      name_ar: 'تمرين',
      primary_muscle_code: 'chest',
      secondary_muscle_codes: [],
      equipment_codes: ['cable'],
      movement: 'chest_press',
      traits: [],
      aliases: [],
      region: null,
      per_side: false,
      kind: 'strength',
      notes,
    },
  });
  if (error) throw new Error(error.message);
  return data.records[0].id as string;
}
const draft = async (client: string, content: Doc) => {
  const { data, error } = await coach().rpc('create_plan_draft', {
    p_workspace_id: c.wsA.id,
    p_client_id: client,
    p_plan_kind: 'workout',
    p_content: content,
    p_operation_key: randomUUID(),
  });
  if (error) throw new Error(error.message);
  return data as string;
};
const publish = async (id: string, version = 1, published = 0) => {
  const { data, error } = await coach().rpc('ready_and_publish_plan', {
    p_plan_id: id,
    p_expected_draft_version: version,
    p_expected_published_version: published,
    p_operation_key: randomUUID(),
  });
  if (error) throw new Error(error.message);
  return data as { status: string; reason?: string };
};
const contentOf = async (id: string) =>
  (
    await db<
      { content: WorkoutDocumentV1 }[]
    >`select content from public.plan_drafts where plan_id = ${id}`
  )[0]!.content;
const copy = async (
  source: string,
  to: string,
  mode = 'existing_plan',
  who = coach(),
) =>
  who.rpc('copy_plan_to_draft', {
    p_workspace_id: c.wsA.id,
    p_target_client_id: to,
    p_create_mode: mode,
    p_source_id: source,
    p_operation_key: randomUUID(),
  });

beforeAll(async () => {
  c = await clientContext();
  db = sql();
  seeded = await db.begin((tx) => graph(tx, c));
  await db`insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id, activation_source)
    values(${c.wsA.id}, ${seeded.subscription}, clock_timestamp(), ${randomUUID()}, 'po_override')`;
  await db.begin((tx) =>
    seedSubmittedIntake(tx, c.wsA.id, seeded.client, {
      authoritative: true,
      subscriptionId: seeded.subscription,
      deadlineAt: new Date(Date.now() + 3 * 864e5),
    }),
  );
  other = randomUUID();
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into public.clients select r.* from public.clients x,
      jsonb_populate_record(x, jsonb_build_object('id', ${other}::text, 'auth_user_id', gen_random_uuid(), 'registration_link_id', gen_random_uuid(),
        'email_normalized', ${`${other}@example.test`}::text, 'phone_e164', '+20109' || floor(random() * 8999999 + 1000000)::text, 'client_code', reverse(x.client_code), 'name', 'Second client')) r
      where x.id = ${seeded.client}`;
  });
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set name = ${PERSON} where id = ${seeded.client}`;
  });
  const tag = randomUUID().slice(0, 6);
  press = await exercise(`Press ${tag}`, 'Keep the elbows under the wrists');
  fly = await exercise(`Fly ${tag}`, 'Slow on the way down');
  own = tag;
});
afterAll(async () => db?.end());

describe('a workout plan on its way to another client', () => {
  it('takes the training and the library’s own words, and nothing written to the first person', async () => {
    const lines = `Superset with Fly ${own}\nEach side on its own\nTempo 3-1-1-0\nLast set: drop set x2\nReps by set: 12, 8-10\nRest 100 seconds`;
    const source = await draft(
      seeded.client,
      plan(
        [
          day(
            [
              item(press, `Press ${own}`, {
                reps: { min: 8, max: 12 },
                rir: 2,
                notes: `${secret}\n${lines}`,
                description: 'Written for him only',
              }),
              item(fly, `Fly ${own}`, {
                reps: { value: 12 },
                restSec: 90,
                notes: 'Slow on the way down',
              }),
            ],
            { title: 'Push', notes: secret },
          ),
          day(
            [
              item(press, `Press ${own}`, {
                notes: `Superset with his physio, ${secret}`,
              }),
            ],
            { title: 'Day for Karim' },
          ),
          rest(),
        ],
        { notes: secret },
      ),
    );
    expect(await publish(source)).toMatchObject({ status: 'ok' });
    const before = await contentOf(source);
    const { data, error } = await copy(source, other);
    expect(error).toBeNull();
    const got = await contentOf(data);
    expect(JSON.stringify(got)).not.toMatch(
      /SECRET|physio|him only|Karim|Mansour/,
    );
    expect(() => parseWorkoutDocumentV1(got)).not.toThrow();
    const [push, second, off] = got.days;
    expect(got).not.toHaveProperty('notes');
    expect(push).toMatchObject({ title: 'Push', kind: 'session' });
    expect(push!.items[0]).toEqual({
      ...Object.fromEntries(
        Object.entries(before.days[0]!.items[0]!).filter(
          ([k]) => k !== 'description',
        ),
      ),
      notes: lines,
    });
    // General instructions of the exercise are not a message to anybody.
    expect(push!.items[1]).toEqual(before.days[0]!.items[1]);
    expect(second).not.toHaveProperty('title');
    expect(second!.items[0]).not.toHaveProperty('notes');
    expect(off).toEqual(before.days[2]);
    expect(await contentOf(source)).toEqual(before);

    // The same client keeps everything: it is their own next plan.
    const again = await copy(source, seeded.client);
    expect(await contentOf(again.data)).toEqual(before);
    // Nobody outside, and nobody without coaching work, can ask for it.
    for (const who of [c.trainerB.client, c.salesA.client])
      expect(
        (await copy(source, other, 'existing_plan', who)).error?.code,
      ).toBe('42501');
  });

  it('keeps a template word for word, because a template was written for everybody', async () => {
    const document = plan([
      day([item(press, `Press ${own}`, { notes: 'Template wording' })], {
        title: 'A',
        notes: 'For everyone',
      }),
    ]);
    const { data, error } = await coach().rpc(
      'create_workout_workspace_template',
      {
        p_workspace_id: c.wsA.id,
        p_title: 'T',
        p_document: document,
        p_operation_key: randomUUID(),
      },
    );
    expect(error).toBeNull();
    const made = await copy(data.template_id, other, 'template');
    expect(made.error).toBeNull();
    expect(await contentOf(made.data)).toEqual(document);
  });

  it('leaves behind whatever a coach made up, wherever it was written', async () => {
    const titles = [
      'Karim, after knee surgery',
      'Post ACL tear rehab - 0100 123 4567',
      'Ahmed push',
      'KarimPush',
      'كريم - صدر',
      'يوم الركبة بعد العملية',
      'karim@example.test',
      'Push',
      'Upper A',
      'Push + Pull 2',
      'علوي 1',
      'يوم الأرجل',
      'صدر وتراي',
      'Chest & Back (heavy)',
      'Day 3',
    ];
    const document = plan(
      titles.map((title) =>
        day(
          [
            {
              ...item(press, `${secret} press`, {
                description: secret,
                reps: secret,
                comment: secret,
              }),
              exercise: {
                source: 'global',
                identity_id: press,
                version: 1,
                comment: secret,
              },
              alternatives: [
                secret,
                {
                  source: 'global',
                  identity_id: fly,
                  version: 1,
                  note: secret,
                },
              ],
              sets: [
                {
                  ...set(),
                  note: secret,
                  load: { mode: 'bodyweight', why: secret },
                },
              ],
            },
            item(fly, `Fly ${own}`, { notes: `Superset with ${secret} press` }),
          ],
          { title, name: secret },
        ),
      ),
    );
    const [row] = await db<
      { v: WorkoutDocumentV1 }[]
    >`select app_private.workout_for_other_client(${db.json(document as never)}, '{karim}', ${c.wsA.id}) as v`;
    /* Without the ids: one in a hundred runs, a random id holds "0100", the start of the phone number. */
    expect(
      JSON.stringify(row!.v).replace(
        /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
        '',
      ),
    ).not.toMatch(/SECRET|knee|Karim|كريم|0100|Ahmed|العملية|@/);
    expect(row!.v.days.map((d) => d.title ?? null)).toEqual(
      titles.map((x, n) => (n < 7 ? null : x)),
    );
    const first = row!.v.days[0]!.items[0]! as unknown as Record<
      string,
      unknown
    >;
    expect(first.name).toBe(`Press ${own}`);
    expect(first.alternatives).toEqual([
      { source: 'global', identity_id: fly, version: 1 },
    ]);
    expect(first.sets).toMatchObject([{ load: { mode: 'bodyweight' } }]);
  });

  it('answers the Exercise Lab with the same text, and only for the person’s own workspace', async () => {
    const source = await draft(
      seeded.client,
      plan(
        [
          day(
            [
              item(press, `Press ${own}`, {
                notes: `${secret}\nTempo 3-1-1-0`,
              }),
            ],
            { title: 'Karim' },
          ),
        ],
        { notes: secret },
      ),
    );
    expect(await publish(source)).toMatchObject({ status: 'ok' });
    const [r] = await db<
      { id: string }[]
    >`select id from public.plan_revisions where plan_id = ${source}`;
    const ask = (who = coach(), ws = c.wsA.id) =>
      who.rpc('workout_plans_to_borrow', {
        p_workspace_id: ws,
        p_revision_ids: [r!.id],
      });
    const { data, error } = await ask();
    expect(error).toBeNull();
    const copied = await copy(source, other);
    expect(data[r!.id]).toEqual(await contentOf(copied.data));
    expect(data[r!.id].days[0].items[0].notes).toBe('Tempo 3-1-1-0');
    for (const who of [c.trainerB.client, c.salesA.client])
      expect((await ask(who)).error?.code).toBe('42501');
    expect((await ask(c.trainerB.client, c.wsB.id)).data).toEqual({});
  });

  it('copies an old plan with fields missing', async () => {
    const [row] = await db<
      { v: unknown }[]
    >`select app_private.workout_for_other_client(${db.json({
      schema_version: 1,
      notes: secret,
      days: [
        { id: 'd', kind: 'session' },
        {
          id: 'e',
          kind: 'session',
          items: [{ id: 'i', name: 'X', notes: secret, sets: null }],
        },
      ],
    } as never)}, '{}', ${c.wsA.id}) as v`;
    expect(row!.v).toEqual({
      schema_version: 1,
      days: [
        { id: 'd', kind: 'session', items: [] },
        {
          id: 'e',
          kind: 'session',
          items: [{ id: 'i', name: 'X', sets: null }],
        },
      ],
    });
  });

  it('reads the Exercise Lab’s lines exactly as the lab does', async () => {
    const names = [`Press ${own}`, `Fly ${own}`];
    const lab = (more: object) =>
      ({
        id: 'i',
        ex: press,
        reps: null,
        seconds: null,
        rir: null,
        rest: null,
        note: '',
        alts: [],
        sets: [
          { id: 'a', kind: 'warmup' },
          { id: 'b', kind: 'working' },
          { id: 'c', kind: 'working' },
        ],
        ...more,
      }) as unknown as Item;
    const sets = (w: object | null, a: object | null, b: object | null) =>
      [
        ['warmup', w],
        ['working', a],
        ['working', b],
      ].map(([kind, reps], n) => ({
        id: String(n),
        kind,
        ...(reps ? { reps } : {}),
      }));
    const r = (min: number, max = min) => ({ min, max });
    const items: [Item, string[], boolean, number | null][] = [
      [lab({ tempo: [3, 1, 1, 0] }), [], false, null],
      [lab({ technique: { kind: 'drop', times: 2 } }), [names[1]!], true, 100],
      [
        lab({
          technique: { kind: 'rest_pause', times: 10 },
          seconds: r(30, 60),
        }),
        names,
        false,
        5,
      ],
      [lab({ perSide: false, rir: [2, 1] }), [], false, null],
      [lab({ sets: sets(r(12), r(8, 10), null), reps: r(5) }), [], true, null],
      [lab({ sets: sets(null, r(100), r(1)) }), [names[1]!], false, 595],
    ];
    const prose = [
      '',
      secret,
      'Rest well\n',
      'Tempo 3-1-1',
      'Tempo 3-1-1-0 please',
      'RIR 2',
      'Superset with love',
      '30 seconds',
      'Reps by set: 1, 2, 3',
      'ارتاح كويس\nتمبو',
      '\n\n',
    ];
    const has = [{}, { reps: { value: 5 } }, { rir: 1 }, { restSec: 60 }];
    const cases = items.flatMap(([i, mates, sides, rest_]) =>
      [true, false].flatMap((ar) =>
        prose.flatMap((p) =>
          has.flatMap((h) => {
            const l = linesOf(i, { mates, sides, rest: rest_ }, ar);
            return [
              [p, ...l],
              [...l, p],
              [p, ...l, l.at(-1)!],
              [p, ...l.map((x) => ` ${x} `)],
            ].map((x) =>
              item(press, names[0]!, {
                notes: x.filter(Boolean).join('\n'),
                ...h,
              }),
            );
          }),
        ),
      ),
    );
    expect(cases.length).toBeGreaterThan(2000);
    const document = plan([
      day([item(fly, names[1]!), ...cases]),
    ]) as unknown as WorkoutDocumentV1;
    const [row] = await db<
      { v: WorkoutDocumentV1 }[]
    >`select app_private.workout_for_other_client(${db.json(document as never)}, '{}', ${c.wsA.id}) as v`;
    const got = row!.v.days[0]!.items;
    const off = document.days[0]!.items.flatMap((x, n) => {
      const all = String(x.notes ?? '');
      const own = hear(all, {
        reps: x.reps !== undefined,
        rir: x.rir !== undefined,
        rest: x.restSec !== undefined,
        warm: 1,
        work: 2,
      }).note;
      const want = all.slice(own.length).replace(/^\n/, '');
      // One rule is stricter here: a superset must name exercises of the day.
      return (got[n]!.notes ?? '') === want || /Superset with love/.test(want)
        ? []
        : [[all, want, got[n]!.notes]];
    });
    expect(off.slice(0, 3)).toEqual([]);
    expect(JSON.stringify(got)).not.toMatch(/SECRET|with love/);
  });
});

describe('what may be published', () => {
  const full = () => day([item(press, `Press ${own}`)]);
  it.each([
    [
      'a training day without exercises',
      () => plan([full(), day([])]),
      'empty_day',
    ],
    [
      'a day whose list is missing',
      () => plan([full(), { id: randomUUID(), kind: 'session' }]),
      'empty_day',
    ],
    [
      'a day of another kind',
      () => plan([full(), { id: randomUUID(), kind: 'Session', items: [] }]),
      'empty_day',
    ],
    [
      'an exercise that is none',
      () => plan([day([{}]), day([null as never])]),
      'empty_day',
    ],
    ['no days', () => plan([]), 'no_days'],
    ['only rest', () => plan([rest()]), 'no_days'],
  ])('refuses %s, and writes nothing', async (_, make, reason) => {
    const id = await draft(seeded.client, make());
    expect(await publish(id)).toEqual({ status: 'invalid_document', reason });
    const [n] =
      await db`select (select count(*)::int from public.plan_revisions where plan_id = ${id}) as r,
      (select count(*)::int from public.plan_deliveries where plan_id = ${id}) as d,
      (select count(*)::int from app_private.plan_delivery_operations where plan_id = ${id}) as o`;
    expect(n).toEqual({ r: 0, d: 0, o: 0 });
  });

  it('refuses a plan its own rules do not allow, without guessing why', async () => {
    const id = await draft(
      seeded.client,
      plan([full(), { ...rest(), items: full().items }]),
    );
    expect(await publish(id)).toEqual({ status: 'invalid_document' });
  });

  it('publishes training and rest days, keeps the draft editable, and publishes once the empty day is filled', async () => {
    const content = plan([full(), day([]), rest()]);
    const id = await draft(seeded.client, content);
    expect((await publish(id)).status).toBe('invalid_document');
    const fixed = {
      ...content,
      days: [
        content.days[0],
        { ...content.days[1], ...full() },
        content.days[2],
      ],
    };
    const { data, error } = await coach().rpc('save_plan_draft', {
      p_plan_id: id,
      p_expected_draft_version: 1,
      p_content: fixed,
      p_operation_key: randomUUID(),
    });
    expect(error).toBeNull();
    expect(await publish(id, Number(data))).toMatchObject({ status: 'ok' });
    // Emptied afterwards: the published version stays as it was, the draft waits.
    const next = await coach().rpc('save_plan_draft', {
      p_plan_id: id,
      p_expected_draft_version: Number(data),
      p_content: content,
      p_operation_key: randomUUID(),
    });
    expect(next.error).toBeNull();
    expect(await publish(id, Number(next.data), 1)).toEqual({
      status: 'invalid_document',
      reason: 'empty_day',
    });
    const kept =
      await db`select content from public.plan_revisions where plan_id = ${id}`;
    expect(kept.map((r) => r.content)).toEqual([fixed]);
  });

  it('leaves drafts and templates with an empty day alone, and gives nobody a way around', async () => {
    const document = plan([day([])]);
    const { data, error } = await coach().rpc(
      'create_workout_workspace_template',
      {
        p_workspace_id: c.wsA.id,
        p_title: 'Half done',
        p_document: document,
        p_operation_key: randomUUID(),
      },
    );
    expect(error).toBeNull();
    const made = await copy(data.template_id, seeded.client, 'template');
    expect(made.error).toBeNull();
    expect((await publish(made.data)).reason).toBe('empty_day');
    const direct = await coach().from('plan_revisions').insert({
      workspace_id: c.wsA.id,
      plan_id: made.data,
      revision_number: 1,
      source_draft_version: 1,
      plan_kind: 'workout',
      content: document,
      authored_by: c.trainerA.userId,
    });
    expect(direct.error?.code).toBe('42501');
    for (const fn of [
      'workout_publish_stop(jsonb)',
      'workout_for_other_client(jsonb,text[],uuid)',
      'workout_words_of_library(text,jsonb,uuid)',
      'workout_spoken_lines(text,jsonb,text[])',
      'ready_and_publish_plan_impl(uuid,bigint,bigint,uuid)',
    ])
      expect(
        (
          await db`select has_function_privilege('authenticated', ${`app_private.${fn}`}, 'execute') as may`
        )[0]!.may,
        fn,
      ).toBe(false);
  });
});
