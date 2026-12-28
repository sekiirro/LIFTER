import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

/**
 * The platform owner sends a nutrition template to other workspaces. Every workspace gets a copy of its own: what one of them
 * changes, and what the original becomes later, reaches nobody else (owner's decision, 2026-12-27).
 */
const db = sql();
type Raw = Record<string, unknown>;
type Doc = {
  title: Raw;
  meals: (Raw & { id: string; items: Raw[] })[];
} & Raw;
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>,
  food: string,
  third: string;

const rpc = async <T = Raw>(who: SupabaseClient, name: string, args: Raw) => {
  const r = await who.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as T;
};
function plan(title: string, foodId = food): Doc {
  const day = randomUUID();
  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: day,
    dayTypes: [
      {
        id: day,
        name: { ar: 'يوم', en: 'Day' },
        trainingDay: true,
        targets: null,
      },
    ],
    meals: [
      {
        id: randomUUID(),
        name: { ar: 'فطار', en: 'Breakfast' },
        items: [
          {
            id: randomUUID(),
            foodId,
            foodVersion: 1,
            quantity: { value: '100', unit: { kind: 'basis' } },
            alternatives: [],
          },
        ],
      },
    ],
    title: { ar: title, en: title },
    notes: null,
  };
}
const write = async (name: string, doc = plan(name)) =>
  (
    await rpc<{ template_id: string }>(
      f.woA.client,
      'create_nutrition_workspace_template',
      {
        p_workspace_id: f.wsA.id,
        p_display_name: name,
        p_document: doc,
        p_schema_version: 1,
        p_operation_key: randomUUID(),
      },
    )
  ).template_id;
const change = (
  who: SupabaseClient,
  ws: string,
  id: string,
  version: number,
  name: string,
) =>
  rpc(who, 'version_nutrition_workspace_template', {
    p_workspace_id: ws,
    p_template_id: id,
    p_expected_version: version,
    p_display_name: name,
    p_document: plan(name),
    p_schema_version: 1,
    p_operation_key: randomUUID(),
  });
type Sent = {
  status: string;
  sent: number;
  places: { id: string; state: string }[];
};
const send = (
  id: string,
  to: string[],
  more: Raw = {},
  who: SupabaseClient = f.po.client,
) =>
  rpc<Sent>(who, 'po_share_template', {
    p_workspace_id: f.wsA.id,
    p_template_id: id,
    p_expected_version: 1,
    p_workspaces: to,
    p_operation_key: randomUUID(),
    ...more,
  });
const copies = async (id: string) =>
  (
    await db`select c.workspace_id as ws, c.id, c.display_name as name, c.current_version as version, c.origin_global_template_version as master, v.document as doc
      from app_private.nutrition_template_masters g join public.nutrition_workspace_templates c on c.origin_global_template_id=g.global_template_id
      join public.nutrition_workspace_template_versions v on v.workspace_id=c.workspace_id and v.template_id=c.id and v.version=c.current_version
      where g.template_id=${id} order by c.created_at`
  ).map((r) => ({ ...r })) as {
    ws: string;
    id: string;
    name: string;
    version: number;
    master: number;
    doc: Doc;
  }[];
const place = async (id: string, ws: string) =>
  (
    await rpc<{ places: Raw[] }>(f.po.client, 'po_template_sharing', {
      p_workspace_id: f.wsA.id,
      p_template_id: id,
    })
  ).places.find((p) => p.id === ws);

beforeAll(async () => {
  f = await twoWorkspaceFixture();
  food = String(
    (
      await db`select f.id from public.foods f join public.food_versions v on v.food_id=f.id and v.version=1 left join public.food_catalogue_details d on d.food_id=f.id
        where f.origin_workspace_id is null and d.trust is distinct from 'hidden' limit 1`
    )[0]!.id,
  );
  third = randomUUID();
  await db`insert into public.workspaces(id,name,slug,created_by) values(${third},'Sharing third',${`share-${third.slice(0, 8)}`},${f.po.userId})`;
}, 60_000);
afterAll(() => db.end());

describe('sending a template', () => {
  it('gives each chosen workspace a copy of its own, with its goal and under its name', async () => {
    const id = await write('High protein');
    await rpc(f.woA.client, 'set_nutrition_template_details', {
      p_workspace_id: f.wsA.id,
      p_template_id: id,
      p_expected_revision: 0,
      p_name: 'High protein, renamed',
      p_goal: 'cut',
      p_tags: ['ours'],
    });
    expect(await place(id, f.wsA.id)).toMatchObject({ state: 'source' });
    expect(await place(id, f.wsB.id)).toMatchObject({ state: 'open' });
    expect(await send(id, [f.wsB.id, third])).toMatchObject({
      status: 'ok',
      sent: 2,
    });
    const got = await copies(id);
    expect(got.map((c) => c.ws).sort()).toEqual([f.wsB.id, third].sort());
    // The name people see now, not the one it had when its food was written.
    for (const c of got) {
      expect(c.doc.title.en).toBe('High protein, renamed');
      expect(c.doc.meals[0]!.items[0]!.foodId).toBe(food);
    }
    // Nothing inside is the same thing twice: every meal and food line has an id of its own.
    const [src] =
      await db`select document as doc from public.nutrition_workspace_template_versions where template_id=${id} and version=1`;
    const ids = [src!.doc as Doc, ...got.map((c) => c.doc)].map(
      (d) => d.meals[0]!.id,
    );
    expect(new Set(ids).size).toBe(3);
    const details =
      await db`select goal, tags from public.nutrition_template_details where template_id in ${db(got.map((c) => c.id))}`;
    expect(details.map((d) => ({ ...d }))).toEqual([
      { goal: 'cut', tags: [] },
      { goal: 'cut', tags: [] },
    ]);
  });

  it('never reaches a copy again: not from another workspace, and not from a later original', async () => {
    const id = await write('Original');
    await send(id, [f.wsB.id]);
    const [first] = await copies(id);
    await change(f.trainerB.client, f.wsB.id, first!.id, 1, 'Changed here');
    await change(f.woA.client, f.wsA.id, id, 1, 'Second original');
    expect(await place(id, f.wsB.id)).toMatchObject({
      state: 'has',
      changed: true,
      called: 'Changed here',
    });
    // B has one already and keeps it; only the third workspace gets the newer one.
    const again = await send(id, [f.wsB.id, third], { p_expected_version: 2 });
    expect(again).toMatchObject({ status: 'ok', sent: 1 });
    expect(again.places.find((p) => p.id === f.wsB.id)?.state).toBe('has');
    const [b, c] = await copies(id);
    expect(b).toMatchObject({
      ws: f.wsB.id,
      name: 'Changed here',
      version: 2,
      master: 1,
    });
    expect(c).toMatchObject({ ws: third, version: 1, master: 2 });
    expect(c!.doc.title.en).toBe('Second original');
    const [source] =
      await db`select display_name, current_version from public.nutrition_workspace_templates where id=${id}`;
    expect({ ...source }).toEqual({
      display_name: 'Second original',
      current_version: 2,
    });
    expect(
      await send(id, [f.wsB.id, third], { p_expected_version: 2 }),
    ).toMatchObject({ status: 'nothing', sent: 0 });
    expect(await copies(id)).toHaveLength(2);
  });

  it('answers a repeated press once, and two owners at the same moment with one copy', async () => {
    const id = await write('Twice'),
      key = randomUUID();
    const twice = await Promise.all([
      send(id, [f.wsB.id], { p_operation_key: key }),
      send(id, [f.wsB.id], { p_operation_key: key }),
    ]);
    expect(twice[0]).toEqual(twice[1]);
    await expect(send(id, [third], { p_operation_key: key })).rejects.toThrow(
      /operation_key_request_conflict/,
    );
    const other = await createStaff('platform_owner', 'second-owner');
    const both = await Promise.all([
      send(id, [third]),
      send(id, [third], {}, other.client),
    ]);
    expect(both.map((r) => r.sent).sort()).toEqual([0, 1]);
    expect(await copies(id)).toHaveLength(2);
  });

  it('saves all of it or nothing', async () => {
    const id = await write('All or nothing');
    await expect(
      db.begin(async (tx) => {
        await tx.unsafe(
          `create function pg_temp.no() returns trigger language plpgsql as $$ begin if new.workspace_id = '${third}' then raise exception 'no room'; end if; return new; end $$`,
        );
        await tx`create trigger a03_no before insert on public.nutrition_workspace_templates for each row execute function pg_temp.no()`;
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
        await tx`select public.po_share_template(${f.wsA.id},${id},1,${[f.wsB.id, third]}::uuid[],${randomUUID()})`;
      }),
    ).rejects.toThrow(/no room/);
    expect(await copies(id)).toEqual([]);
    expect(await send(id, [f.wsB.id, third])).toMatchObject({ sent: 2 });
  });

  it('leaves out closed workspaces and foods a workspace cannot use', async () => {
    const own = randomUUID();
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The same food again, as one this workspace wrote for itself.
      const copy = async (table: string, key: string, more: string) => {
        const [c] =
          await tx`select string_agg(quote_ident(attname),',') as list from pg_attribute where attrelid=${table}::regclass and attnum>0 and not attisdropped and attgenerated=''`;
        await tx.unsafe(
          `insert into ${table}(${c!.list}) select ${c!.list} from (select (jsonb_populate_record(x, '${more}'::jsonb)).* from ${table} x where x.${key}='${food}' ${key === 'id' ? '' : 'and x.version=1'}) y`,
        );
      };
      await copy(
        'public.foods',
        'id',
        JSON.stringify({ id: own, origin_workspace_id: f.wsA.id }),
      );
      await copy(
        'public.food_versions',
        'food_id',
        JSON.stringify({ food_id: own, product_identity_norm: own }),
      );
    });
    const id = await write('With our own food', plan('Own', own));
    expect(await place(id, f.wsB.id)).toMatchObject({
      state: 'foods',
      foods: 1,
    });
    expect(await send(id, [f.wsB.id])).toMatchObject({
      status: 'nothing',
      places: [{ state: 'foods' }],
    });
    const plain = await write('Closed');
    await db`update public.workspaces set suspended_at=now() where id=${third}`;
    try {
      expect(await place(plain, third)).toMatchObject({ state: 'closed' });
      expect(await send(plain, [f.wsB.id, third])).toMatchObject({ sent: 1 });
      expect((await copies(plain)).map((c) => c.ws)).toEqual([f.wsB.id]);
    } finally {
      await db`update public.workspaces set suspended_at=null where id=${third}`;
    }
  });

  it('refuses what is private, archived, older than the page, or somebody else’s to send', async () => {
    const phone = await write('Call 01012345678 first');
    await expect(send(phone, [f.wsB.id])).rejects.toThrow(
      /private_nutrition_template_fields/,
    );
    const id = await write('Refusals');
    await expect(
      send(id, [f.wsB.id], { p_expected_version: 2 }),
    ).rejects.toThrow(/stale_version/);
    await expect(send(id, [randomUUID()])).rejects.toThrow(/invalid_selection/);
    await expect(send(id, [])).rejects.toThrow(/invalid_selection/);
    for (const who of [
      f.woA.client,
      f.trainerA.client,
      f.salesA.client,
      anonClient(),
    ]) {
      await expect(send(id, [f.wsB.id], {}, who)).rejects.toThrow(/42501/);
      await expect(rpc(who, 'po_shared_templates', {})).rejects.toThrow(
        /42501/,
      );
      await expect(
        rpc(who, 'po_template_sharing', {
          p_workspace_id: f.wsA.id,
          p_template_id: id,
        }),
      ).rejects.toThrow(/42501/);
    }
    await rpc(f.woA.client, 'retire_nutrition_workspace_template', {
      p_workspace_id: f.wsA.id,
      p_template_id: id,
      p_expected_version: 1,
      p_operation_key: randomUUID(),
    });
    await expect(send(id, [f.wsB.id])).rejects.toThrow(/template_archived/);
    expect(await copies(id)).toEqual([]);
  });

  it('shows a workspace only its own copy', async () => {
    const id = await write('Isolation');
    await send(id, [f.wsB.id, third]);
    const seen = await f.trainerB.client
      .from('nutrition_workspace_templates')
      .select('workspace_id');
    expect(new Set(seen.data!.map((r) => r.workspace_id))).toEqual(
      new Set([f.wsB.id]),
    );
    expect(
      (await f.trainerB.client.from('nutrition_global_templates').select('id'))
        .data,
    ).toEqual([]);
    const list = await rpc<{ templates: (Raw & { copies: Raw[] })[] }>(
      f.po.client,
      'po_shared_templates',
      {},
    );
    expect(list.templates.find((t) => t.id === id)).toMatchObject({
      name: 'Isolation',
      days: 1,
      version: 1,
      sent_version: 1,
    });
    expect(list.templates.find((t) => t.id === id)!.copies).toHaveLength(2);
  });
});
