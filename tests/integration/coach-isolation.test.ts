import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { FAR_GYM as NOT_MINE, ownerGym } from './owner-gym-fixture';

/** Every new read, asked about a gym the coach has no membership in (20270331010100-010500). */
const db = sql();
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
type Tx = TransactionSql;
const undo = new Error('undo');

const calls = [
  'coach_overdue_forms($1::uuid)',
  'coach_leaderboard_month($1::uuid)',
  `coach_client_place($1::uuid, '{"search_tokens":[],"filters":{},"sort":{"field":"urgency","direction":"asc"},"page":{"limit":15,"cursor":null}}')`,
  'coach_client_rows($1::uuid, array[$2]::uuid[])',
  'coach_client_file($1::uuid, $2::uuid)',
  'coach_client_terms($1::uuid, $2::uuid, $2::uuid)',
  'coach_client_readings($1::uuid, $2::uuid, current_date)',
  'coach_client_answers($1::uuid, $2::uuid, array[$2]::uuid[])',
  'coach_client_has_checkin($1::uuid, $2::uuid, $2::uuid)',
];

describe('a gym the coach does not belong to', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('gives nothing through any door', async () => {
    await expect(
      db.begin(async (tx: Tx) => {
        const [gym] = await tx`select
          (select count(*)::int from public.workspaces where id = ${NOT_MINE}) as there,
          (select count(*)::int from public.workspace_memberships where workspace_id = ${NOT_MINE} and user_id = ${KARIM}) as member,
          (select id from public.clients where workspace_id = ${NOT_MINE} limit 1) as client`;
        expect([gym!.there, gym!.member]).toEqual([1, 0]);
        const client = gym!.client ?? KARIM;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: KARIM, role: 'authenticated' })}, true)`;
        await tx.unsafe('set local role authenticated');
        for (const call of calls) {
          const code = await tx
            .savepoint((s) =>
              s.unsafe(
                `select public.${call}`,
                (call.includes('$2')
                  ? [NOT_MINE, client]
                  : [NOT_MINE]) as never,
              ),
            )
            .then(
              () => null,
              (e: { code: string }) => e.code,
            );
          expect([call, code]).toEqual([call, '42501']);
        }
        throw undo;
      }),
    ).rejects.toBe(undo);
  });
});
