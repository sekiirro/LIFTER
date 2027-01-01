import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { coachPlaceFrom } from '../../lib/client-file/coach-read.server';
import { sql } from './harness';
import { FAR_GYM, GYM, OWNER, COACH, ownerGym } from './owner-gym-fixture';

/** The coach's client search (20270331021400). Clients of the gym get made-up names, numbers and handles, all rolled back. */
vi.mock('server-only', () => ({}));
const db = sql();
type Tx = TransactionSql;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
  await tx.unsafe('set local role authenticated');
};

/* key: name, phone, telegram, username, code */
const PEOPLE = {
  lifts: [
    'Mona Qzvi',
    '+201093345678',
    'Qzv_Lifts',
    'qzvlifts.user',
    'QZVWAAAA',
  ],
  saudi: [
    'Mona Qzvo',
    '+966593345678',
    'other_qzw',
    'qzwother.user',
    'QZWWAAAA',
  ],
  arabic: [
    'أحمد فاطمة يحيى قزوين',
    '+201193345679',
    null,
    'qzarabic.user',
    'QZARAAAA',
  ],
  mariam: ['Mariam Qzadel', '+201293345671', null, 'qzfirst.user', 'QZMAAAAA'],
  maryam: ['Maryam Qzadel', '+201293345672', null, 'qzsecond.user', 'QZMBAAAA'],
  twinA: ['Twin Qztwin', '+201293345673', null, 'qztwina.user', 'QZTAAAAA'],
  twinB: ['Twin Qztwin', '+201293345674', null, 'qztwinb.user', 'QZTBAAAA'],
} as const;
type Who = keyof typeof PEOPLE;

type Scene = {
  ids: Record<Who, string>;
  name: (id: string) => string;
  ask: (
    entries: string[],
    more?: {
      filters?: J;
      client?: string | null;
      page?: number;
      limit?: number;
      ranked?: boolean;
    },
  ) => Promise<J>;
  /** The made-up people an entry finds, in the order of the list; every page of it. */
  found: (entries: string[], more?: { ranked?: boolean }) => Promise<string[]>;
};

const scene = async (tx: Tx): Promise<Scene> => {
  await tx.unsafe('set local session_replication_role = replica');
  const free = await tx`select id from public.clients
    where workspace_id = ${GYM} and deletion_state = 'active' and approval_state = 'approved' order by created_at, id limit ${Object.keys(PEOPLE).length}`;
  const ids = {} as Record<Who, string>;
  for (const [
    i,
    [key, [name, phone, telegram, username, code]],
  ] of Object.entries(PEOPLE).entries()) {
    ids[key as Who] = free[i]!.id as string;
    await tx`update public.clients set name = ${name}, phone_e164 = ${phone}, telegram_username = ${telegram},
      username_normalized = ${username}, client_code = ${code} where id = ${free[i]!.id as string}`;
  }
  await tx`update public.clients set email_normalized = 'qzsecret.box@example.test' where id = ${ids.lifts}`;
  await tx.unsafe('set local session_replication_role = origin');
  const byId = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
  const ask: Scene['ask'] = async (entries, more = {}) => {
    await as(tx, COACH);
    const q = {
      search_tokens: entries,
      filters: more.filters ?? {},
      sort: { field: 'urgency', direction: 'asc' },
      page: { limit: more.limit ?? 100, cursor: null },
    };
    const args = [
      GYM,
      tx.json(q as never) as never,
      more.client ?? null,
      more.page ?? 0,
    ];
    // Left out means ranked: the call of an app that does not know the parameter.
    const [r] = await tx.unsafe(
      `select public.coach_client_place($1::uuid, $2::jsonb, $3::uuid, $4::int${more.ranked === undefined ? '' : `, ${more.ranked}`}) as v`,
      args,
    );
    return r!.v as J;
  };
  const found: Scene['found'] = async (entries, more = {}) => {
    const answer = await ask(entries, more);
    expect(answer.status).toBe('ok');
    expect(answer.total).toBe(answer.clients.length);
    return answer.clients.map((c: J) => byId[c.clientId] ?? 'someone else');
  };
  return { ids, name: (id) => byId[id] ?? 'someone else', ask, found };
};

const sorted = (x: string[]) => [...x].sort();

describe('the coach’s client search', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('reads every written form of a number, and keeps country codes apart', async () => {
    await inRollback(async (tx) => {
      const { found } = await scene(tx);
      for (const entry of [
        '01093345678',
        '+201093345678',
        '201093345678',
        '00201093345678',
        '٠١٠٩٣٣٤٥٦٧٨',
        '۰۱۰۹۳۳۴۵۶۷۸',
        '010 9334 5678',
        '010-9334-5678',
        '(+20) 109.334.5678',
      ])
        expect([entry, await found([entry])]).toEqual([entry, ['lifts']]);
      expect(await found(['0109334'])).toContain('lifts');
      expect(sorted(await found(['93345678']))).toEqual(
        expect.arrayContaining(['lifts', 'saudi']),
      );
      expect(await found(['0593345678'])).toEqual(['saudi']);
      // Digits that begin with zeros are also a part from inside a number; '+' says the start, and nothing else.
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.clients set phone_e164 = '+201298700020' where phone_e164 = '+201293345671'`;
      await tx.unsafe('set local session_replication_role = origin');
      for (const entry of ['00020', '0002', '٠٠٠٢٠'])
        expect([entry, await found([entry])]).toEqual([entry, ['mariam']]);
      expect(await found(['+00020'])).toEqual([]);
      // Fewer than three digits are never a number.
      expect(await found(['93'])).not.toContain('lifts');
    });
  });

  it('reads handles and links, and only handles after “@” or a link', async () => {
    await inRollback(async (tx) => {
      const { found } = await scene(tx);
      for (const entry of [
        '@Qzv_Lifts',
        't.me/qzv_lifts',
        'https://t.me/qzv_lifts?x=1',
        'telegram.me/qzv_lifts/',
      ])
        expect([entry, await found([entry])]).toEqual([entry, ['lifts']]);
      expect(await found(['qzv_l'])).toEqual(['lifts']);
      expect(await found(['qzfirst.us'])).toEqual(['mariam']);
      expect(await found(['@qzv_lifst'])).toEqual([]);
      expect(await found(['@Qzvi'])).toEqual([]);
      expect(await found(['qzwwa'])).toEqual(['saudi']);
    });
  });

  it('folds Arabic spelling, takes words in any order and finds one letter', async () => {
    await inRollback(async (tx) => {
      const { found } = await scene(tx);
      for (const entry of [
        'احمد قزوين',
        'أحمد قزوين',
        'إحمد قزوين',
        'أَحْمَد قزوين',
        'احـمد قزوين',
        'فاطمه قزوين',
        'يحيي قزوين',
        'قزوين احمد',
      ])
        expect([entry, await found([entry])]).toEqual([entry, ['arabic']]);
      for (const entry of ['qzadel mariam', 'mariam   qzadel', 'MARIAM qza'])
        expect([entry, (await found([entry]))[0]]).toEqual([entry, 'mariam']);
      // Two entries: both must be found (exact match first; 'qzvo' also fuzzy-matches 'qzvi' by 1 letter).
      expect(await found(['mona', 'qzwwa'])).toEqual(['saudi']);
      expect(await found(['m'])).toEqual(
        expect.arrayContaining(['lifts', 'saudi', 'mariam', 'maryam']),
      );
      expect(await found(['م'])).toContain('arabic');
    });
  });

  it('forgives one letter in a longer word of a name, after the exact ones', async () => {
    await inRollback(async (tx) => {
      const { found } = await scene(tx);
      // exact first, one letter off after; and the other way round
      expect(await found(['mariam qzadel'])).toEqual(['mariam', 'maryam']);
      expect(await found(['maryam qzadel'])).toEqual(['maryam', 'mariam']);
      for (const entry of ['mriam qzadel', 'mraiam qzadel', 'mariaam qzadel'])
        expect([entry, await found([entry])]).toEqual([entry, ['mariam']]);
      expect(await found(['mrym qzadel'])).toEqual([]);
      expect(await found(['mona qzadel'])).toEqual([]);
      // never in handles
      expect(await found(['@qzv_lfts'])).toEqual([]);
    });
  });

  it('takes odd text as it is, never as “anybody”', async () => {
    await inRollback(async (tx) => {
      const { ask } = await scene(tx);
      const all = (await ask([])).total as number;
      for (const entry of ['%', '_', '\\', "'", '😀', 'q'.repeat(100)]) {
        const answer = await ask([entry]);
        expect([entry, answer.status]).toEqual([entry, 'ok']);
        expect([entry, answer.total < all]).toEqual([entry, true]);
      }
    });
  });

  it('never finds by email, by a colleague or by another gym', async () => {
    await inRollback(async (tx) => {
      const { ask } = await scene(tx);
      const nothing = async (entry: string) => {
        const said = { ...(await ask([entry])) } as Record<string, unknown>;
        delete said.as_of;
        return said;
      };
      const invented = await nothing('zzzzzzzz@nowhere.invalid');
      expect(invented.total).toBe(0);
      for (const entry of [
        'qzsecret.box@example.test',
        'qzsecret.box',
        'Yasmin Ali',
        '2bc0d8c9-180e-44ca-bb2b-49bb8d5c0218',
        '+201199999999',
        'Far Client',
        'FARCLNT2',
      ])
        expect([entry, await nothing(entry)]).toEqual([entry, invented]);
      await as(tx, COACH);
      const code = await tx
        .savepoint((s) =>
          s.unsafe(
            `select public.coach_client_place($1::uuid, '{"search_tokens":["far"],"filters":{},"sort":{"field":"urgency","direction":"asc"},"page":{"limit":15,"cursor":null}}')`,
            [FAR_GYM],
          ),
        )
        .then(
          () => null,
          (e: { code: string }) => e.code,
        );
      expect(code).toBe('42501');
    });
  });

  it('keeps one order for pages, place, previous and next, and a chosen sort wins', async () => {
    await inRollback(async (tx) => {
      const { ids, ask, found, name } = await scene(tx);
      const both = await found(['qztwin']);
      expect(sorted(both)).toEqual(['twinA', 'twinB']);
      const one = await ask(['qztwin'], { limit: 1 });
      const two = await ask(['qztwin'], { limit: 1, page: 1 });
      expect([one.total, two.total]).toEqual([2, 2]);
      expect([one, two].map((a) => name(a.clients[0].clientId))).toEqual(both);
      const first = await ask(['qztwin'], { client: ids[both[0] as Who] });
      expect([first.position, first.prev, name(first.next.id)]).toEqual([
        1,
        null,
        both[1],
      ]);
      const last = await ask(['qztwin'], { client: ids[both[1] as Who] });
      expect([last.position, name(last.prev.id), last.next]).toEqual([
        2,
        both[0],
        null,
      ]);
      // A chosen sort: the list without words, narrowed, in its own order; best match no longer goes first.
      const plain = (await ask([])).clients.map((c: J) => name(c.clientId));
      const wanted = ['mariam', 'maryam'];
      expect(await found(['maryam qzadel'], { ranked: false })).toEqual(
        plain.filter((n: string) => wanted.includes(n)),
      );
      expect(await found(['mariam qzadel'], { ranked: false })).toEqual(
        await found(['maryam qzadel'], { ranked: false }),
      );
    });
  });

  it('only narrows: filters and Mine stay, and the owners search as before', async () => {
    await inRollback(async (tx) => {
      const { ids, ask } = await scene(tx);
      const mine = await ask(['qz'], { filters: { trainerIds: [COACH] } });
      const everyone = await ask(['qz']);
      expect(mine.total).toBeLessThanOrEqual(everyone.total);
      await tx.unsafe('reset role');
      const [own] =
        await tx`select count(*)::int as n from public.client_trainer_assignments
        where trainer_user_id = ${COACH} and ended_at is null and client_id = any(${Object.values(ids)})`;
      expect(mine.total).toBe(own!.n);
      await as(tx, OWNER);
      const [r] = await tx`select public.wo_client_place(${GYM}::uuid,
        '{"search_tokens":["01093345678"],"filters":{},"sort":{"field":"urgency","direction":"asc"},"page":{"limit":15,"cursor":null}}'::jsonb, null, 0) as v`;
      expect((r!.v as J).total).toBe(0);
    });
  });

  it('says the months a package was sold in beside the rows, never inside them', async () => {
    await inRollback(async (tx) => {
      const { ids, ask } = await scene(tx);
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      // Ninety days, once sold as three months and once as days.
      const version = async (who: Who, n: number, months: number | null) => {
        await tx`insert into public.package_versions select (jsonb_populate_record(v, jsonb_build_object(
            'id', gen_random_uuid(), 'version', ${n}::int, 'duration_days', 90, 'duration_months', ${months}::int))).*
          from public.package_versions v join public.clients c on c.package_version_id = v.id where c.id = ${ids[who]}`;
        const [v] =
          await tx`select n.id from public.package_versions n join public.package_versions o on o.offer_id = n.offer_id
          join public.clients c on c.package_version_id = o.id where c.id = ${ids[who]} and n.version = ${n}`;
        await tx`update public.subscriptions set package_version_id = ${v!.id as string} where client_id = ${ids[who]}`;
      };
      await version('mariam', 901, 3);
      await version('maryam', 902, null);
      await tx.unsafe('set local session_replication_role = origin');
      for (const entries of [['qzadel'], []]) {
        const answer = await ask(entries);
        const row = (who: Who) =>
          answer.clients.find((c: J) => c.clientId === ids[who]);
        expect([
          row('mariam').purchasedDuration,
          row('maryam').purchasedDuration,
        ]).toEqual([90, 90]);
        expect([answer.months[ids.mariam], answer.months[ids.maryam]]).toEqual([
          3,
          undefined,
        ]);
        expect(Object.keys(row('mariam'))).not.toContain('months');
        // The app's own reader takes every row and passes over the key beside them.
        expect(coachPlaceFrom(answer)).toMatchObject({ total: answer.total });
      }
    });
  });

  it('passes over an entry with nothing in it, which never means “anybody”', async () => {
    await inRollback(async (tx) => {
      const { ask, found } = await scene(tx);
      const order = (a: J) => a.clients.map((c: J) => c.clientId);
      const plain = await ask([]);
      for (const entry of [
        '@',
        't.me/',
        'https://t.me/',
        '@/',
        '\u200f\u200e',
        '\u200b',
      ]) {
        const answer = await ask([entry]);
        expect([entry, answer.total, order(answer)]).toEqual([
          entry,
          plain.total,
          order(plain),
        ]);
        // Beside a real entry it changes nothing.
        expect(await found([entry, 'qztwin'])).toEqual(await found(['qztwin']));
      }
    });
  });

  it('reads odd names, and a client with no handle', async () => {
    await inRollback(async (tx) => {
      const { ids, found } = await scene(tx);
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      // Several spaces; digits in the name; a name the folding leaves empty; no username and no Telegram. (A client always
      // has a name and a phone: the table asks for both.)
      await tx`update public.clients set name = '  Qzsp    Several   Spaces ' where id = ${ids.mariam}`;
      await tx`update public.clients set name = 'Qzdg Client2031 77' where id = ${ids.maryam}`;
      await tx`update public.clients set name = '***' where id = ${ids.twinA}`;
      await tx`update public.clients set username_normalized = null, telegram_username = null where id = ${ids.twinB}`;
      await tx.unsafe('set local session_replication_role = origin');
      expect(await found(['spaces   qzsp'])).toEqual(['mariam']);
      expect(await found(['qzsp several spaces'])).toEqual(['mariam']);
      expect(await found(['qzspseveral'])).toEqual([]);
      expect(await found(['qzdg 2031'])).toEqual(['maryam']);
      expect(await found(['client2031'])).toEqual(['maryam']);
      expect(await found(['qzdg 2032'])).toEqual([]);
      expect(await found(['***'])).toEqual(['twinA']);
      expect(await found(['twin qztwin'])).toEqual(['twinB']);
      expect(await found(['+201293345674'])).toEqual(['twinB']);
      expect(await found(['QZTBAAAA'])).toEqual(['twinB']);
      expect(await found(['qztwinb.user'])).toEqual([]);
    });
  });

  it('keeps one order across the edge of a page, with equal ranks', async () => {
    await inRollback(async (tx) => {
      const { ask } = await scene(tx);
      const order = (a: J) => a.clients.map((c: J) => c.clientId as string);
      for (const ranked of [true, false]) {
        const whole = order(await ask(['qz'], { ranked }));
        expect(whole.length).toBeGreaterThan(4);
        const paged: string[] = [];
        for (let page = 0; page * 2 < whole.length; page++)
          paged.push(...order(await ask(['qz'], { ranked, limit: 2, page })));
        expect(paged).toEqual(whole);
        for (const [i, id] of whole.entries()) {
          const at = await ask(['qz'], { ranked, limit: 2, client: id });
          expect([
            at.position,
            at.prev?.id ?? null,
            at.next?.id ?? null,
          ]).toEqual([i + 1, whole[i - 1] ?? null, whole[i + 1] ?? null]);
        }
      }
    });
  });
});
