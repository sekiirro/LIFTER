'use client';

/** The check-ins behind a number: who sent it, how much of the 24 hours the follow-up took, and what can still be decided about it. */
import { Check, ChevronDown, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { firstName, put } from '../copy';
import { useTeam } from '../store';
import { Find } from '../ui';
import { Unfold } from '../Unfold';
import { monthName } from '../words';
import {
  DISPUTE_WHYS,
  type DisputeWhy,
  type Settled,
} from '../../../../lib/platform-owner/people';
import {
  readSaidAction,
  type Said,
} from '../../../../app/(app)/(gated)/team/performance-actions';
import {
  DAY,
  HOUR,
  dayAt,
  dueOf,
  placeOf,
  stateOf,
  stepOf,
  type CheckIn,
  type State,
} from '../../../../lib/platform-owner/performance';
import { countsIn } from './LiveWork';
import { useBook, useWork } from './store';
import {
  dayLong,
  dayOf,
  dayText,
  doubtWhy,
  own,
  say,
  span,
  stepName,
  timeText,
  type W,
} from './words';

const FIRST = 7;
type Group = { key: string; title: string; tone: string; list: CheckIn[] };
/** Open ones by how long they have waited, the longest first; then late, in time, still inside, and never sent. */
function groupsOf(l: readonly CheckIn[], now: number, w: W): Group[] {
  const of = (s: string) => l.filter((c) => stateOf(c, now) === s),
    over = (c: CheckIn) => now - dueOf(c)!,
    old = (a: CheckIn, b: CheckIn) => placeOf(a) - placeOf(b),
    fresh = (a: CheckIn, b: CheckIn) => placeOf(b) - placeOf(a),
    open = of('open').sort(old);
  return [
    {
      key: 'g3',
      title: w.g3,
      tone: 'open',
      list: open.filter((c) => over(c) > 3 * DAY),
    },
    {
      key: 'g1',
      title: w.g1,
      tone: 'open',
      list: open.filter((c) => over(c) > DAY && over(c) <= 3 * DAY),
    },
    {
      key: 'g0',
      title: w.g0,
      tone: 'open',
      list: open.filter((c) => over(c) <= DAY),
    },
    { key: 'on', title: w.gOn, tone: 'on', list: of('on').sort(old) },
    { key: 'late', title: w.gLate, tone: 'late', list: of('late').sort(fresh) },
    { key: 'in', title: w.gIn, tone: 'in', list: of('in').sort(fresh) },
    {
      key: 'unsent',
      title: w.gNo,
      tone: 'unsent',
      list: of('unsent').sort(fresh),
    },
  ].filter((g) => g.list.length);
}

export function Checks({
  list,
  only,
}: {
  list: readonly CheckIn[];
  only: State | null;
}) {
  const { locale } = useTeam(),
    { spot, go } = useWork(),
    b = useBook(),
    w = say(locale);
  const [q, setQ] = useState(''),
    [all, setAll] = useState<Record<string, boolean>>({}),
    [open, setOpen] = useState<string | null>(null);
  const term = q.trim().toLocaleLowerCase();
  const shown = list.filter(
    (c) =>
      (!spot.day || dayAt(placeOf(c)) === spot.day) &&
      (spot.step === null || stepOf(c, b.now) === spot.step) &&
      (!only || stateOf(c, b.now) === only) &&
      (!term || c.client.toLocaleLowerCase().includes(term)),
  );
  const groups = useMemo(() => groupsOf(shown, b.now, w), [shown, b.now, w]);
  return (
    <div className="wk-checks">
      <div className="wk-tools">
        {spot.day ? (
          <p className="wk-dayis">
            <b>
              {dayLong(
                dayOf(`${spot.month}-${String(spot.day).padStart(2, '0')}`),
                locale,
              )}
            </b>
            <button
              type="button"
              className="ptr-tm-btn"
              data-quiet
              onClick={() => go({ day: null })}
            >
              {put(w.allDays, { m: monthName(spot.month, locale) })}
            </button>
          </p>
        ) : null}
        {spot.step !== null ? (
          <p className="wk-dayis">
            <b>{stepName(spot.step, locale)}</b>
            <button
              type="button"
              className="ptr-tm-btn"
              data-quiet
              onClick={() => go({ step: null })}
            >
              {w.allReplies}
            </button>
          </p>
        ) : null}
        <span className="ptr-tm-gap" />
        {list.length > FIRST ? (
          <Find value={q} onChange={setQ} hint={w.find} />
        ) : null}
      </div>
      {groups.length ? (
        groups.map((g) => {
          const some =
            all[g.key] || g.list.length <= FIRST + 2
              ? g.list
              : g.list.slice(0, FIRST);
          return (
            <section key={g.key} className="wk-group" data-s={g.tone}>
              <h3>
                <span>
                  {g.title}
                  <i>{g.list.length}</i>
                </span>
                {g.key === 'unsent' ? null : (
                  <small dir="ltr" aria-hidden>
                    <span
                      style={{ left: `${AT(24)}%` }}
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                    >
                      {w.day24}
                    </span>
                    {g.tone === 'open' || g.tone === 'late' ? (
                      <>
                        <span
                          data-mid=""
                          style={{ left: `${AT(48)}%` }}
                          dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        >
                          {w.over1}
                        </span>
                        <span
                          style={{ left: `${AT(96)}%` }}
                          dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        >
                          {w.over3}
                        </span>
                      </>
                    ) : null}
                  </small>
                )}
              </h3>
              <ul>
                {some.map((c) => (
                  <One
                    key={c.id}
                    c={c}
                    open={open === c.id}
                    onOpen={() => setOpen(open === c.id ? null : c.id)}
                  />
                ))}
              </ul>
              {some.length < g.list.length ? (
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  onClick={() => setAll({ ...all, [g.key]: true })}
                >
                  {put(w.more, { n: g.list.length - some.length })}
                </button>
              ) : null}
            </section>
          );
        })
      ) : (
        <p className="wk-none">{term ? w.noFind : w.none}</p>
      )}
    </div>
  );
}

/** The 24 hours take the first half. Beyond them the scale is shorter, so one day over and three days over are marked. */
const AT = (h: number) =>
  h <= 24
    ? (h / 24) * 52
    : h <= 48
      ? 52 + ((h - 24) / 24) * 20
      : h <= 96
        ? 72 + ((h - 48) / 48) * 18
        : 90 + Math.min(1, (h - 96) / 240) * 8;
/** How much of the 24 hours it took. The line at the end of them stands in the same place in every row. */
export function Track({ c }: { c: CheckIn }) {
  const { locale } = useTeam(),
    b = useBook(),
    w = say(locale);
  if (c.sent === null) return <span className="wk-track" data-void />;
  const s = stateOf(c, b.now),
    took = ((c.done?.at ?? b.now) - c.sent) / HOUR,
    at = AT(took);
  return (
    <span
      className="wk-track"
      dir="ltr"
      data-s={s}
      data-done={c.done ? '' : undefined}
      role="img"
      aria-label={put(c.done ? w.track : w.trackOpen, {
        name: own(c.client),
        s: timeText(c.sent, locale),
        t: span(took * HOUR, locale),
      })}
      style={{ '--at': `${at}%` } as CSSProperties}
    >
      {took > 24 ? (
        <>
          <u style={{ insetInlineStart: `${AT(48)}%` }} />
          <u style={{ insetInlineStart: `${AT(96)}%` }} />
        </>
      ) : null}
      <i />
      <b />
    </span>
  );
}
const stand = (c: CheckIn, now: number, l: 'ar' | 'en', w: W) => {
  const s = stateOf(c, now);
  if (s === 'unsent') return w.gNo;
  const due = dueOf(c)!;
  return s === 'open'
    ? put(w.overBy, { t: span(now - due, l) })
    : s === 'on'
      ? put(w.left, { t: span(due - now, l) })
      : put(w.after, { t: span(c.done!.at - c.sent!, l) });
};
/** The platform owner's side of it, only when there is one. */
const mine = (c: CheckIn, w: W) =>
  c.dispute
    ? {
        open: w.inDoubt,
        valid: w.wasBack,
        falseFollowUp: w.stands,
        additionalPenalty: put(w.moreOff, {
          n: own(Number(c.dispute.more ?? 0)),
        }),
      }[c.dispute.state]
    : c.answer === 'waiting'
      ? w.waitsYou
      : c.answer === 'rejected'
        ? w.youSaidNo
        : '';
/** What was typed and not sent yet, per check-in. */
const REASONS = new Map<string, string>();

export function One({
  c,
  open,
  onOpen,
  coach,
  answered,
}: {
  c: CheckIn;
  open: boolean;
  onOpen: () => void;
  /** It was on the list and has its answer now. */ answered?: boolean;
  /** Named when the list is of several coaches. */ coach?: string;
}) {
  const { locale, personOf, me } = useTeam(),
    b = useBook(),
    w = say(locale),
    id = useId(),
    s = stateOf(c, b.now),
    note = mine(c, w) || (answered ? w.agreed : ''),
    by =
      c.done && c.done.by !== c.coach && c.done.by !== me
        ? personOf(c.done.by)?.name
        : null;
  return (
    <li className="wk-one" data-open={open || undefined} data-s={s}>
      <button
        type="button"
        className="wk-line"
        aria-expanded={open}
        aria-controls={id}
        onClick={onOpen}
      >
        <span className="wk-client">
          <b>
            <bdi>{c.client}</bdi>
          </b>
          <small>
            {coach ? (
              <span className="wk-of">
                <bdi>{coach}</bdi>
              </span>
            ) : null}
            {put(c.sent ? w.sentAt : w.plannedAt, {
              d: timeText(c.sent ?? c.planned, locale),
            })}
          </small>
        </span>
        <Track c={c} />
        <span className="wk-stand">
          <b>{stand(c, b.now, locale, w)}</b>
          {note ? (
            <small
              data-you={
                c.answer === 'waiting' ||
                c.dispute?.state === 'open' ||
                undefined
              }
            >
              {note}
            </small>
          ) : by ? (
            <small>{put(w.byOther, { name: own(firstName(by)) })}</small>
          ) : null}
        </span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <Unfold open={open}>
        <div id={id} className="wk-in">
          <Inside c={c} />
        </div>
      </Unfold>
    </li>
  );
}

function Inside({ c }: { c: CheckIn }) {
  const { locale, personOf, me } = useTeam(),
    b = useBook(),
    w = say(locale),
    due = dueOf(c),
    name = (id: string | null) =>
      own(firstName(personOf(id ?? '')?.name ?? w.nobody));
  return (
    <>
      <div className="wk-facts">
        {c.sent ? <Wrote c={c} /> : null}
        <ol className="wk-log">
          {c.sent ? (
            <li>
              {w.hSent}
              <time>{timeText(c.sent, locale)}</time>
            </li>
          ) : null}
          {[
            due && due < b.now ? { at: due, x: w.hDue } : null,
            c.done
              ? {
                  at: c.done.at,
                  x: put(w.hDone, {
                    name:
                      c.done.by === me
                        ? locale === 'ar'
                          ? 'إنت'
                          : 'You'
                        : name(c.done.by),
                  }),
                }
              : null,
          ]
            .filter((x) => !!x)
            .sort((x, y) => x.at - y.at)
            .map((x) => (
              <li key={x.x}>
                {x.x}
                <time>{timeText(x.at, locale)}</time>
              </li>
            ))}
          {c.answer === 'rejected' ? (
            <li data-strong>{put(w.hNo, { why: own(c.reason ?? '') })}</li>
          ) : null}
          {c.coach && c.cost ? (
            <li data-strong>
              {put(w.hCost, {
                name: name(c.coach),
                m: monthName(c.cost, locale),
              })}
            </li>
          ) : null}
        </ol>
      </div>
      <Decide c={c} />
      <Link
        className="ptr-tm-btn wk-file"
        data-quiet
        href={`/clients/${c.clientId}?workspace=${b.ws}`}
      >
        {put(w.openClient, { name: own(firstName(c.client)) })}
        <ExternalLink size={15} aria-hidden />
      </Link>
    </>
  );
}

/** Whatever can still be answered about this check-in. Each answer says what it costs before it is given. */
export function Decide(p: { c: CheckIn; bare?: boolean }) {
  const box = useRef<HTMLDivElement>(null),
    acted = useRef(false);
  /* What was pressed is gone after an answer. The next question takes the focus, and after the last one the row it was about. */
  const follow = () => {
    if (
      !acted.current ||
      (document.activeElement && document.activeElement !== document.body)
    )
      return;
    const next =
      box.current?.querySelector<HTMLElement>('.wk-ask :is(input, textarea)') ??
      (box.current?.querySelector('.wk-ask .ptr-tm-help')
        ? box.current.querySelector<HTMLElement>('.wk-ask button')
        : null);
    (
      next ?? box.current?.closest('li')?.querySelector<HTMLElement>('.wk-line')
    )?.focus({ preventScroll: true });
  };
  return (
    <div
      ref={box}
      className="wk-decide"
      onClickCapture={() => (acted.current = true)}
    >
      <Answer {...p} onShown={follow} />
    </div>
  );
}
function Answer({
  c,
  bare,
  onShown,
}: {
  c: CheckIn;
  bare?: boolean;
  onShown: () => void;
}) {
  const { locale, personOf } = useTeam(),
    work = useWork(),
    b = useBook(),
    w = say(locale),
    s = stateOf(c, b.now),
    due = dueOf(c),
    name = own(firstName(personOf(c.coach ?? '')?.name ?? w.nobody)),
    M = monthName(countsIn(b, c), locale);
  const [ask, setAsk] = useState<'no' | 'doubt' | 'mark' | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(onShown);
  const run = async (f: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    const ok = await f();
    setBusy(false);
    if (ok) setAsk(null);
  };
  if (c.dispute?.state === 'open')
    return (
      <Settle
        c={c}
        busy={busy}
        onGo={(how, more) => void run(() => work.settle(c, how, more))}
      />
    );
  if (c.answer === 'waiting') {
    const early = !!due && due > b.now;
    return (
      <div className="wk-ask" data-busy={busy || undefined}>
        {ask === 'no' ? (
          <Reason
            id={c.id}
            title={w.noTitle}
            hint={`${w.noHint} ${put(w.noCost, { name, m: M })}`}
            go={w.noGo}
            busy={busy}
            onCancel={() => setAsk(null)}
            onGo={(x) => void run(() => work.no(c, x))}
          />
        ) : (
          <>
            <div className="wk-row">
              <button
                type="button"
                className="ptr-tm-btn"
                data-main={bare ? undefined : ''}
                aria-disabled={busy || undefined}
                onClick={() => void run(() => work.yes([c]))}
              >
                <Check size={16} aria-hidden />
                {w.yes}
              </button>
              <button
                type="button"
                className="ptr-tm-btn"
                aria-disabled={early || busy || undefined}
                onClick={() => !early && setAsk('no')}
              >
                {w.no}
              </button>
            </div>
            {early ? (
              <p className="ptr-tm-help">
                {put(w.noFrom, { d: timeText(due, locale) })}
              </p>
            ) : null}
          </>
        )}
      </div>
    );
  }
  if (s === 'open' || s === 'on')
    return (
      <div className="wk-ask" data-busy={busy || undefined}>
        {ask === 'mark' ? (
          <>
            <p className="ptr-tm-help">
              {s === 'open'
                ? c.cost
                  ? put(w.markSub, { name })
                  : put(w.markSubFree, { name })
                : w.markSubOn}{' '}
              {w.sFinal}
            </p>
            <div className="wk-row">
              <button
                type="button"
                className="ptr-tm-btn"
                data-main
                autoFocus
                aria-disabled={busy || undefined}
                onClick={() => void run(() => work.mark(c))}
              >
                {w.sureMark}
              </button>
              <button
                type="button"
                className="ptr-tm-btn"
                data-quiet
                onClick={() => setAsk(null)}
              >
                {w.cancel}
              </button>
            </div>
          </>
        ) : ask === 'doubt' ? (
          <Doubt
            c={c}
            onCancel={() => setAsk(null)}
            onGo={(x) => void run(() => work.doubt(c, x))}
          />
        ) : (
          <div className="wk-row">
            <button
              type="button"
              className="ptr-tm-btn"
              onClick={() => setAsk('mark')}
            >
              {w.mark}
            </button>
            {c.cost && !c.dispute ? (
              <button
                type="button"
                className="ptr-tm-btn"
                data-quiet
                onClick={() => setAsk('doubt')}
              >
                {w.doubt}
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  if (s === 'late' && c.cost && !c.dispute)
    return (
      <div className="wk-ask" data-busy={busy || undefined}>
        {ask === 'doubt' ? (
          <Doubt
            c={c}
            onCancel={() => setAsk(null)}
            onGo={(x) => void run(() => work.doubt(c, x))}
          />
        ) : (
          <button
            type="button"
            className="ptr-tm-btn"
            onClick={() => setAsk('doubt')}
          >
            {w.doubt}
          </button>
        )}
      </div>
    );
  return null;
}
function Doubt({
  c,
  onGo,
  onCancel,
}: {
  c: CheckIn;
  onGo: (x: DisputeWhy) => void;
  onCancel: () => void;
}) {
  const { locale } = useTeam(),
    w = say(locale);
  return (
    <Choose
      key={c.id}
      title={w.doubtTitle}
      items={DISPUTE_WHYS.map((x) => ({ id: x, label: doubtWhy(x, locale) }))}
      go={w.doubtGo}
      onCancel={onCancel}
      onGo={(x) => onGo(x as DisputeWhy)}
    />
  );
}
/** What the client answered, read when the row is opened. */
const WROTE = new Map<string, Said>();
function Wrote({ c }: { c: CheckIn }) {
  const { locale } = useTeam(),
    b = useBook(),
    w = say(locale),
    key = `${c.id}${locale}`;
  const [said, setSaid] = useState<Said | null>(() => WROTE.get(key) ?? null),
    [turn, setTurn] = useState(0);
  useEffect(() => {
    if (WROTE.has(key)) return;
    let on = true;
    void readSaidAction(b.ws, c.clientId, c.id, locale)
      .catch((): Said => ({ status: 'failed' }))
      .then((x) => {
        if (x.status === 'ok') WROTE.set(key, x);
        if (on) setSaid(x);
      });
    return () => {
      on = false;
    };
  }, [b.ws, c.clientId, c.id, key, locale, turn]);
  if (!said) return <span className="ptr-tm-bone wk-wrote-bone" aria-busy />;
  if (said.status !== 'ok')
    return (
      <p className="ptr-tm-help" role="alert">
        {w.saidFailed}{' '}
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={() => (setSaid(null), setTurn(turn + 1))}
        >
          {w.retry}
        </button>
      </p>
    );
  if (!said.answers.length)
    return <p className="ptr-tm-help">{w.saidNothing}</p>;
  return (
    <dl>
      {said.answers.slice(0, 12).map((x, i) => (
        <div key={i} data-long={x.value.length > 24 || undefined}>
          <dt dir="auto">{x.label}</dt>
          <dd dir="auto">{x.value}</dd>
        </div>
      ))}
    </dl>
  );
}
function Settle({
  c,
  busy,
  onGo,
}: {
  c: CheckIn;
  busy: boolean;
  onGo: (how: Settled, more?: { c: number; why: string }) => void;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    [how, setHow] = useState<Settled | null>(null),
    [more, setMore] = useState(''),
    [why, setWhy] = useState(''),
    good = /^(?!0+(\.0{1,2})?$)\d{1,8}(\.\d{1,2})?$/.test(more.trim());
  return (
    <div className="wk-ask" data-busy={busy || undefined}>
      <p className="ptr-tm-help">
        {doubtWhy(c.dispute!.why, locale)}, {dayText(c.dispute!.at, locale)}
      </p>
      <Options
        title={w.settle}
        value={how}
        items={[
          { id: 'valid', label: w.sValid },
          { id: 'falseFollowUp', label: w.sFalse },
          { id: 'additionalPenalty', label: w.sMore },
        ]}
        onChange={(x) => setHow(x as Settled)}
      />
      {how === 'additionalPenalty' ? (
        <label className="ptr-tm-field wk-amount">
          <span>{w.sHow}</span>
          <input
            inputMode="decimal"
            dir="ltr"
            value={more}
            aria-invalid={(!!more && !good) || undefined}
            onChange={(e) => setMore(e.target.value)}
            placeholder="0.50"
          />
        </label>
      ) : null}
      {how === 'additionalPenalty' ? (
        <label className="ptr-tm-field wk-why">
          <span>{w.sWhy}</span>
          <input
            value={why}
            maxLength={500}
            dir="auto"
            onChange={(e) => setWhy(e.target.value)}
          />
        </label>
      ) : null}
      <div className="wk-row">
        <button
          type="button"
          className="ptr-tm-btn"
          data-main
          aria-disabled={
            !how ||
            (how === 'additionalPenalty' && (!good || !why.trim())) ||
            busy ||
            undefined
          }
          onClick={() =>
            how &&
            (how !== 'additionalPenalty'
              ? onGo(how)
              : good &&
                why.trim() &&
                onGo(how, {
                  c: Math.round(Number(more) * 100),
                  why: why.trim(),
                }))
          }
        >
          {w.sGo}
        </button>
        <span className="ptr-tm-help">{w.sFinal}</span>
      </div>
    </div>
  );
}
export function Options({
  title,
  items,
  value,
  onChange,
}: {
  title: string;
  items: { id: string; label: ReactNode }[];
  value: string | null;
  onChange: (x: string) => void;
}) {
  const id = useId();
  return (
    <fieldset className="wk-options">
      <legend>{title}</legend>
      {items.map((x) => (
        <label key={x.id}>
          <input
            type="radio"
            name={id}
            checked={value === x.id}
            onChange={() => onChange(x.id)}
          />
          <span>{x.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
export function Choose({
  title,
  items,
  go,
  onGo,
  onCancel,
  children,
}: {
  title: string;
  items: { id: string; label: ReactNode }[];
  go: string;
  onGo: (x: string) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    [x, setX] = useState<string | null>(null);
  return (
    <>
      <Options title={title} items={items} value={x} onChange={setX} />
      {children}
      <div className="wk-row">
        <button
          type="button"
          className="ptr-tm-btn"
          data-main
          aria-disabled={!x || undefined}
          onClick={() => x && onGo(x)}
        >
          {go}
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={onCancel}
        >
          {w.cancel}
        </button>
      </div>
    </>
  );
}
function Reason({
  id: of,
  title,
  hint,
  go,
  busy,
  onGo,
  onCancel,
}: {
  id: string;
  title: string;
  hint: string;
  go: string;
  busy: boolean;
  onGo: (x: string) => void;
  onCancel: () => void;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    id = useId(),
    [x, set] = useState(REASONS.get(of) ?? '');
  const setX = (s: string) => {
    REASONS.set(of, s);
    set(s);
  };
  return (
    <div
      className="wk-reason"
      onKeyDown={(e) => {
        /* Escape leaves the question, not the sheet it is on, and the words are kept. */
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    >
      <label htmlFor={id}>{title}</label>
      <textarea
        id={id}
        rows={2}
        maxLength={500}
        value={x}
        dir="auto"
        autoFocus
        aria-describedby={`${id}h`}
        onChange={(e) => setX(e.target.value)}
      />
      <p id={`${id}h`} className="ptr-tm-help">
        {hint}
      </p>
      <div className="wk-row">
        <button
          type="button"
          className="ptr-tm-btn"
          data-danger
          aria-disabled={!x.trim() || busy || undefined}
          onClick={() => x.trim() && onGo(x.trim())}
        >
          {go}
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={onCancel}
        >
          {w.cancel}
        </button>
      </div>
    </div>
  );
}
