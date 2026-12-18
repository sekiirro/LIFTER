import { afterAll, describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { sql } from './harness';
import { clientContext } from './registration-approval-fixture';

const db = sql();
afterAll(() => db.end());

type Tx = TransactionSql;

async function asUser<T>(tx: Tx, userId: string, run: (sp: Tx) => Promise<T>) {
  return (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
    await sp`set local role authenticated`;
    try {
      return await run(sp as Tx);
    } finally {
      await sp`reset role`;
    }
  })) as T;
}

async function denied(
  tx: Tx,
  userId: string,
  run: (sp: Tx) => Promise<unknown>,
) {
  await expect(asUser(tx, userId, run)).rejects.toMatchObject({
    code: '42501',
  });
}

describe('WO trainer check-ins access remediation', () => {
  it('allows a WO to read its workspace queue and denies foreign workspaces', async () => {
    const own = await clientContext();
    const foreign = await clientContext();

    await db.begin(async (tx) => {
      const [todayRow] = await tx`
        select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
      `;
      const today = todayRow!.today as string;
      const readQueue = (actorId: string, workspaceId: string) =>
        asUser(
          tx,
          actorId,
          (sp) =>
            sp`select * from public.get_workforce_checkin_review_queue(
            ${workspaceId},${today}::date,${today}::date,100,0
          )`,
        );

      const ownRows = await readQueue(own.woA.userId, own.wsA.id);
      expect(Array.isArray(ownRows)).toBe(true);

      await denied(
        tx,
        foreign.woA.userId,
        (sp) =>
          sp`select * from public.get_workforce_checkin_review_queue(
          ${own.wsA.id},${today}::date,${today}::date,100,0
        )`,
      );

      const trainerRows = await asUser(
        tx,
        own.trainerA.userId,
        (sp) =>
          sp`select * from public.get_trainer_checkins(
          ${own.wsA.id},${today}::date,${today}::date,100,0
        )`,
      );
      expect(Array.isArray(trainerRows)).toBe(true);

      const poRows = await asUser(
        tx,
        own.po.userId,
        (sp) =>
          sp`select * from public.get_trainer_checkins(
          ${own.wsA.id},${today}::date,${today}::date,100,0
        )`,
      );
      expect(Array.isArray(poRows)).toBe(true);

      await denied(
        tx,
        own.woA.userId,
        (sp) =>
          sp`select * from public.p7_list_followup_disputes(${own.wsA.id},50,null,null)`,
      );
      await denied(
        tx,
        own.woA.userId,
        (sp) =>
          sp`select public.resolve_workforce_checkin_dispute(
          ${own.wsA.id},${'00000000-0000-4000-8000-000000000001'}::uuid,
          'valid',null,${'00000000-0000-4000-8000-000000000002'}::uuid
        )`,
      );

      const poDisputes = await asUser(
        tx,
        own.po.userId,
        (sp) =>
          sp`select * from public.p7_list_followup_disputes(${own.wsA.id},50,null,null)`,
      );
      expect(poDisputes).toEqual([]);

      await denied(
        tx,
        own.trainerA.userId,
        (sp) =>
          sp`select * from public.p7_list_followup_disputes(${own.wsA.id},50,null,null)`,
      );
      await denied(
        tx,
        own.trainerA.userId,
        (sp) =>
          sp`select public.resolve_workforce_checkin_dispute(
          ${own.wsA.id},${'00000000-0000-4000-8000-000000000001'}::uuid,
          'valid',null,${'00000000-0000-4000-8000-000000000002'}::uuid
        )`,
      );
    });
  });
});
