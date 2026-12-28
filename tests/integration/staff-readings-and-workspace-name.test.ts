import { randomUUID } from 'node:crypto';
import type { JSONValue, TransactionSql } from 'postgres';
import { describe, expect, it } from 'vitest';
import { createStaff } from './harness';
import { clientContext, graph, probe } from './registration-approval-fixture';

/*
 * Two of the owner's decisions of 2026-12-27, on the real database. Any trainer of the workspace may write down and correct a reading of any of its
 * clients, and the history says who did. And a client's app is headed by the name of their own workspace. Everything is rolled back.
 */
type Tx = TransactionSql;
const as = async <T>(
  tx: Tx,
  user: string,
  run: (sp: Tx) => Promise<T>,
): Promise<T> =>
  (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: 'authenticated' })},true)`;
    await sp`set local role authenticated`;
    const r = await run(sp as Tx);
    await sp`reset role`;
    return r;
  })) as T;
const refused = (p: Promise<unknown>) =>
  expect(p).rejects.toMatchObject({ code: '42501' });
const question = (id: string, more: object) => ({
  id,
  sectionId: 'checkin',
  type: 'number',
  required: false,
  ...more,
});
async function asks(tx: Tx, ws: string, terms: string) {
  const form = randomUUID();
  await tx`insert into public.forms(id,workspace_id,name) values(${form},${ws},'Weekly')`;
  await tx`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status) values(${ws},${form},1,${terms},${tx.json(
    {
      questions: [
        question('workoutAdherence', {
          validation: { min: 0, max: 10, step: 1 },
        }),
        question('dietAdherence', { validation: { min: 0, max: 10, step: 1 } }),
        question('bodyWeight', {
          unit: { en: 'kg', ar: 'كجم' },
          validation: { min: 20, max: 400 },
          title: { en: 'Body weight', ar: 'الوزن' },
        }),
      ],
    } as JSONValue,
  )},'published')`;
  return form;
}
type Readings = {
  today: string;
  asked: { id: string; min: number; max: number }[];
  story: {
    kind: string;
    was: number | null;
    by: string | null;
    client: boolean;
  }[];
};

describe('readings written by staff', () => {
  it('any trainer of the workspace adds and corrects, named, while they are one', async () => {
    const f = await clientContext(),
      other = await createStaff('trainer', 'reading-other');
    await probe(async (tx) => {
      const ids = await graph(tx, f),
        ws = f.wsA.id,
        c = ids.client;
      await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by) values(${ws},${other.userId},${f.po.userId})`;
      await tx`update public.staff_profiles set display_name='Nour Adel' where user_id=${other.userId}`;
      const terms = `f23-${randomUUID()}`;
      await tx`insert into app_private.terms_policy_versions(version,policy_kind,status) values(${terms},'terms','published')`;
      const form = await asks(tx, ws, terms);
      const [set] = await as(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select public.configure_weekly_checkin_form(${ws},${form},1) as r`,
      );
      expect(set!.r).toMatchObject({ status: 'configured' });
      const look = async (user: string) =>
        (
          await as(
            tx,
            user,
            (sp) => sp`select public.staff_client_readings(${ws},${c}) as r`,
          )
        )[0]!.r as Readings;
      const add = (user: string, value: number, day: string) =>
        as(
          tx,
          user,
          (sp) =>
            sp`select public.record_client_measurement(${ws},${c},'bodyWeight',${value},${day}::date) as r`,
        );
      // This trainer does not coach the client.
      const [mine] =
        await tx`select count(*)::int as n from public.client_trainer_assignments where client_id=${c} and trainer_user_id=${other.userId}`;
      expect(mine!.n).toBe(0);
      const first = await look(other.userId);
      expect(first.asked).toEqual([
        expect.objectContaining({ id: 'bodyWeight', min: 20, max: 400 }),
      ]);
      expect(first.story).toEqual([]);
      const wrote = (await add(other.userId, 90, first.today))[0]!.r as {
        status: string;
        measurement_id: string;
      };
      expect(wrote.status).toBe('recorded');
      expect((await add(other.userId, 91, first.today))[0]!.r).toMatchObject({
        status: 'taken',
      });
      expect((await add(other.userId, 900, first.today))[0]!.r).toEqual({
        status: 'invalid',
      });
      // Another trainer corrects it: the first number and both names stay.
      const [version] =
        await tx`select updated_at::text as at from public.progress_measurements where id=${wrote.measurement_id}`;
      const fix = (user: string, value: number) =>
        as(
          tx,
          user,
          (sp) =>
            sp`select public.correct_progress_measurement(${ws},${wrote.measurement_id},${value},${version!.at}::text::timestamptz) as r`,
        );
      expect((await fix(f.trainerA.userId, 89.5))[0]!.r).toMatchObject({
        status: 'corrected',
      });
      const story = (await look(other.userId)).story;
      expect(story.map((s) => [s.kind, s.was, s.client])).toEqual([
        ['added', null, false],
        ['changed', 90, false],
      ]);
      expect(story[0]!.by).toBe('Nour Adel');
      expect(story[1]!.by).toBeTruthy();
      expect(story[1]!.by).not.toBe('Nour Adel');
      // A client who is not approved: nothing is asked, and nothing is written.
      await tx`set local session_replication_role=replica`;
      await tx`update public.clients set approval_state='rejected' where id=${c}`;
      expect((await look(other.userId)).asked).toEqual([]);
      expect((await add(other.userId, 88, first.today))[0]!.r).toEqual({
        status: 'closed',
      });
      await tx`update public.clients set approval_state='approved' where id=${c}`;
      await tx`set local session_replication_role=origin`;
      // Not Sales, not another workspace's trainer, and not this one after they left.
      for (const user of [f.salesA.userId, f.trainerB.userId]) {
        await refused(look(user));
        await refused(add(user, 88, first.today));
      }
      await tx`set local session_replication_role=replica`;
      await tx`update public.workspace_memberships set revoked_at=clock_timestamp(),revoked_by=${f.po.userId} where workspace_id=${ws} and user_id=${other.userId}`;
      await tx`set local session_replication_role=origin`;
      await refused(look(other.userId));
      await refused(add(other.userId, 88, first.today));
      await refused(fix(other.userId, 88));
    });
  });
});

describe("the name at the top of a client's app", () => {
  it('is what their own workspace published, or its plain name, and only for them', async () => {
    const f = await clientContext();
    await probe(async (tx) => {
      const ids = await graph(tx, f),
        ws = f.wsA.id;
      const [c] =
        await tx`select auth_user_id as id from public.clients where id=${ids.client}`;
      const read = async (user: string) =>
        (
          await as(
            tx,
            user,
            (sp) => sp`select public.client_workspace_name_read() as r`,
          )
        )[0]!.r;
      const [plain] =
        await tx`select name from public.workspaces where id=${ws}`;
      expect(await read(c!.id)).toEqual({
        status: 'ok',
        name: plain!.name,
        en: '',
        ar: '',
      });
      const v = randomUUID();
      await tx`set local session_replication_role=replica`;
      await tx`insert into app_private.branding_published_versions(workspace_id,id,sequence,fields,published_by,published_at) values(${ws},${v},1,${tx.json({ name: { en: ' Iron House ', ar: 'بيت الحديد' } })},${f.po.userId},clock_timestamp())`;
      await tx`insert into app_private.branding_current_publications(workspace_id,version_id) values(${ws},${v})`;
      await tx`set local session_replication_role=origin`;
      expect(await read(c!.id)).toEqual({
        status: 'ok',
        name: plain!.name,
        en: 'Iron House',
        ar: 'بيت الحديد',
      });
      // It is the same while they wait, and after a rejection.
      await tx`set local session_replication_role=replica`;
      for (const s of ['pending-approval', 'rejected']) {
        await tx`update public.clients set approval_state=${s} where id=${ids.client}`;
        expect(await read(c!.id)).toMatchObject({ en: 'Iron House' });
      }
      await tx`set local session_replication_role=origin`;
      expect(await read(f.woA.userId)).toEqual({ status: 'not_permitted' });
      expect(await read(f.trainerB.userId)).toEqual({
        status: 'not_permitted',
      });
    });
  });
});
