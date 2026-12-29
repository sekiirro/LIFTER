import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aboutFrom } from '../../lib/platform-owner/registration-approvals';
import {
  approver,
  call,
  clientContext,
  registered,
  request,
  sql,
  state,
  type Context,
  type Target,
} from './registration-approval-operations-fixture';

/* A gym owner decides on the same page as the Platform Owner. What they may read, and that money is recorded once. */
const db = sql();
let f: Context;
let one: Target;
let second: Awaited<ReturnType<typeof approver>>;

beforeAll(async () => {
  f = await clientContext();
  one = await registered(f);
  /* Two people own this gym. */
  second = await approver(f);
}, 120_000);
afterAll(() => db.end());

const about = (client = f.woA.client, ws = f.wsA.id, id = one.id) =>
  client.rpc('wo_registration_review', { p_workspace_id: ws, p_client_id: id });
/** Looked at from inside as somebody, and undone. */
async function inside<T>(
  user: string,
  set: (tx: TransactionSql) => Promise<void>,
  look: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  const undo = new Error('undo');
  let seen: T | undefined;
  await db
    .begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await set(tx);
      await tx`set local session_replication_role = origin`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      seen = await look(tx);
      throw undo;
    })
    .catch((e: unknown) => {
      if (e !== undo) throw e;
    });
  return seen as T;
}
const twinsIn = async (tx: TransactionSql, id: string) => {
  const [row] =
    await tx`select public.wo_registration_review(${f.wsA.id},${id}) as r`;
  return aboutFrom(row!.r)!.twins.map((t) => t.id);
};

describe('what a gym owner reads about a registration', () => {
  it('is what the Platform Owner reads, about their own gym', async () => {
    const mine = await about();
    expect(mine.error).toBeNull();
    const po = await f.po.client.rpc('registration_review_context', {
      p_workspace_id: f.wsA.id,
      p_client_id: one.id,
    });
    expect(mine.data).toEqual(po.data);
    expect(aboutFrom(mine.data)).not.toBeNull();
  });

  it('is refused to another gym’s owner, a trainer, Sales, a stranger, and for another gym', async () => {
    for (const who of [f.actors.woB, f.actors.trainerA, f.actors.salesA, f.po])
      expect((await about(who.client)).data).toEqual({
        status: 'not_permitted',
      });
    expect((await about(f.actors.anon.client)).error).not.toBeNull();
    /* Another gym and one that does not exist are answered alike. */
    expect((await about(f.woA.client, f.wsB.id)).data).toEqual({
      status: 'not_permitted',
    });
    expect((await about(f.woA.client, randomUUID())).data).toEqual({
      status: 'not_permitted',
    });
    /* The Platform Owner’s own read stays closed to them. */
    expect(
      (
        await f.woA.client.rpc('registration_review_context', {
          p_workspace_id: f.wsA.id,
          p_client_id: one.id,
        })
      ).data,
    ).toEqual({ status: 'not_permitted' });
    /* The shared facts ask for no rights, so nobody may call them. */
    const [open] = await db`select bool_or(
        has_function_privilege(r, 'app_private.registration_review_facts(uuid,uuid)', 'execute')) as yes
      from unnest(array['anon','authenticated','service_role']) r`;
    expect(open!.yes).toBe(false);
  });

  it('says nothing about somebody of the same name in another gym', async () => {
    const other = await registered(f);
    const name = async (tx: TransactionSql) => {
      await tx`update public.clients set name = 'Only Here Once' where id in (${one.id}, ${other.id})`;
    };
    expect(
      await inside(f.woA.userId, name, (tx) => twinsIn(tx, one.id)),
    ).toEqual([other.id]);
    expect(
      await inside(
        f.woA.userId,
        async (tx) => {
          await name(tx);
          await tx`update public.clients set workspace_id = ${f.wsB.id} where id = ${other.id}`;
        },
        async (tx) => [
          await twinsIn(tx, one.id),
          (
            await tx`select public.wo_registration_review(${f.wsA.id},${other.id}) as r`
          )[0]!.r as unknown,
        ],
      ),
    ).toEqual([[], { status: 'not_found' }]);
  });

  it('ends with the membership', async () => {
    const gone = await approver(f);
    expect((await about(gone.client)).data).toMatchObject({ status: 'ok' });
    await db`update public.workspace_memberships set revoked_at = clock_timestamp(), revoked_by = ${f.po.userId}
      where user_id = ${gone.userId} and workspace_id = ${f.wsA.id}`;
    expect((await about(gone.client)).data).toEqual({
      status: 'not_permitted',
    });
  });
});

describe('a gym owner’s decision is recorded once', () => {
  const once = { subscriptions: 1, payments: 1, facts: 1 };

  it('the answer got lost and the same request goes again, also many times at once: the same receipt', async () => {
    const t = await registered(f);
    const same = request(f, t);
    const first = await call(f.woA.client, 'approve', same);
    expect(first.status).toBe('ok');
    const again = await Promise.all(
      Array.from({ length: 6 }, () => call(f.woA.client, 'approve', same)),
    );
    for (const a of again) expect(a).toEqual(first);
    expect(await state(db, t)).toMatchObject({ ...once, decisions: 1 });
    /* After a reload with another day chosen it is another request, and it records nothing. */
    expect(
      await call(
        f.woA.client,
        'approve',
        request(f, t, 'approve', { collected_on: '1900-01-02' }),
      ),
    ).toEqual({ status: 'stale_state' });
    expect(await state(db, t)).toMatchObject({ ...once, decisions: 1 });
  });

  it('two owners, the Platform Owner and four presses at the same moment: one payment', async () => {
    const t = await registered(f);
    const answers = await Promise.all(
      [f.woA, second, f.po, f.woA, second, f.po, f.woA].map((who, i) =>
        call(
          who.client,
          'approve',
          request(f, t, 'approve', { collected_on: `1900-01-0${i + 1}` }),
        ),
      ),
    );
    expect(answers.filter((a) => a.status === 'ok')).toHaveLength(1);
    expect(answers.filter((a) => a.status === 'stale_state')).toHaveLength(6);
    expect(await state(db, t)).toMatchObject({ ...once, decisions: 1 });
  });

  it('one approves while the other rejects: one of the two happens, never both', async () => {
    const t = await registered(f);
    const [yes, no] = await Promise.all([
      call(f.woA.client, 'approve', request(f, t)),
      call(second.client, 'reject', request(f, t, 'reject')),
    ]);
    expect([yes.status, no.status].sort()).toEqual(['ok', 'stale_state']);
    const now = await state(db, t);
    expect(now).toMatchObject({
      decisions: 1,
      payments: yes.status === 'ok' ? 1 : 0,
      approval_state: yes.status === 'ok' ? 'approved' : 'rejected',
    });
  });

  it('the amount changed meanwhile: refused with nothing written, then recorded once with the new one', async () => {
    const t = await registered(f);
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.registration_links set price_minor = 1500 where id = ${t.link}`;
    });
    const stale = request(f, t);
    expect((await call(f.woA.client, 'approve', stale)).status).toBe(
      'invalid_input',
    );
    expect(await state(db, t)).toMatchObject({
      approval_state: 'pending-approval',
      subscriptions: 0,
      payments: 0,
      decisions: 0,
      receipts: 0,
    });
    /* The page reads the person again and shows the new amount before it can be sent. */
    const story = await f.woA.client.rpc('registration_approval_story', {
      p_workspace_id: f.wsA.id,
      p_client_id: t.id,
    });
    expect(JSON.stringify(story.data)).toContain('"1500"');
    const fresh = await call(
      f.woA.client,
      'approve',
      request(f, t, 'approve', { expected_amount_minor: '1500' }),
    );
    expect(fresh).toMatchObject({
      status: 'ok',
      receipt: { amount_minor: '1500' },
    });
    expect(await state(db, t)).toMatchObject(once);
  });

  it('opening a rejection writes nothing; taking it back pays once', async () => {
    const t = await registered(f);
    await call(f.woA.client, 'reject', request(f, t, 'reject'));
    const before = await state(db, t);
    await about(f.woA.client, f.wsA.id, t.id);
    await f.woA.client.rpc('registration_approval_story', {
      p_workspace_id: f.wsA.id,
      p_client_id: t.id,
    });
    expect(await state(db, t)).toEqual(before);
    const same = request(f, t, 'reconsider');
    const got = await Promise.all([
      call(f.woA.client, 'reconsider', same),
      call(f.woA.client, 'reconsider', same),
      call(second.client, 'reconsider', request(f, t, 'reconsider')),
    ]);
    expect(got.some((a) => a.status === 'ok')).toBe(true);
    expect(await state(db, t)).toMatchObject({ ...once, decisions: 2 });
  });

  it('nobody from outside decides, and nobody corrects a payment but the Platform Owner', async () => {
    const t = await registered(f);
    for (const who of [f.actors.woB, f.actors.trainerA, f.actors.salesA])
      for (const kind of ['approve', 'reject'] as const)
        expect(await call(who.client, kind, request(f, t, kind))).toEqual({
          status: 'not_permitted',
        });
    /* Their own gym named with somebody else’s client. */
    expect(
      await call(
        f.actors.woB.client,
        'approve',
        request(f, t, 'approve', { workspace_id: f.wsB.id }),
      ),
    ).toEqual({ status: 'not_permitted' });
    const paid = await call(f.woA.client, 'approve', request(f, t));
    const r = paid.receipt as Record<string, string>;
    const undo = await f.woA.client.rpc('collection_correct', {
      request: {
        workspace_id: f.wsA.id,
        client_id: t.id,
        subscription_id: r.subscription_id,
        obligation_id: r.obligation_id,
        original_event_id: r.event_id,
        request_key: randomUUID(),
        expected_installment_seq: 1,
        expected_revision: 1,
        expected_previous_event_id: r.event_id,
        correction_confirmed: true,
      },
    });
    expect((undo.data as { status: string }).status).toBe('not_permitted');
    expect(await state(db, t)).toMatchObject(once);
  });
});
