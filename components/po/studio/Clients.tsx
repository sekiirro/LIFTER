'use client';

/**
 * Clients today: one body of people, drawn to scale and cut by where each subscription stands. Its key is written in
 * figures, each in the colour of its part. Beside it, what will not sort itself out, each said in its own way: endings
 * on the days they fall, everything else as one plain sentence. Pointing at any of them lights its part of the body,
 * and pointing at the body lights them back.
 */
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { day, dayNumber, monthShort, num } from './copy';
import { People, useGlance, useLight, useSay } from './Glance';
import { more } from './more';
import { Chev, css, Go } from './parts';
import {
  totalOf,
  type Status,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio } from './store';
import { Roll } from './ui';

/** On the bar: people training first, then those standing still, then those outside. */
export const ORDER: Status[] = [
  'active',
  'ending',
  'frozen',
  'expired',
  'awaiting',
  'pending',
  'other',
];
const BODY = 'body';

export function ClientsToday() {
  const { model, t, w, clients } = useStudio();
  const store = useGlance();
  const light = useLight(BODY);
  const say = useSay();
  const total = totalOf(model.counts);
  const parts = useMemo(
    () =>
      ORDER.filter((s) => model.counts[s]).map((status) => ({
        status,
        n: model.counts[status],
      })),
    [model.counts],
  );
  const training = model.counts.active + model.counts.ending;
  const all = useMemo(() => say.all(total), [say, total]);
  return (
    <section className="st-people" aria-labelledby="st-people-h" ref={light}>
      <div className="st-people-main st-in">
        <header>
          <h2 id="st-people-h">{w.today.title}</h2>
          <p>
            <b className="st-fig">{num(total)}</b>
            <span>{w.today.training(training, total)}</span>
          </p>
          <Go href={clients()}>{w.today.all}</Go>
        </header>
      </div>
      <div className="st-body">
        <People
          id={BODY}
          share
          parts={parts}
          say={all}
          label={w.today.drawn(
            parts.map((p) => `${t.status[p.status]} ${num(p.n)}`).join(', '),
          )}
        />
      </div>
      <ul
        className="st-kinds"
        aria-label={w.today.group}
        data-few={parts.length < 4 || undefined}
      >
        {parts.map((p, i) => (
          <li key={p.status} style={css({ '--i': i })}>
            <Link
              href={clients({ status: p.status })}
              data-status={p.status}
              onPointerEnter={(e) =>
                e.pointerType === 'mouse' &&
                store.light({ bar: BODY, key: p.status })
              }
              onPointerLeave={() => store.leave()}
              onFocus={() => store.light({ bar: BODY, key: p.status })}
              onBlur={() => store.leave()}
            >
              <b>
                <Roll>{num(p.n)}</Roll>
              </b>
              <span>{t.status[p.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Now />
    </section>
  );
}

/* ---------------------------------------------------------- what is open */

function Now() {
  const { model, w, locale, clients } = useStudio();
  const m = more(locale);
  const { counts } = model;
  const { used, limit } = model.seats.clients;
  const free = limit === null ? null : Math.max(0, limit - used);
  const alone = totalOf(model.alone);
  const quiet = !counts.ending && !counts.expired && !counts.awaiting && !alone;
  return (
    <div className="st-now st-in">
      <h3>{w.today.look}</h3>
      {quiet ? (
        <div className="st-look-fine">
          <i aria-hidden>
            <Check size={18} strokeWidth={2.5} />
          </i>
          <p>
            <b>{w.today.fine}</b>
            <span>{totalOf(counts) ? w.today.fineBody : null}</span>
          </p>
        </div>
      ) : (
        <ul>
          {counts.ending ? (
            <li className="st-ends-li">
              <Row
                s="ending"
                n={counts.ending}
                says={m.today.say.ending}
                verb={m.today.verb.follow}
                href={clients({ status: 'ending' })}
              />
              <Fortnight />
            </li>
          ) : null}
          {counts.expired ? (
            <li>
              <Row
                s="expired"
                n={counts.expired}
                says={m.today.say.expired}
                why={m.today.expiredWhy(free)}
                verb={m.today.verb.review}
                href={clients({ status: 'expired' })}
              />
            </li>
          ) : null}
          {alone ? (
            <li>
              <Row
                n={alone}
                says={m.today.say.alone}
                why={m.today.aloneWhy}
                verb={m.today.verb.assign}
                href={clients({ coach: 'none' })}
              />
            </li>
          ) : null}
          {counts.awaiting && (!counts.ending || !counts.expired || !alone) ? (
            <li>
              <Row
                s="awaiting"
                n={counts.awaiting}
                says={m.today.say.awaiting}
                why={m.today.awaitingWhy(free, counts.awaiting)}
                verb={m.today.verb.see}
                href={clients({ status: 'awaiting' })}
              />
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

/** The number first, in its own colour; then who they are; then what to do. */
function Row({
  s,
  n,
  says,
  why,
  verb,
  href,
}: {
  /** The part of the body these people are, when they are exactly one part. */
  s?: Status;
  n: number;
  says: string;
  why?: string;
  verb: string;
  href: string;
}) {
  const store = useGlance();
  const point = s
    ? {
        onPointerEnter: (e: { pointerType: string }) => {
          if (e.pointerType === 'mouse') store.light({ bar: BODY, key: s });
        },
        onPointerLeave: () => store.leave(),
        onFocus: () => store.light({ bar: BODY, key: s }),
        onBlur: () => store.leave(),
      }
    : {};
  return (
    <Link href={href} className="st-now-row" data-status={s} {...point}>
      <strong>{num(n)}</strong>
      <span>
        <b>{says}</b>
        {why ? <small>{why}</small> : null}
      </span>
      <em>
        {verb}
        <Chev />
      </em>
    </Link>
  );
}

/** Two weeks as they are on a wall calendar. A day somebody's subscription ends is full; the rest stay quiet. */
function Fortnight() {
  const { model, locale, clients } = useStudio();
  const m = more(locale);
  const store = useGlance();
  const light = useLight('days');
  const box = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState<string | null>(null);
  const days = useMemo(() => {
    const by = new Map(model.ends.map((d) => [d.day, d]));
    const start = Date.parse(`${model.today}T00:00:00Z`);
    return Array.from({ length: 14 }, (_, i) => {
      const key = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const on = by.get(key);
      return { key, n: on?.n ?? 0, names: on?.names ?? [] };
    });
  }, [model.ends, model.today]);
  const full = days.filter((d) => d.n);
  /* Where the next month starts, when these two weeks reach it. */
  const turn = days.findIndex(
    (d) => d.key.slice(0, 7) !== days[0]!.key.slice(0, 7),
  );
  const most = Math.max(1, ...full.map((d) => d.n));
  const at = stop ?? full[0]?.key;
  const show = (
    { key, n, names }: (typeof days)[number],
    el: HTMLElement,
    pin: false | 'pointer' | 'key',
  ) =>
    store.show({
      bar: 'days',
      key,
      el,
      pin,
      say: {
        status: 'ending',
        n,
        name: m.glance.ends(n),
        line: `${day(key, locale)}${locale === 'ar' ? '، ' : ', '}${m.glance.names(
          names,
          Math.max(0, n - names.length),
        )}`,
        go: {
          href: clients({ status: 'ending' }),
          text: m.glance.open(model.counts.ending),
        },
      },
    });
  return (
    <div
      className="st-days"
      ref={(el) => {
        box.current = el;
        return light(el);
      }}
      role="group"
      aria-label={m.today.fortnight}
      onKeyDown={(e) => {
        const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
        const by =
          e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
            ? 1
            : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
              ? -1
              : 0;
        if (!by) return;
        e.preventDefault();
        const all = [...box.current!.querySelectorAll('button')];
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        all[Math.max(0, Math.min(all.length - 1, i + by))]?.focus();
      }}
    >
      {/* Two months, two names, each standing over its own days: 1 is never read as tomorrow. The one that is ending
          gives way when it has no room left for its name. */}
      {turn > 0
        ? [turn > 1 ? 0 : null, turn].map((i) =>
            i === null ? null : (
              <em
                key={i}
                aria-hidden
                data-next={i ? '' : undefined}
                data-last={i === days.length - 1 || undefined}
                style={{ gridColumn: `${i + 1} / ${i ? -1 : turn + 1}` }}
              >
                {monthShort(days[i]!.key.slice(0, 7), locale)}
              </em>
            ),
          )
        : null}
      {days.map((d) => {
        const { key, n } = d;
        return n ? (
          <button
            key={key}
            type="button"
            tabIndex={key === at ? 0 : -1}
            data-key={key}
            data-most={n === most || undefined}
            aria-label={`${day(key, locale)}: ${num(n)} ${m.glance.ends(n)}`}
            onPointerEnter={(e) =>
              e.pointerType === 'mouse' && show(d, e.currentTarget, false)
            }
            onPointerLeave={() => store.leave()}
            onFocus={(e) => {
              setStop(key);
              if (e.currentTarget.matches(':focus-visible'))
                show(d, e.currentTarget, false);
            }}
            onBlur={() => store.leave()}
            onClick={(e) => {
              const now = store.at();
              const same = now?.pin && now.bar === 'days' && now.key === key;
              store.leave(true);
              if (!same) show(d, e.currentTarget, e.detail ? 'pointer' : 'key');
            }}
          >
            {dayNumber(key)}
          </button>
        ) : (
          <span key={key} aria-hidden>
            {dayNumber(key)}
          </span>
        );
      })}
    </div>
  );
}
