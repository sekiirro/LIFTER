'use client';

/** One workspace's leaderboard: the months, the order against the one before it, and beside them whatever is being read. */
import { ArrowUpRight, Clock3, Eye, EyeOff } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Ask, type Verdict } from './Ask';
import { own, put, type Copy, type Words } from './copy';
import { Crossing } from './Crossing';
import { Find } from './Find';
import {
  beforeOf,
  changeOf,
  daysLeft,
  lastDay,
  monthOf,
  monthsOf,
  publicOf,
  resultOf,
  stateOf,
  visibleOf,
  waitingOf,
  type Entry,
  type Ledger,
  type Out,
  type Result,
} from './model';
import { Mark } from './Mark';
import { Months } from './Months';
import { Client, How, OutList } from './Reader';
import { useCalm, useRoom } from './use';

/**
 * `taken`: it was already decided so, elsewhere. `conflict`: decided the other way. `changed`: the public names are not
 * the ones that were shown. `off`: the leaderboard was switched off meanwhile.
 */
export type Answer =
  | 'done'
  | 'taken'
  | 'conflict'
  | 'changed'
  | 'off'
  | 'nobody'
  | 'failed'
  | 'lost'
  | 'unsaved';
export type Place = {
  month?: string;
  client?: string;
  view?: 'out';
};
export function Board({
  ws,
  ledger,
  today,
  place,
  go,
  decide,
  look,
  prepare,
  hrefs,
  next,
  c,
  w,
}: {
  ws: { id: string; label: string };
  ledger: Ledger;
  today: string;
  place: Place;
  go: (to: Place, how?: 'replace') => void;
  /** `shown`: the public names on screen, in order. */
  decide: (result: string, v: Verdict, shown: string[]) => Promise<Answer>;
  /** What became of a decision nobody answered. */
  look: (result: string, v: Verdict) => Promise<Answer>;
  prepare: () => Promise<{ answer: Answer; out?: Out[] }>;
  hrefs: { features: string; client: (id: string) => string };
  /** Another workspace whose month waits, offered once this one is decided. */
  next?: { label: string; open: () => void };
  c: Copy;
  w: Words;
}) {
  const room = useRoom(),
    calm = useCalm(),
    router = useRouter();
  const months = monthsOf(ledger, today),
    visible = visibleOf(ledger),
    waiting = waitingOf(ledger),
    here = monthOf(today),
    /* The month that needs something comes first. */
    home =
      waiting?.month ??
      (ledger.on && !resultOf(ledger, here) ? here : visible?.month) ??
      here;
  const month =
    place.month && months.includes(place.month) ? place.month : home;
  const result = resultOf(ledger, month),
    state = stateOf(ledger, month, today),
    /* The review is held against what clients see now; an older month against the result before it. */
    old = result
      ? beforeOf(ledger, result)
      : state === 'open'
        ? visible
        : ledger.results
            .filter((r) => r.state === 'approved' && r.month < month)
            .at(-1),
    left = daysLeft(today);
  const client = place.client ?? null,
    view = place.view === 'out' && result?.out ? 'out' : 'order';

  const [ask, setAsk] = useState<Verdict | null>(null),
    [busy, setBusy] = useState<Verdict | 'prepare' | null>(null),
    [failed, setFailed] = useState<{
      at: 'ask' | 'prepare';
      why: Answer;
      /** It was asked about, and that was not answered either. */
      still?: boolean;
    } | null>(null),
    [changed, setChanged] = useState<{
      gone: string[];
      came: string[];
    } | null>(null),
    [point, setPoint] = useState<string | null>(null),
    [none, setNone] = useState<Out[] | null>(null),
    [said, setSaid] = useState<{
      month: string;
      text: string;
      yes?: boolean;
    } | null>(null),
    [jump, setJump] = useState<{ id: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null),
    came = useRef<{ y: number; el: HTMLElement | null } | null>(null),
    start = useRef<number | null>(null),
    field = useRef<HTMLElement>(null),
    word = (m?: string) => (m ? w.month(m) : '');

  const pick = (id: string | null, far = false) => {
    if (id && !client)
      came.current = {
        y: start.current ?? window.scrollY,
        el:
          start.current === null
            ? (document.activeElement as HTMLElement)
            : null,
      };
    start.current = null;
    go({
      ...place,
      month,
      client: id ?? undefined,
      /* Found by name: go where the client is, in the order or outside it. */
      view: far
        ? result?.out?.some((o) => o.id === id)
          ? 'out'
          : undefined
        : place.view,
    });
    if (far && id) setJump({ id });
  };
  const jumped = useRef(jump);
  useLayoutEffect(() => {
    /* The address may follow one frame later: wait until it names the client that was found. */
    if (!jump || jump === jumped.current || jump.id !== client) return;
    jumped.current = jump;
    const el = field.current?.querySelector<HTMLElement>(
      `[data-id="${CSS.escape(client)}"]`,
    );
    /* In a drawer the focus stays there. */
    if (!document.querySelector('dialog[open]'))
      el?.focus({ preventScroll: true });
    el?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  });
  /** Back to where the reading started: the same scroll position, the same focus. */
  const close = () => {
    const read = client;
    go({ ...place, month, client: undefined });
    const back = came.current;
    came.current = null;
    if (!back) return;
    requestAnimationFrame(() => {
      const from = back.el?.isConnected
        ? back.el
        : field.current?.querySelector<HTMLElement>('.lb-find input');
      const at = from
        ? from.getBoundingClientRect().top + window.scrollY - back.y
        : -1;
      /* A focus nobody can see is lost: then the client that was read keeps it. */
      if (at > 56 && at < innerHeight - 60) {
        window.scrollTo({ top: back.y, behavior: 'instant' });
        from!.focus({ preventScroll: true });
      } else
        field.current
          ?.querySelector<HTMLElement>(`[data-id="${CSS.escape(read ?? '')}"]`)
          ?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    if (!client || room !== 'wide') return;
    const on = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('dialog[open]')
      )
        close();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  /* Once the new names are here, they are held against the ones that were on screen. */
  const asked = useRef<string[] | null>(null),
    /** Sent and never answered: which decision, and what clients saw before it. */
    sent = useRef<{ id: string; v: Verdict; was?: Result } | null>(null),
    lost = failed?.at === 'ask' && failed.why === 'lost';
  const question = (v: Verdict) => {
    /* That one is settled first, whichever button is pressed. */
    if (lost && sent.current?.id === result?.id) return setAsk(sent.current!.v);
    setFailed(null);
    setChanged(null);
    setAsk(v);
  };
  useEffect(() => {
    if (failed?.why !== 'changed' || !asked.current || !result) return;
    const was = asked.current,
      now = publicOf(result).map((e) => e.name!);
    asked.current = null;

    setChanged({
      gone: was.filter((n) => !now.includes(n)),
      came: now.filter((n) => !was.includes(n)),
    });
  }, [failed, result]);
  const rule = async () => {
    if (!ask || !result) return;
    const v = ask,
      asking = lost && sent.current?.id === result.id,
      before = asking ? sent.current!.was : visible;
    sent.current = { id: result.id, v, was: before };
    setBusy(v);
    if (!asking) setFailed(null);
    const shown = publicOf(result).map((e) => e.name!);
    /* The month on screen stays, whatever the answer makes of the others. */
    if (!place.month) go({ ...place, month }, 'replace');
    const a = asking
      ? await look(result.id, v)
      : await decide(result.id, v, shown);
    setBusy(null);
    /* The dialog stays and says what happened; its names are already the new ones. */
    if (a === 'changed') asked.current = shown;
    if (
      a === 'failed' ||
      a === 'changed' ||
      a === 'off' ||
      a === 'lost' ||
      a === 'unsaved'
    )
      return setFailed({ at: 'ask', why: a, still: asking && a === 'lost' });
    setFailed(null);
    setAsk(null);
    const text =
      a === 'conflict'
        ? c.doneConflict
        : a === 'taken'
          ? c.doneTaken
          : v === 'approve'
            ? before
              ? put(before.month === month ? c.doneYesSame : c.doneYes, {
                  old: word(before.month),
                })
              : c.doneYes0
            : !ledger.on
              ? c.doneNoOff
              : before
                ? put(c.doneNo, { month: word(before.month) })
                : c.doneNo0;
    setSaid({ month, text, yes: v === 'approve' && a !== 'conflict' });
    go({ month }, 'replace');
  };
  const ready = async () => {
    setBusy('prepare');
    setFailed(null);
    setNone(null);
    const { answer: a, out } = await prepare();
    setBusy(null);
    if (a === 'nobody') return setNone(out ?? []);
    if (a !== 'done' && a !== 'taken')
      return setFailed({ at: 'prepare', why: a });
    setSaid({ month: here, text: put(c.donePrep, { month: word(here) }) });
    go({ month: here }, 'replace');
  };

  /* After the dialog has closed and given the focus back to a button that may be gone, it goes to what happened. */
  useEffect(() => {
    if (said) heading.current?.focus({ preventScroll: true });
  }, [said]);

  const names = (list: Entry[]) => (
    <ul className="lb-names">
      {list.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            onClick={() => pick(e.id, true)}
            onPointerEnter={(ev) =>
              ev.pointerType === 'mouse' && setPoint(e.id)
            }
            onPointerLeave={() => setPoint(null)}
            onFocus={() => setPoint(e.id)}
            onBlur={() => setPoint(null)}
          >
            <bdi>{e.name}</bdi>
          </button>
        </li>
      ))}
    </ul>
  );
  const spoken =
    said?.month === month ? (
      <>
        <p className="lb-said">
          <Tick />
          {said.text}
        </p>
        {next && state !== 'waiting' ? (
          <button type="button" className="lb-next" onClick={next.open}>
            {put(c.nextWs, { ws: own(next.label) })}
          </button>
        ) : null}
      </>
    ) : null;
  const off = ledger.on ? null : (
    <p className="lb-off" id="lb-off">
      <span>
        {c.offB}{' '}
        {state === 'waiting' ? put(c.offReject, { month: word(month) }) : ''}
      </span>{' '}
      <a href={hrefs.features}>
        {c.offLink}
        <ArrowUpRight size={15} aria-hidden className="lb-flip" />
      </a>
    </p>
  );
  const nobody = (
    <p className="lb-none" role="status">
      {none ? (
        <>
          <b>{c.nobody}</b> {c.nobodyB}
        </>
      ) : null}
    </p>
  );
  const preparing = (again: boolean) =>
    ledger.on ? (
      <>
        <button
          type="button"
          className={again ? 'lb-btn' : 'lb-btn lb-go'}
          aria-disabled={busy === 'prepare'}
          onClick={() => busy !== 'prepare' && void ready()}
        >
          {busy === 'prepare'
            ? c.preparing
            : put(again ? c.again2 : c.prepare, { month: word(here) })}
        </button>
        <p className="lb-wrong" role="alert">
          {failed?.at === 'prepare'
            ? failed.why === 'off'
              ? c.isOff
              : put(failed.why === 'lost' ? c.prepLost : c.prepFail, {
                  month: word(here),
                })
            : ''}
        </p>
      </>
    ) : null;

  /** Who comes into the public names and who leaves them. */
  const whoMoved = (words: { enter: string; leave: string }) => {
    if (!result || !old) return null;
    const { enter, leave } = changeOf(result, old);
    return enter.length || leave.length ? (
      <div className="lb-change">
        {enter.length ? (
          <section>
            <h3>{words.enter}</h3>
            {names(enter)}
          </section>
        ) : null}
        {leave.length ? (
          <section data-out>
            <h3>{words.leave}</h3>
            {names(leave)}
          </section>
        ) : null}
      </div>
    ) : (
      <p>{c.sameFive}</p>
    );
  };
  let about: ReactNode = null;
  if (result && state === 'waiting') {
    const end = lastDay(month),
      late =
        result.prepared.slice(0, 10) === today
          ? left === 0
            ? c.soon0
            : c.soon
          : c.early;
    about = (
      <>
        <h2 ref={heading} tabIndex={-1}>
          {ledger.on ? put(c.waitT, { month: word(month) }) : c.offT}
        </h2>
        {spoken}
        {off}
        {ledger.on ? (
          <p className="lb-soft">
            {!visible
              ? c.waitNowNone
              : visible.month === month
                ? put(c.waitSame, {
                    month: word(month),
                    day: w.day(visible.decided!),
                  })
                : put(c.waitNow, { month: word(visible.month) })}
          </p>
        ) : null}
        {!old ? (
          <section>
            <h3>{c.firstFive}</h3>
            {names(publicOf(result))}
          </section>
        ) : (
          whoMoved(
            ledger.on
              ? { enter: c.enter, leave: c.leave }
              : { enter: c.enterOff, leave: c.leaveOff },
          )
        )}
        {ledger.on && result.prepared.slice(0, 10) < end && here === month ? (
          <p className="lb-early">
            <Clock3 size={17} aria-hidden />
            <span>
              {put(late, {
                day: w.day(result.prepared),
                month: word(month),
                left: w.left(left),
              })}
            </span>
          </p>
        ) : null}
      </>
    );
  } else if (result) {
    const later = ledger.results.find(
      (r) => r.state === 'approved' && beforeOf(ledger, r)?.id === result.id,
    );
    about = (
      <>
        <h2 ref={heading} tabIndex={-1}>
          {put(
            state === 'visible' ? c.visT : state === 'past' ? c.pastT : c.rejT,
            { month: word(month) },
          )}
        </h2>
        {spoken}
        <p className="lb-soft">
          {state === 'visible'
            ? put(c.visB, { day: w.day(result.decided!) })
            : state === 'past'
              ? later
                ? put(c.pastB, {
                    day: w.day(result.decided!),
                    next: word(later.month),
                  })
                : put(c.pastOff, { day: w.day(result.decided!) })
              : c.rejB}{' '}
          {result.entries.length === 1
            ? c.ranked.one
            : put(c.ranked.many, { n: result.entries.length })}
          .
        </p>
        {off}
        {said?.yes && said.month === month
          ? whoMoved({ enter: c.entered, leave: c.left })
          : null}
        {month === here && ledger.on ? (
          <div className="lb-again">
            <p className="lb-soft">
              {put(c.again, { month: word(here), day: w.day(lastDay(here)) })}
            </p>
            {preparing(true)}
            {nobody}
          </div>
        ) : null}
      </>
    );
  } else {
    about = (
      <>
        <h2 ref={heading} tabIndex={-1}>
          {!ledger.on
            ? c.offT
            : put(state === 'missed' ? c.missT : c.openT, {
                month: word(month),
              })}
        </h2>
        {off}
        {state === 'missed' ? (
          <p className="lb-soft">{c.missB}</p>
        ) : ledger.on ? (
          <>
            <p className="lb-soft">{c.openB}</p>
            <p className="lb-early">
              <Clock3 size={17} aria-hidden />
              <span>
                {put(left ? c.openEnd : c.openEnd0, {
                  left: w.left(left),
                  day: w.day(lastDay(month)),
                  month: word(month),
                })}
              </span>
            </p>
            <div>{preparing(false)}</div>
            {nobody}
          </>
        ) : null}
      </>
    );
  }
  const verdicts =
    result && state === 'waiting' ? (
      <>
        <button
          type="button"
          className="lb-btn lb-go"
          aria-disabled={!ledger.on}
          aria-describedby={ledger.on ? undefined : 'lb-off'}
          onClick={() => {
            if (ledger.on) question('approve');
          }}
        >
          {put(c.approve, { month: word(month) })}
        </button>
        <button
          type="button"
          className="lb-btn"
          onClick={() => question('reject')}
        >
          {c.reject}
        </button>
      </>
    ) : null;

  /* What clients see moves from one month to the other: the eye goes with it, in front of whoever approved. */
  const still = useReducedMotion(),
    eye = useRef<{ id?: string; at: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const el = field.current?.querySelector('[data-eye]'),
      was = eye.current,
      at = el?.getBoundingClientRect();
    eye.current = at ? { id: visible?.id, at } : null;
    if (!el || !at || !was || was.id === visible?.id || still) return;
    /* What is said there now waits until the eye has left the place. */
    field.current
      ?.querySelector('.lb-head-old > span')
      ?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 220,
        delay: 420,
        fill: 'backwards',
      });
    el.animate(
      [
        {
          transform: `translate(${was.at.left - at.left}px, ${was.at.top - at.top}px) scale(1.25)`,
        },
        { transform: 'none' },
      ],
      /* It leaves once the dialog is out of the way. */
      {
        duration: 760,
        delay: 230,
        fill: 'backwards',
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    );
  });

  const reader =
    client && result ? (
      <Client
        id={client}
        result={result}
        state={state}
        ledger={ledger}
        heading={heading}
        onPick={(id) => pick(id, true)}
        onMonth={(m) => go({ month: m, client })}
        onClose={close}
        clientHref={hrefs.client(client)}
        c={c}
        w={w}
      />
    ) : null;
  const chip =
    waiting && waiting.month !== month
      ? {
          text: put(c.toReview, { month: word(waiting.month) }),
          to: waiting.month,
        }
      : !waiting && ledger.on && !resultOf(ledger, here) && month !== here
        ? {
            text: put(left ? c.toPrepare : c.toPrepare0, {
              left: w.left(left),
              month: word(here),
            }),
            to: here,
          }
        : null;
  return (
    <main className="lb" id="lb" ref={calm}>
      <header className="lb-top">
        <Mark />
        <div>
          <h1>{c.title}</h1>
          <p className="lb-facts">
            <span>
              {visible && ledger.on ? (
                <Eye size={16} aria-hidden />
              ) : (
                <EyeOff size={16} aria-hidden />
              )}
              {!ledger.on ? (
                c.seeOff
              ) : visible ? (
                <span>
                  {put(c.see, { month: word(visible.month) })}
                  <span className="lb-since">
                    {' '}
                    {put(c.since, { day: w.day(visible.decided!) })}
                  </span>
                </span>
              ) : (
                c.seeNone
              )}
            </span>
            {chip ? (
              <button
                type="button"
                className="lb-chip"
                onClick={() => go({ month: chip.to })}
              >
                {chip.text}
              </button>
            ) : null}
          </p>
        </div>
      </header>
      <div className="lb-bar">
        <Months
          months={months}
          ledger={ledger}
          today={today}
          month={month}
          against={old?.month}
          onMonth={(m) => go({ month: m, client: client ?? undefined })}
          c={c}
          w={w}
        />
      </div>
      <p className="sr-only" role="status">
        {said?.text}
      </p>
      <div className="lb-room" data-room={room} data-alone={!old || undefined}>
        {room !== 'wide' ? (
          <aside className="lb-about" aria-label={word(month)}>
            {about}
            <Dock
              key={result?.id}
              said={said?.month === month ? said.text : ''}
            >
              {verdicts}
            </Dock>
          </aside>
        ) : null}
        <section
          ref={field}
          className="lb-field"
          aria-label={`${c.ranking}, ${word(month)}`}
        >
          {result ? (
            <div className="lb-tools">
              {result.out ? (
                <div
                  className="lb-seg"
                  role="radiogroup"
                  aria-label={c.show}
                  data-at={view}
                >
                  {(['order', 'out'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={view === v}
                      tabIndex={view === v ? 0 : -1}
                      onKeyDown={(e) => {
                        if (!/^Arrow/u.test(e.key)) return;
                        e.preventDefault();
                        const to = v === 'order' ? 'out' : 'order';
                        go(
                          {
                            ...place,
                            month,
                            view: to === 'out' ? 'out' : undefined,
                          },
                          'replace',
                        );
                        const box = e.currentTarget.parentElement;
                        requestAnimationFrame(() =>
                          box
                            ?.querySelector<HTMLElement>(
                              '[aria-checked="true"]',
                            )
                            ?.focus(),
                        );
                      }}
                      onClick={() =>
                        go(
                          {
                            ...place,
                            month,
                            view: v === 'out' ? 'out' : undefined,
                          },
                          'replace',
                        )
                      }
                    >
                      {v === 'order' ? c.ranking : c.out}
                      <b>
                        {v === 'order'
                          ? result.entries.length
                          : result.out!.length}
                      </b>
                    </button>
                  ))}
                </div>
              ) : null}
              <Find
                onStart={() => {
                  start.current = client ? null : window.scrollY;
                }}
                result={result}
                old={old}
                onFound={(id) => pick(id, true)}
                c={c}
                w={w}
              />
            </div>
          ) : null}
          {view === 'out' ? (
            <OutList
              note={
                month === here && ledger.on
                  ? put(c.outAgain, {
                      day: w.day(result!.prepared),
                      month: word(month),
                    })
                  : ''
              }
              out={result!.out!}
              client={client}
              onPick={(id) => pick(id)}
              c={c}
            />
          ) : none?.length && !result ? (
            <OutList
              out={none}
              onPick={(id) => router.push(hrefs.client(id))}
              client={null}
              c={c}
            />
          ) : (
            <Crossing
              key={ws.id}
              now={result ?? null}
              old={old}
              oldHead={
                old ? (
                  <>
                    <b>
                      {room === 'phone' ? w.short(old.month) : word(old.month)}
                    </b>
                    <span>
                      {old.id === visible?.id && ledger.on ? (
                        <Eye size={15} aria-hidden data-eye />
                      ) : null}
                      {old.id !== visible?.id || !ledger.on
                        ? c.colOld.before
                        : old.month === month
                          ? put(c.colSame, { day: w.day(old.decided!) })
                          : c.colOld.now}
                    </span>
                  </>
                ) : null
              }
              nowHead={
                <>
                  <b>{word(month)}</b>
                  <span>
                    {state === 'visible' ? (
                      <Eye size={15} aria-hidden data-eye />
                    ) : null}
                    {!ledger.on && (state === 'waiting' || state === 'open')
                      ? c.group.off
                      : state === 'open' || state === 'missed'
                        ? c.state[state]
                        : state === 'waiting' && old?.month === month
                          ? put(c.colNew, { day: w.day(result!.prepared) })
                          : c.colNow[state]}
                  </span>
                </>
              }
              client={client}
              point={point}
              onPick={(id) => (id ? pick(id) : close())}
              w={w}
              c={c}
              room={room}
              seen={
                !ledger.on
                  ? 'off'
                  : state === 'waiting'
                    ? 'soon'
                    : state === 'visible'
                      ? 'now'
                      : state === 'past'
                        ? 'past'
                        : 'never'
              }
              dim={!ledger.on || state === 'rejected'}
            />
          )}
        </section>
        {room === 'wide' ? (
          <aside className="lb-reader" aria-label={c.ranking}>
            <div className="lb-scroll">
              {reader ?? (
                <div className="lb-about">
                  {about}
                  <How c={c} />
                </div>
              )}
            </div>
            {verdicts ? <div className="lb-verdicts">{verdicts}</div> : null}
          </aside>
        ) : null}
        {room !== 'wide' ? <How c={c} /> : null}
      </div>
      {room === 'wide' ? null : (
        <Drawer open={!!reader} onClose={close} label={c.ranking}>
          {reader}
        </Drawer>
      )}
      {result ? (
        <Ask
          today={today}
          what={ask}
          on={ledger.on}
          changed={changed}
          result={result}
          old={old}
          visible={visible}
          ws={ws.label}
          busy={busy === 'approve' || busy === 'reject'}
          failed={failed?.at === 'ask' ? failed.why : null}
          still={failed?.still}
          onDo={() => void rule()}
          onClose={() => setAsk(null)}
          c={c}
          w={w}
        />
      ) : null}
    </main>
  );
}

/** Where there is no room beside the orders, the reader rises from the bottom edge. Pull it down or press outside to leave. */
function Drawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null),
    held = useRef<ReactNode>(null),
    from = useRef<number | null>(null);
  // eslint-disable-next-line react-hooks/refs -- the last content stays while the drawer leaves
  if (open) held.current = children;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  const pull = (y: number) => {
    const d = Math.max(0, y - (from.current ?? y));
    box.current?.style.setProperty('--pull', `${d}px`);
    return d;
  };
  return (
    <dialog
      ref={box}
      className="lb-drawer"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="lb-drawer-in">
        <div
          className="lb-grip"
          aria-hidden
          onPointerDown={(e) => {
            from.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
            box.current?.setAttribute('data-held', '');
          }}
          onPointerMove={(e) => from.current !== null && pull(e.clientY)}
          onPointerUp={(e) => {
            const d = pull(e.clientY);
            from.current = null;
            box.current?.removeAttribute('data-held');
            box.current?.style.setProperty('--pull', '0px');
            if (d > 90) onClose();
          }}
          onPointerCancel={() => {
            from.current = null;
            box.current?.removeAttribute('data-held');
            box.current?.style.setProperty('--pull', '0px');
          }}
        />
        {/* eslint-disable-next-line react-hooks/refs -- see above */}
        {open ? children : held.current}
      </div>
    </dialog>
  );
}

/** A check that is drawn as it is said. */
export const Tick = () => (
  <svg
    className="lb-tick"
    viewBox="0 0 20 20"
    width="20"
    height="20"
    aria-hidden
  >
    <circle cx="10" cy="10" r="9" />
    <path d="M5.8 10.4 8.7 13.2 14.2 7.4" pathLength={1} />
  </svg>
);

/**
 * The decision where there is no room beside the orders: in its place while that is on screen, and at the bottom edge
 * once it has scrolled away. It is one pair of buttons, moved. After the decision the same place says what happened.
 */
function Dock({ said, children }: { said: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null),
    [away, setAway] = useState(false),
    [quiet, setQuiet] = useState('');
  useEffect(() => {
    const el = place.current;
    if (!el) return;
    const watch = new IntersectionObserver(
      /* Half under the top bar is already out of reach. */
      ([e]) => setAway(e!.intersectionRatio < 0.98),
      { rootMargin: '-56px 0px -72px', threshold: [0, 0.98, 1] },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!said || !away) return;
    const t = setTimeout(() => setQuiet(said), 5200);
    return () => clearTimeout(t);
  }, [said, away]);
  const on = away && (!!children || (!!said && quiet !== said));
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.lbDock = '';
    return () => void delete document.documentElement.dataset.lbDock;
  }, [on]);
  return (
    <div ref={place} className="lb-dock" data-empty={!children || undefined}>
      {children ? (
        <div className="lb-verdicts" data-docked={away || undefined}>
          {children}
        </div>
      ) : on ? (
        <p className="lb-verdicts lb-said" data-docked aria-hidden>
          <Tick />
          {said}
        </p>
      ) : null}
    </div>
  );
}
