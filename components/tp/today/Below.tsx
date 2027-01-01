'use client';

/** Under the day: what is coming, what a client wants changed, whom to write to. Three jobs, three equal surfaces. */
import { ArrowLeft, ArrowRight, ChevronDown, FileClock } from 'lucide-react';
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  look,
  personOf,
  useLooked,
  useMore,
  useRove,
  useToday,
  useWords,
} from './ctx';
import { telegramHref } from '../../../lib/trainer-portal/contact';
import { byNeed, DAY, type Item, type Owed, type Person } from './model';
import {
  Face,
  Failed,
  FileLink,
  Go,
  KindIcon,
  Name,
  Said,
  Telegram,
} from './parts';
import {
  clock,
  dateNo,
  gap,
  long,
  num,
  task,
  weekday,
  weekdayShort,
  dueN,
} from './words';

/** Looking at somebody down here lights them in the line and on the dial, and the other way round. */
const looking = (who: string) => ({
  onPointerEnter: (e: { pointerType: string }) =>
    e.pointerType === 'mouse' && look(who),
  onPointerLeave: () => look(null),
});

/** Choosing somebody down here happens up there; when that is out of sight, the page goes to it. */
const toStage = () => {
  const stage = document.querySelector('.tdy-stage');
  if (!stage || stage.getBoundingClientRect().top >= 0) return;
  scrollTo({
    top: 0,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  });
};

/** Rows on their way: their places are kept, so nothing moves when they come. */
export function Bones({ n }: { n: number }) {
  return (
    <div className="tdy-bones" aria-busy>
      {Array.from({ length: n }, (_, k) => (
        <span key={k}>
          <i />
          <i />
          <i />
        </span>
      ))}
    </div>
  );
}

function Due({ i, nth }: { i: Item; nth: number }) {
  const { l, press } = useToday();
  const here = useLooked((who) => who === i.who);
  return (
    <button
      type="button"
      data-who={i.who}
      data-here={here || undefined}
      style={{ '--nth': nth } as CSSProperties}
      {...looking(i.who)}
      onClick={() => {
        press(i);
        toStage();
      }}
    >
      <time>{clock(i.due!)}</time>
      <Face who={i.who} />
      <span>
        <b>
          <Name who={i.who} />
        </b>
        <small>
          <KindIcon kind={i.kind} />
          {task(i, l)}
        </small>
      </span>
    </button>
  );
}

export const Days = memo(function Days({
  onAll,
}: {
  onAll: (day: number) => void;
}) {
  const { day, l, load } = useToday();
  const w = useWords();
  const { ref: roveRef, onKeyDown: onRove } = useRove();
  const [pick, setPick] = useState(() => day.days.find((d) => d.n)?.day ?? 1);
  const [way, setWay] = useState(0);
  /* The day that was open goes out on one side while the new one comes in on the other. */
  const [was, setWas] = useState<number | null>(null);
  const top = Math.max(1, ...day.days.map((d) => d.n));
  const of = (d: number) =>
    day.items
      .filter((i) => i.due !== null && Math.floor(i.due / DAY) === d)
      .sort((a, b) => a.due! - b.due!)
      .slice(0, 3);
  const its = of(pick);
  const n = day.days.find((d) => d.day === pick)!.n;
  /* The first screen holds the most urgent people only; a day's own first three come when it is opened. */
  const rest = useMore(
    n > its.length || n > 3 ? `${day.stamp ?? ''}:${pick}` : null,
    () => load({ bands: ['later'], day: pick, by: 'item', limit: 3 }),
  );
  /* As high as the fullest day of the week needs, so another day never moves what is below. */
  const rows = Math.min(3, Math.max(1, ...day.days.map((d) => d.n)));
  const people = (d: number) => {
    const count = day.days.find((x) => x.day === d)!.n;
    return count === 0 ? (
      <p className="tdy-quiet">
        {w(
          day.failed.includes('checkin')
            ? 'cantCheckin'
            : day.failed.includes('plan')
              ? 'cantPlan'
              : 'free',
        )}
      </p>
    ) : (
      of(d).map((i, k) => <Due key={i.id} i={i} nth={k} />)
    );
  };
  const body = () => {
    if (n === 0 || rest.state === 'ready' || (its.length && its.length >= n))
      return people(pick);
    if (rest.state === 'failed')
      return <Failed onRetry={rest.retry}>{w('cantList')}</Failed>;
    return <Bones n={Math.min(3, n)} />;
  };
  return (
    <section className="tdy-days" data-tour="tp-today-week">
      <header>
        <h2>{w('days')}</h2>
        {day.failed.includes('checkin') || day.failed.includes('plan') ? (
          <span className="tdy-short-of">
            {w(day.failed.includes('checkin') ? 'sansCheckin' : 'sansPlan')}
          </span>
        ) : null}
      </header>
      <div
        ref={roveRef}
        onKeyDown={onRove}
        role="tablist"
        aria-label={w('days')}
        className="tdy-week"
        style={{ '--pick': pick - 1 } as CSSProperties}
      >
        <i className="tdy-pick" aria-hidden />
        {day.days.map((d) => (
          <button
            key={d.day}
            type="button"
            role="tab"
            data-rove
            aria-selected={d.day === pick}
            tabIndex={d.day === pick ? 0 : -1}
            data-free={!d.n || undefined}
            aria-label={`${weekday(day.cal, d.day, l)} ${dateNo(day.cal, d.day)}: ${num(d.n)}`}
            onClick={() => {
              if (d.day === pick) return;
              setWay(d.day - pick);
              setWas(pick);
              setPick(d.day);
            }}
          >
            <span>{weekdayShort(day.cal, d.day, l)}</span>
            <b>{dateNo(day.cal, d.day)}</b>
            <span
              className="tdy-due-n"
              style={{ '--load': d.n / top } as CSSProperties}
            >
              {d.n ? num(d.n) : ''}
            </span>
          </button>
        ))}
      </div>
      {/* The day and its people are one piece: the marked day opens into the panel under it. */}
      <div
        className="tdy-dayof"
        style={{ '--pick': pick - 1, '--rows': rows } as CSSProperties}
      >
        <div className="tdy-dayhead">
          <h3 key={pick} data-new={way !== 0 || undefined}>
            {weekday(day.cal, pick, l)} {dateNo(day.cal, pick)}{' '}
            <span>{n ? dueN(n, l) : ''}</span>
          </h3>
          {n > Math.min(3, its.length) ? (
            <button
              type="button"
              className="tdy-link"
              onClick={() => onAll(pick)}
            >
              {w('all')}
            </button>
          ) : null}
        </div>
        <div className="tdy-turnover" data-way={way < 0 ? 'back' : 'on'}>
          {was === null ? null : (
            <div
              key={`was-${was}`}
              className="tdy-agenda"
              data-was
              inert
              aria-hidden
              onAnimationEnd={(e) =>
                e.target === e.currentTarget && setWas(null)
              }
            >
              {people(was)}
            </div>
          )}
          <div
            role="tabpanel"
            className="tdy-agenda"
            key={pick}
            data-new={way !== 0 || undefined}
          >
            {body()}
          </div>
        </div>
      </div>
    </section>
  );
});

function Ask({
  i,
  open,
  gone,
  onOpen,
}: {
  i: Item;
  open: boolean;
  gone?: boolean;
  onOpen: () => void;
}) {
  const { day, l } = useToday();
  const w = useWords();
  const here = useLooked((who) => who === i.who);
  const To = l === 'ar' ? ArrowLeft : ArrowRight;
  return (
    <li
      data-open={open || undefined}
      data-here={here || undefined}
      data-gone={gone || undefined}
      inert={gone}
      {...looking(i.who)}
    >
      <div className="tdy-ask-in">
        <button
          type="button"
          className="tdy-askhead"
          aria-expanded={open}
          onClick={onOpen}
        >
          <Face who={i.who} />
          <span>
            <b>
              <Name who={i.who} />
            </b>
            <small>
              <KindIcon kind="food" />
              <span>
                <span className="tdy-verb">{w('wants')}</span>{' '}
                <strong>{i.food![l]}</strong>
              </span>
            </small>
          </span>
          <em>
            <small>{w('waitsShort')}</small>{' '}
            {long(gap(day.cal, i.from, day.now), l)}
          </em>
          <ChevronDown aria-hidden />
        </button>
        <div className="tdy-fold" inert={!open}>
          <div>
            <div className="tdy-words">
              <Said quote>{i.words!}</Said>
            </div>
            <div className="tdy-swap">
              {/* What it is now, and what it becomes: the empty side is the action. */}
              <span className="tdy-change">
                <span
                  className="tdy-from-to"
                  data-set={!!i.prepared || undefined}
                >
                  <s>{i.food![l]}</s>
                  <To aria-hidden />
                  {i.prepared ? <b>{i.prepared[l]}</b> : null}
                </span>
                {i.prepared ? (
                  <small className="tdy-note">{w('prepared')}</small>
                ) : null}
              </span>
              <Go i={i} className="tdy-btn tdy-tint">
                {w(i.prepared ? 'publish' : 'pick')}
              </Go>
              <span className="tdy-reach">
                <Telegram who={i.who} icon />
                <FileLink who={i.who} icon />
              </span>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/** A request that was dealt with folds away where it stood, instead of vanishing. */
function useGoing(list: Item[]) {
  const [last, setLast] = useState(list);
  const [going, setGoing] = useState<{ i: Item; at: number }[]>([]);
  if (
    last !== list &&
    list.map((i) => i.id).join() !== last.map((i) => i.id).join()
  ) {
    setLast(list);
    setGoing(
      last
        .map((i, at) => ({ i, at }))
        .filter(({ i }) => !list.some((x) => x.id === i.id)),
    );
  }
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!going.length) return;
    t.current = setTimeout(() => setGoing([]), 320);
    return () => clearTimeout(t.current);
  }, [going]);
  const all: { i: Item; gone?: boolean }[] = list.map((i) => ({ i }));
  for (const { i, at } of going) all.splice(at, 0, { i, gone: true });
  return all;
}

export const Food = memo(function Food({ onAll }: { onAll: () => void }) {
  const { day, load } = useToday();
  const w = useWords();
  const list = day.items
    .filter((i) => i.kind === 'food')
    .sort((a, b) => a.from - b.from)
    .slice(0, 3);
  const [picked, setOpen] = useState<string | null | undefined>(undefined);
  const open = picked === undefined ? (list[0]?.id ?? null) : picked;
  const shown = useGoing(list);
  const n = day.totals.later.food;
  const rest = useMore(
    n && !day.failed.includes('food') && (list.length < Math.min(3, n) || n > 3)
      ? `${day.stamp ?? ''}:food`
      : null,
    () => load({ bands: ['later'], kinds: ['food'], by: 'item', limit: 3 }),
  );
  return (
    <section className="tdy-food">
      <header>
        <h2 tabIndex={-1}>
          {w('food')} {n ? <b>{num(n)}</b> : null}
        </h2>
        {n > 3 ? (
          <button type="button" className="tdy-link" onClick={onAll}>
            {w('all')}
          </button>
        ) : null}
      </header>
      {day.failed.includes('food') ? (
        <Failed what={['food']}>{w('cantFood')}</Failed>
      ) : !n && !shown.length ? (
        <p className="tdy-quiet">{w('noFood')}</p>
      ) : rest.state === 'failed' ? (
        <Failed onRetry={rest.retry}>{w('cantFood')}</Failed>
      ) : rest.state === 'loading' && list.length < Math.min(3, n) ? (
        <Bones n={Math.min(3, n)} />
      ) : (
        <ul>
          {shown.map(({ i, gone }) => (
            <Ask
              key={i.id}
              i={i}
              gone={gone}
              open={open === i.id}
              onOpen={() => setOpen(open === i.id ? null : i.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
});

export function Owing({ o, of }: { o: Owed; of?: Person }) {
  const { day, l } = useToday();
  const w = useWords();
  const here = useLooked((who) => who === o.who);
  const reach = !!telegramHref((of ?? personOf(day, o.who)).telegram);
  return (
    <li data-here={here || undefined} {...looking(o.who)}>
      <Face who={o.who} of={of} />
      <span>
        <b>
          <Name who={o.who} of={of} />
        </b>
        <small>
          <FileClock aria-hidden />
          {o.form[l]}
          {o.must ? <i>{w('must')}</i> : null}
        </small>
        {reach ? null : <small>{w('noTelegram')}</small>}
      </span>
      <em>
        <small>{w('overdue')}</small>
        {long(gap(day.cal, o.due, day.now), l)}
      </em>
      <span className="tdy-reach">
        {reach ? <Telegram who={o.who} of={of} icon tint /> : null}
        <FileLink who={o.who} of={of} icon />
      </span>
    </li>
  );
}

export const Owes = memo(function Owes({ onAll }: { onAll: () => void }) {
  const { day, loadOwed } = useToday();
  /* A read of its own, made when the section comes near the screen. */
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const eye = new IntersectionObserver(
      ([e]) => e!.isIntersecting && setNear(true),
      { rootMargin: '200px' },
    );
    eye.observe(box.current!);
    return () => eye.disconnect();
  }, []);
  const rest = useMore(
    near && day.owedTotal > 0 && !day.owed.length
      ? `${day.stamp ?? ''}:owed`
      : null,
    loadOwed,
  );
  const w = useWords();
  const list = byNeed(day.owed);
  return (
    <section ref={box} className="tdy-owes" data-tour="tp-today-rail">
      <header>
        <h2 tabIndex={-1}>
          {w('owed')}{' '}
          {day.owedTotal && !day.failed.includes('owed') ? (
            <b>{num(day.owedTotal)}</b>
          ) : null}
        </h2>
        {day.owedTotal > 3 ? (
          <button type="button" className="tdy-link" onClick={onAll}>
            {w('all')}
          </button>
        ) : null}
      </header>
      {day.failed.includes('owed') ? (
        <Failed what={['owed']}>{w('cantOwed')}</Failed>
      ) : rest.state === 'failed' ? (
        <Failed onRetry={rest.retry}>{w('cantOwed')}</Failed>
      ) : day.owedTotal && !list.length ? (
        <Bones n={Math.min(3, day.owedTotal)} />
      ) : !list.length ? (
        <p className="tdy-quiet">{w('noOwed')}</p>
      ) : (
        <>
          <p className="tdy-sub">{w('owedSub')}</p>
          <ul>
            {list.slice(0, 3).map((o) => (
              <Owing key={o.id} o={o} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
});
