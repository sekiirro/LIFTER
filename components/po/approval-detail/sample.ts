/**
 * SAMPLE DATA for the registration review prototype. Every person, amount and date is invented.
 * It answers like the approvals server: the same questions, refusals and waits. Memory only, nothing leaves the page.
 */
import { cairoIso, shiftDay } from '../../approvals/inbox/format';
import {
  PAGE,
  type Detail,
  type Item,
  type Part,
  type Query,
  type Reading,
  type Receipt,
} from '../../../lib/platform-owner/registration-approvals';
import type { DeckWorkspace } from '../deck/core';
import type { Approval, Ways } from '../approvals/store';
import type { ReviewPort } from './visit';

export const SCENES = [
  'day',
  'full',
  'taken',
  'unsure',
  'changed',
  'suspended',
  'failed',
  'slow',
  'one',
  'dense',
  'long',
  'clear',
] as const;
export type Scene = (typeof SCENES)[number];
export const isScene = (x: string): x is Scene =>
  (SCENES as readonly string[]).includes(x);

export const WS = '10000000-0000-4000-8000-000000000001';
export const WORKSPACE = (scene: Scene): DeckWorkspace => ({
  id: WS,
  label: 'Iron Gym',
  finish: 1,
  clients: 40,
  since: 2025,
  ...(scene === 'suspended' ? { status: 'suspended' as const } : {}),
});

const DAY = 86_400_000;
const id = (n: number) =>
  `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
type Plan = { pkg: string; currency: string; parts: [string, number | null][] };
const P: Record<string, Plan> = {
  strength: {
    pkg: 'Strength and Fitness',
    currency: 'EGP',
    parts: [
      ['150000', 0],
      ['150000', 30],
      ['150000', 60],
    ],
  },
  starter: {
    pkg: 'Move Better Starter',
    currency: 'EGP',
    parts: [['84000', 0]],
  },
  balance: {
    pkg: 'Daily Balance Plan',
    currency: 'EGP',
    parts: [
      ['120000', 0],
      ['60000', 30],
    ],
  },
  abroad: {
    pkg: 'Strength Abroad',
    currency: 'USD',
    parts: [['25200', 0]],
  },
  open: {
    pkg: 'Open Plan',
    currency: 'EGP',
    parts: [
      ['100000', 0],
      ['100000', null],
    ],
  },
  year: {
    pkg: 'International Championship Preparation Programme 24 Weeks',
    currency: 'EGP',
    parts: Array.from({ length: 12 }, (_, i) => [
      i ? '9500050' : '128450075',
      i * 30,
    ]),
  },
};
const parts = (p: Plan): Part[] =>
  p.parts.map(([minor, offset], i) => ({ seq: i + 1, minor, offset }));
const sum = (all: Part[]) =>
  String(all.reduce((n, x) => n + BigInt(x.minor), 0n));

function people(scene: Scene): Detail[] {
  const now = Date.now();
  const today = cairoIso(new Date(now));
  let n = 0;
  const waiting = (
    name: string,
    p: Plan,
    days: number,
    more: Partial<Detail> = {},
  ): Detail => {
    const all = parts(p);
    return {
      id: id(++n),
      name,
      signup: new Date(now - days * DAY).toISOString(),
      tab: 'pending',
      pkg: p.pkg,
      total: sum(all),
      currency: p.currency,
      parts: all,
      receipt: null,
      subscription: null,
      dues: null,
      decided: null,
      started: null,
      leaving: false,
      ...more,
    };
  };
  const approved = (
    name: string,
    p: Plan,
    days: number,
    got: number,
    started: number | null,
  ): Detail => {
    const w = waiting(name, p, days);
    return {
      ...w,
      tab: 'approved',
      receipt: shiftDay(today, -got),
      decided: shiftDay(today, -got),
      subscription: `s-${w.id}`,
      started:
        started === null
          ? null
          : { on: shiftDay(today, -started), by: 'plans' as const },
      dues: w.parts.map((x) => {
        const due =
          x.seq === 1 || started === null || x.offset === null
            ? null
            : shiftDay(today, x.offset - started);
        const paid = x.seq === 1 || (!!due && due < shiftDay(today, -4));
        return {
          seq: x.seq,
          due,
          paid,
          collected: paid ? (x.seq === 1 ? shiftDay(today, -got) : due) : null,
        };
      }),
    };
  };
  const refused = (name: string, p: Plan, days: number): Detail =>
    waiting(name, p, days, {
      tab: 'rejected',
      decided: shiftDay(today, 1 - Math.floor(days)),
    });
  const past = () => [
    approved('Youssef Tarek', P.strength!, 48, 46, 41),
    approved('فريدة نبيل', P.balance!, 12, 11, 8),
    approved('Laila Mahmoud', P.starter!, 6, 4, null),
    refused('Tarek Fathy', P.balance!, 9),
    refused('ياسمين رضا', P.strength!, 21),
  ];
  if (scene === 'clear') return past();
  if (scene === 'one')
    return [waiting('أحمد حسن', P.strength!, 2.2), ...past()];
  if (scene === 'long')
    return [
      waiting(
        'عبد الرحمن محمد عبد الحميد السيد إبراهيم الشرقاوي المنشاوي',
        P.year!,
        63,
      ),
      waiting(
        'Abdelrahman Mohamed Abdelhamid El-Sayed Ibrahim Al-Sharkawy',
        P.year!,
        412,
      ),
      waiting('مي', { ...P.abroad!, pkg: 'Lifetime' }, 0.01),
      ...past(),
    ];
  if (scene === 'dense') {
    const names =
      'أحمد حسن,Salma Adel,عمر خالد,Nour Hassan,مريم سمير,Karim Mostafa,هنا شريف,Mazen Wael,دينا عبد الرحمن,Omar Sherif,مصطفى جمال,Hoda Ezzat,كريم عادل,Rana Ashraf,سيف الدين محمد,Bassel Nabil'.split(
        ',',
      );
    const plans = [P.strength!, P.starter!, P.balance!, P.abroad!, P.open!];
    return [
      ...Array.from({ length: 43 }, (_, i) =>
        waiting(
          names[(i * 5) % names.length]!,
          plans[(i * 3) % plans.length]!,
          9 - i * 0.2,
        ),
      ),
      ...past(),
    ];
  }
  return [
    waiting('أحمد حسن', P.strength!, 5.2),
    waiting('Salma Adel', P.balance!, 4.6),
    waiting('محمد أحمد', P.strength!, 3.4),
    waiting('محمد أحمد', P.starter!, 3.1),
    waiting('Karim Mostafa', P.strength!, 2.1),
    waiting('مريم سمير', P.open!, 1.3),
    waiting('Nour Hassan', P.abroad!, 1.1),
    waiting('هنا شريف', P.strength!, 0.9, { leaving: true }),
    ...past(),
  ];
}

/** The people of a second gym, so nobody from the first can be mistaken for one of them. */
const others = () =>
  people('day')
    .filter((p) => p.tab === 'pending' && !p.leaving)
    .slice(0, 3)
    .map((p, i) => ({
      ...p,
      id: p.id.replace('20000000', '30000000'),
      name: ['Dina Ashraf', 'شريف نبيل', 'Omar Khaled'][i]!,
    }));

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
const itemOf = (p: Detail): Item => ({
  id: p.id,
  name: p.name,
  signup: p.signup,
  tab: p.tab,
  pkg: p.pkg,
  minor: p.parts[0]!.minor,
  currency: p.currency,
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the prototype did, for the checks: every request that went out and what was recorded. */
export type Log = { op: string; id: string; key: string; recorded: boolean }[];

export function sampleServer(
  scene: Scene,
  /** Another gym of the same owner has other people. */
  branch = false,
  ways: Ways = { resume: true, seats: true, correct: true },
): ReviewPort & { log: Log; waiting: () => Detail[] } {
  const all = branch ? others() : people(scene);
  const sent = new Map<string, Receipt>();
  const log: Log = [];
  const asked = new Map<string, number>();
  let broken = scene === 'failed';
  let silent = scene === 'unsure';
  let moved = false;
  const find = (who: string) => all.find((p) => p.id === who);
  const taken = (p: Detail) => {
    /* Someone else decides while this page is open. */
    if (scene !== 'taken' || p.tab !== 'pending') return;
    const today = cairoIso(new Date());
    Object.assign(p, {
      tab: 'approved',
      receipt: today,
      decided: today,
      subscription: `s-${p.id}`,
      dues: p.parts.map((x) => ({
        seq: x.seq,
        due: null,
        paid: x.seq === 1,
        collected: x.seq === 1 ? today : null,
      })),
    } satisfies Partial<Detail>);
  };
  return {
    log,
    ways,
    waiting: () => all.filter((p) => p.tab === 'pending'),
    async about(who) {
      await wait(160);
      const me = find(who);
      if (!me) return null;
      if (me.tab === 'approved' && !asked.has(who)) asked.set(who, Date.now());
      const chosen = Date.now() - (asked.get(who) ?? 0) > 1000;
      return {
        twins: all
          .filter((p) => p.id !== who && plain(p.name) === plain(me.name))
          .sort(
            (a, b) => Number(a.tab !== 'pending') - Number(b.tab !== 'pending'),
          )
          .map(itemOf),
        coach:
          me.tab !== 'approved'
            ? null
            : !chosen
              ? { state: 'waiting' }
              : scene === 'one'
                ? { state: 'none' }
                : { state: 'assigned', name: 'Yara Fouad' },
      };
    },
    async room() {
      await wait(180);
      return scene === 'full'
        ? { limit: 40, used: 40 }
        : scene === 'one'
          ? { limit: null, used: 3 }
          : { limit: 40, used: 33 };
    },
    async list(q: Query): Promise<Reading | null> {
      await wait(scene === 'slow' ? 2500 : 180);
      const mine = all.filter((p) => p.tab === q.tab);
      const hit = mine.filter(
        (p) =>
          (!q.q || plain(p.name).includes(plain(q.q))) &&
          (!q.pkg || p.pkg === q.pkg) &&
          (!q.currency || p.currency === q.currency),
      );
      const at = (p: Detail) =>
        q.tab === 'pending' ? Date.parse(p.signup) : Date.parse(p.decided!);
      const pay = (p: Detail) => Number(p.parts[0]!.minor);
      hit.sort((a, b) =>
        q.sort === 'oldest'
          ? at(a) - at(b)
          : q.sort === 'newest'
            ? at(b) - at(a)
            : q.sort === 'payment_low'
              ? pay(a) - pay(b)
              : pay(b) - pay(a),
      );
      const page = Math.min(q.page, Math.max(1, Math.ceil(hit.length / PAGE)));
      const shown = hit.slice((page - 1) * PAGE, page * PAGE);
      const count = (tab: Detail['tab']) =>
        all.filter((p) => p.tab === tab).length;
      const money = new Map<string, bigint>();
      for (const p of hit)
        money.set(
          p.currency,
          (money.get(p.currency) ?? 0n) + BigInt(p.parts[0]!.minor),
        );
      return {
        list: {
          tab: q.tab,
          page,
          matched: hit.length,
          totals: {
            pending: count('pending'),
            approved: count('approved'),
            rejected: count('rejected'),
          },
          packages: [...new Set(mine.map((p) => p.pkg))].sort(),
          currencies: [...new Set(mine.map((p) => p.currency))].sort(),
          expected:
            q.tab === 'pending'
              ? [...money].map(([currency, m]) => ({
                  currency,
                  minor: String(m),
                }))
              : [],
          items: shown.map(itemOf),
          twins: shown
            .filter((p) =>
              all.some((q) => q !== p && plain(q.name) === plain(p.name)),
            )
            .map((p) => p.id),
          at: Date.now(),
        },
        stories: shown.map((p) => structuredClone(p)),
      };
    },
    async detail(who) {
      await wait(scene === 'slow' ? 2500 : 160);
      if (broken) {
        broken = false;
        return null;
      }
      const p = find(who);
      return p ? structuredClone(p) : null;
    },
    async approve(a: Approval) {
      await wait(700);
      const p = find(a.id);
      const note = (recorded: boolean) =>
        log.push({ op: 'approve', id: a.id, key: a.key, recorded });
      if (!p) return (note(false), { status: 'not_permitted' });
      const was = sent.get(a.key);
      if (was) return (note(false), { status: 'ok', value: was });
      taken(p);
      if (scene === 'suspended')
        return (note(false), { status: 'workspace_suspended' });
      if (p.leaving || p.tab !== (a.again ? 'rejected' : 'pending'))
        return (note(false), { status: 'stale_state' });
      /* The price was corrected while this page was open. */
      if (scene === 'changed' && !moved) {
        moved = true;
        p.parts = p.parts.map((x) =>
          x.seq === 1 ? { ...x, minor: '180000' } : x,
        );
        p.total = sum(p.parts);
      }
      if (a.minor !== p.parts[0]!.minor)
        return (note(false), { status: 'invalid_input' } as never);
      const got: Receipt = {
        id: p.id,
        minor: a.minor,
        currency: a.currency,
        day: a.day,
        at: Date.now(),
      };
      sent.set(a.key, got);
      Object.assign(p, {
        tab: 'approved',
        receipt: a.day,
        decided: cairoIso(new Date()),
        subscription: `s-${p.id}`,
        dues: p.parts.map((x) => ({
          seq: x.seq,
          due: null,
          paid: x.seq === 1,
          collected: x.seq === 1 ? a.day : null,
        })),
      } satisfies Partial<Detail>);
      note(true);
      if (silent) {
        /* It was recorded, but the answer got lost on the way. */
        silent = false;
        throw new Error('no_answer');
      }
      return { status: 'ok', value: got };
    },
    async reject(who, key) {
      await wait(600);
      const p = find(who);
      const note = (recorded: boolean) =>
        log.push({ op: 'reject', id: who, key, recorded });
      if (!p) return (note(false), { status: 'not_permitted' });
      if (sent.has(key))
        return (note(false), { status: 'ok', value: { id: who } });
      taken(p);
      if (p.leaving || p.tab !== 'pending')
        return (note(false), { status: 'stale_state' });
      p.tab = 'rejected';
      p.decided = cairoIso(new Date());
      sent.set(key, {} as Receipt);
      note(true);
      return { status: 'ok', value: { id: who } };
    },
  };
}
