import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import { withFormsPolicyF13Fixtures } from './forms-policy-fixtures';
import { sql } from './registration-approval-operations-fixture';

const db = sql();
afterAll(() => db.end());

type Tx = TransactionSql;
type Json = Record<string, unknown>;

async function as<T>(
  tx: Tx,
  who: string | null,
  body: (sp: Tx) => Promise<T>,
): Promise<T> {
  return tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims', ${JSON.stringify(who ? { sub: who, role: 'authenticated' } : { role: 'anon' })}, true)`;
    await sp.unsafe(`set local role ${who ? 'authenticated' : 'anon'}`);
    const result = await body(sp);
    await sp`reset role`;
    return result;
  }) as Promise<T>;
}
const rating = (id: string) => ({
  id,
  sectionId: 's1',
  type: 'number',
  required: false,
  label: { ar: `سؤال ${id}`, en: `Question ${id}` },
  validation: { min: 0, max: 10, step: 1 },
});
const definition = {
  title: { ar: 'متابعة', en: 'Check-in' },
  sections: [{ id: 's1', title: { ar: 'عام', en: 'General' } }],
  questions: [rating('workoutAdherence'), rating('dietAdherence')],
};
async function terms(tx: Tx) {
  const version = `sending-${randomUUID()}`;
  await tx`insert into app_private.terms_policy_versions(version, policy_kind, status) values(${version}, 'terms', 'published')`;
  return version;
}
async function form(tx: Tx, workspaceId: string, policy: string) {
  const id = randomUUID();
  await tx`insert into public.forms(id, workspace_id, name) values(${id}, ${workspaceId}, 'Sending')`;
  await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values(${workspaceId}, ${id}, 1, ${policy}, ${tx.json(definition as unknown as JSONValue)}, 'published')`;
  return id;
}
const day = async (tx: Tx, plus = 0) =>
  (
    await tx`select ((clock_timestamp() at time zone 'Africa/Cairo')::date + ${plus}::int)::text as d`
  )[0]!.d as string;
const dueDay = async (tx: Tx, workspaceId: string, clientId: string) =>
  (
    await tx`select d.day::date::text as d from generate_series(${await day(tx)}::date, ${await day(tx, 8)}::date, interval '1 day') d(day)
      where app_private.f23_checkin_due_index(${workspaceId}, ${clientId}, d.day::date) is not null order by 1 limit 1`
  )[0]!.d as string;
const weekly = async (
  tx: Tx,
  owner: string,
  workspaceId: string,
  formId: string,
) => {
  const [row] = await as(
    tx,
    owner,
    (sp) =>
      sp`select public.replace_weekly_checkin_form(${workspaceId}, ${formId}, 1, null) as r`,
  );
  expect(row!.r).toMatchObject({ status: 'configured' });
};
const rule = async (
  tx: Tx,
  owner: string,
  workspaceId: string,
  formId: string,
  trigger: string,
  timing: Json,
  clients: string[] | null = null,
) => {
  const [row] = await as(
    tx,
    owner,
    (sp) => sp`select public.save_form_sending(${workspaceId}, ${formId}, 1,
      ${clients ? 'specific_clients' : 'all_active_clients'}, ${clients ?? []}::uuid[],
      ${trigger}, ${sp.json(timing as JSONValue)}, false) as r`,
  );
  expect(row!.r).toMatchObject({ status: 'configured' });
};
const got = async (tx: Tx, formId: string) =>
  (
    await tx`select client_id from public.form_assignments where form_id = ${formId} order by client_id`
  ).map((row) => row.client_id as string);
const suspend = (tx: Tx, workspaceId: string, on: boolean) =>
  tx`update public.workspaces set suspended_at = ${on ? new Date() : null} where id = ${workspaceId}`;
/** An account whose deletion is finished: approved for good, with nothing left in the row. */
const erase = async (tx: Tx, clientId: string, state = 'released') => {
  await tx`alter table public.clients disable trigger f12_client_transition`;
  if (state === 'released')
    await tx`update public.clients set deletion_state = 'released', email_normalized = null, phone_e164 = null, name = null,
      date_of_birth = null, username_normalized = null, telegram_username = null where id = ${clientId}`;
  else
    await tx`update public.clients set deletion_state = ${state} where id = ${clientId}`;
  await tx`alter table public.clients enable trigger f12_client_transition`;
};
const notices = async (tx: Tx, clientId: string) =>
  (
    await tx`select notice_kind from app_private.client_inbox_notices where client_id = ${clientId} and notice_kind like 'checkin%' order by created_at`
  ).map((row) => row.notice_kind as string);

describe('a suspended workspace', () => {
  it('gets no weekly check-in, and today’s when it opens again today', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      await weekly(tx, f.woA.userId, f.wsA.id, formId);
      const due = await dueDay(tx, f.wsA.id, client);
      await suspend(tx, f.wsA.id, true);
      await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
      expect(await got(tx, formId)).toEqual([]);
      const [written] =
        await tx`select count(*)::int as n from app_private.form_assignment_occurrences o
          join app_private.form_assignment_policies p on p.id = o.policy_id where p.form_id = ${formId}`;
      expect(written!.n).toBe(0);
      await suspend(tx, f.wsA.id, false);
      await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
      expect(await got(tx, formId)).toContain(client);
    });
  });

  it('gets no reminder and no deadline notice while it is closed', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      await weekly(tx, f.woA.userId, f.wsA.id, formId);
      const due = await dueDay(tx, f.wsA.id, client);
      await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
      const late = () =>
        tx`select app_private.f23_checkin_deadline_notices_run((select client_deadline_at from public.form_assignments where form_id = ${formId} and client_id = ${client}))`;
      await suspend(tx, f.wsA.id, true);
      await tx`select app_private.f23_checkin_reminders_run((${due}::timestamp + interval '12 hours') at time zone 'Africa/Cairo')`;
      await late();
      expect(await notices(tx, client)).toEqual([]);
      await suspend(tx, f.wsA.id, false);
      await tx`select app_private.f23_checkin_reminders_run((${due}::timestamp + interval '12 hours') at time zone 'Africa/Cairo')`;
      await tx`select app_private.f23_checkin_reminders_run((${due}::timestamp + interval '13 hours') at time zone 'Africa/Cairo')`;
      expect(await notices(tx, client)).toEqual(['checkin_reminder_day_of']);
    });
  });
});

describe('a deleted account', () => {
  it.each(['deletion_pending', 'release_pending', 'released'])(
    'gets no form of any kind (%s)',
    async (state) => {
      await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
        const gone = scenarios.recurringActive.clientId;
        const policy = await terms(tx);
        const today = await day(tx);
        const make = () => form(tx, f.wsA.id, policy);
        const [checkin, repeating, once, joining, byHand] = [
          await make(),
          await make(),
          await make(),
          await make(),
          await make(),
        ];
        const days = { client_deadline_days: 3 };
        await weekly(tx, f.woA.userId, f.wsA.id, checkin);
        await rule(
          tx,
          f.woA.userId,
          f.wsA.id,
          repeating,
          'recurring',
          {
            ...days,
            recurrence_interval_days: 1,
            recurrence_starts_on: today,
          },
          [gone],
        );
        await rule(
          tx,
          f.woA.userId,
          f.wsA.id,
          once,
          'once',
          { ...days, send_on: today },
          [gone],
        );
        await rule(tx, f.woA.userId, f.wsA.id, joining, 'joining', days, [
          gone,
        ]);
        await rule(tx, f.woA.userId, f.wsA.id, byHand, 'manual', days, [gone]);
        const due = await dueDay(tx, f.wsA.id, gone);
        const everything = async () => {
          await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
          await tx`select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid)`;
          await as(
            tx,
            f.woA.userId,
            (sp) =>
              sp`select public.send_form_now(${f.wsA.id}, ${byHand}, ${randomUUID()})`,
          );
        };
        await erase(tx, gone, state);
        await everything();
        for (const each of [checkin, repeating, once, joining, byHand])
          expect(await got(tx, each)).not.toContain(gone);
      });
    },
  );

  it('is the only difference: the same person gets them while the account is there', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const here = scenarios.recurringActive.clientId;
      const policy = await terms(tx);
      const today = await day(tx);
      const once = await form(tx, f.wsA.id, policy);
      const byHand = await form(tx, f.wsA.id, policy);
      await rule(
        tx,
        f.woA.userId,
        f.wsA.id,
        once,
        'once',
        { client_deadline_days: 3, send_on: today },
        [here],
      );
      await rule(
        tx,
        f.woA.userId,
        f.wsA.id,
        byHand,
        'manual',
        { client_deadline_days: 3 },
        [here],
      );
      await tx`select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid)`;
      await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.send_form_now(${f.wsA.id}, ${byHand}, ${randomUUID()})`,
      );
      expect(await got(tx, once)).toEqual([here]);
      expect(await got(tx, byHand)).toEqual([here]);
    });
  });
});

describe('when something fails', () => {
  const state = async (tx: Tx) =>
    (
      await tx`select last_status, last_errors, last_error_message, last_assignments_created from app_private.form_delivery_scheduler_state where id = 2`
    )[0] as {
      last_status: string;
      last_errors: number;
      last_error_message: string | null;
      last_assignments_created: number;
    };
  /** The weekly count started on this very day of the week, so the run the job makes by itself finds them due. */
  const dueToday = async (tx: Tx, workspaceId: string, clientId: string) => {
    const due = await dueDay(tx, workspaceId, clientId);
    const [gap] = await tx`select (${due}::date - ${await day(tx)}::date) as n`;
    if (gap!.n === 0) return;
    await tx.unsafe(
      `create or replace function app_private.f23_checkin_due_index(p_workspace_id uuid, p_client_id uuid, p_day date)
       returns integer language sql stable security definer set search_path = '' as $$ select 1 $$`,
    );
  };

  it('a reminder that breaks does not take the check-ins back, and the next run is clean again', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      await weekly(tx, f.woA.userId, f.wsA.id, formId);
      await dueToday(tx, f.wsA.id, client);
      const [kept] =
        await tx`select pg_get_functiondef('app_private.f23_checkin_reminders_run(timestamptz)'::regprocedure) as body`;
      await tx.unsafe(
        `create or replace function app_private.f23_checkin_reminders_run(p_now timestamptz default null) returns integer
         language plpgsql set search_path = '' as $$ begin raise exception 'broken on purpose'; end $$`,
      );
      const [run] = await tx`select app_private.f23_weekly_checkin_tick() as r`;
      expect((run!.r as { problems: string[] }).problems).toHaveLength(1);
      expect(await got(tx, formId)).toContain(client);
      expect(await state(tx)).toMatchObject({
        last_status: 'partial_error',
        last_errors: 1,
        last_error_message: expect.stringMatching(
          /^reminders P0001: broken on purpose/,
        ),
      });
      const sent = await got(tx, formId);
      await tx.unsafe(kept!.body as string);
      await tx`select app_private.f23_weekly_checkin_tick()`;
      expect(await state(tx)).toMatchObject({
        last_status: 'ok',
        last_errors: 0,
        last_error_message: null,
        last_assignments_created: 0,
      });
      expect(await got(tx, formId)).toEqual(sent);
    });
  });

  it('one client whose notice fails does not stop the others', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      await weekly(tx, f.woA.userId, f.wsA.id, formId);
      const due = await dueDay(tx, f.wsA.id, client);
      await tx.unsafe(
        `create or replace function app_private.f23_checkin_due_index(p_workspace_id uuid, p_client_id uuid, p_day date)
         returns integer language sql stable security definer set search_path = '' as $$ select 1 $$`,
      );
      await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
      const everybody = await got(tx, formId);
      expect(everybody.length).toBeGreaterThan(1);
      await tx.unsafe(
        `create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$`,
      );
      await tx.unsafe(
        `create trigger zz_refuse before insert on app_private.client_inbox_notices for each row when (new.client_id = '${client}') execute function pg_temp.refuse()`,
      );
      await tx`select app_private.f23_checkin_reminders_run((${due}::timestamp + interval '12 hours') at time zone 'Africa/Cairo')`;
      expect(await notices(tx, client)).toEqual([]);
      for (const other of everybody.filter((id) => id !== client))
        expect(await notices(tx, other)).toEqual(['checkin_reminder_day_of']);
    });
  });

  it('one workspace that fails is tried again, and never stops the others', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      await weekly(tx, f.woA.userId, f.wsA.id, formId);
      await dueToday(tx, f.wsA.id, client);
      await tx.unsafe(
        `create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'no room'; end $$`,
      );
      await tx.unsafe(
        `create trigger zz_refuse before insert on public.form_assignments for each row when (new.workspace_id = '${f.wsA.id}') execute function pg_temp.refuse()`,
      );
      await tx`select app_private.f23_weekly_checkin_tick()`;
      expect(await got(tx, formId)).toEqual([]);
      expect((await state(tx)).last_status).toBe('partial_error');
      expect((await state(tx)).last_error_message).toMatch(
        /check-ins skipped for 1 workspace/,
      );
      await tx`drop trigger zz_refuse on public.form_assignments`;
      await tx`select app_private.f23_weekly_checkin_run()`;
      expect(await got(tx, formId)).toContain(client);
      const sent = await got(tx, formId);
      expect(new Set(sent).size).toBe(sent.length);
    });
  });
});

describe('a chosen day', () => {
  it('that passed while the form was paused is not made up for', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const today = await day(tx);
      const save = (paused: boolean, on: string) =>
        as(
          tx,
          f.woA.userId,
          (
            sp,
          ) => sp`select public.save_form_sending(${f.wsA.id}, ${formId}, 1, 'specific_clients',
          ${[client]}::uuid[], 'once', ${sp.json({ client_deadline_days: 3, send_on: on })}, ${paused}) as r`,
        );
      const run = () =>
        tx`select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid)`;
      await save(false, today);
      await save(true, today);
      const yesterday = await day(tx, -1);
      await tx`update app_private.form_assignment_policies set timing = timing || jsonb_build_object('send_on', ${yesterday}::text) where form_id = ${formId}`;
      const [resumed] = await save(false, yesterday);
      expect(resumed!.r).toMatchObject({ status: 'configured' });
      await run();
      expect(await got(tx, formId)).toEqual([]);
      await save(false, today);
      await run();
      expect(await got(tx, formId)).toEqual([client]);
    });
  });
});

describe('Cairo time', () => {
  it('ends a deadline with the Cairo day, across both changes of the clock', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const version = await terms(tx);
      // 2027: the clock goes forward on 30 April and back on 29 October.
      for (const [on, ends] of [
        ['2027-04-28', '2027-05-01T20:59:59.999Z'],
        ['2027-10-27', '2027-10-30T21:59:59.999Z'],
        ['2027-12-30', '2028-01-02T21:59:59.999Z'],
      ] as const) {
        const formId = await form(tx, f.wsA.id, version);
        await rule(
          tx,
          f.woA.userId,
          f.wsA.id,
          formId,
          'recurring',
          {
            client_deadline_days: 3,
            recurrence_interval_days: 1,
            recurrence_starts_on: on,
          },
          [client],
        );
        // The plan runs on these days: only the clock is under test here.
        await tx.unsafe(
          `create or replace function app_private.f13_project_entitlement(ws uuid, sid uuid, as_of date) returns jsonb
           language sql stable security definer set search_path = '' as $$ select '{"status":"active"}'::jsonb $$`,
        );
        await tx`select app_private.f15_intake_delivery_run(${on}::date, ${f.wsA.id}::uuid)`;
        const [row] =
          await tx`select client_deadline_at from public.form_assignments where form_id = ${formId} and client_id = ${client}`;
        expect((row!.client_deadline_at as Date).toISOString()).toBe(ends);
      }
    });
  });
});

describe('the switch', () => {
  const jobs = async (tx: Tx) =>
    (
      await tx`select jobname, schedule, command, active from cron.job where jobname in ('lifter-f15-intake-delivery', 'lifter-f23-weekly-checkins') order by jobname`
    ).map((row) => ({ ...row }));

  it('turns both jobs on once, says how they are, and turns both off', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f) => {
      const facts = async () => {
        const [row] = await as(
          tx,
          f.woA.userId,
          (sp) => sp`select public.read_forms_studio(${f.wsA.id}) as r`,
        );
        const { automatic, automaticWeekly } = row!.r as Json;
        return { automatic, automaticWeekly };
      };
      await tx`select app_private.forms_sending_deactivate()`;
      expect(await facts()).toEqual({
        automatic: false,
        automaticWeekly: false,
      });
      await tx`select app_private.forms_sending_activate()`;
      await tx`select app_private.forms_sending_activate()`;
      expect(await jobs(tx)).toEqual([
        {
          jobname: 'lifter-f15-intake-delivery',
          schedule: '*/5 * * * *',
          command:
            "select app_private.f15_intake_delivery_run(null, null, 'cron');",
          active: true,
        },
        {
          jobname: 'lifter-f23-weekly-checkins',
          schedule: '5 * * * *',
          command: 'select app_private.f23_weekly_checkin_tick();',
          active: true,
        },
      ]);
      expect(await facts()).toEqual({ automatic: true, automaticWeekly: true });
      await tx`select app_private.f15_intake_delivery_run(null, ${f.wsA.id}::uuid)`;
      await tx`select app_private.f23_weekly_checkin_tick()`;
      const status = await tx`select * from app_private.forms_sending_status()`;
      expect(
        status.map((row) => [row.job, row.is_on, row.last_status]),
      ).toEqual([
        ['lifter-f15-intake-delivery', true, 'ok'],
        ['lifter-f23-weekly-checkins', true, 'ok'],
      ]);
      await tx`select app_private.forms_sending_deactivate()`;
      expect(await jobs(tx)).toEqual([]);
    });
  });

  it('belongs to the database owner alone', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f) => {
      for (const who of [f.po.userId, f.woA.userId, null])
        for (const call of [
          'app_private.forms_sending_activate()',
          'app_private.forms_sending_deactivate()',
          'app_private.forms_sending_status()',
          'app_private.f23_weekly_checkin_tick()',
        ])
          await expect(
            as(tx, who, (sp) => sp.unsafe(`select ${call}`)),
          ).rejects.toMatchObject({ code: '42501' });
    });
  });
});
