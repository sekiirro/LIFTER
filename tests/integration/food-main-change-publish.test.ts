import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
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
  TWIN,
  type MainChange,
  type Opened,
  type Tx,
} from './food-main-change-fixture';

// T02-F: what publishing does with a prepared main food, and what the client keeps.

let x: MainChange;
beforeAll(async () => {
  x = await setupMainChange();
});
afterAll(async () => x?.db.end());

const audits = (requestId: string) => x.db`
  select action, actor_user_id, details from public.audit_events
  where target_id = ${requestId} and action like 'progress.food_replacement_%'
    and action <> 'progress.food_replacement_opened'
    and action <> 'progress.food_replacement_prepared'`;

/* Read where they are kept: `read_client_notices` does not say which request a notice is about. */
const clientNotices = (requestId: string) => x.db`
  select id, notice_kind from app_private.client_inbox_notices
  where client_id = ${x.clientId} and source_key = ${requestId}`;

const revisionOf = async (planId: string, number: number) => {
  const [row] = await x.db`
    select id from public.plan_revisions where plan_id = ${planId} and revision_number = ${number}`;
  return row!.id as string;
};

async function publishAs(tx: Tx, planId: string) {
  const [v] = await tx`
    select d.draft_version::int as draft,
      (select max(r.revision_number)::int from public.plan_revisions r where r.plan_id = d.plan_id) as published
    from public.plan_drafts d where d.plan_id = ${planId}`;
  return asUser(tx, x.f.trainerA.userId, async (sp) => {
    const [row] = await sp`select public.publish_nutrition_revision(
      ${planId}, ${v!.draft}, ${v!.published}, ${randomUUID()}) as r`;
    const receipt = row!.r as { status: string; revision_id: string };
    expect(receipt.status).toBe('ok');
    return receipt.revision_id;
  });
}

describe('publishing', () => {
  it('closes once as approved, with one entry and one notice', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    const before = await x.client.client.rpc('client_plan_projection');
    expect(JSON.stringify(before.data)).not.toContain(x.foods.N);

    const revision = await x.publishDraft(opened.planId);
    expect(await x.request(opened.requestId)).toMatchObject({
      status: 'approved',
      resolved_by: x.f.trainerA.userId,
    });
    const entries = await audits(opened.requestId);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.action).toBe('progress.food_replacement_approved');
    expect(entries[0]!.details).toEqual({
      client_id: x.clientId,
      plan_id: opened.planId,
      revision_id: opened.revisionId,
      item_id: ITEM,
      outcome: 'approved',
      published_revision_id: revision,
      prepared: { food_id: x.foods.N, food_version: 1, quantity: '120' },
      published: { food_id: x.foods.N, food_version: 1, quantity: '120' },
    });
    expect(await clientNotices(opened.requestId)).toHaveLength(1);
    await x.publishDraft(opened.planId);
    expect(await audits(opened.requestId)).toHaveLength(1);
    expect(await clientNotices(opened.requestId)).toHaveLength(1);
  });

  it('meets the wish when the amount was adjusted in the lab', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    const edited = (await x.draft(opened.planId)).content;
    itemsOf(edited)[0]!.quantity = grams('95');
    await x.save(opened.planId, edited);
    await x.publishDraft(opened.planId);
    expect((await x.request(opened.requestId)).status).toBe('approved');
    const [entry] = await audits(opened.requestId);
    expect(entry!.details).toMatchObject({
      prepared: { quantity: '120' },
      published: { quantity: '95' },
    });
  });

  it('stays open, cleared and silent when the change was taken back', async () => {
    const source = x.doc(x.item(ITEM, [x.foods.A]));
    const opened = await x.open(source);
    await x.prepare(opened.requestId);
    await x.save(opened.planId, source);
    await x.publishDraft(opened.planId);
    expect(await x.request(opened.requestId)).toMatchObject({
      status: 'open',
      prepared_kind: null,
      prepared_at: null,
      prepared_by: null,
      prepared_draft_version: null,
    });
    expect(await x.changeRow(opened.requestId)).toBeUndefined();
    expect(await clientNotices(opened.requestId)).toHaveLength(0);
    expect(await audits(opened.requestId)).toHaveLength(0);
  });

  it('closes as stale when the item is gone', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    await x.save(opened.planId, x.doc(x.item(OTHER, [])));
    await x.publishDraft(opened.planId);
    expect((await x.request(opened.requestId)).status).toBe('stale_closed');
    const [entry] = await audits(opened.requestId);
    expect(entry!.details).toMatchObject({ published: null });
  });

  it('leaves a request open when the food was replaced by hand', async () => {
    const opened = await x.open();
    await x.save(
      opened.planId,
      x.doc(x.item(ITEM, [x.foods.A], { foodId: x.foods.N })),
    );
    await x.publishDraft(opened.planId);
    expect((await x.request(opened.requestId)).status).toBe('open');
  });

  it('closes each of two requests for the same food only by its own intention', async () => {
    const opened = await x.open(x.doc(x.item(ITEM, []), x.item(TWIN, [])));
    const twin = await x.submit(opened.revisionId, TWIN);
    await x.prepare(opened.requestId);
    const edited = (await x.draft(opened.planId)).content;
    itemsOf(edited).find((i) => i.id === TWIN)!.foodId = x.foods.N;
    await x.save(opened.planId, edited);
    await x.publishDraft(opened.planId);
    expect((await x.request(opened.requestId)).status).toBe('approved');
    expect((await x.request(twin)).status).toBe('open');
  });
});

describe("the client's earlier choice", () => {
  /** ITEM with options, OTHER with one; the client chooses on both, then the change goes out. */
  async function run(options: string[], chosen: number | null) {
    const opened = await x.open(
      x.doc(x.item(ITEM, options), x.item(OTHER, [x.foods.B])),
    );
    if (chosen !== null)
      await x.choose(opened.revisionId, ITEM, optionId(ITEM, chosen));
    await x.choose(opened.revisionId, OTHER, optionId(OTHER, 0));
    const answer = await x.prepare(opened.requestId, {
      outgoing: options.includes(x.foods.N) ? null : optionId(ITEM, 2),
    });
    expect(answer.status).toBe('prepared');
    const revision = await x.publishDraft(opened.planId);
    return { ...opened, revision };
  }

  it.each<[string, 'N' | 'C', number | null]>([
    ['a kept option', 'C', 0],
    ['a kept option beside a promoted one', 'N', 0],
    ['the promoted option', 'N', 1],
    ['the option that fell out', 'C', 2],
    ['nothing', 'C', null],
  ])('of %s', async (_, middle, chosen) => {
    const { A, B } = x.foods;
    const options = middle === 'N' ? [A, x.foods.N, B] : [A, B, x.foods.C];
    const { revision, planId } = await run(options, chosen);
    // The new main food stands; the choice on the other item is carried.
    expect(await x.choices(revision)).toEqual({ [OTHER]: optionId(OTHER, 0) });
    // Every id that was there and still is names the same food.
    const after = await x.itemIn(planId);
    for (const alt of after.alternatives) {
      const at = options.findIndex((_, n) => optionId(ITEM, n) === alt.id);
      if (at >= 0) expect(alt.foodId).toBe(options[at]);
    }
    await x.choose(revision, ITEM, optionId(ITEM, 0));
    expect((await x.choices(revision))[ITEM]).toBe(optionId(ITEM, 0));
    await x.choose(revision, ITEM, after.alternatives[0]!.id);
    expect((await x.choices(revision))[ITEM]).toBe(after.alternatives[0]!.id);
    // And the next publication carries that new choice as any other.
    const next = await x.publishDraft(planId);
    expect((await x.choices(next))[ITEM]).toBe(after.alternatives[0]!.id);
  });

  it('is carried as always on a first and on a plain publication', async () => {
    const opened = await x.open(
      x.doc(x.item(ITEM, [x.foods.A]), x.item(OTHER, [x.foods.B])),
    );
    expect(await x.choices(opened.revisionId)).toEqual({});
    await x.choose(opened.revisionId, ITEM, optionId(ITEM, 0));
    await x.choose(opened.revisionId, OTHER, optionId(OTHER, 0));
    const next = await x.publishDraft(opened.planId);
    expect(await x.choices(next)).toEqual({
      [ITEM]: optionId(ITEM, 0),
      [OTHER]: optionId(OTHER, 0),
    });
  });

  it('is left out on both items when one publication closes two requests', async () => {
    const opened = await x.open(
      x.doc(x.item(ITEM, [x.foods.A]), x.item(TWIN, [x.foods.B])),
    );
    const twin = await x.submit(opened.revisionId, TWIN);
    await x.choose(opened.revisionId, ITEM, optionId(ITEM, 0));
    await x.choose(opened.revisionId, TWIN, optionId(TWIN, 0));
    await x.prepare(opened.requestId);
    await x.prepare(twin, { food: x.foods.X, draft: 2 });
    const revision = await x.publishDraft(opened.planId);
    expect((await x.request(twin)).status).toBe('approved');
    expect(await x.choices(revision)).toEqual({});
  });

  // publish_nutrition_revision (20270219020000) counts the row the trigger leaves out. Recorded
  // here so a change to it is noticed.
  it('is still counted by the publishing function when it was the only one', async () => {
    const opened = await x.open();
    await x.choose(opened.revisionId, ITEM, optionId(ITEM, 0));
    await x.prepare(opened.requestId);
    const revision = await x.publishDraft(opened.planId);
    expect(await x.choices(revision)).toEqual({});
    const [counter] = await x.db`
      select selection_revision from public.client_nutrition_selection_revision_counters
      where plan_version_id = ${revision}`;
    expect(counter?.selection_revision).toBe(1);
    const [audit] = await x.db`
      select details->'changed_fields' as fields from public.audit_events
      where action = 'plan.nutrition_publish' and target_id = ${revision}`;
    expect(audit!.fields).toEqual(['document', 'selection']);
    // The client's first choice after it: revision 2, saved, no conflict.
    const next = await x.client.client.rpc('select_nutrition_alternative', {
      p_plan_version_id: revision,
      p_item_id: ITEM,
      p_alternative_id: optionId(ITEM, 0),
      p_operation_key: randomUUID(),
    });
    expect(next.error).toBeNull();
    expect(next.data).toMatchObject({ status: 'ok', selection_revision: 2 });
    expect(await x.choices(revision)).toEqual({ [ITEM]: optionId(ITEM, 0) });
  });
});

describe('the skip hits only the carry-over', () => {
  async function prepared(): Promise<Opened> {
    const opened = await x.open();
    await x.choose(opened.revisionId, ITEM, optionId(ITEM, 0));
    await x.prepare(opened.requestId);
    return opened;
  }

  it('saves the client choosing that item in the same transaction', async () => {
    const opened = await prepared();
    await inRolledBackTx(x, async (tx) => {
      const revision = await publishAs(tx, opened.planId);
      await asUser(tx, x.client.authUserId, async (sp) => {
        const [row] = await sp`select public.select_nutrition_alternative(
          ${revision}, ${ITEM}, ${optionId(ITEM, 0)}, ${randomUUID()}) as r`;
        expect(row!.r).toMatchObject({ status: 'ok' });
      });
      const [chosen] = await tx`
        select count(*)::int as n from public.client_nutrition_alternative_selections
        where plan_version_id = ${revision} and item_id = ${ITEM}`;
      expect(chosen!.n).toBe(1);
    });
  });

  it('does not reach a second publication in the same transaction or on the same connection', async () => {
    const first = await prepared();
    const plain = await x.publish(x.doc(x.item(ITEM, [x.foods.A])));
    await x.choose(plain.revisionId, ITEM, optionId(ITEM, 0));
    // One connection, so what is read afterwards is read where the publications ran.
    const connection = postgres(process.env.DB_URL!, { max: 1 });
    try {
      let second = '';
      await connection.begin(async (tx) => {
        await publishAs(tx, first.planId);
        second = await publishAs(tx, plain.planId);
      });
      expect(await x.choices(second)).toEqual({ [ITEM]: optionId(ITEM, 0) });
      const [left] =
        await connection`select current_setting('app.f23_main_change_items', true) as v`;
      expect(left!.v ?? '').toBe('');
    } finally {
      await connection.end();
    }
  });

  it('leaves nothing behind when the publication fails', async () => {
    const opened = await prepared();
    const before = await x.untouched(opened);
    await inRolledBackTx(x, async (tx) => {
      await publishAs(tx, opened.planId);
    });
    expect(await x.untouched(opened)).toEqual(before);
    expect(await x.versions(opened.planId)).toMatchObject({ published: 1 });
  });

  it('depends on the check running before the carry-over', async () => {
    const [facts] = await x.db`
      select t.tgdeferrable, pg_catalog.pg_get_functiondef(
        'public.publish_nutrition_revision(uuid,bigint,bigint,uuid,jsonb)'::regprocedure) as body
      from pg_catalog.pg_trigger t
      where t.tgname = 'f23_reconcile_food_requests'`;
    expect(facts!.tgdeferrable).toBe(false);
    const body = facts!.body as string;
    const content = body.indexOf(
      'insert into public.nutrition_plan_version_contents',
    );
    const carry = body.indexOf(
      'insert into public.client_nutrition_alternative_selections',
    );
    expect(content).toBeGreaterThan(0);
    expect(carry).toBeGreaterThan(content);

    // Turned round (the check run at the end instead), the old choice comes through.
    const opened = await prepared();
    await inRolledBackTx(x, async (tx) => {
      await tx`drop trigger f23_reconcile_food_requests on public.nutrition_plan_version_contents`;
      await tx.unsafe(`create constraint trigger f23_reconcile_food_requests
        after insert on public.nutrition_plan_version_contents deferrable initially deferred
        for each row execute function app_private.f23_reconcile_food_requests()`);
      const revision = await publishAs(tx, opened.planId);
      await tx`set constraints all immediate`;
      const [chosen] = await tx`
        select count(*)::int as n from public.client_nutrition_alternative_selections
        where plan_version_id = ${revision} and item_id = ${ITEM}`;
      expect(chosen!.n).toBe(1);
    });
  });
});

describe('points and responsibility windows', () => {
  const rows = async () => {
    const [row] = await x.db`
      select
        (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from public.p7_earned_points t where t.workspace_id = ${x.f.wsA.id}) as points,
        (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from public.p7_adjustment_entries t where t.workspace_id = ${x.f.wsA.id}) as adjustments,
        (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from public.productivity_units t where t.workspace_id = ${x.f.wsA.id}) as units,
        (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from app_private.responsibility_windows t where t.workspace_id = ${x.f.wsA.id}) as windows,
        (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from public.workforce_plan_delay_events t where t.workspace_id = ${x.f.wsA.id}) as delays`;
    return row;
  };

  // A request needs a delivered plan, so the change cannot be in a plan's first publication; these
  // are the rows as that first publication left them, against preparing and publishing after it.
  it('are the same rows before and after preparing and publishing the change', async () => {
    const opened = await x.open();
    const before = await rows();
    await x.prepare(opened.requestId);
    expect(await rows()).toEqual(before);
    await x.publishDraft(opened.planId);
    expect(await rows()).toEqual(before);
    expect(await revisionOf(opened.planId, 2)).toBeTruthy();
  });
});
