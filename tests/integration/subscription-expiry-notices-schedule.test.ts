import { afterAll, expect, it } from 'vitest';
import { probe, sql } from './client-accounts-fixture';

const db = sql();
const jobs = ['lifter-f23-expiry-0500utc', 'lifter-f23-expiry-0600utc'];
const wrapper = 'select app_private.f23_subscription_expiry_schedule_run();';
const rollback = new Error('rollback expiry schedule fixture');
afterAll(() => db.end());

it('leaves expiry evaluation inactive until explicit activation', async () => {
  expect(
    await db`select jobname from cron.job where jobname = any(${jobs})`,
  ).toEqual([]);
});

it('registers exactly two Cairo-guarded jobs and replaces them idempotently', async () => {
  await expect(
    db.begin(async (tx) => {
      const unrelated = await tx`
        select jobid,jobname,schedule,command,username,active,database
        from cron.job where jobname <> all(${jobs}) order by jobid`;
      await tx`select app_private.f23_subscription_expiry_schedule_deactivate()`;
      for (let attempt = 0; attempt < 2; attempt++) {
        await tx`select app_private.f23_subscription_expiry_schedule_activate()`;
        const registered = await tx`
          select jobname,schedule,command,username,active,database
          from cron.job where jobname = any(${jobs}) order by jobname`;
        expect(registered).toHaveLength(2);
        expect(registered).toMatchObject([
          {
            jobname: jobs[0],
            schedule: '0 5 * * *',
            command: wrapper,
            username: 'postgres',
            active: true,
          },
          {
            jobname: jobs[1],
            schedule: '0 6 * * *',
            command: wrapper,
            username: 'postgres',
            active: true,
          },
        ]);
      }
      await tx`select app_private.f23_subscription_expiry_schedule_deactivate()`;
      await tx`select app_private.f23_subscription_expiry_schedule_deactivate()`;
      expect(
        await tx`select jobid,jobname,schedule,command,username,active,database
          from cron.job order by jobid`,
      ).toEqual(unrelated);
      await tx`select app_private.f23_subscription_expiry_schedule_activate()`;
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});

it('guards daily invocation at 08:00 Cairo across standard and daylight offsets', async () => {
  const instants = [
    { at: '2027-01-15T05:00:00Z', due: false },
    { at: '2027-01-15T06:00:00Z', due: true },
    { at: '2027-07-15T05:00:00Z', due: true },
    { at: '2027-07-15T06:00:00Z', due: false },
  ];
  for (const { at, due } of instants) {
    const [row] = await db`
      select app_private.f23_subscription_expiry_cairo_hour_due(${at}::timestamptz) as due`;
    expect(row!.due).toBe(due);
  }
});

it('keeps schedule helpers postgres-owned and unavailable to application roles', async () => {
  const signatures = [
    'app_private.f23_subscription_expiry_schedule_activate()',
    'app_private.f23_subscription_expiry_schedule_deactivate()',
    'app_private.f23_subscription_expiry_schedule_run()',
    'app_private.f23_subscription_expiry_cairo_hour_due(timestamptz)',
  ];
  for (const signature of signatures) {
    const [functionRow] = await db`
      select p.oid,p.prosecdef,p.proconfig,pg_get_userbyid(p.proowner) as owner
      from pg_proc p where p.oid=to_regprocedure(${signature})`;
    expect(functionRow).toMatchObject({ owner: 'postgres', prosecdef: false });
    expect(functionRow!.proconfig).toEqual(['search_path=""']);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const [grant] = await db`
        select has_function_privilege(${role},${signature},'EXECUTE') as allowed`;
      expect(grant!.allowed).toBe(false);
    }
  }
  await probe(async (tx) => {
    await tx.unsafe('set local role authenticated');
    await expect(
      tx`select app_private.f23_subscription_expiry_schedule_activate()`,
    ).rejects.toMatchObject({ code: '42501' });
  });
});
