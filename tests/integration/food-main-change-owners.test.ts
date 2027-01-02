import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asUser,
  grams,
  inRolledBackTx,
  ITEM,
  itemsOf,
  optionId,
  OTHER,
  setupMainChange,
  type MainChange,
  type Opened,
  type Tx,
} from './food-main-change-fixture';

// T02-F: owners edit and publish as they always did. The same work with and without the migration leaves the same rows.

const NAME = '20270331020000_f23_main_food_change';
const DOWN = readFileSync(
  path.join(process.cwd(), 'supabase/cleanup', `${NAME}_down.sql`),
  'utf8',
).replace(/^(begin|commit);\r?$/gm, '');

let x: MainChange;
let platformOwner: string;
beforeAll(async () => {
  x = await setupMainChange();
  const [row] = await x.db`
    select user_id from public.staff_profiles where role = 'platform_owner' order by created_at limit 1`;
  platformOwner = row!.user_id as string;
});
afterAll(async () => x?.db.end());

/** Times and freshly made ids are the only things two runs may differ in. */
const plain = (value: unknown) => {
  const seen = new Map<string, string>();
  return JSON.stringify(value)
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      (id) => {
        if (!seen.has(id)) seen.set(id, `id${seen.size}`);
        return seen.get(id)!;
      },
    )
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+\+00:00/g, 'time');
};
const rows = async (tx: Tx, plan: Opened) => {
  const [row] = await tx`
    select
      (select to_jsonb(d) from public.plan_drafts d where d.plan_id = ${plan.planId}) as draft,
      (select jsonb_agg(to_jsonb(r) order by r.revision_number) from public.plan_revisions r
        where r.plan_id = ${plan.planId}) as revisions,
      (select jsonb_agg(to_jsonb(s) order by v.revision_number) from public.nutrition_plan_version_contents s
        join public.plan_revisions v on v.id = s.revision_id where v.plan_id = ${plan.planId}) as snapshots,
      (select jsonb_agg(to_jsonb(c) order by v.revision_number, c.item_id)
        from public.client_nutrition_alternative_selections c
        join public.plan_revisions v on v.id = c.plan_version_id
        where v.plan_id = ${plan.planId}) as choices,
      (select jsonb_agg(to_jsonb(q) - 'prepared_kind' order by q.created_at) from public.food_replacement_requests q
        where q.plan_id = ${plan.planId}) as requests,
      (select jsonb_agg(jsonb_build_object('action', a.action, 'details', a.details) order by a.action, a.details::text)
        from public.audit_events a
        where a.target_id::text in (${plan.planId}, ${plan.requestId})) as history`;
  return row!;
};

const edit = (tx: Tx, plan: Opened, who: string) =>
  asUser(tx, who, async (sp) => {
    const [v] = await sp`
      select d.content, d.draft_version::int as draft,
        (select max(r.revision_number)::int from public.plan_revisions r where r.plan_id = d.plan_id) as published
      from public.plan_drafts d where d.plan_id = ${plan.planId}`;
    const content = v!.content as Parameters<typeof itemsOf>[0];
    /* By hand, the food somebody asked about too. */
    itemsOf(content)[0]!.quantity = grams('175');
    itemsOf(content)[1]!.foodId = x.foods.N;
    const [saved] =
      await sp`select public.save_plan_draft(${plan.planId}, ${v!.draft},
      ${sp.json(content as never)}, ${randomUUID()}) as version`;
    const [done] =
      await sp`select public.publish_nutrition_revision(${plan.planId},
      ${Number(saved!.version)}, ${v!.published}, ${randomUUID()}) as r`;
    expect((done!.r as { status: string }).status).toBe('ok');
  });

const plan = async () => {
  const opened = await x.open(
    x.doc(x.item(ITEM, [x.foods.A, x.foods.B]), x.item(OTHER, [x.foods.A])),
  );
  await x.choose(opened.revisionId, ITEM, optionId(ITEM, 1));
  await x.choose(opened.revisionId, OTHER, optionId(OTHER, 0));
  return opened;
};
const cases = {
  'no request': async () => {
    const opened = await plan();
    const gone = await x.client.client.rpc('cancel_food_replacement_request', {
      p_request_id: opened.requestId,
    });
    expect(gone.data).toMatchObject({ status: 'cancelled' });
    return opened;
  },
  'an open request nobody prepared': plan,
  'a request prepared the old way': async () => {
    const opened = await plan();
    const done = await x.coach.rpc('approve_food_replacement_request', {
      p_request_id: opened.requestId,
      p_food_id: x.foods.X,
      p_food_version: 1,
      p_quantity: grams('100'),
      p_replace_alternative_id: null,
      p_expected_draft_version: 1,
      p_operation_key: randomUUID(),
    });
    expect(done.data).toMatchObject({ status: 'prepared' });
    return opened;
  },
};

describe('an owner’s own publication is the same with and without the migration', () => {
  for (const [name, make] of Object.entries(cases))
    it(name, async () => {
      const opened = await make();
      for (const who of [x.f.woA.userId, platformOwner]) {
        const now: string[] = [];
        for (const without of [false, true])
          await inRolledBackTx(x, async (tx) => {
            if (without) await tx.unsafe(DOWN);
            await edit(tx, opened, who);
            now.push(plain(await rows(tx, opened)));
          });
        expect(now[0]).toContain('"revision_number":2');
        expect(now[0]).toBe(now[1]);
      }
    });
});
