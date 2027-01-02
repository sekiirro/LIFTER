import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { COACH, GYM, OTHER_GYM, ownerGym } from './owner-gym-fixture';

const db = sql();
const undo = new Error('undo_coach_client_place_parity');

beforeAll(ownerGym);
afterAll(() => db.end());

describe('coach_client_place candidate pushdown semantic parity (20270331022050)', () => {
  it('matches po_client_list + coach_client_match identically across empty, selective, broad, no-match, fuzzy, phone, and multi-gym queries', async () => {
    let caught: unknown;
    try {
      await db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: COACH, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;

        const queries = [
          { label: 'empty', search_tokens: [], filters: {} },
          { label: 'arabic-selective', search_tokens: ['سلمى'], filters: {} },
          { label: 'english-broad', search_tokens: ['Test'], filters: {} },
          { label: 'fuzzy-typo', search_tokens: ['Salmaa'], filters: {} },
          { label: 'partial-phone', search_tokens: ['777777'], filters: {} },
          {
            label: 'username-handle',
            search_tokens: ['@ownergym3'],
            filters: {},
          },
          {
            label: 'no-match',
            search_tokens: ['zzzznotfound999'],
            filters: {},
          },
          {
            label: 'status-filtered',
            search_tokens: ['Test'],
            filters: { status: ['active'] },
          },
          {
            label: 'trainer-filtered',
            search_tokens: ['Test'],
            filters: { trainerIds: [COACH] },
          },
        ];

        for (const q of queries) {
          const fullQuery = {
            search_tokens: q.search_tokens,
            filters: q.filters,
            sort: { field: 'urgency', direction: 'asc' },
            page: { limit: 10, cursor: null },
          };

          const [placeRes] = await tx`
          select public.coach_client_place(${GYM}::uuid, ${tx.json(fullQuery)}, null, 0, true) as res
        `;
          expect(placeRes?.res?.status, q.label).toBe('ok');

          // Compare against reference po_client_list joined with coach_client_match
          await tx.unsafe('reset role');
          const refQuery = {
            ...fullQuery,
            search_tokens: [],
            filters: { ...fullQuery.filters, workspaceIds: [GYM] },
          };
          let expectedIds: string[];
          if (q.search_tokens.length === 0) {
            const rows = await tx`
            select x.id
            from app_private.po_client_list(${tx.json(refQuery)}) x
            order by x.sort_key asc, x.id asc
          `;
            expectedIds = rows.map((r) => String(r.id));
          } else {
            const rows = await tx`
            with m as (select * from app_private.coach_client_match(${GYM}::uuid, ${tx.json(q.search_tokens)}))
            select x.id
            from app_private.po_client_list(${tx.json(refQuery)}) x
            join m on m.id = x.id
            order by m.rank asc, x.sort_key asc, x.id asc
          `;
            expectedIds = rows.map((r) => String(r.id));
          }
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: COACH, role: 'authenticated' })}, true)`;
          await tx`set local role authenticated`;

          const actualTotal = Number(placeRes!.res.total);
          const actualIds = (
            placeRes!.res.clients as Array<{ clientId: string }>
          ).map((c) => c.clientId);
          expect(actualTotal, `${q.label} total`).toBe(expectedIds.length);
          expect(actualIds, `${q.label} page 0 IDs`).toEqual(
            expectedIds.slice(0, 10),
          );
        }

        // Verify `me` still resolves on a no-match search when p_client is passed
        await tx.unsafe('reset role');
        const [someClient] = await tx`
        select id from public.clients where workspace_id = ${GYM}::uuid and deletion_state = 'active' order by id limit 1
      `;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: COACH, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        const noMatchWithClient = {
          search_tokens: ['zzzznotfound999'],
          filters: {},
          sort: { field: 'urgency', direction: 'asc' },
          page: { limit: 10, cursor: null },
        };
        const [meRes] = await tx`
        select public.coach_client_place(${GYM}::uuid, ${tx.json(noMatchWithClient)}, ${someClient!.id}::uuid, 0, true) as res
      `;
        expect(meRes?.res?.status).toBe('ok');
        expect(meRes?.res?.total).toBe(0);
        expect(meRes?.res?.clients).toEqual([]);
        expect(meRes?.res?.me).toBeTruthy();

        // Multi-gym boundary: COACH has no membership in OTHER_GYM -> must refuse with 42501
        await expect(
          tx`select public.coach_client_place(${OTHER_GYM}::uuid, ${tx.json(noMatchWithClient)}, null, 0, true)`,
        ).rejects.toMatchObject({ code: '42501' });

        throw undo;
      });
    } catch (err) {
      caught = err;
    }
    if (caught !== undo) throw caught;
  });
});
