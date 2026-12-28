'use client';

/** The page when there is nothing to decide, nobody yet, no answer, or only a part of one. */
import { Check, CircleAlert, RotateCw, UserRoundPlus } from 'lucide-react';
import Link from 'next/link';
import type { Day, Part } from '../day/model';
import { useDay } from '../day/store';
import { Urgent } from '../../priorities/Urgent';
import { Go } from './bits';
import { useLight, type Decide } from './decide';

/** Nothing is asked of the owner. What comes next is worth more than a zero. */
export function Calm({ day }: { day: Day }) {
  const { t, to } = useLight();
  const at = day.ends?.days.find((x) => x.people.length);
  const next = at?.people[0];
  return (
    <section
      className="hm-calm"
      data-tour="wo-home-payments"
      aria-label={t.calm}
    >
      <i aria-hidden>
        <Check size={26} strokeWidth={2.8} />
      </i>
      <h2>{t.calm}</h2>
      <p>{t.calmBody}</p>
      {next ? (
        <Link
          href={to(
            `/clients/${next.id}?workspace=${day.gym.id}&tab=subscription`,
          )}
        >
          <small>{t.nextEnd}</small>
          <b>
            <bdi>{next.name}</bdi>
          </b>
          <small>
            {at!.urgent ? (
              <Urgent>{t.left(at!.left)}</Urgent>
            ) : (
              t.left(at!.left)
            )}
          </small>
        </Link>
      ) : null}
    </section>
  );
}

/** A part that did not load is named, and nothing is called quiet beside it. */
export function Notice({ d }: { d: Decide }) {
  const { t } = useLight();
  const { missing } = d.day;
  if (!missing.length) return null;
  const names = missing.map((p: Part) => t.partNames[p]);
  const list =
    names.length > 1
      ? `${names.slice(0, -1).join('، ')}${t.and}${names.at(-1)}`
      : names[0]!;
  return (
    <p className="hm-notice" role="status">
      <CircleAlert size={18} aria-hidden />
      <span>{t.part2(list)}</span>
      <button
        type="button"
        className="hm-chip"
        aria-disabled={d.asking}
        onClick={() => {
          if (!d.asking) void d.again();
        }}
      >
        <RotateCw size={14} aria-hidden data-spin={d.asking || undefined} />
        {d.asking ? t.trying : t.again}
      </button>
    </p>
  );
}

export function First({ day }: { day: Day }) {
  const { t, to } = useLight();
  const ws = `?workspace=${day.gym.id}`;
  return (
    <section className="hm-hello">
      <i aria-hidden>
        <UserRoundPlus size={30} strokeWidth={2} />
      </i>
      <h2>{t.hello}</h2>
      <p>{t.helloBody}</p>
      <div>
        <Link className="hm-do" href={to(`/registration-links${ws}`)}>
          {t.helloGo}
        </Link>
        <Go href={to(`/clients/add${ws}`)}>{t.helloAdd}</Go>
      </div>
      <ol>
        {t.helloSteps.map((x, k) => (
          <li key={x}>
            <b>{k + 1}</b>
            {x}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Dead() {
  const { asking, again } = useDay();
  const { t, locale } = useLight();
  return (
    <main className="hm" data-home-dashboard lang={locale}>
      <section className="hm-hello" role="alert" data-bad>
        <i aria-hidden>
          <CircleAlert size={30} strokeWidth={2} />
        </i>
        <h1>{t.dead}</h1>
        <p>{t.deadBody}</p>
        <div>
          <button
            type="button"
            className="hm-do"
            aria-disabled={asking}
            onClick={() => {
              if (!asking) void again();
            }}
          >
            <RotateCw size={16} aria-hidden data-spin={asking || undefined} />
            {asking ? t.trying : t.again}
          </button>
        </div>
      </section>
    </main>
  );
}
