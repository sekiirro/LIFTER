import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ITEM_NO_ALTS,
  ITEM_THREE_ALTS,
  setupFoodReplacement,
  type FoodReplacementFixture,
} from './progress-coaching-food-replacement-fixture';

/**
 * The coach's food queue and one request through the writes of the lab: an adjusted amount, two requests for one food, a
 * declined one and a fourth option. Needs 20270331011100, T02-F's 20270331020000 and 20270331021000. Commits, as the shared
 * food-replacement fixture does: a throwaway database only.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

let x: FoodReplacementFixture;
afterEach(async () => x?.db.end());

const rpc = async (who: 'coach' | 'client', name: string, args: J) => {
  const client = who === 'coach' ? x.f.trainerA.client : x.client.client;
  const { data, error } = await client.rpc(name, args);
  expect(error, name).toBeNull();
  return data as J;
};
const queue = () =>
  rpc('coach', 'coach_food_queue', { p_workspace_id: x.f.wsA.id });
const one = (request: string) =>
  rpc('coach', 'coach_food_request', {
    p_workspace_id: x.f.wsA.id,
    p_request: request,
  });
const submit = async (revision: string, item: string) =>
  (
    await rpc('client', 'submit_food_replacement_request', {
      p_plan_version_id: revision,
      p_item_id: item,
      p_request_text: `not this, ${item.slice(-2)}`,
    })
  ).request_id as string;
const versions = async (plan: string) => {
  const [v] = await x.db`select d.draft_version::int as draft, d.content,
      (select max(r.revision_number)::int from public.plan_revisions r where r.plan_id = d.plan_id) as published
    from public.plan_drafts d where d.plan_id = ${plan}`;
  return v!;
};
const grams = (value: string) => ({
  value,
  unit: { kind: 'basis', value: 'g' },
});
const changeMain = async (
  plan: string,
  request: string,
  outgoing: string | null,
) => {
  const v = await versions(plan);
  return rpc('coach', 'prepare_main_food_change', {
    p_request_id: request,
    p_food_id: x.foods.replacement,
    p_food_version: 1,
    p_quantity: grams('120'),
    p_keep_old: true,
    p_keep_note: true,
    p_expected_outgoing: outgoing,
    p_again: false,
    p_expected_draft_version: v.draft,
    p_expected_published_version: v.published,
    p_operation_key: randomUUID(),
  });
};

describe('the coach’s food requests through the lab’s writes', () => {
  it('says the draft moved on when the amount is changed, and publishing still closes the request', async () => {
    x = await setupFoodReplacement();
    const { planId, revisionId } = await x.publish(x.doc());
    const request = await submit(revisionId, ITEM_NO_ALTS);
    expect((await changeMain(planId, request, null)).status).toBe('prepared');
    expect((await one(request)).draft).toMatchObject({ kind: 'main' });

    const v = await versions(planId);
    const content = v.content as J;
    content.meals[0].items.find((i: J) => i.id === ITEM_NO_ALTS).quantity =
      grams('95');
    await rpc('coach', 'save_plan_draft', {
      p_plan_id: planId,
      p_expected_draft_version: v.draft,
      p_content: content,
      p_operation_key: randomUUID(),
    });
    expect((await one(request)).draft).toBe('changed');

    const now = await versions(planId);
    await rpc('coach', 'publish_nutrition_revision', {
      p_plan_id: planId,
      p_expected_draft_version: now.draft,
      p_expected_published_version: now.published,
      p_operation_key: randomUUID(),
    });
    expect((await queue()).rows.map((r: J) => r.ref)).not.toContain(request);
    expect(await one(request)).toMatchObject({ draft: null });
    const [row] =
      await x.db`select status from public.food_replacement_requests where id = ${request}`;
    expect(row!.status).toBe('approved');
  });

  it('keeps each request of one food in two meals with its own meal, options and draft', async () => {
    x = await setupFoodReplacement();
    const doc = x.doc() as J;
    const item = (id: string) => doc.meals[0].items.find((i: J) => i.id === id);
    doc.meals = [
      {
        ...doc.meals[0],
        name: { ar: 'فطار', en: 'Breakfast' },
        items: [item(ITEM_NO_ALTS)],
      },
      {
        ...doc.meals[0],
        id: 'meal-2',
        name: { ar: 'عشاء', en: 'Dinner' },
        items: [item(ITEM_THREE_ALTS)],
      },
    ];
    const { planId, revisionId } = await x.publish(doc as never);
    const first = await submit(revisionId, ITEM_NO_ALTS);
    const second = await submit(revisionId, ITEM_THREE_ALTS);
    await rpc('coach', 'approve_food_replacement_request', {
      p_request_id: first,
      p_food_id: x.foods.replacement,
      p_food_version: 1,
      p_quantity: grams('120'),
      p_replace_alternative_id: null,
      p_expected_draft_version: (await versions(planId)).draft,
      p_operation_key: randomUUID(),
    });

    const rows = (await queue()).rows as J[];
    const row = (ref: string) => rows.find((r) => r.ref === ref)!;
    expect(row(first)).toMatchObject({
      state: 'prepared',
      prepared_kind: 'alternative',
      asked: { meal: { en: 'Breakfast' }, item: { id: ITEM_NO_ALTS } },
    });
    expect(row(first).asked.item.alternatives).toHaveLength(0);
    expect(row(second)).toMatchObject({
      state: 'open',
      prepared_kind: null,
      asked: { meal: { en: 'Dinner' }, item: { id: ITEM_THREE_ALTS } },
    });
    expect(row(second).asked.item.alternatives).toHaveLength(3);
    expect((await one(first)).draft).toMatchObject({
      kind: 'alternative',
      item: { id: ITEM_NO_ALTS },
    });
    expect((await one(second)).draft).toBeNull();

    /* A fourth option: the draft says which one leaves. Then what was prepared can no longer be read. */
    const asked = await changeMain(planId, second, null);
    expect(asked.status).toBe('confirm_outgoing');
    expect((await changeMain(planId, second, asked.outgoing.id)).status).toBe(
      'prepared',
    );
    expect((await one(second)).draft).toMatchObject({
      kind: 'main',
      outgoing: { id: asked.outgoing.id },
    });
    expect((await one(first)).draft).toMatchObject({ kind: 'alternative' });
    await x.db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from public.food_request_main_changes where request_id = ${second}`;
    });
    expect((await one(second)).draft).toBe('unreadable');

    expect(
      (
        await rpc('coach', 'reject_food_replacement_request', {
          p_request_id: second,
        })
      ).status,
    ).toBe('rejected');
    expect(await one(second)).toMatchObject({ state: 'declined', draft: null });
    expect((await queue()).rows.map((r: J) => r.ref)).toEqual([first]);
  });

  it('answers the four queue functions to nobody but a coach of the gym', async () => {
    x = await setupFoodReplacement();
    const { revisionId } = await x.publish(x.doc());
    const request = await submit(revisionId, ITEM_NO_ALTS);
    const ws = x.f.wsA.id;
    const doors: [string, J][] = [
      ['coach_food_queue', { p_workspace_id: ws }],
      ['coach_food_request', { p_workspace_id: ws, p_request: request }],
      ['coach_checkin_queue', { p_workspace_id: ws }],
      [
        'coach_item_state',
        { p_workspace_id: ws, p_kind: 'food', p_ref: request },
      ],
    ];
    for (const who of [x.client.client, x.f.trainerB.client])
      for (const [name, args] of doors) {
        const { data, error } = await who.rpc(name, args);
        expect([name, error?.code, data]).toEqual([name, '42501', null]);
      }
    for (const [name, args] of doors) {
      const said = JSON.stringify(await rpc('coach', name, args));
      expect(said).not.toMatch(/price|salary|resolved_by|prepared_by/);
      /* A phone rides with one opened thing, never with a list. */
      expect([name, said.includes('"phone"')]).toEqual([
        name,
        !name.endsWith('_queue'),
      ]);
    }
  });
});
