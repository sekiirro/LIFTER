'use client';

/**
 * The Line of somebody who runs one workspace. A place is a pair of hands: the reader's own, a coach's, or nobody's, for
 * what is only worth knowing. Nothing here names another workspace, a salary, a seat or a rate.
 */
import {
  AlarmClock,
  CalendarX2,
  CircleCheck,
  CircleUserRound,
  ClipboardList,
  Info,
  MessageCircleReply,
  ReceiptText,
  Repeat2,
  Send,
  UserRoundPlus,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useDeckPage } from '../../deck/context';
import { Peep } from '../../people/Peep';
import type { Figure } from '../../people/figure';
import { countOf, type Hands, type Item } from '../model';
import type { LinePlan } from '../plan';
import { WorkCard } from './cards';
import './owner.css';
import { ownerLine, ownerWords } from './words';

/** Who has it, beside the item: the board's `ws` is the key of a pair of hands here. */
export type Coach = { id: string; name: string; figure: Figure | null };
const RANK: Record<Hands, number> = { you: 0, coach: 1, client: 2 };
const hands = (i: Item): Hands => i.hands ?? 'you';
const oldest = (list: readonly Item[]) =>
  Math.min(...list.map((i) => i.since ?? Infinity));

/** Coaches are known per answer, not to the plan, so a plan is made for each. */
export const planFor = (coaches: ReadonlyMap<string, Coach>): LinePlan => ({
  order: [
    'registration',
    'overdue',
    'checkin',
    'plan',
    'swap',
    'ending',
    'unsent',
    'ended',
  ],
  chips: ['registration', 'overdue', 'checkin', 'plan', 'swap', 'ending'],
  icons: {
    registration: UserRoundPlus,
    overdue: ReceiptText,
    checkin: MessageCircleReply,
    plan: ClipboardList,
    swap: Repeat2,
    unsent: Send,
    ending: AlarmClock,
    ended: CalendarX2,
  },
  words: ownerLine,
  by: 'place',
  oldestFirst: true,
  byIcon: UsersRound,
  /* The reader first, then whoever has kept somebody waiting longest, then what waits for nobody. */
  places: (a, b) =>
    RANK[hands(a.items[0]!)] - RANK[hands(b.items[0]!)] ||
    oldest(a.items) - oldest(b.items) ||
    (a.key < b.key ? -1 : 1),
  look: (i) =>
    i.kind === 'ending'
      ? 'ahead'
      : hands(i) === 'client'
        ? 'note'
        : hands(i) === 'coach'
          ? 'other'
          : 'cloth',
  size: (i) =>
    hands(i) === 'client' ? 0 : 'people' in i || 'rows' in i ? (i.n ?? 0) : 0,
  sums: false,
  mine: (i) => hands(i) === 'you',
  others: (items, locale) => {
    const n = items
      .filter((i) => hands(i) === 'coach')
      .reduce((n, i) => n + countOf(i), 0);
    const w = ownerWords(locale);
    return n ? { text: w.coachesN(n), hint: w.coachesHint } : null;
  },
  names: (i, locale) => {
    const who =
      'people' in i ? i.people[0]?.name : 'rows' in i ? i.rows[0]?.name : null;
    const at = i.ws ? coaches.get(i.ws)?.name : undefined;
    if (!who) return null;
    const w = ownerWords(locale);
    /* A name of ordinary length is never broken over two lines. */
    const whole = (x: string) =>
      x.length <= 24 ? x.replace(/ /g, '\u00a0') : x;
    return w.longestOf(
      w.one[i.kind] ?? '',
      whole(who),
      hands(i) === 'coach' && at ? whole(at) : null,
    );
  },
  comes: (i) => (i.kind === 'ending' ? (i.people[0]?.at ?? null) : null),
  ahead: (i) =>
    i.kind === 'ending'
      ? i.days.map((d) => ({
          to: (d.left + 0.5) / 7,
          n: d.n,
          hot: d.urgent,
        }))
      : [],
  aside: (i, now, locale) => {
    if (i.kind !== 'ending') return null;
    const first = i.days.find((d) => d.n);
    return first ? ownerWords(locale).firstEnd(first.left) : '';
  },
  bell: (kind) =>
    kind === 'registration' || kind === 'swap'
      ? 'decide'
      : kind === 'checkin' || kind === 'plan' || kind === 'unsent'
        ? 'late'
        : 'subs',
  usePlace: (i) => {
    const { locale, profile } = useDeckPage();
    const w = ownerWords(locale);
    const who = i.ws ? coaches.get(i.ws) : undefined;
    if (hands(i) === 'you')
      return {
        name: w.you,
        tile: (size) => <You size={size} name={profile.name} />,
      };
    if (hands(i) === 'client' || !who)
      return {
        name: w.info,
        tile: (size) => (
          <span
            className="ln-hand"
            style={{ inlineSize: size, blockSize: size }}
            aria-hidden
          >
            <Info size={size * 0.56} />
          </span>
        ),
      };
    return {
      name: who.name,
      ...([...who.name.trim()].length <= 2
        ? { word: ownerLine(locale).place }
        : {}),
      tile: (size) => (
        <span
          className="ln-hand"
          data-face={who.figure ? true : undefined}
          style={{ inlineSize: size, blockSize: size }}
          aria-hidden
        >
          {who.figure ? (
            <Peep f={who.figure} grounds="blues" />
          ) : (
            <CircleUserRound size={size * 0.62} />
          )}
        </span>
      ),
    };
  },
  Empty,
  Card: WorkCard,
});

/** A workspace that has nobody yet. Saying that everything is answered would be true and useless. */
function Empty() {
  const { locale, ws, href } = useDeckPage();
  const w = ownerWords(locale);
  const t = ownerLine(locale);
  if (ws?.clients !== 0)
    return (
      <ul className="ln-calm">
        {(
          [
            'registration',
            'overdue',
            'checkin',
            'plan',
            'swap',
            'ending',
          ] as const
        ).map((k, n) => (
          <li key={k} style={{ '--n': n } as CSSProperties}>
            <CircleCheck size={20} aria-hidden />
            {t.clear[k]}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="ln-nobody">
      <h2>{w.emptyTitle}</h2>
      <p>{w.emptyBody}</p>
      <Link
        className="ln-go"
        href={href({ key: 'registrationLinks', ws: ws.id })}
      >
        <span>{w.emptyGo}</span>
      </Link>
    </div>
  );
}

function You({ size, name }: { size: number; name: string }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .map((x) => [...x][0])
    .filter(Boolean);
  return (
    <span
      className="ln-hand"
      data-you
      style={{ inlineSize: size, blockSize: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      <bdi>
        {(letters.length > 1 ? [letters[0], letters.at(-1)] : letters).join('')}
      </bdi>
    </span>
  );
}
