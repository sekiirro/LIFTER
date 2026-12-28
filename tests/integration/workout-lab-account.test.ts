import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type postgres from 'postgres';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from './client-notes-fixture';

/* 20270315000000: a coach's own keys, numbers and likes follow the person, and a published version keeps the name it went
   out with. Every case is rolled back. */
type Tx = postgres.TransactionSql;
type Json = postgres.JSONValue;
let fixture: ClientNotesFixture;
let clientUser: string;
const ROLLBACK = 'workout_lab_account_rollback';

beforeAll(async () => {
  fixture = await clientNotesFixture();
  const [row] =
    await fixture.db`select auth_user_id from public.clients where id=${fixture.clientId}`;
  clientUser = row!.auth_user_id as string;
});
afterAll(async () => fixture?.close());

const as = async (tx: Tx, id: string) => {
  await tx`select set_config('role', 'authenticated', true)`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: 'authenticated' })}, true)`;
};
const alone = (tx: Tx) => tx`select set_config('role', 'postgres', true)`;
const once = (body: (tx: Tx) => Promise<void>) =>
  expect(
    fixture.db.begin(async (tx) => {
      await body(tx);
      throw new Error(ROLLBACK);
    }),
  ).rejects.toThrow(ROLLBACK);
const refused = async (
  tx: Tx,
  code: string,
  run: (point: Tx) => Promise<unknown>,
) =>
  expect(
    tx.savepoint((point) => run(point as unknown as Tx)),
  ).rejects.toMatchObject({ code });

describe('what a coach keeps for themselves', () => {
  const own = {
    keys: { undo: 'Q', redo: null },
    singles: false,
    learn: true,
    presets: null,
    taste: { liked: ['a'], hidden: [], swapped: {}, dismissed: [] },
    notFor: {},
    settings: { hours: 48 },
  };
  const save = async (tx: Tx, settings: Json, version: number) =>
    (
      await tx`select public.save_coach_workout_lab_settings(${tx.json(settings)}, ${version}) as answer`
    )[0]!.answer as { status: string; version: number; settings?: Json };

  it('is one row for the person, seen by nobody else, and the older of two saves loses', () =>
    once(async (tx) => {
      const { trainerA, trainerB } = fixture.context;
      await as(tx, trainerA.userId);
      expect(await save(tx, own, 0)).toEqual({ status: 'ok', version: 1 });
      /* A second device that never read it. */
      expect(await save(tx, {}, 0)).toEqual({
        status: 'stale_version',
        version: 1,
        settings: own,
      });
      expect(await save(tx, { ...own, presets: [] }, 1)).toEqual({
        status: 'ok',
        version: 2,
      });
      expect(await save(tx, own, 1)).toMatchObject({
        status: 'stale_version',
        version: 2,
      });
      await as(tx, trainerB.userId);
      expect(await tx`select 1 from public.coach_workout_lab_settings`).toEqual(
        [],
      );
      expect(await save(tx, own, 0)).toEqual({ status: 'ok', version: 1 });
    }));
  it('takes nothing it does not know, and nothing from a client or around the function', () =>
    once(async (tx) => {
      await as(tx, fixture.context.trainerA.userId);
      for (const wrong of [
        { other: {} },
        { keys: [] },
        { singles: 'yes' },
        { presets: {} },
        [],
      ] as Json[])
        await refused(tx, '22023', (point) => save(point, wrong, 0));
      await refused(tx, '22023', (point) =>
        save(point, { taste: { liked: ['x'.repeat(262144)] } }, 0),
      );
      await refused(
        tx,
        '42501',
        (point) =>
          point`insert into public.coach_workout_lab_settings (user_id) values (${fixture.context.trainerA.userId})`,
      );
      await as(tx, clientUser);
      await refused(tx, '42501', (point) => save(point, own, 0));
    }));
});

describe('the name a plan goes out with', () => {
  it('stays with the version it was published with', () =>
    once(async (tx) => {
      const { trainerA } = fixture.context,
        { workspaceId, clientId } = fixture;
      await as(tx, trainerA.userId);
      const plan = (
        await tx`select public.create_plan_draft(${workspaceId}, ${clientId}, 'workout', ${tx.json({ schema_version: 1, days: [] })}, ${randomUUID()}) as id`
      )[0]!.id as string;
      const name = (title: string) =>
        tx`select public.set_workout_plan_label(${workspaceId}, ${plan}, ${title}, null, false, false)`;
      /* The table's own writer; publishing asks for a subscription and an intake, which are tested where they belong. */
      const publish = async (n: number) => {
        await alone(tx);
        const [row] = await tx`
          insert into public.plan_revisions (id, workspace_id, plan_id, revision_number, source_draft_version, plan_kind, content, authored_by, title)
          select gen_random_uuid(), workspace_id, plan_id, ${n}, draft_version, 'workout', content, ${trainerA.userId}, 'not this one'
          from public.plan_drafts where plan_id = ${plan} returning title`;
        await as(tx, trainerA.userId);
        return row!.title as string | null;
      };
      expect(await publish(1)).toBeNull();
      await name('  علوي / سفلي ');
      expect(await publish(2)).toBe('علوي / سفلي');
      await name('Block B');
      expect(
        await tx`select title from public.plan_revisions where plan_id = ${plan} order by revision_number`,
      ).toEqual([{ title: null }, { title: 'علوي / سفلي' }]);
    }));
});
