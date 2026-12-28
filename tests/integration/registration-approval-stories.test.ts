import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aboutFrom,
  pageFrom,
  storyFrom,
} from '../../lib/platform-owner/registration-approvals';
import {
  call,
  clientContext,
  registered,
  request,
  sql,
  state,
  type Context,
  type Target,
} from './registration-approval-operations-fixture';

type Loose = Record<string, unknown>;
type Page = {
  status: string;
  tab: string;
  page: number;
  items: { client_id: string }[];
  stories: Loose[];
};
const SPLIT = [
  { seq: 1, amount_minor: '500', due_offset_days: 0 },
  { seq: 2, amount_minor: '700', due_offset_days: 30 },
];
const cairo = (at = new Date()) =>
  at.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/** Something that must not stay: looked at from inside, as the Platform Owner, and undone. */
async function inside<T>(
  user: string,
  set: (tx: TransactionSql) => Promise<void>,
  look: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  const db = sql();
  const undo = new Error('undo');
  let seen: T | undefined;
  try {
    await db.begin(async (tx) => {
      await set(tx);
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      seen = await look(tx);
      throw undo;
    });
  } catch (e) {
    if (e !== undo) throw e;
  } finally {
    await db.end();
  }
  return seen as T;
}

describe('a page of registrations with their stories', () => {
  let f: Context;
  let single: Target;
  let split: Target;
  const page = async (extra: Loose = {}, client = f.po.client, ws = f.wsA.id) =>
    (await client.rpc('registration_approval_page', {
      p_workspace_id: ws,
      p_status: 'pending-approval',
      ...extra,
    })) as { data: Page; error: unknown };
  const story = async (id: string, client = f.po.client) => {
    const r = await client.rpc('registration_approval_story', {
      p_workspace_id: f.wsA.id,
      p_client_id: id,
    });
    expect(r.error).toBeNull();
    return r.data as { status: string; item: Loose };
  };
  const storyIn = async (tx: TransactionSql, id: string) => {
    const [row] =
      await tx`select public.registration_approval_story(${f.wsA.id},${id}) as r`;
    return (row!.r as { item: Loose }).item;
  };

  beforeAll(async () => {
    f = await clientContext();
    single = await registered(f);
    split = await registered(f, SPLIT);
  }, 120_000);

  it('gives everyone on the page their story, in the same order, and the page understands it', async () => {
    const { data } = await page();
    expect(data).toMatchObject({ status: 'ok', tab: 'pending-approval' });
    expect(data.stories.map((s) => s.client_id)).toEqual(
      data.items.map((i) => i.client_id),
    );
    const read = pageFrom(data, 1);
    expect(read?.stories).toHaveLength(2);
    expect(read?.stories.find((s) => s.id === split.id)).toMatchObject({
      tab: 'pending',
      total: '1200',
      decided: null,
      started: null,
      leaving: false,
      parts: [
        { seq: 1, minor: '500', offset: 0 },
        { seq: 2, minor: '700', offset: 30 },
      ],
    });
  });

  it('offers only what is in the list, and names first the currency that has waited longest', async () => {
    const seen = await inside(
      f.po.userId,
      async (tx) => {
        await tx`set constraints all deferred`;
        await tx`alter table public.registration_links disable trigger user`;
        await tx`update public.registration_links set currency='ZAR' where id=${single.link}`;
      },
      async (tx) => {
        const [row] =
          await tx`select public.registration_approval_page(${f.wsA.id},'pending-approval') as r, public.registration_approval_page(${f.wsA.id},'rejected') as none`;
        return row as unknown as { r: Loose; none: Loose };
      },
    );
    expect(seen.r.pending_first_payments).toEqual([
      { currency: 'ZAR', amount_minor: '1200' },
      { currency: 'USD', amount_minor: '500' },
    ]);
    expect(seen.r.currencies).toEqual(['USD', 'ZAR']);
    expect(seen.none).toMatchObject({ packages: [], currencies: [] });
  });

  it('says when it was approved, and that the plans are still to come', async () => {
    const done = await call(
      f.po.client,
      'approve',
      request(f, split, 'approve', { collected_on: '2026-01-15' }),
    );
    expect(done.status).toBe('ok');
    const s = storyFrom(await story(split.id))!;
    expect(s).toMatchObject({
      tab: 'approved',
      receipt: '2026-01-15',
      decided: cairo(),
      started: null,
      dues: [
        { seq: 1, due: null, paid: true, collected: '2026-01-15' },
        { seq: 2, due: null, paid: false, collected: null },
      ],
    });
  });

  it('knows the start of a single payment, and who started it', async () => {
    const one = await registered(f);
    expect((await call(f.po.client, 'approve', request(f, one))).status).toBe(
      'ok',
    );
    const start = (source: string) => async (tx: TransactionSql) => {
      await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
        select workspace_id,id,'2026-03-04T22:30:00Z',${randomUUID()},${source} from public.subscriptions where client_id=${one.id}`;
    };
    const look = (tx: TransactionSql) => storyIn(tx, one.id);
    // 22:30 UTC is already the next day in Cairo.
    expect(await inside(f.po.userId, start('po_override'), look)).toMatchObject(
      { started_on: '2026-03-05', started_by: 'owner' },
    );
    expect(
      storyFrom({
        status: 'ok',
        item: {
          ...(await story(one.id)).item,
          started_on: '2026-03-05',
          started_by: 'plans',
        },
      })?.started,
    ).toEqual({ on: '2026-03-05', by: 'plans' });
  });

  it('counts later payments from the day it started, as the payments page does', async () => {
    const [mine, theirs] = await inside(
      f.po.userId,
      async (tx) => {
        await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
          select workspace_id,id,'2026-03-04T12:00:00Z',${randomUUID()},'po_override' from public.subscriptions where client_id=${split.id}`;
      },
      async (tx) => {
        const [row] =
          await tx`select public.registration_approval_payment_context(${f.wsA.id},${split.id}) as r`;
        return [
          (await storyIn(tx, split.id)).dues as Loose[],
          (row!.r as { obligations: Loose[] }).obligations,
        ];
      },
    );
    expect(mine[1]).toMatchObject({
      seq: 2,
      due_on: '2026-04-03',
      paid: false,
    });
    expect(mine.map((d) => [d.seq, d.due_on, d.paid])).toEqual(
      theirs.map((d) => [d.seq, d.due_on, d.paid]),
    );
  });

  it('keeps the decision that counts when a rejection is taken back', async () => {
    const t = await registered(f);
    expect(
      (await call(f.po.client, 'reject', request(f, t, 'reject'))).status,
    ).toBe('ok');
    expect(storyFrom(await story(t.id))).toMatchObject({
      tab: 'rejected',
      decided: cairo(),
      receipt: null,
      subscription: null,
      dues: null,
    });
    expect(
      (await call(f.po.client, 'reconsider', request(f, t, 'reconsider')))
        .status,
    ).toBe('ok');
    expect(storyFrom(await story(t.id))).toMatchObject({
      tab: 'approved',
      decided: cairo(),
      receipt: '1900-01-01',
    });
  });

  it('says when an account is being deleted', async () => {
    const seen = await inside(
      f.po.userId,
      async (tx) => {
        await tx`alter table public.clients disable trigger user`;
        await tx`update public.clients set deletion_state='deletion_pending' where id=${single.id}`;
      },
      (tx) => storyIn(tx, single.id),
    );
    expect(seen.leaving).toBe(true);
  });

  it('answers a link to one person with their list and their page', async () => {
    const more: Target[] = [];
    for (let i = 0; i < 16; i++) more.push(await registered(f));
    const last = more.at(-1)!;
    const { data } = await page({ p_find: last.id, p_search: 'nobody' });
    expect(data).toMatchObject({ tab: 'pending-approval', page: 2 });
    expect(data.items.map((i) => i.client_id)).toContain(last.id);
    const first = await page({ p_status: 'rejected', p_find: single.id });
    expect(first.data).toMatchObject({ tab: 'pending-approval', page: 1 });
    expect(first.data.items[0]!.client_id).toBe(single.id);
    const approved = await page({ p_find: split.id });
    expect(approved.data.tab).toBe('approved');
    expect(approved.data.items.map((i) => i.client_id)).toContain(split.id);
    // Nobody by that id here: the question that was asked is answered.
    const nobody = await page({ p_find: randomUUID(), p_page: 2 });
    expect(nobody.data).toMatchObject({ tab: 'pending-approval', page: 2 });
  }, 120_000);

  it('answers only the people who may decide, and only about their own workspace', async () => {
    for (const client of [f.actors.trainerA.client, f.actors.salesA.client]) {
      expect((await page({}, client)).data).toEqual({
        status: 'not_permitted',
      });
      expect(await story(single.id, client)).toEqual({
        status: 'not_permitted',
      });
    }
    expect((await page({}, f.actors.woA.client)).data.status).toBe('ok');
    expect((await page({}, f.actors.woA.client, f.wsB.id)).data).toEqual({
      status: 'not_permitted',
    });
    expect((await page({}, f.actors.anon.client)).error).not.toBeNull();
    expect(await story(randomUUID())).toEqual({ status: 'not_found' });
    // Someone from another workspace is not found through this one, not even by a link.
    const other = await f.po.client.rpc('registration_approval_story', {
      p_workspace_id: f.wsB.id,
      p_client_id: single.id,
    });
    expect(other.data).toEqual({ status: 'not_found' });
  });

  it('approves in a full workspace and takes no seat', async () => {
    const db = sql();
    try {
      await db`insert into public.workspace_limits(workspace_id,max_clients) values(${f.wsA.id},1)
        on conflict (workspace_id) do update set max_clients=1`;
      const room = async () =>
        (
          await f.po.client.rpc('workspace_client_room', {
            p_workspace_id: f.wsA.id,
          })
        ).data as { used: number; waiting: number };
      const before = await room();
      expect(
        (await call(f.po.client, 'approve', request(f, single))).status,
      ).toBe('ok');
      expect(await room()).toMatchObject({
        used: before.used,
        waiting: before.waiting + 1,
      });
    } finally {
      await db`delete from public.workspace_limits where workspace_id=${f.wsA.id}`;
      await db.end();
    }
  });

  it('refuses to approve in a suspended workspace, says so, and records nothing', async () => {
    const t = await registered(f);
    const db = sql();
    try {
      await db`update public.workspaces set suspended_at=now() where id=${f.wsA.id}`;
      const r = await call(f.po.client, 'approve', request(f, t));
      expect(r).toEqual({ status: 'workspace_suspended' });
      expect(await state(db, t)).toMatchObject({
        approval_state: 'pending-approval',
        subscriptions: 0,
        payments: 0,
        decisions: 0,
        receipts: 0,
      });
    } finally {
      await db`update public.workspaces set suspended_at=null where id=${f.wsA.id}`;
      await db.end();
    }
  });

  /** People who are not kept: named, and looked at from inside. */
  const named = async (tx: TransactionSql, id: string, name: string) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set name = ${name} where id = ${id}`;
    await tx`set local session_replication_role = origin`;
  };
  const aboutIn = async (tx: TransactionSql, id: string, ws = f.wsA.id) => {
    const [row] =
      await tx`select public.registration_review_context(${ws},${id}) as r`;
    return row!.r as Loose;
  };

  it('finds the same name anywhere in the workspace, whatever the list is narrowed to', async () => {
    /* Both still wait for an answer, so neither can have a coach. */
    const one = await registered(f);
    const other = await registered(f);
    const [about, narrowed, searched, bare] = await inside(
      f.po.userId,
      async (tx) => {
        await named(tx, one.id, 'مُحمّد  أحمد فتحي');
        await named(tx, other.id, 'محمد احمد فتحى');
        await tx`set local session_replication_role = replica`;
        await tx`update public.clients set approval_state = 'rejected' where id = ${other.id}`;
        await tx`set local session_replication_role = origin`;
      },
      async (tx) => [
        await aboutIn(tx, one.id),
        (
          await tx`select public.registration_approval_page(${f.wsA.id},'pending-approval',p_find => ${one.id}) as r`
        )[0]!.r as Loose,
        (
          await tx`select public.registration_approval_page(${f.wsA.id},'pending-approval',p_search => 'محمد') as r`
        )[0]!.r as Loose,
        await aboutIn(tx, split.id),
      ],
    );
    const read = aboutFrom(about)!;
    expect(read.twins.map((t) => [t.id, t.tab])).toEqual([
      [other.id, 'rejected'],
    ]);
    expect(read.coach).toBeNull();
    /* The other one is under another tab, so no row on this page could have told. */
    expect(
      (narrowed as unknown as Page).items.map((i) => i.client_id),
    ).not.toContain(other.id);
    /* Exactly the rows whose name repeats: the test people share one name with each other, and are told too. */
    const names = (narrowed as unknown as Page).items as unknown as {
      client_id: string;
      name: string;
    }[];
    expect(narrowed.twins).toContain(one.id);
    for (const id of narrowed.twins as string[])
      expect(
        id === one.id ||
          names.filter(
            (i) => i.name === names.find((j) => j.client_id === id)!.name,
          ).length > 1,
      ).toBe(true);
    expect(searched.twins).toEqual([one.id]);
    expect(
      (bare.twins as { client_id: string }[]).map((t) => t.client_id),
    ).not.toContain(one.id);
  });

  it('never mentions a name from another workspace', async () => {
    const answer = await inside(
      f.po.userId,
      async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update public.clients set name = 'Only Here Once' where id = ${single.id}`;
        await tx`update public.clients set name = 'Only Here Once', workspace_id = ${f.wsB.id} where id = ${split.id}`;
        await tx`set local session_replication_role = origin`;
      },
      async (tx) => ({
        about: await aboutIn(tx, single.id),
        foreign: await aboutIn(tx, split.id),
      }),
    );
    expect(answer.about.twins).toEqual([]);
    expect(answer.foreign).toEqual({ status: 'not_found' });
  });

  it('knows the coach of this workspace, and does not say there is none while one is still being chosen', async () => {
    const t = await registered(f);
    expect((await call(f.po.client, 'approve', request(f, t))).status).toBe(
      'ok',
    );
    const look = (set: (tx: TransactionSql) => Promise<void>) =>
      inside(
        f.po.userId,
        set,
        async (tx) => aboutFrom(await aboutIn(tx, t.id))!.coach,
      );
    const coach = (tx: TransactionSql, ws: string) =>
      tx`insert into public.client_trainer_assignments(workspace_id,client_id,trainer_user_id,assignment_source,assigned_by,workspace_membership_id)
        select ${ws}, ${t.id}, m.user_id, 'po_manual', ${f.po.userId}, m.id from public.workspace_memberships m
        join public.staff_profiles s on s.user_id = m.user_id and s.role = 'trainer'
        where m.workspace_id = ${ws} and m.revoked_at is null limit 1 returning trainer_user_id`;
    expect(await look(async () => {})).toEqual({ state: 'waiting' });
    expect(
      await look(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update public.jobs set status = 'done', outcome = 'no_eligible', completed_at = now() where kind = 'client.distribution' and payload->>'client_id' = ${t.id}`;
        await tx`set local session_replication_role = origin`;
      }),
    ).toEqual({ state: 'none' });
    let name = '';
    const assigned = await look(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [row] = await coach(tx, f.wsA.id);
      const [who] =
        await tx`select display_name from public.staff_profiles where user_id = ${row!.trainer_user_id as string}`;
      name = who!.display_name as string;
      await tx`set local session_replication_role = origin`;
    });
    expect(assigned).toEqual({ state: 'assigned', name });
  });

  it('tells a coach’s name and other people’s names to nobody but the Platform Owner', async () => {
    for (const actor of [f.actors.woA, f.actors.salesA, f.actors.trainerA]) {
      const r = await actor.client.rpc('registration_review_context', {
        p_workspace_id: f.wsA.id,
        p_client_id: single.id,
      });
      expect(r.data).toEqual({ status: 'not_permitted' });
    }
    const anon = await f.actors.anon.client.rpc('registration_review_context', {
      p_workspace_id: f.wsA.id,
      p_client_id: single.id,
    });
    expect(anon.error).not.toBeNull();
    const missing = await f.po.client.rpc('registration_review_context', {
      p_workspace_id: f.wsA.id,
      p_client_id: randomUUID(),
    });
    expect(missing.data).toEqual({ status: 'not_found' });
  });
});
