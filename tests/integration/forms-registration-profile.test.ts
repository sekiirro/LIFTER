import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import master from '../../lib/forms/master-intake-definition.json';
import { calculateAgeInCairo } from '../../lib/forms/validation';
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
const notFound = { status: 'not_found' };
const section = { id: 's1', title: { ar: 'عام', en: 'General' } };
const name = {
  id: 'who',
  sectionId: 's1',
  type: 'profileText',
  profileField: 'fullName',
  required: false,
  label: { ar: 'الاسم الثلاثي', en: 'Full name' },
};
const age = {
  id: 'years',
  sectionId: 's1',
  type: 'computedAge',
  dateOfBirthField: 'dateOfBirth',
  required: false,
  label: { ar: 'العمر', en: 'Age' },
};
const goal = {
  id: 'goal',
  sectionId: 's1',
  type: 'shortText',
  required: true,
  label: { ar: 'هدفك', en: 'Your goal' },
};
const asks = (...questions: Json[]) => ({
  title: { ar: 'خطوتك الأولى', en: 'Your first step' },
  sections: [section],
  questions,
});

/** One per test: a newer one would make every form before it out of date. */
const policies = new WeakMap<Tx, string>();
async function terms(tx: Tx) {
  const known = policies.get(tx);
  if (known) return known;
  const version = `profile-${randomUUID()}`;
  await tx`insert into app_private.terms_policy_versions(version, policy_kind, status) values(${version}, 'terms', 'published')`;
  policies.set(tx, version);
  return version;
}
async function form(
  tx: Tx,
  workspaceId: string,
  definition: Json,
  status = 'published',
) {
  const id = randomUUID();
  await tx`insert into public.forms(id, workspace_id, name) values(${id}, ${workspaceId}, 'Profile form')`;
  await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values(${workspaceId}, ${id}, 1, ${await terms(tx)}, ${tx.json(definition as JSONValue)}, ${status})`;
  return id;
}
/** A form in one client's hands, sent the way the studio sends it. */
async function sent(
  tx: Tx,
  owner: string,
  workspaceId: string,
  formId: string,
  clientId: string,
) {
  const [rule] = await as(
    tx,
    owner,
    (sp) => sp`select public.save_form_sending(${workspaceId}, ${formId}, 1,
      'specific_clients', ${[clientId]}::uuid[], 'manual', '{"client_deadline_days":3}'::jsonb, false) as r`,
  );
  expect(rule!.r).toMatchObject({ status: 'configured' });
  await as(
    tx,
    owner,
    (sp) =>
      sp`select public.send_form_now(${workspaceId}, ${formId}, ${randomUUID()})`,
  );
  const [row] =
    await tx`select id from public.form_assignments where form_id = ${formId} and client_id = ${clientId}`;
  return row!.id as string;
}
const person = async (tx: Tx, clientId: string) =>
  (
    await tx`select auth_user_id, name, date_of_birth::text as born from public.clients where id = ${clientId}`
  )[0] as { auth_user_id: string; name: string; born: string | null };
/** An older registration, from before the birth date was asked for. */
const withoutBirthDate = async (tx: Tx, clientId: string) => {
  await tx`alter table public.clients disable trigger f12_client_transition`;
  await tx`update public.clients set date_of_birth = null where id = ${clientId}`;
  await tx`alter table public.clients enable trigger f12_client_transition`;
};
const give = (
  tx: Tx,
  who: string | null,
  assignmentId: string,
  date: string | null,
) =>
  as(
    tx,
    who,
    async (sp) =>
      (
        await sp`select public.complete_client_birth_date(${assignmentId}, ${date}) as r`
      )[0]!.r as Json,
  );
const context = (tx: Tx, who: string, assignmentId: string) =>
  as(
    tx,
    who,
    async (sp) =>
      (
        await sp`select public.read_form_assignment_context(${assignmentId}) as r`
      )[0]!.r as {
        signup_profile: { full_name: string; date_of_birth: string | null };
        version_snapshot: { questions: Json[] };
      } | null,
  );

describe('name and age come from the registration', () => {
  it('hands a client their own name and birth date, and nobody else’s', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const theirs = scenarios.missedRenewal.clientId;
      const formId = await form(tx, f.wsA.id, asks(name, age, goal));
      const assignment = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
      const me = await person(tx, mine);
      expect(me.born).not.toBeNull();
      expect(
        (await context(tx, me.auth_user_id, assignment))!.signup_profile,
      ).toEqual({ full_name: me.name, date_of_birth: me.born });
      for (const who of [
        (await person(tx, theirs)).auth_user_id,
        f.woA.userId,
        f.trainerA.userId,
        f.po.userId,
        randomUUID(),
      ])
        expect(await context(tx, who, assignment)).toBeNull();
    });
  });

  it('cannot hold a client without a name, so the name is never missing', async () => {
    await withFormsPolicyF13Fixtures(async (tx, _f, scenarios) => {
      await tx`alter table public.clients disable trigger f12_client_transition`;
      for (const empty of [null, '', '   '])
        await expect(
          tx.savepoint(
            (sp) =>
              sp`update public.clients set name = ${empty} where id = ${scenarios.recurringActive.clientId}`,
          ),
        ).rejects.toMatchObject({ code: '23514' });
    });
  });

  it('takes no copy of them: an answer to a linked question is refused', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, asks(name, age, goal));
      const assignment = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
      const me = await person(tx, mine);
      for (const values of [{ who: 'Somebody Else' }, { years: 12 }])
        expect(
          (
            await as(
              tx,
              me.auth_user_id,
              (sp) =>
                sp`select public.save_form_draft(${f.wsA.id}, ${assignment}, 0, ${randomUUID()}, ${sp.json(values)}) as r`,
            )
          )[0]!.r,
        ).toMatchObject({ status: 'invalid' });
    });
  });
});

describe('a registration without a birth date', () => {
  it('is completed once by the client, and never changed after that', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, asks(name, age, goal));
      const assignment = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
      await withoutBirthDate(tx, mine);
      const before = (
        await tx`select to_jsonb(c) - 'date_of_birth' as row from public.clients c where id = ${mine}`
      )[0]!.row;
      const me = await person(tx, mine);
      expect(
        (await context(tx, me.auth_user_id, assignment))!.signup_profile
          .date_of_birth,
      ).toBeNull();

      expect(await give(tx, me.auth_user_id, assignment, '1996-02-29')).toEqual(
        { status: 'saved', dateOfBirth: '1996-02-29' },
      );
      // Another tab, or a second thought: what is there counts.
      expect(await give(tx, me.auth_user_id, assignment, '2001-01-01')).toEqual(
        { status: 'kept', dateOfBirth: '1996-02-29' },
      );
      expect((await person(tx, mine)).born).toBe('1996-02-29');
      expect(
        (
          await tx`select to_jsonb(c) - 'date_of_birth' as row from public.clients c where id = ${mine}`
        )[0]!.row,
      ).toEqual(before);
      expect(
        (await context(tx, me.auth_user_id, assignment))!.signup_profile
          .date_of_birth,
      ).toBe('1996-02-29');
      const trail =
        await tx`select actor_user_id, details from public.audit_events where action = 'client.birth_date_completed' and target_id = ${mine}`;
      expect(trail).toHaveLength(1);
      expect(trail[0]!.actor_user_id).toBe(me.auth_user_id);
      expect(JSON.stringify(trail[0]!.details)).not.toContain('1996');
    });
  });

  it('keeps the rules of registration', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, asks(age, goal));
      const assignment = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
      await withoutBirthDate(tx, mine);
      const me = await person(tx, mine);
      const [clock] =
        await tx`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today, ((clock_timestamp() at time zone 'Africa/Cairo')::date + 1)::text as tomorrow`;
      for (const wrong of [
        null,
        '',
        'soon',
        '96-2-9',
        '1997-02-29',
        '1997-13-01',
        "1997-01-01'; --",
        clock!.today as string,
        clock!.tomorrow as string,
      ])
        expect(await give(tx, me.auth_user_id, assignment, wrong)).toEqual({
          status: 'invalid',
        });
      expect((await person(tx, mine)).born).toBeNull();
    });
  });

  it('is closed to everybody else, to forms that do not ask, and while the portal is closed', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const theirs = scenarios.missedRenewal.clientId;
      const formId = await form(tx, f.wsA.id, asks(age, goal));
      const quiet = await form(tx, f.wsA.id, asks(name, goal));
      const assignment = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
      const silent = await sent(tx, f.woA.userId, f.wsA.id, quiet, mine);
      await withoutBirthDate(tx, mine);
      await withoutBirthDate(tx, theirs);
      const me = await person(tx, mine);
      for (const who of [
        (await person(tx, theirs)).auth_user_id,
        f.woA.userId,
        f.trainerA.userId,
        f.salesA.userId,
        f.po.userId,
        randomUUID(),
      ])
        expect(await give(tx, who, assignment, '1990-05-05')).toEqual(notFound);
      await expect(
        give(tx, null, assignment, '1990-05-05'),
      ).rejects.toMatchObject({ code: '42501' });
      expect(await give(tx, me.auth_user_id, silent, '1990-05-05')).toEqual(
        notFound,
      );
      expect(
        await give(tx, me.auth_user_id, randomUUID(), '1990-05-05'),
      ).toEqual(notFound);
      await tx`update public.workspaces set suspended_at = now() where id = ${f.wsA.id}`;
      expect(await give(tx, me.auth_user_id, assignment, '1990-05-05')).toEqual(
        notFound,
      );
      expect((await person(tx, mine)).born).toBeNull();
      expect((await person(tx, theirs)).born).toBeNull();
    });
  });

  it('leaves the guard on a client’s row as strict as it was', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const me = await person(tx, mine);
      const write = (who: string | null, statement: string) =>
        tx.savepoint(async (sp) => {
          await sp`select set_config('request.jwt.claims', ${JSON.stringify(who ? { sub: who } : {})}, true)`;
          await sp.unsafe(statement);
        });
      const refused = (work: Promise<unknown>) =>
        expect(work).rejects.toMatchObject({ code: '23514' });
      const set = (what: string) =>
        `update public.clients set ${what} where id = '${mine}'`;
      // A date that is there: not even the client replaces or removes it.
      await refused(
        write(me.auth_user_id, set(`date_of_birth = '2000-01-01'`)),
      );
      await refused(write(me.auth_user_id, set('date_of_birth = null')));
      await withoutBirthDate(tx, mine);
      for (const who of [null, f.po.userId, f.woA.userId])
        await refused(write(who, set(`date_of_birth = '2000-01-01'`)));
      await refused(
        write(
          me.auth_user_id,
          set(`date_of_birth = '2000-01-01', name = 'Another Full Name'`),
        ),
      );
      await write(me.auth_user_id, set(`date_of_birth = '2000-01-01'`));
      expect((await person(tx, mine)).born).toBe('2000-01-01');
    });
  });
});

describe('the link belongs to the question', () => {
  it('survives reordering, new words, a new version, a copy and a form brought back', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const first = await form(tx, f.wsA.id, asks(name, age, goal));
      const old = await sent(tx, f.woA.userId, f.wsA.id, first, mine);
      const moved = asks(
        goal,
        { ...age, label: { ar: 'سنك كام؟', en: 'How old are you?' } },
        { ...name, label: { ar: 'نناديك بإيه؟', en: 'What do we call you?' } },
      );
      await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
        select workspace_id, form_id, 2, terms_policy_version, ${tx.json(moved as unknown as JSONValue)}, 'draft'
        from public.form_versions where form_id = ${first} and version_number = 1`;
      const [published] = await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.publish_form_and_send(${f.wsA.id}, ${first}, ${randomUUID()}) as r`,
      );
      expect(published!.r).toMatchObject({ status: 'ok' });
      const linked = (questions: Json[]) =>
        Object.fromEntries(
          questions
            .filter((q) => q.profileField || q.dateOfBirthField)
            .map((q) => [q.id, q.profileField ?? q.dateOfBirthField]),
        );
      const link = { who: 'fullName', years: 'dateOfBirth' };
      const latest = async (formId: string) =>
        (
          await tx`select definition from public.form_versions where form_id = ${formId} order by version_number desc limit 1`
        )[0]!.definition.questions as Json[];
      expect(linked(await latest(first))).toEqual(link);

      const [copy] = await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.copy_workspace_form(${f.wsA.id}, ${first}, ${randomUUID()}) as r`,
      );
      expect(linked(await latest(copy!.r.formId as string))).toEqual(link);

      await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.retire_workspace_form(${f.wsA.id}, ${first}, ${randomUUID()})`,
      );
      await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.restore_workspace_form(${f.wsA.id}, ${first}, ${randomUUID()})`,
      );
      expect(linked(await latest(first))).toEqual(link);

      // What was sent before is read as it was sent, and still knows its client.
      const me = await person(tx, mine);
      const before = (await context(tx, me.auth_user_id, old))!;
      expect(before.version_snapshot.questions.map((q) => q.id)).toEqual([
        'who',
        'years',
        'goal',
      ]);
      expect(before.signup_profile.full_name).toBe(me.name);
    });
  });

  it('is in the approved first form, and the database accepts that form as a first version', async () => {
    const [who, years] = master.questions as Json[];
    expect(who).toMatchObject({
      id: 'B01',
      type: 'profileText',
      profileField: 'fullName',
    });
    expect(years).toMatchObject({
      id: 'B02',
      type: 'computedAge',
      dateOfBirthField: 'dateOfBirth',
    });
    const [valid] =
      await db`select app_private.f15_valid_builder_definition(${db.json(master as unknown as JSONValue)}, true) as whole,
        app_private.f15_builder_dependencies_valid(${db.json(master as unknown as JSONValue)}) as linked`;
    expect(valid).toEqual({ whole: true, linked: true });
  });
});

describe('the age beside a reply', () => {
  it('comes with an answered form that asks for it, and with no other', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const mine = scenarios.recurringActive.clientId;
      const asking = await form(tx, f.wsA.id, asks(name, age, goal));
      const quiet = await form(tx, f.wsA.id, asks(name, goal));
      const open = await form(tx, f.wsA.id, asks(age, goal));
      const me = await person(tx, mine);
      const answered: string[] = [];
      for (const formId of [asking, quiet, open]) {
        const id = await sent(tx, f.woA.userId, f.wsA.id, formId, mine);
        if (formId === open) continue;
        answered.push(id);
        await as(tx, me.auth_user_id, async (sp) => {
          await sp`select public.save_form_draft(${f.wsA.id}, ${id}, 0, ${randomUUID()}, '{"goal":"run"}'::jsonb)`;
          const [done] =
            await sp`select public.submit_form_assignment(${f.wsA.id}, ${id}, 1, ${randomUUID()}) as r`;
          expect(done!.r).toMatchObject({ status: 'submitted' });
        });
      }
      const read = (who: string, formId: string) =>
        as(
          tx,
          who,
          async (sp) =>
            (
              await sp`select public.read_form_replies(${f.wsA.id}, ${formId}) as r`
            )[0]!.r as { status: string; replies?: Json[] },
        );
      const reply = (await read(f.trainerA.userId, asking)).replies![0]!;
      expect(reply).toMatchObject({
        id: answered[0],
        age: calculateAgeInCairo(me.born!, new Date()),
        answers: { goal: 'run' },
      });
      expect(
        (await read(f.trainerA.userId, quiet)).replies![0],
      ).not.toHaveProperty('age');
      expect(
        (await read(f.trainerA.userId, open)).replies![0],
      ).not.toHaveProperty('age');
      expect(
        JSON.stringify(await read(f.trainerA.userId, asking)),
      ).not.toContain(me.born!);
      // The database and the form count the same years, on the day before a birthday and on it.
      for (const [born, on] of [
        ['2000-02-29', '2027-02-28'],
        ['2000-02-29', '2027-03-01'],
        ['1990-12-27', '2026-12-26'],
        ['1990-12-26', '2026-12-26'],
      ] as const) {
        const [row] =
          await tx`select extract(year from age(${on}::date::timestamp, ${born}::date::timestamp))::int as years`;
        expect(row!.years).toBe(
          calculateAgeInCairo(born, new Date(`${on}T12:00:00Z`)),
        );
      }
      for (const who of [f.trainerB.userId, f.salesA.userId, me.auth_user_id])
        expect(await read(who, asking)).toEqual(notFound);
    });
  });
});
