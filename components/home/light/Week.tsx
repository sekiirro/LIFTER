'use client';

/**
 * Whose subscription ends in the next seven days. The last 72 hours are a zone of their own with their own words, so the same
 * person is never announced twice. A day is lit, and beside it stand the people of that day.
 */
import { CalendarClock, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { memo, type CSSProperties } from 'react';
import { Urgent } from '../../priorities/Urgent';
import type { Kept } from '../day/memory';
import type { Ends } from '../day/model';
import { Go, Sign, useDates } from './bits';
import { useChoice, useLight, useSeen } from './decide';

export const Week = memo(function Week({
  ends,
  ws: gym,
  kept,
  onLeave,
}: {
  ends: Ends;
  ws: string;
  kept: Kept;
  onLeave: (id: string) => void;
}) {
  const { t, to } = useLight();
  const say = useDates();
  const [chosen, onChoose] = useChoice(kept, 'end');
  const [host, seen] = useSeen<HTMLElement>();
  const { days } = ends;
  const max = Math.max(4, ...days.map((d) => d.count));
  const hot = days.filter((d) => d.urgent).length;
  /* The first day with anybody, until another one is asked for. */
  const on =
    days.find((d) => d.day === chosen) ?? days.find((d) => d.count) ?? days[0]!;
  const ws = `?workspace=${gym}`;
  const name = (d: Ends['days'][number]) =>
    d.left === 0 ? t.today : d.left === 1 ? t.tomorrow : say.weekday(d.day);
  return (
    <section
      ref={host}
      className="hm-week"
      data-tour="wo-home-ending"
      data-seen={seen || undefined}
      aria-label={t.week}
    >
      <header>
        <Sign icon={CalendarClock} n={ends.count}>
          {t.week}
        </Sign>
        <span>{t.weekSub}</span>
      </header>
      {ends.count ? (
        <div className="hm-week-in">
          {/* Time runs left to right in both languages. */}
          <div
            className="hm-cols"
            dir="ltr"
            role="group"
            aria-label={t.week}
            style={{ '--hot': hot } as CSSProperties}
          >
            {hot ? (
              <p className="hm-hot" data-some={ends.urgent > 0 || undefined}>
                <Urgent>{t.hot}</Urgent>
              </p>
            ) : null}
            {days.map((d, k) => (
              <button
                key={d.day}
                type="button"
                aria-pressed={d === on}
                data-hot={d.urgent || undefined}
                style={{ gridColumn: k + 1 }}
                onClick={() => onChoose(d.day)}
              >
                <b>{d.count || ''}</b>
                <span
                  style={{ '--h': d.count / max } as CSSProperties}
                  data-none={!d.count || undefined}
                >
                  <i />
                  <i data-lit={d === on || undefined} />
                </span>
                <small dir="auto">
                  {d.left ? say.short(d.day) : t.today}
                  <span className="hm-sr">
                    {`. ${say.long(d.day)}: ${t.subs(d.count)}${d.urgent ? `. ${t.hot}` : ''}`}
                  </span>
                </small>
              </button>
            ))}
          </div>
          <div
            key={on.day}
            data-turn={chosen !== undefined || undefined}
            className="hm-names"
            role="region"
            aria-label={name(on)}
          >
            <h3>
              {name(on)}
              <small>{say.date(on.day)}</small>
            </h3>
            <ul>
              {on.people.map((e) => (
                <li key={e.id}>
                  <Link
                    href={to(`/clients/${e.id}${ws}&tab=subscription`)}
                    prefetch={false}
                    data-stand={`end:${e.id}`}
                    onClick={() => onLeave(`end:${e.id}`)}
                  >
                    <span>
                      <bdi>{e.name}</bdi>
                      <small>
                        <bdi dir="ltr">
                          {[e.pack, e.username].filter(Boolean).join(' · ')}
                        </bdi>
                      </small>
                    </span>
                    <ChevronRight size={16} className="dk-flip" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            {on.count > on.people.length ? (
              <p className="hm-clear">
                {t.moreThatDay(on.count - on.people.length)}
              </p>
            ) : on.count ? null : (
              <p className="hm-clear">{t.subs(0)}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="hm-week-in" data-none>
          <p className="hm-clear">{t.noEnds}</p>
        </div>
      )}
      {ends.count ? (
        <Go href={to(`/clients${ws}&status=expiring&within=168`)}>
          {t.allEnds(ends.count)}
        </Go>
      ) : null}
    </section>
  );
});
