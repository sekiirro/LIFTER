import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { checked, createStaff, loadEnv, sql } from './harness';
import { clientContext } from './client-accounts-fixture';
import { graph } from './registration-approval-fixture';
import { issue } from './registration-links-fixture';
import { drain, type Rpc } from '../../workers/cron/src/drain';
import { createHandlers } from '../../workers/cron/src/handlers';
import { createRpc } from '../../workers/cron/src/rpc';

/* From the approval to the coach the review page names, with the real worker code over HTTP. */
const db = sql();
const env = loadEnv();
const rpc = createRpc({
  SUPABASE_URL: env.apiUrl,
  SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
});
const work = (over: Rpc = rpc) =>
  drain({
    rpc: over,
    handlers: {
      'client.distribution': createHandlers(over)['client.distribution']!,
    },
  });
type Context = Awaited<ReturnType<typeof clientContext>>;

/** Any client but the first needs a sign-up link of their own. */
async function approve(c: Context, link?: string) {
  const fact = await db.begin((tx) =>
    graph(tx, c, link ? { linkId: link } : {}),
  );
  const [job] =
    await db`select app_private.enqueue_client_trainer_distribution_job(
    ${c.wsA.id}::uuid, ${fact.client}::uuid, ${fact.fact}::uuid) as id`;
  return { client: fact.client, fact: fact.fact, job: job!.id as string };
}
const coachOf = async (c: Context, client: string) => {
  const r = await c.po.client.rpc('registration_review_context', {
    p_workspace_id: c.wsA.id,
    p_client_id: client,
  });
  expect(r.error).toBeNull();
  const d = r.data as { coach_state: string; coach_name: string | null };
  return [d.coach_state, d.coach_name];
};
const jobOf = async (id: string) =>
  (
    await db`select status, outcome, attempts from public.jobs where id=${id}`
  )[0];
const active = async (client: string) =>
  (
    await db`select count(*)::int as n from public.client_trainer_assignments
    where client_id=${client} and ended_at is null`
  )[0]!.n as number;

afterAll(async () => {
  await db.end();
});

describe('Registration review: from an approval to a coach', () => {
  it('says a coach is being chosen, then names the one the worker chose, once', async () => {
    const c = await clientContext();
    const one = await approve(c);
    expect(await coachOf(c, one.client)).toEqual(['waiting', null]);
    /* Two workers in the same minute. */
    await Promise.all([work(), work()]);
    expect(await jobOf(one.job)).toMatchObject({
      status: 'done',
      outcome: 'assigned',
      attempts: 1,
    });
    const [state, name] = await coachOf(c, one.client);
    expect(state).toBe('assigned');
    expect(name).toBeTruthy();
    /* The same approval never becomes a second job, and nothing is chosen twice. */
    const [again] =
      await db`select app_private.enqueue_client_trainer_distribution_job(
      ${c.wsA.id}::uuid, ${one.client}::uuid, ${one.fact}::uuid) as id`;
    expect(again!.id).toBe(one.job);
    await work();
    expect(await active(one.client)).toBe(1);
    const [told] = await db`select count(*)::int as n
      from app_private.staff_inbox_notices
      where client_id=${one.client} and notice_kind='client_assigned'`;
    expect(told!.n).toBe(1);
  });

  it('says nobody was found when no coach works there', async () => {
    const c = await clientContext();
    await db`update public.workspace_memberships
      set revoked_at=statement_timestamp(), revoked_by=${c.po.userId}
      where workspace_id=${c.wsA.id} and revoked_at is null
        and user_id in (${c.trainerA.userId}, ${c.trainerB.userId})`;
    const one = await approve(c);
    await work();
    expect(await jobOf(one.job)).toMatchObject({
      status: 'done',
      outcome: 'no_eligible',
    });
    expect(await coachOf(c, one.client)).toEqual(['none', null]);
    expect(await active(one.client)).toBe(0);
  });

  it('tries again after a failure and after a worker that died, still with one coach', async () => {
    const c = await clientContext();
    const one = await approve(c);
    let calls = 0;
    const flaky = (async (name: string, args: never) => {
      if (name === 'handle_client_trainer_distribution' && !calls++)
        throw new Error('rpc_timeout');
      return rpc(name as never, args);
    }) as unknown as Rpc;
    await work(flaky);
    expect(await jobOf(one.job)).toMatchObject({
      status: 'pending',
      attempts: 1,
    });
    /* It waits its minute, and until then the page keeps saying so. */
    expect(await coachOf(c, one.client)).toEqual(['waiting', null]);
    await work();
    expect(await jobOf(one.job)).toMatchObject({ attempts: 1 });
    await db`update public.jobs set run_at=now() where id=${one.job}`;
    /* The coach is saved, but the worker dies before it can say so. */
    const dies = (async (name: string, args: never) => {
      if (name === 'jobs_complete') throw new Error('rpc_fetch_failed');
      return rpc(name as never, args);
    }) as unknown as Rpc;
    await expect(work(dies)).rejects.toThrow('rpc_fetch_failed');
    expect((await coachOf(c, one.client))[0]).toBe('assigned');
    await db`update public.jobs set lease_expires_at=now()-interval '1 second' where id=${one.job}`;
    await work();
    expect(await jobOf(one.job)).toMatchObject({
      status: 'done',
      outcome: 'assigned',
      attempts: 3,
    });
    expect(await active(one.client)).toBe(1);
  });

  it('shares new clients out, and never replaces a coach who is already there', async () => {
    const c = await clientContext();
    const other = await createStaff('trainer', 'review-coach');
    checked(
      await c.po.client.from('workspace_memberships').insert({
        workspace_id: c.wsA.id,
        user_id: other.userId,
        granted_by: c.po.userId,
      }),
    );
    const first = await approve(c);
    const second = await approve(c, checked(await issue(c)) as string);
    await work();
    const rows = await db`select distinct trainer_user_id
      from public.client_trainer_assignments
      where client_id in (${first.client}, ${second.client}) and ended_at is null`;
    expect(rows).toHaveLength(2);
    /* A second look at someone who already has a coach changes nothing. */
    const [job] =
      await db`select app_private.enqueue_job('client.distribution', ${c.wsA.id}::uuid,
      ${db.json({ client_id: first.client, approval_id: first.fact })},
      ${`test.client.distribution:${randomUUID()}`}, now(), 5) as id`;
    await work();
    expect(await jobOf(job!.id as string)).toMatchObject({
      status: 'done',
      outcome: 'no_op_active_assignment_exists',
    });
    expect(await active(first.client)).toBe(1);
  });

  it('gives no coach while the workspace is suspended, and one once it is back', async () => {
    const c = await clientContext();
    const one = await approve(c);
    await db`update public.workspaces set suspended_at=now() where id=${c.wsA.id}`;
    await work();
    expect(await jobOf(one.job)).toMatchObject({ status: 'pending' });
    expect(await active(one.client)).toBe(0);
    await db`update public.workspaces set suspended_at=null where id=${c.wsA.id}`;
    await db`update public.jobs set run_at=now() where id=${one.job}`;
    await work();
    expect(await jobOf(one.job)).toMatchObject({ outcome: 'assigned' });
  });
});
