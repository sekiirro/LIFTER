import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  grams,
  inRolledBackTx,
  setupMainChange,
  type MainChange,
  type Tx,
} from './food-main-change-fixture';

// T02-F: up, back, up. Everything runs inside one transaction that is rolled back.

const NAME = '20270331020000_f23_main_food_change';
/** The file without its own transaction, so it runs inside the test's. */
const script = (file: string) =>
  readFileSync(path.join(process.cwd(), 'supabase', file), 'utf8').replace(
    /^(begin|commit);\r?$/gm,
    '',
  );
const UP = script(`migrations/${NAME}.sql`);
const DOWN = script(`cleanup/${NAME}_down.sql`);

let x: MainChange;
beforeAll(async () => {
  x = await setupMainChange();
});
afterAll(async () => x?.db.end());

async function hash(tx: Tx) {
  const [row] = await tx`
    select md5(string_agg(
      pg_catalog.pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '')
        || pg_catalog.pg_get_userbyid(p.proowner), '|' order by p.proname)) as h,
      count(*)::int as n
    from pg_catalog.pg_proc p
    where p.proname in ('f23_reconcile_food_requests', 'approve_food_replacement_request',
      'cancel_food_replacement_request', 'prepare_main_food_change', 'f23_main_change_met',
      'f23_main_change_audit', 'f23_guard_main_change', 'f23_skip_replaced_choice')`;
  return row as unknown as { h: string; n: number };
}

const state = async (tx: Tx, requestId: string, planId: string) => {
  const [row] = await tx`
    select to_jsonb(r) - 'prepared_kind' as request, d.content, d.draft_version
    from public.food_replacement_requests r
    join public.plan_drafts d on d.plan_id = r.plan_id
    where r.id = ${requestId} and d.plan_id = ${planId}`;
  return row as unknown as {
    request: Record<string, unknown>;
    content: unknown;
    draft_version: string;
  };
};

const unprepared = {
  prepared_at: null,
  prepared_by: null,
  prepared_draft_version: null,
  prepared_alternative_id: null,
};

describe('undo', () => {
  it('goes back to the earlier functions and returns, keeping requests and drafts', async () => {
    const open = await x.open();
    await x.prepare(open.requestId);
    const approved = await x.open();
    await x.prepare(approved.requestId);
    await x.publishDraft(approved.planId);
    const idle = await x.open();
    const old = await x.open();
    const prepared = await x.coach.rpc('approve_food_replacement_request', {
      p_request_id: old.requestId,
      p_food_id: x.foods.X,
      p_food_version: 1,
      p_quantity: grams('100'),
      p_replace_alternative_id: null,
      p_expected_draft_version: 1,
      p_operation_key: randomUUID(),
    });
    expect(prepared.data).toMatchObject({ status: 'prepared' });

    await inRolledBackTx(x, async (tx) => {
      const all = [open, approved, idle, old];
      const before = await Promise.all(
        all.map((o) => state(tx, o.requestId, o.planId)),
      );
      const up = await hash(tx);
      expect(up.n).toBe(8);

      await tx.unsafe(DOWN);
      const down = await hash(tx);
      expect(down.n).toBe(3);
      const [gone] = await tx`
        select to_regclass('public.food_request_main_changes') as t,
          (select count(*)::int from information_schema.columns
            where table_name = 'food_replacement_requests' and column_name = 'prepared_kind') as c`;
      expect(gone).toMatchObject({ t: null, c: 0 });
      const after = await Promise.all(
        all.map((o) => state(tx, o.requestId, o.planId)),
      );
      expect(after[0]!.request).toMatchObject({
        status: 'open',
        ...unprepared,
      });
      expect(after[1]!.request).toMatchObject({
        status: 'approved',
        ...unprepared,
      });
      expect(after[2]).toEqual(before[2]);
      expect(after[3]).toEqual(before[3]);
      expect(after.map((a) => a.content)).toEqual(before.map((b) => b.content));

      // Back means the same text as the migrations that made those functions.
      for (const [file, head] of [
        [
          '20261125030000_f23_food_replacement_requests',
          'create function app_private.f23_reconcile_food_requests()',
        ],
        [
          '20261125030000_f23_food_replacement_requests',
          'create function public.approve_food_replacement_request(',
        ],
        [
          '20261125030400_f23_review_fixes',
          'create or replace function public.cancel_food_replacement_request(',
        ],
      ] as const) {
        const text = script(`migrations/${file}.sql`);
        const at = text.indexOf(head);
        const end = text.indexOf('end $$;', at) + 'end $$;'.length;
        await tx.unsafe(
          text
            .slice(at, end)
            .replace('create function', 'create or replace function'),
        );
      }
      expect(await hash(tx)).toEqual(down);

      await tx.unsafe(UP);
      expect(await hash(tx)).toEqual(up);
      await tx.unsafe(DOWN);
      expect(await hash(tx)).toEqual(down);
    });
  });
});
