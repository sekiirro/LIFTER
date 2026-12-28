'use client';

/** A price and its past, drawn as itself: each price is as high as it is dear, and the people who pay it stand in it. */
import { Link2 } from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  major,
  movedBy,
  now,
  of,
  pastOf,
  type Currency,
  type Pack,
  type Person,
} from './model';
import { stepOf } from './Fields';
import { figure, still } from './motion';
import { Light, Price, initials, useSay } from './ui';
import { money } from './words';

const SHOWN = 11;
export function Steps({
  pack,
  draft,
  onDraft,
  day,
  lit,
  onLit,
  field,
  means,
  children,
  phone,
  poured,
}: {
  pack: Pack;
  /** A price being tried, not yet out. */
  draft: { minor: number; currency: Currency } | null;
  onDraft?: (minor: number) => void;
  day: string;
  /** A person or a version being pointed at, here or in the list. */
  lit: string | null;
  onLit: (id: string | null) => void;
  /** Where the new price is typed: in its own place in the picture. */
  field?: ReactNode;
  /** What else the new price means. */
  means?: ReactNode;
  children?: ReactNode;
  phone: boolean;
  /** This price has just come out of the one being tried. */
  poured: 'up' | 'down' | null;
}) {
  const { t, d } = useSay();
  const root = useRef<HTMLDivElement>(null);
  const [hold, setHold] = useState<{
    top: number;
    y: number;
    from: number;
    h: number;
  } | null>(null);
  const cur = now(pack);
  const past = pastOf(pack, phone ? (draft ? 1 : 2) : 4);
  const shown = [...past, cur];
  /* A link that has run out by that day is no longer a promise. */
  const people = of(pack, 'on', 'ready', 'waiting', 'link').filter(
    (x) => x.is !== 'link' || x.end!.slice(0, 10) >= day,
  );
  const next = cur.n + 1;
  const where = (x: Person) => {
    /* Somebody on a price there is no room for is said in words, never drawn under another price. */
    if (!movedBy(x, day)) return shown.some((v) => v.n === x.v) ? x.v : -1;
    return !pack.onSale ? 0 : draft ? next : cur.n;
  };
  const most = Math.max(
    ...pack.versions
      .filter((v) => v.currency === cur.currency)
      .map((v) => v.minor),
    draft && draft.currency === cur.currency ? draft.minor : 0,
  );
  const top = hold?.top ?? most * 1.06;
  const tall = (minor: number, currency: string) =>
    currency !== cur.currency
      ? 62
      : Math.max(phone ? 34 : 27, Math.min(100, (minor / top) * 100));
  const stepBy = stepOf(cur.currency);
  const set = (minor: number) =>
    onDraft?.(Math.max(stepBy, Math.round(minor / stepBy) * stepBy));
  const grab = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!draft || !root.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const h = root.current.getBoundingClientRect().height;
      const scale = Math.max(most * 1.45, 1);
      setHold({ top: scale, y: e.clientY, from: draft.minor, h });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (hold) set(hold.from + ((hold.y - e.clientY) / hold.h) * hold.top);
    },
    onPointerUp: () => setHold(null),
    onPointerCancel: () => setHold(null),
    onKeyDown: (e: KeyboardEvent) => {
      const by = {
        ArrowUp: 1,
        ArrowRight: 1,
        ArrowDown: -1,
        ArrowLeft: -1,
        PageUp: 10,
        PageDown: -10,
      }[e.key];
      if (!by || !draft) return;
      e.preventDefault();
      set(draft.minor + by * stepBy);
    },
  };
  const unseen = people.filter((x) => where(x) === -1).length;
  /* People travel when the date moves. When the picture itself changes they are simply where they belong. */
  const scene = `${pack.versions.length}${draft ? 'd' : 'n'}`;
  const quiet = useMemo(() => still(), []);
  const crowd = (n: number) => {
    const here = people.filter((x) => where(x) === n);
    if (!here.length)
      return (
        <p className="pk-crowd-none">
          {n >= cur.n ? t.nobodyYet : t.nobodyPays}
        </p>
      );
    const room = phone
      ? n === cur.n || n === next
        ? 4
        : 3
      : n === cur.n || n === next
        ? SHOWN
        : 5;
    const max = here.length > room ? room - 1 : room;
    return (
      <div className="pk-crowd">
        <p>
          {n === next
            ? t.ifTheyRenew(here.length)
            : t.sums(
                here.filter((x) => x.is === 'on' || x.is === 'ready').length,
                here.filter((x) => x.is === 'waiting').length,
                here.filter((x) => x.is === 'link').length,
                0,
              )}
        </p>
        <ul>
          {here.slice(0, max).map((x) => (
            <motion.li
              key={`${scene}${x.id}`}
              layout={quiet ? false : 'position'}
              layoutId={quiet ? undefined : `${scene}${x.id}`}
              layoutDependency={day}
              transition={{ type: 'spring', duration: 0.55, bounce: 0 }}
              data-is={x.is}
              data-lit={lit === x.id || undefined}
              data-dim={(lit && lit !== x.id && lit !== `v${n}`) || undefined}
              title={
                x.is === 'link'
                  ? `${t.is.link}. ${t.linkBy(x.name)}`
                  : `${x.name || t.noPersonName}, ${x.frozen ? t.frozen : t.is[x.is]}`
              }
              onPointerEnter={() => onLit(x.id)}
              onPointerLeave={() => onLit(null)}
              onClick={() => onLit(lit === x.id ? null : x.id)}
            >
              {x.is === 'link' ? (
                <Link2 size={15} aria-hidden />
              ) : (
                initials(x.name)
              )}
            </motion.li>
          ))}
          {here.length > max ? (
            <li data-rest="">{`+${here.length - max}`}</li>
          ) : null}
        </ul>
      </div>
    );
  };
  return (
    <LayoutGroup>
      <div
        className="pk-steps"
        ref={root}
        data-lv={pack.level}
        data-off={!pack.onSale || undefined}
        data-hold={hold ? '' : undefined}
        data-draft={draft ? '' : undefined}
        data-poured={poured || undefined}
        role="group"
        aria-label={t.stepsSay(
          money(cur.minor, cur.currency),
          d.full(cur.at),
          of(pack, 'on').length,
        )}
      >
        {shown.map((v) => {
          const isNow = v.n === cur.n;
          return (
            <div
              key={v.n}
              className="pk-step"
              data-now={isNow || undefined}
              data-lit={lit === `v${v.n}` || undefined}
              style={{ ['--h' as string]: `${tall(v.minor, v.currency)}%` }}
              onPointerEnter={(e) =>
                e.pointerType === 'mouse' && !isNow && onLit(`v${v.n}`)
              }
              onPointerLeave={() => onLit(null)}
            >
              <div className="pk-step-in" data-water="">
                {isNow && pack.onSale ? <Light /> : null}
                <header>
                  <span>
                    {isNow
                      ? draft
                        ? t.today
                        : pack.onSale
                          ? t.nowSince(d.full(v.at))
                          : t.offSince
                      : phone
                        ? d.day(v.at)
                        : t.since(d.full(v.at))}
                  </span>
                  <p
                    className="pk-fig"
                    style={{
                      ['--fit' as string]: Math.min(
                        1,
                        7 / major(v.minor).length,
                      ),
                      ...(isNow ? figure(pack.id) : null),
                    }}
                  >
                    <Price minor={v.minor} currency={v.currency} />
                  </p>
                  {isNow && !draft ? children : null}
                </header>
                {crowd(v.n)}
              </div>
            </div>
          );
        })}
        <div
          key={next}
          className="pk-step"
          data-new=""
          data-on={draft ? '' : undefined}
          aria-hidden={!draft}
          style={{
            ['--h' as string]: draft
              ? `${tall(draft.minor, draft.currency)}%`
              : `${tall(cur.minor, cur.currency)}%`,
          }}
        >
          {draft ? (
            <>
              {draft.currency === cur.currency ? (
                <button
                  type="button"
                  className="pk-pull"
                  role="slider"
                  aria-label={t.pull}
                  aria-valuemin={0}
                  aria-valuemax={Math.round((most * 3) / 100)}
                  aria-valuenow={draft.minor / 100}
                  aria-valuetext={money(draft.minor, draft.currency)}
                  aria-orientation="vertical"
                  {...grab}
                >
                  <i aria-hidden />
                </button>
              ) : null}
              <div className="pk-step-in">
                <header>
                  <span>{t.ifPublished}</span>
                  {field}
                  {draft.currency === cur.currency &&
                  draft.minor !== cur.minor ? (
                    <p className="pk-step-by">
                      {t.byMuch(
                        money(Math.abs(draft.minor - cur.minor), cur.currency),
                        Math.round(
                          (Math.abs(draft.minor - cur.minor) / cur.minor) * 100,
                        ),
                        draft.minor > cur.minor,
                      )}
                    </p>
                  ) : null}
                  {means}
                </header>
                {crowd(next)}
              </div>
            </>
          ) : null}
        </div>
      </div>
      {unseen ? <p className="pk-soft pk-unseen">{t.unseen(unseen)}</p> : null}
    </LayoutGroup>
  );
}
