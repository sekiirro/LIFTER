import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ITEM_NO_ALTS,
  setupFoodReplacement,
  type FoodReplacementFixture,
} from './progress-coaching-food-replacement-fixture';

/** The coach's food queue and one request (20270331021000), with T02-F's main food change (20270331020000). */
vi.mock('server-only', () => ({}));

const { foodQueueFrom, foodRequestFrom } =
  await import('../../lib/trainer-portal/coach-food');

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

let x: FoodReplacementFixture;
let requestId: string;

const undo = new Error('undo');
const inRollback = (fn: (tx: TransactionSql) => Promise<void>) =>
  expect(
    x.db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: TransactionSql, user: string) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
  await tx.unsafe('set local role authenticated');
};
const queue = async (tx: TransactionSql, search: string | null = null) =>
  (
    await tx`select public.coach_food_queue(${x.f.wsA.id}, 'gym', ${search}) as v`
  )[0]!.v as J;
const one = async (tx: TransactionSql) =>
  (
    await tx`select public.coach_food_request(${x.f.wsA.id}, ${requestId}) as v`
  )[0]!.v as J;

beforeAll(async () => {
  x = await setupFoodReplacement();
  const published = await x.publish(x.doc());
  const created = await x.client.client.rpc('submit_food_replacement_request', {
    p_plan_version_id: published.revisionId,
    p_item_id: ITEM_NO_ALTS,
    p_request_text: 'something else please',
  });
  requestId = (created.data as { request_id: string }).request_id;
});
afterAll(async () => x?.db.end());

describe('coach food queue', () => {
  it('lists the open request with its words, not the plan', async () => {
    await inRollback(async (tx) => {
      await as(tx, x.f.trainerA.userId);
      const got = foodQueueFrom(await queue(tx)) as J;
      const row = got.rows.find((r: J) => r.ref === requestId);
      expect(row).toMatchObject({
        state: 'open',
        prepared_kind: null,
        changed_since: false,
        options_count: 0,
        request_text: 'something else please',
      });
      expect(row.food.en).not.toBe('—');
      expect(row.day).toBeNull();
      expect(Object.keys(got.clients)).toContain(row.client);
      expect(JSON.stringify(got)).not.toMatch(
        /per100|snapshot|price|salary|phone|resolved_by|prepared_by/,
      );
      const named = await queue(tx, row.food.en);
      expect(named.rows.map((r: J) => r.ref)).toContain(requestId);
      expect((await queue(tx, 'no such food here')).matched).toBe(0);

      const detail = foodRequestFrom(await one(tx)) as J;
      expect(detail).toMatchObject({ state: 'open', draft: null });
      expect(detail.now.food).toEqual(detail.asked.food);
      expect([detail.asked.day, detail.now.day]).toEqual([null, null]);
      /* The phone rides with the one opened request, and with the state of one opened thing; no list has it. */
      await tx.unsafe('reset role');
      const [c] =
        await tx`select phone_e164 from public.clients where id = ${row.client}`;
      await as(tx, x.f.trainerA.userId);
      expect(detail.phone).toBe(c!.phone_e164);
      const [state] =
        await tx`select public.coach_item_state(${x.f.wsA.id}, 'food', ${requestId}) as v`;
      expect((state!.v as J).phone).toBe(c!.phone_e164);
      const [none] =
        await tx`select public.coach_item_state(${x.f.wsA.id}, 'checkin', ${requestId}) as v`;
      expect((none!.v as J).phone).toBeNull();
    });
  });

  it('refuses the client and another gym', async () => {
    for (const user of [x.client.authUserId, x.f.trainerB.userId])
      await inRollback(async (tx) => {
        await as(tx, user);
        await expect(tx.savepoint((s) => queue(s))).rejects.toMatchObject({
          code: '42501',
        });
        await expect(tx.savepoint((s) => one(s))).rejects.toMatchObject({
          code: '42501',
        });
      });
  });

  it('shows a prepared new main food, then says when the draft moved on', async () => {
    await inRollback(async (tx) => {
      const [v] = await tx`select d.draft_version, d.plan_id,
          (select max(r.revision_number) from public.plan_revisions r where r.plan_id = d.plan_id) as published
        from public.plan_drafts d join public.food_replacement_requests q on q.plan_id = d.plan_id
        where q.id = ${requestId}`;
      await as(tx, x.f.trainerA.userId);
      const [made] =
        await tx`select public.prepare_main_food_change(${requestId}, ${x.foods.replacement}, 1,
        ${tx.json({ value: '120', unit: { kind: 'basis', value: 'g' } })}, true, true, null, false,
        ${v!.draft_version}, ${v!.published}, ${crypto.randomUUID()}) as v`;
      expect((made!.v as J).status).toBe('prepared');
      const row = (await queue(tx)).rows.find((r: J) => r.ref === requestId);
      expect(row).toMatchObject({ state: 'prepared', prepared_kind: 'main' });
      const detail = foodRequestFrom(await one(tx)) as J;
      expect(detail.draft).toMatchObject({ kind: 'main', old_kept: true });
      expect(detail.draft.options).toHaveLength(1);

      await tx.unsafe('reset role');
      /* The draft's guard rests: this is only "somebody changed it since". */
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.plan_drafts set content = jsonb_set(content, '{meals}', '[]'::jsonb)
        where plan_id = ${v!.plan_id}`;
      await tx.unsafe('set local session_replication_role = origin');
      await as(tx, x.f.trainerA.userId);
      expect((await one(tx)).draft).toBe('changed');
    });
  });

  it('names the day of the meal when the plan has more than one kind of day', async () => {
    await inRollback(async (tx) => {
      const plan = {
        structure: 'seven_day',
        dayTypes: [
          { id: 't', name: { ar: 'يوم تمرين', en: 'Training day' } },
          { id: 'r', name: { ar: 'يوم راحة', en: 'Rest day' } },
        ],
        days: [
          { dayIndex: 0, dayTypeId: 'r', meals: [{ items: [{ id: 'a' }] }] },
          { dayIndex: 1, dayTypeId: 't', meals: [{ items: [{ id: 'b' }] }] },
        ],
      };
      const day = async (p: unknown, item: string) =>
        (
          await tx`select app_private.coach_food_day(${tx.json(p as never)}, ${item}) as v`
        )[0]!.v as J | null;
      expect(await day(plan, 'b')).toEqual(plan.dayTypes[0]!.name);
      expect(await day(plan, 'a')).toEqual(plan.dayTypes[1]!.name);
      expect(await day(plan, 'gone')).toBeNull();
      expect(
        await day({ ...plan, dayTypes: plan.dayTypes.slice(0, 1) }, 'a'),
      ).toBeNull();
    });
  });
});
