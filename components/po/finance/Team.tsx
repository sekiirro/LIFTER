'use client';

/** Salaries: the team on three steps, and one person on their own. */
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Minus,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  lengthOf,
  pointsMonthOf,
  priceIn,
  read,
  rowsFor,
  salaryIn,
  shiftMonth,
  stageOf,
  yearOf,
  type Cur,
  type Group,
  type Line,
  type PriceDraft,
} from './model';
import type { Values } from './motion';
import { latin, pts, toMinor, useClosing } from './parts';
import { lastPay, useFin } from './store';
import { useHold, useUnit } from './ui';
import { Caption, egp, useAmount } from './bits';
import { Choice } from './Choice';
import { Door } from './Money';
import { ownPlan, phoneOwn, roomy, type OwnPlan, type Part } from './own';
import type { Body } from './Stage';
import { ACT, phoneTeam, teamPlan, tierOf, type Tier } from './tiers';
import { dayText, kindOf, put, whole } from './words';
import { waitingFollowupsHref } from '../../../lib/workforce/waiting-followups';
import { SLIM, world } from './world';

type Draft = { kind: 'extra' | 'cut' | 'base'; minor: number } | null;
export type TeamState = ReturnType<typeof useTeam>;

export function useTeam({
  W,
  H,
  on,
  cap: words,
}: {
  W: number;
  H: number;
  on: boolean;
  /** Phone: how tall the words are. */ cap: number;
}) {
  const f = useFin(),
    {
      book,
      month,
      now,
      param,
      setParam,
      locale,
      rtl,
      mName,
      n,
      first,
      wsOf,
      x,
    } = f,
    a = useAmount(),
    closing = useClosing();
  const [q, setQ] = useState(''),
    [draft, setDraft] = useState<Draft>(null),
    [unfold, setUnfold] = useState(false),
    [fill, setFill] = useState(0),
    [late, setLate] = useState<Set<string>>(() => new Set()),
    [hint, setHint] = useState<string | null>(null),
    [worth, setWorth] = useState<PriceDraft | null>(null),
    [hop, setHop] = useState<string | null>(null);
  const person = on ? param('person') : null,
    close = on ? param('close') : null,
    value = on && param('set') === 'value',
    theirs = param('as') === 'them';
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another person or month starts clean
    setDraft(null);
    setFill(0);
  }, [person, month, on]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another person or month starts clean
    if (!person) setUnfold(false);
  }, [person]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another person or month starts clean
    if (!value) setWorth(null);
  }, [value]);
  /** The month with whatever is being typed right now. Nothing here is kept until it is saved. */
  const view = useMemo(() => {
    if (worth) return read(book, month, null, undefined, worth);
    if (!draft || !person || !draft.minor) return now;
    const b = {
      ...book,
      staff: book.staff.map((s) =>
        s.id !== person || !s.pay[month]
          ? s
          : {
              ...s,
              pay: {
                ...s.pay,
                [month]: {
                  ...s.pay[month]!,
                  total: undefined,
                  base:
                    draft.kind === 'base' ? draft.minor : s.pay[month]!.base,
                },
              },
            },
      ),
    };
    return read(b, month);
  }, [book, draft, month, now, person, worth]);
  const rows = useMemo(
    () =>
      view.salaries.rows.map((r) =>
        late.has(r.staff.id) ? { ...r, pay: { ...r.pay, paid: null } } : r,
      ),
    [view, late],
  );
  const row = person ? (rows.find((r) => r.staff.id === person) ?? null) : null,
    open = row ? person : null,
    aside = !open && (close || value);
  /* While the value of a point is typed, everybody stands on what their points are worth. */
  const climbs = useMemo(() => {
    if (!worth || rows.length > 18) return null;
    const m = new Map<string, number>();
    for (const r of rows) {
      const p = r.part,
        v = p ? (r.pay.paid ? p.minor : p.minor + p.later) : 0,
        k = r.staff.cur === 'EGP' ? 1 : r.staff.cur === 'SAR' ? 13 : 50;
      m.set(r.staff.id, 70 * (1 - Math.exp(-(v * k) / 140_000)));
    }
    return m;
  }, [worth, rows]);
  const phone = W > 0 && W < 640,
    plan = useMemo(
      () =>
        on && W
          ? phone
            ? phoneTeam({
                cap: words,
                W,
                rows,
                open,
                aside: !!aside,
                causes:
                  closing.ws.length +
                  (rows.some((r) => r.net === null) ? 1 : 0),
              })
            : teamPlan({
                W,
                H,
                rows,
                top:
                  W < SLIM
                    ? words + 24
                    : aside
                      ? 44
                      : locale === 'ar'
                        ? 158
                        : 146,
                open,
                aside: !!aside,
                climb: climbs,
                pale: worth
                  ? new Set(
                      rows
                        .filter(
                          (r) =>
                            r.staff.cur !== worth.cur ||
                            (worth.who !== 'all' && worth.who !== r.staff.id),
                        )
                        .map((r) => r.staff.id),
                    )
                  : null,
              })
          : null,
      [
        on,
        W,
        H,
        rows,
        locale,
        open,
        phone,
        aside,
        closing.ws.length,
        climbs,
        words,
        worth,
      ],
    );
  const groups = useMemo(() => row?.part?.groups ?? [], [row]),
    price = row?.part?.price ?? 0;
  const own = useMemo(
    () =>
      row && W
        ? (phone ? phoneOwn : ownPlan)({
            W,
            H,
            row,
            groups,
            unfold,
            price,
            draft:
              draft && draft.kind !== 'base'
                ? { kind: draft.kind, minor: draft.minor }
                : null,
            theirs,
          })
        : null,
    [row, W, H, groups, unfold, price, draft, theirs, phone],
  );
  /* On a phone what has been opened begins at the top, whoever was pressed at the bottom. */
  useEffect(() => {
    if (phone && (person || close || value))
      window.scrollTo({ top: 0, behavior: 'instant' });
  }, [phone, person, close, value]);
  const climb = useRef(0),
    seal = useRef(0),
    redraw = useRef<(() => void) | null>(null);
  const found = useMemo(
    () =>
      q.trim().length > 0
        ? new Set(
            rows
              .filter((r) =>
                r.staff.name.toLowerCase().includes(q.trim().toLowerCase()),
              )
              .map((r) => r.staff.id),
          )
        : null,
    [q, rows],
  );
  const waits = useMemo(
    () =>
      close
        ? new Set(
            closing.rows
              .filter((r) => r.part!.open.includes(close))
              .map((r) => r.staff.id),
          )
        : null,
    [close, closing],
  );

  const scene = useMemo(() => {
    if (!plan) return null;
    const people = new Map(plan.people),
      steps = new Map(plan.steps);
    if (own && open) {
      people.forEach((q, id) => people.set(id, { ...q, s: 0.5 }));
      people.set(open, own.me);
      own.steps.forEach((s, i) => steps.set(i, s));
    }
    const ready = plan.tiers[1]!,
      wait = plan.tiers[2]!,
      focus = own
        ? {
            x: own.me.x,
            y: own.me.y - own.me.w * 0.5,
            r: own.me.w * 1.35,
            a: 1,
          }
        : {
            x:
              (close ? wait : ready).x +
              (close ? wait : ready).pitch * (close ? wait : ready).per * 0.5,
            y: (close ? wait : ready).y - 60,
            r: phone ? W * 0.7 : Math.min(620, W * 0.36),
            a: 1,
          };
    const v: Values = world({
      W,
      H: plan.H,
      floor: own ? (phone ? own.H - 12 : own.floor + 150) : plan.H + 60,
      rtl,
      people,
      steps,
      pool: focus,
      cast: own ? undefined : { x: 0.95, y: -0.34 },
      sun: own
        ? {
            x: own.x0 + (W - own.x0) * 0.62,
            y: own.floor - 170,
            r: W * 0.44,
            a: 0.12,
            lean: 0,
            long: 1.5,
          }
        : {
            x: W / 2,
            y: ready.y - 40,
            r: W * 0.56,
            a: 0.1,
            lean: 0,
            long: 2.3,
          },
    });
    const bodies = new Map<string, Body>();
    for (const t of plan.tiers)
      t.rows.forEach((r, i) => {
        const id = r.staff.id,
          me = id === open,
          amount =
            r.net === null
              ? x.noSalary
              : r.staff.cur === 'EGP'
                ? egp(r.net)
                : a(r.net, r.staff.cur);
        const lit =
            t.id === 'ready' && fill > 0 && !open && i / t.rows.length < fill,
          gone =
            (hint &&
              (t.id !== 'wait' ||
                (hint === 'none'
                  ? r.net !== null
                  : !r.part?.open.includes(hint)))) ||
            (found && !found.has(id)) ||
            (waits && !waits.has(id)) ||
            (worth &&
              (r.staff.cur !== worth.cur ||
                (worth.who !== 'all' && worth.who !== id)));
        const part = r.part,
          more = part ? part.minor + part.later : 0,
          /* What the points add, while the value of a point is being looked at. */
          worthOf = !part
            ? '0'
            : `${part.net > 0 && !r.pay.paid ? '+' : ''}${r.staff.cur === 'EGP' ? egp(r.pay.paid ? part.minor : more) : a(r.pay.paid ? part.minor : more, r.staff.cur)}`;
        bodies.set(id, {
          ...people.get(id)!,
          tone:
            t.id === 'wait' && !(me && !own?.blocked && r.net !== null)
              ? 'line'
              : 'full',
          say: `${first(r.staff.name)} ${value ? worthOf : amount}. ${r.staff.name}, ${r.net === null ? x.noSalary : a(r.net, r.staff.cur)}, ${t.id === 'paid' ? x.tPaid : t.id === 'ready' ? x.tReady : x.tWait}`,
          hot: me || lit,
          dim: !!gone || (!!open && !me),
          mark: r.pay.paid ? 'paid' : undefined,
          hop: !!hop && (me || hop === '*') && !!r.pay.paid,
          tag:
            open ||
            (phone && t.id === 'paid' && t.rows.length > 10) ? undefined : (
              <span
                className="sx-tread"
                style={
                  climbs && !phone
                    ? ({
                        translate: `0 ${(climbs.get(id) ?? 0).toFixed(1)}px`,
                      } as React.CSSProperties)
                    : undefined
                }
                data-many={plan.many || undefined}
              >
                <bdi>{first(r.staff.name)}</bdi>{' '}
                {value ? (
                  <b dir="ltr" data-more>
                    {worthOf}
                  </b>
                ) : (
                  <b dir="auto">{amount}</b>
                )}
              </span>
            ),
        });
      });
    return { v, bodies };
  }, [
    plan,
    own,
    open,
    W,
    rtl,
    x,
    a,
    first,
    found,
    waits,
    fill,
    value,
    close,
    worth,
    hop,
    climbs,
    hint,
    phone,
  ]);

  /* ---- what can be done */
  const back = useCallback(() => {
    if (draft) {
      setDraft(null);
      return;
    }
    if (unfold) {
      setUnfold(false);
      return;
    }
    const from = param('from');
    if (param('person') && from === 'money') {
      f.go('money');
      return;
    }
    for (const k of ['person', 'close', 'set', 'as', 'from', 'who'])
      if (param(k)) setParam(k, null);
    setQ('');
  }, [draft, unfold, param, setParam, f]);
  const pick = useCallback(
    (id: string) => {
      for (const k of ['close', 'set', 'as']) if (param(k)) setParam(k, null);
      setParam('person', param('person') === id ? null : id);
      setQ('');
    },
    [param, setParam],
  );
  const line = plan
    ? plan.tiers.flatMap((t) => t.rows.map((r) => r.staff.id))
    : [];
  const walk = (by: number) => {
    if (!line.length) return;
    const i = open ? line.indexOf(open) : -1;
    pick(line[(i + by + line.length) % line.length]!);
  };
  const nextToPay =
    rows.find((r) => tierOf(r) === 'ready' && r.staff.id !== open) ?? null;
  const pay = async (ids: string[]) => {
    const ok = await f.act.paid(ids);
    if (!ok) return false;
    if (ids.length === 1) seal.current = performance.now() + 1100;
    setHop(ids.length > 1 ? '*' : ids[0]!);
    window.setTimeout(() => setHop(null), 1700);
    if (ids.length > 1) {
      /* They climb one after another, not as a block. */
      setLate(new Set(ids));
      const gap = Math.min(110, 900 / ids.length);
      ids.forEach((_, i) =>
        window.setTimeout(
          () =>
            setLate((s) => {
              const c = new Set(s);
              c.delete(ids[i]!);
              return c;
            }),
          60 + i * gap,
        ),
      );
      f.say(put(x.paidAll, { n: n(ids.length, 'salary') }));
    }
    return true;
  };
  return {
    hint,
    setHint,
    climbing: late.size > 0,
    climb,
    seal,
    redraw,
    plan,
    own,
    scene,
    row,
    open,
    close,
    value,
    theirs,
    q,
    setQ,
    draft,
    setDraft,
    unfold,
    setUnfold,
    setFill,
    worth,
    setWorth,
    closing,
    found,
    groups,
    back,
    pick,
    walk,
    nextToPay,
    pay,
    view,
    rows,
    on,
    phone,
    W,
    H,
    month,
    mName,
    wsOf,
    a,
  };
}

/* ------------------------------------------------------------- the caption */

export function TeamCap({ s }: { s: TeamState }) {
  const f = useFin(),
    { month, locale, mName, now, x } = f,
    a = useAmount(),
    { row, own } = s;
  /* The words do not wait for the page to be measured: they are there from the first moment. */
  if (!s.on || (row && !own)) return null;
  if (row && own) {
    const { staff, pay } = row,
      cur = staff.cur,
      places = staff.ws.map(
        (w) => f.wsOf(w).name,
      ) /* A coach sees the parts at once, but the total and the points only when it is paid. */,
      net =
        row.net === null
          ? null
          : s.theirs && !pay.paid
            ? (pay.base ?? 0) + row.extra - row.cut
            : row.net +
              (s.draft && s.draft.kind !== 'base'
                ? s.draft.kind === 'extra'
                  ? s.draft.minor
                  : -s.draft.minor
                : 0);
    return (
      <div
        className="sx-cap-at"
        style={{ '--x': `${own.phone ? 0 : own.x0}px` } as React.CSSProperties}
      >
        <Caption
          id={`p${staff.id}${month}${s.theirs ? 't' : ''}`}
          name={
            <span className="sx-who">
              <button
                type="button"
                className="sx-back"
                aria-label={x.back}
                data-tip={x.back}
                data-tip-key="Esc"
                onClick={s.back}
              >
                <ArrowLeft size={17} aria-hidden />
              </button>
              <bdi title={staff.name}>{staff.name}</bdi>
              <small>
                {staff.role === 'sales' ? x.salesRole : x.coachRole}
                {places.length ? (
                  <>
                    , <bdi>{places[0]}</bdi>
                    {places.length > 1 ? ` +${places.length - 1}` : ''}
                  </>
                ) : null}
              </small>
              <span className="sx-pair" dir="ltr">
                <button
                  type="button"
                  aria-label={x.prevP}
                  data-tip={x.prevP}
                  data-tip-key="←"
                  onClick={() => s.walk(-1)}
                >
                  <ChevronLeft size={17} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={x.nextP}
                  data-tip={x.nextP}
                  data-tip-key="→"
                  onClick={() => s.walk(1)}
                >
                  <ChevronRight size={17} aria-hidden />
                </button>
              </span>
            </span>
          }
          minor={net}
          cur={cur}
          drawn={!!s.draft?.minor || own.blocked}
          raw={
            net === null ? <strong data-word>{x.noSalary}</strong> : undefined
          }
          say={
            pay.paid
              ? put(x.paidLock, { d: dayText(pay.paid, locale) })
              : s.theirs
                ? x.theirsLater
                : !staff.ws.length
                  ? x.nowhere
                  : `${put(x.person, { m: mName() })}. ${x.notPaid}`
          }
        >
          <div className="sx-under">
            <button
              type="button"
              className="sx-quiet"
              aria-pressed={s.theirs}
              onClick={() => f.setParam('as', s.theirs ? null : 'them')}
            >
              <Eye size={16} aria-hidden />
              {s.theirs ? x.mine : put(x.theirs, { p: f.first(staff.name) })}
            </button>
          </div>
        </Caption>
      </div>
    );
  }
  if (s.close) return <CloseMonth s={s} ws={s.close} />;
  if (s.value) return <Worth s={s} />;
  const t = now.salaries,
    other = t.apart.map((q) => a(q.minor, q.cur)).join(' + ');
  /* Where the month stands by the calendar. Whether somebody is paid is another matter, and is written on the steps. */
  const at = stageOf(month, f.TODAY),
    open = t.unpaid + t.unset,
    since = dayText(`${shiftMonth(month, 1)}-01`, locale),
    stage =
      at === 'running'
        ? put(x.stageRunning, {
            d: dayText(`${month}-${lengthOf(month)}`, locale),
          })
        : at === 'review'
          ? x.stageReview
          : put(open ? x.stageFinal : x.stageFinalNone, {
              d: since,
              n: f.n(open, 'salary'),
            });
  return (
    <Caption
      id={`s${month}`}
      name={put(x.sum, { m: mName() })}
      minor={t.total}
      drawn={!t.total}
      aside={other ? <span className="sx-plus">+ {other}</span> : null}
      /* What is paid, ready and waiting is written on the steps, so it is not said twice. */ say={
        !t.rows.length
          ? x.noTeam
          : t.unset === t.rows.length
            ? `${x.sumNone} ${stage}`
            : t.unpaid || t.unset
              ? stage
              : x.sumDone
      }
    />
  );
}

/** Twelve months of one salary, as small marks. The same thing the month is on Money, one size up. */
function Months({ s }: { s: TeamState }) {
  const { THIS_MONTH, book, month, setMonth, mName, x } = useFin(),
    a = useAmount(),
    row = s.row!,
    id = row.staff.id;
  const list = useMemo(
      () =>
        yearOf(book).map((m) => {
          const r = salaryIn(book, id, m),
            same = r?.cur === row.staff.cur;
          /* Another currency has another scale, so it is written and not drawn. */ return {
            m,
            net: same ? r.net : null,
            paid: r?.paid ?? null,
            other: r && !same && r.net !== null ? a(r.net, r.cur) : null,
          };
        }),
      [book, id, row.staff.cur, a],
    ),
    nets = list.flatMap((l) => (l.net ? [l.net] : [])),
    top = Math.max(...nets, 1),
    low = Math.min(...nets, top) * 0.72;
  const w = 46,
    tall = 46,
    y = (net: number | null) =>
      net === null
        ? tall
        : 6 + (1 - (net - low) / Math.max(1, top - low)) * (tall - 16),
    run = (paid: boolean) =>
      list
        .map((l, i) =>
          l.net === null || !!l.paid !== paid
            ? ''
            : `M${i * w} ${tall}V${y(l.net)}H${(i + 1) * w}V${tall}Z`,
        )
        .join(''),
    edge = list
      .map((l, i) =>
        l.net === null
          ? ''
          : `${i && list[i - 1]!.net !== null ? 'L' : 'M'}${i * w} ${y(l.net)}H${(i + 1) * w}`,
      )
      .join('');
  return (
    <div className="sx-steps12" role="group" aria-label={x.earlier} dir="ltr">
      <svg
        width={w * 12}
        height={tall}
        viewBox={`0 0 ${w * 12} ${tall}`}
        aria-hidden
      >
        <defs>
          <linearGradient id="sx-s12" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--label)" stopOpacity="0.13" />
            <stop offset="1" stopColor="var(--label)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={run(true)} fill="url(#sx-s12)" />
        <path d={edge} className="sx-s12-edge" />
      </svg>
      {list.map((l) => (
        <button
          key={l.m}
          type="button"
          aria-label={`${mName(l.m, true)}. ${mName(l.m)}, ${l.other ?? (l.net === null ? x.noSalary : a(l.net, row.staff.cur))}`}
          data-tip={
            l.net === null && !l.other
              ? mName(l.m)
              : `${mName(l.m)}: ${l.other ?? a(l.net!, row.staff.cur)}`
          }
          aria-current={l.m === month || undefined}
          disabled={
            l.net === null && !l.other && l.m !== THIS_MONTH && l.m !== month
          }
          style={{ '--y': `${y(l.net)}px` } as React.CSSProperties}
          onClick={() => setMonth(l.m)}
        >
          <i aria-hidden />
          <span dir="auto" aria-hidden>
            {mName(l.m, true)}
          </span>
        </button>
      ))}
    </div>
  );
}

function Checks({ list }: { list: { ok: boolean; text: string }[] }) {
  return (
    <ul className="sx-checks">
      {list.map((l) => (
        <li key={l.text} data-ok={l.ok || undefined}>
          {l.ok ? (
            <Check size={15} strokeWidth={2.8} aria-hidden />
          ) : (
            <Minus size={15} strokeWidth={2.8} aria-hidden />
          )}
          {l.text}
        </li>
      ))}
    </ul>
  );
}

function CloseMonth({ s, ws }: { s: TeamState; ws: string }) {
  const f = useFin(),
    { locale, mName, wsOf, n, act, say, x } = f,
    c = s.closing,
    /* The oldest month this workspace still holds; the next one shows once it is closed. */
    group = c.groups.find((g) => g.ws.includes(ws)),
    month = group?.month ?? shiftMonth(f.month, -1),
    rows = (group?.rows ?? []).filter((r) => r.part!.open.includes(ws)),
    w = wsOf(ws),
    m = mName(month),
    a = useAmount(),
    [after, setAfter] = useState<{ unsettled: number; waiting: number } | null>(
      null,
    );
  /* Closed, and something is still to be said about it. */
  if (after)
    return (
      <Caption
        id="after"
        name={put(x.closeTitle, { m, w: w.name })}
        minor={null}
        raw={<strong data-word>{put(x.closedDone, { m })}</strong>}
        say={
          <>
            {after.unsettled
              ? `${put(x.unsettled, { n: n(after.unsettled, 'checkin') })} `
              : null}
            {after.waiting
              ? put(x.waitingN, { n: n(after.waiting, 'followup') })
              : null}
          </>
        }
        back={s.back}
      >
        {after.waiting ? (
          <a
            className="sx-door"
            href={`${f.base}${waitingFollowupsHref(ws, month)}`}
          >
            {x.waitingSee}
            <ArrowRight size={16} aria-hidden />
          </a>
        ) : null}
      </Caption>
    );
  if (!w.id || !rows.length)
    return (
      <Caption
        id="closed"
        name={put(x.closeTitle, { m, w: w.name })}
        minor={null}
        raw={<strong data-word>{put(x.closedAll, { m })}</strong>}
        say={null}
        back={s.back}
      />
    );
  /* The gym's own day, and the coaches' where it is another. */
  const gymDay = `${shiftMonth(month, 2)}-01`,
    coachDay = rows.find((r) => r.pay.closesOn)?.pay.closesOn ?? gymDay;
  /* Pounds first; the rest in their own currency, never added up. */
  const by = new Map<Cur, number>();
  for (const r of rows)
    by.set(r.staff.cur, (by.get(r.staff.cur) ?? 0) + r.part!.later);
  const sum = by.get('EGP') ?? 0,
    other = [...by]
      .filter(([k, v]) => k !== 'EGP' && v)
      .map(([k, v]) => a(v, k))
      .join(' + '),
    ready = rows.filter(
      (r) => r.part!.open.length === 1 && r.net !== null,
    ).length,
    lacks = c.lacks
      .filter((r) => rows.includes(r))
      .map((r) => f.first(r.staff.name));
  return (
    <Caption
      id={`c${ws}`}
      name={put(x.closeTitle, { m, w: w.name })}
      minor={sum}
      drawn
      aside={other ? <span className="sx-plus">+ {other}</span> : null}
      say={put(sum || other ? x.closeSay : x.closeSayNone, {
        n: n(rows.length, 'salary'),
        m,
      })}
    >
      <p className="sx-coming">
        {coachDay === gymDay || group!.who !== 'coach'
          ? put(x.closesSelf, { d: dayText(gymDay, locale) })
          : null}
        {coachDay === gymDay || group!.who === 'sales'
          ? null
          : ` ${put(x.closesCoach, { d: dayText(coachDay, locale) })}`}
      </p>
      <Checks
        list={[
          {
            ok: !lacks.length,
            text: lacks.length
              ? put(x.closeLacks, {
                  p: lacks.join(locale === 'ar' ? ' و' : ', '),
                })
              : x.closeOk,
          },
          ...(c.review
            ? [{ ok: false, text: put(x.closeReview, { n: c.review }) }]
            : []),
        ]}
      />
      <Held
        text={put(x.holdClose, { m })}
        onDone={async () => {
          const got = await act.close(month, ws);
          if (!got) return false;
          say(put(x.closed, { m, n: n(ready, 'person') }));
          if (got.unsettled || got.waiting) setAfter(got);
          else s.back();
          return true;
        }}
      />
    </Caption>
  );
}

/** The value of a point is typed. Everybody's points answer on the steps before anything is saved. */
function Worth({ s }: { s: TeamState }) {
  const f = useFin(),
    { THIS_MONTH, book, mName, act, say, x, whyNot } = f,
    unit = useUnit(),
    a = useAmount();
  const curs = (['EGP', 'USD', 'SAR'] as const).filter((c) =>
      book.staff.some((q) => q.cur === c && q.ws.length),
    ),
    from0 = pointsMonthOf(THIS_MONTH);
  /* One person's own month; for everyone, the oldest one anybody can still be given a value for. */
  const startOf = (who: string) =>
    who === 'all'
      ? from0
      : pointsMonthOf(
          THIS_MONTH,
          book.staff.find((q) => q.id === who),
        );
  const has = (who: string, c: Cur) =>
    priceIn(
      book.prices,
      who === 'all'
        ? (book.staff.find((q) => q.cur === c && q.ws.length)?.id ?? '')
        : who,
      startOf(who),
    );
  const [d, set] = useState<PriceDraft>(() => {
      const who = f.param('who') ?? 'all',
        c = book.staff.find((q) => q.id === who)?.cur ?? curs[0] ?? 'EGP';
      return {
        cur: c,
        minor: has(who, c)?.minor ?? 0,
        who,
        from: startOf(who),
      };
    }),
    [raw, setRaw] = useState(() => (d.minor ? String(d.minor / 100) : '')),
    [lost, setLost] = useState(false);
  const { setWorth } = s,
    was = has(d.who, d.cur)?.minor ?? 0,
    touched = d.minor !== was || d.from !== startOf(d.who);
  useEffect(() => {
    setWorth(d);
  }, [d, setWorth]);
  const touched0 = s.view.salaries.rows.filter(
      (r) => r.staff.cur === d.cur && (d.who === 'all' || r.staff.id === d.who),
    ),
    starts = new Map(
      rowsFor(book, d, THIS_MONTH).map((p) => [p.person, p.from]),
    ),
    /* Coaches take a month's points in that month's salary, sales in the next: said apart, never summed together. A coach
       held back is named with the month they really start with. */
    parts = [
      ...touched0
        .reduce((by, r) => {
          const same = r.pay.pointsMonth === THIS_MONTH,
            key = `${same ? 'coach' : 'sales'}|${(same && starts.get(r.staff.id)) || d.from}`;
          return by.set(key, [...(by.get(key) ?? []), r]);
        }, new Map<string, typeof touched0>())
        .entries(),
    ].map(([key, rows]) => {
      const [who, from] = key.split('|') as ['coach' | 'sales', string];
      return { key, who, from, rows };
    }),
    paid = rowsFor(book, d, THIS_MONTH).some((p) => p.from !== d.from),
    good = d.minor > 0;
  const change = (who: string, cur: Cur) => {
    const m = has(who, cur)?.minor ?? 0;
    set({ ...d, who, cur, minor: m });
    setRaw(m ? String(m / 100) : '');
  };
  return (
    <Caption
      id="worth"
      name={x.worthTitle}
      minor={null}
      raw={
        <label className="sx-big">
          <span className="sr-only">{x.worthTitle}</span>
          <input
            dir="ltr"
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={raw}
            placeholder="0"
            size={Math.max(1, raw.length)}
            onChange={(e) => {
              const r = latin(e.target.value).slice(0, 6);
              setRaw(r);
              set({ ...d, minor: toMinor(r) ?? 0 });
              setLost(false);
            }}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              const by =
                e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
              if (!by) return;
              e.preventDefault();
              const step = d.cur === 'EGP' ? 500 : 25,
                m = Math.max(0, d.minor + by * step);
              set({ ...d, minor: m });
              setRaw(String(m / 100));
            }}
          />
          <small>{unit(d.cur)}</small>
        </label>
      }
      say={
        <>
          {parts.map((p) => {
            const salary = p.who === 'coach' ? p.from : shiftMonth(p.from, 1);
            return (
              <span key={p.key}>
                {parts.length > 1 ? `${x.who[p.who]}: ` : null}
                {put(salary === THIS_MONTH ? x.worthSay : x.worthLater, {
                  m: mName(p.from),
                  a: a(
                    p.rows.reduce(
                      (q, r) => q + (r.part?.minor ?? 0) + (r.part?.later ?? 0),
                      0,
                    ),
                    d.cur,
                  ),
                  s: mName(salary),
                })}{' '}
              </span>
            );
          })}
          {paid ? x.worthPaid : null}
        </>
      }
    >
      <div className="sx-words">
        {x.worthFor}{' '}
        <Choice
          label={x.worthFor}
          value={d.who === 'all' ? `all:${d.cur}` : d.who}
          onChange={(v) => {
            const [w, c] = v.split(':') as [string, Cur?];
            change(w, c ?? book.staff.find((q) => q.id === w)!.cur);
          }}
          options={[
            ...curs.map((c) => ({
              id: `all:${c}`,
              text: put(x.everyone, { c: unit(c) }),
            })),
            ...book.staff
              .filter((q) => q.ws.length)
              .map((q) => ({ id: q.id, text: q.name })),
          ]}
        />{' '}
        {x.worthFrom}{' '}
        <Choice
          label={x.worthFrom}
          value={d.from}
          onChange={(from) => set({ ...d, from })}
          options={[0, 1, 2]
            .map((k) => shiftMonth(startOf(d.who), k))
            .map((m) => ({
              id: m,
              text: put(x.worthFromM, { m: mName(m) }),
            }))}
        />
      </div>
      <div className="sx-row">
        {touched ? (
          <button
            type="button"
            className="sx-go"
            disabled={!good}
            onClick={() =>
              void act.price(rowsFor(book, d, THIS_MONTH)).then((ok) => {
                if (ok) {
                  say(put(x.worthSaved, { a: a(d.minor, d.cur) }));
                  s.back();
                } else setLost(true);
              })
            }
          >
            {x.save}
          </button>
        ) : null}
        <button type="button" className="sx-quiet" onClick={s.back}>
          {x.cancel}
        </button>
      </div>
      {lost ? (
        <p className="sx-bad" role="alert">
          {whyNot}
        </p>
      ) : null}
    </Caption>
  );
}

/** Held for what cannot be taken back. */
export function Held({
  text,
  onDone,
  onFill,
  ready = true,
}: {
  text: string;
  onDone: () => Promise<boolean>;
  onFill?: (p: number) => void;
  ready?: boolean;
}) {
  const { x, whyNot } = useFin(),
    { button, fill, props, phase, failed, early, twice, other, otherText } =
      useHold({ ready, onFill, onConfirm: onDone });
  return (
    <span className="sx-held-box">
      <button ref={button} type="button" className="sx-held" {...props}>
        <span ref={fill} className="sx-held-fill" aria-hidden />
        <span className="sx-held-text">
          {phase === 'holding'
            ? x.holding
            : phase === 'armed'
              ? x.twice
              : phase === 'sent'
                ? x.saving
                : text}
        </span>
      </button>
      {failed ? (
        <span className="sx-bad" role="alert">
          {whyNot}
        </span>
      ) : early || twice ? (
        <button type="button" className="sx-quiet" onClick={other}>
          {otherText}
        </button>
      ) : null}
    </span>
  );
}

/* ------------------------------------------------ on the three wide steps */

export function TeamOver({ s }: { s: TeamState }) {
  const f = useFin(),
    { n, wsOf, mName, month, first, x } = f,
    a = useAmount(),
    p = s.plan!,
    c = s.closing,
    quiet = !!s.open || !!s.value || !!s.close;
  if (p.phone && s.open) {
    const o = s.own,
      r = s.row;
    if (!o || !r) return null;
    const may = !o.paid && !s.theirs,
      name = (q: Part) =>
        q.kind === 'base'
          ? x.base
          : q.kind === 'points'
            ? put(x.points, { m: mName(r.part!.month) })
            : q.kind === 'extra'
              ? x.extra
              : q.kind === 'cut'
                ? x.cut
                : '';
    return (
      <>
        {o.paid ? null : (
          <svg
            className="sx-lines"
            width={o.W}
            height={o.H}
            viewBox={`0 0 ${o.W} ${o.H}`}
            style={{ transform: f.rtl ? 'scaleX(-1)' : undefined }}
            aria-hidden
          >
            <path
              className="sx-dash"
              data-stuck={o.blocked || undefined}
              d={o.parts
                .map((q, i) => `${i ? 'L' : 'M'}${q.x0} ${q.y}H${q.x1}`)
                .join('')}
            />
          </svg>
        )}
        {roomy(o)
          ? o.parts
              .filter((q) =>
                ['base', 'points', 'extra', 'cut'].includes(q.kind),
              )
              .map((q) => {
                const can =
                  q.kind === 'base'
                    ? may
                    : q.kind === 'points' && s.groups.length > 0 && !s.theirs;
                return (
                  <button
                    key={q.id}
                    type="button"
                    className="sx-ptread"
                    data-stuck={q.stuck || undefined}
                    disabled={!can}
                    aria-expanded={
                      q.kind === 'points' && can ? s.unfold : undefined
                    }
                    style={{
                      insetInlineStart: q.x0,
                      inlineSize: q.x1 - q.x0,
                      insetBlockStart: q.y,
                    }}
                    onClick={() =>
                      q.kind === 'base'
                        ? s.setDraft({ kind: 'base', minor: r.pay.base ?? 0 })
                        : s.setUnfold(!s.unfold)
                    }
                  >
                    <b dir="ltr">
                      {q.kind === 'base'
                        ? r.pay.base === null
                          ? '0'
                          : egp(r.pay.base)
                        : q.minor
                          ? egpSign(q.minor)
                          : '0'}
                    </b>
                    <span>{name(q)}</span>
                  </button>
                );
              })
          : null}
      </>
    );
  }
  const total = (t: Tier) => {
    const by = new Map<Cur, number>();
    for (const r of t.rows)
      if (r.net) by.set(r.staff.cur, (by.get(r.staff.cur) ?? 0) + r.net);
    return [...by]
      .sort((q) => (q[0] === 'EGP' ? -1 : 1))
      .map(([k, m]) => a(m, k))
      .join(' + ');
  };
  const none = p.tiers[2]!.rows.filter((r) => r.net === null),
    last = shiftMonth(month, -1),
    before = none.map((r) => lastPay(r.staff, month)).filter((q) => q),
    carry = before.length;
  const word = { paid: x.tPaid, ready: x.tReady, wait: x.tWait };
  /** One reason somebody waits, and the way out of it. Pointing at it shows who it is about. */
  const way = (id: string, text: ReactNode, go: () => void) => (
    <button
      key={id}
      type="button"
      className="sx-stop"
      /* Only a hand that moves is pointing: the page may also slide this under one that rests. */ onPointerMove={(
        e,
      ) => {
        if (
          e.pointerType === 'mouse' &&
          s.hint !== id &&
          (e.movementX || e.movementY)
        )
          s.setHint(id);
      }}
      onPointerLeave={() => s.setHint(null)}
      onFocus={() => s.setHint(id)}
      onBlur={() => s.setHint(null)}
      onClick={() => {
        s.setHint(null);
        go();
      }}
    >
      <i aria-hidden />
      <span>{text}</span>
      <ArrowRight size={15} aria-hidden />
    </button>
  );
  return (
    <>
      {!p.phone && p.tiers[2]!.rows.length && !s.open ? (
        <svg
          className="sx-lines"
          width={p.W}
          height={p.H}
          viewBox={`0 0 ${p.W} ${p.H}`}
          aria-hidden
        >
          <path
            className="sx-dash"
            d={`M${p.tiers[2]!.x0} ${Math.round(p.tiers[2]!.y) + 0.5}H${p.W}`}
            style={{
              transform: f.rtl ? `translateX(${p.W}px) scaleX(-1)` : undefined,
            }}
          />
        </svg>
      ) : null}
      <div
        className="sx-tiers"
        data-slim={(p.slim && !p.phone) || undefined}
        data-quiet={quiet || undefined}
        inert={quiet}
      >
        {p.tiers.map((t) =>
          !t.rows.length ? null : (
            <section
              key={t.id}
              data-t={t.id}
              style={
                {
                  insetBlockStart: p.phone ? t.head : t.y,
                  blockSize: p.phone ? t.tall : undefined,
                  insetInlineStart: p.phone ? 0 : t.x0,
                  insetInlineEnd: 0,
                  '--words': `${p.side - 12}px`,
                  '--way': `${ACT[t.id]}px`,
                } as React.CSSProperties
              }
              aria-label={word[t.id]}
            >
              <h2>
                {word[t.id]}
                <small>{n(t.rows.length, 'person')}</small>
              </h2>
              <p>{total(t)}</p>
              <div className="sx-tier-do">
                {t.id === 'ready' && t.rows.length > 1 && !s.climbing ? (
                  <>
                    <Held
                      text={put(x.holdAll, { n: t.rows.length })}
                      onFill={(q) => {
                        s.setFill(q);
                      }}
                      onDone={() => s.pay(t.rows.map((r) => r.staff.id))}
                    />
                  </>
                ) : null}
                {t.id === 'wait' ? (
                  <>
                    {c.groups.flatMap((g) =>
                      g.ws.map((w) =>
                        way(
                          `${w}${g.month}`,
                          `${put(x.sClose, { w: wsOf(w).name, m: mName(g.month) })}${c.groups.length > 1 ? ` · ${x.who[g.who]}` : ''}`,
                          () => f.setParam('close', w),
                        ),
                      ),
                    )}
                    {t.rows
                      .filter((r) => r.pay.running)
                      .slice(0, 1)
                      .map((r) =>
                        way(
                          'runs',
                          put(x.runsStill, { m: mName(r.pay.pointsMonth!) }),
                          () => f.setParam('person', r.staff.id),
                        ),
                      )}
                    {t.rows
                      .filter((r) => r.pay.clash)
                      .map((r) =>
                        way(
                          `clash${r.staff.id}`,
                          put(x.sClash, { p: first(r.staff.name) }),
                          () => {
                            f.setParam('who', r.staff.id);
                            f.setParam('set', 'value');
                          },
                        ),
                      )}
                    {none.length
                      ? way(
                          'none',
                          <>
                            {none.length === 1
                              ? put(x.sSalary, {
                                  p: first(none[0]!.staff.name),
                                })
                              : put(x.sSalaries, {
                                  n: n(none.length, 'salary'),
                                })}
                            {carry > 1 ? (
                              <b>
                                {before.every((q) => q!.month === last)
                                  ? put(x.useLast, { m: mName(last) })
                                  : x.useLastAny}
                              </b>
                            ) : null}
                          </>,
                          () =>
                            carry > 1
                              ? void f.act.carry().then((ok) => {
                                  if (!ok) f.say(f.whyNot, true);
                                })
                              : s.pick(none[0]!.staff.id),
                        )
                      : null}
                  </>
                ) : null}
              </div>
            </section>
          ),
        )}
      </div>
      {s.own && !s.own.phone ? <Own s={s} own={s.own} /> : null}
    </>
  );
}

/* ---------------------------------------------------------- their own stair */

function Own({ s, own }: { s: TeamState; own: OwnPlan }) {
  const f = useFin(),
    { locale, mName, wsOf, rtl, x, teamLink } = f,
    a = useAmount(),
    row = s.row!,
    { staff, pay, part } = row,
    cur = staff.cur;
  const at = (p: Part) => ({
      insetInlineStart: p.x0,
      inlineSize: p.x1 - p.x0,
      transform: `translateY(${p.y}px)`,
    }),
    hidden = s.theirs;
  const d = own.parts
      .filter((p) => p.drawn && p.kind !== 'add')
      .map((p) => `M${p.x0} ${p.from}V${p.y}H${p.x1}`)
      .join(''),
    may = own.parts
      .filter((p) => p.kind === 'add')
      .map((p) => `M${p.x0} ${p.y}H${p.x1}`)
      .join(''),
    edge = own.paid
      ? ''
      : own.parts
          .filter((p) => !p.drawn)
          .map((p, i) => `M${p.x0} ${i ? p.from : p.y}V${p.y}H${p.x1}`)
          .join('');
  return (
    <div className="sx-own" data-paid={own.paid || undefined} key={staff.id}>
      <svg
        className="sx-lines"
        width={own.W}
        height={own.H}
        viewBox={`0 0 ${own.W} ${own.H}`}
        style={{ transform: rtl ? 'scaleX(-1)' : undefined }}
        aria-hidden
      >
        <path className="sx-dash" data-stuck={own.blocked || undefined} d={d} />
        <path className="sx-dash" d={edge} />
        <path className="sx-may" d={may} />
      </svg>
      {own.parts.map((p) => (
        <div
          key={p.id}
          className="sx-part"
          data-kind={p.kind}
          data-stuck={p.stuck || undefined}
          style={at(p)}
        >
          {p.kind === 'base' ? <Base s={s} /> : null}
          {p.kind === 'points' ? (
            <button
              type="button"
              className="sx-part-in"
              aria-expanded={s.unfold}
              onClick={() => s.setUnfold(true)}
              disabled={!s.groups.length || hidden}
            >
              <b dir="ltr">{p.minor ? egpSign(p.minor) : '0'}</b>
              <span>{put(x.points, { m: mName(part!.month) })}</span>
              {hidden ? null : (
                <small dir="ltr">
                  {part!.price
                    ? `${pts(part!.net)} × ${whole(part!.price / 100)}`
                    : pts(part!.net)}
                </small>
              )}
              {part!.price && part!.net <= 0 && !p.stuck && !hidden ? (
                <em>{x.belowZero}</em>
              ) : null}
              {!part!.price && !p.minor && !hidden ? (
                <em>{x.noValue}</em>
              ) : null}
            </button>
          ) : null}
          {p.kind === 'group' ? (
            <GroupLine
              g={p.group!}
              minor={p.minor}
              onBack={() => s.setUnfold(false)}
            />
          ) : null}
          {p.kind === 'extra' || p.kind === 'cut' ? (
            <LinePart line={pay.lines.find((l) => l.id === p.line)!} />
          ) : null}
          {p.kind === 'draft' ? <DraftLine s={s} /> : null}
          {p.kind === 'add' ? (
            <span className="sx-adds">
              <button
                type="button"
                onClick={() => s.setDraft({ kind: 'extra', minor: 0 })}
              >
                <Plus size={17} strokeWidth={2.4} aria-hidden />
                {x.extra}
              </button>
              <button
                type="button"
                onClick={() => s.setDraft({ kind: 'cut', minor: 0 })}
              >
                <Minus size={17} strokeWidth={2.4} aria-hidden />
                {x.cut}
              </button>
            </span>
          ) : null}
          {p.kind === 'land' ? (
            hidden ? (
              pay.paid ? (
                <span className="sx-part-in">
                  <b>{a(row.net ?? 0, cur)}</b>
                  <span>{x.tPaid}</span>
                </span>
              ) : (
                <span className="sx-part-in">
                  <span>{x.notPaid}</span>
                </span>
              )
            ) : own.paid ? (
              <span className="sx-part-in sx-sealed">
                <Check size={20} strokeWidth={2.8} aria-hidden />
                <b>
                  {put(x.isPaid, { d: dayText(pay.paid!, locale) }).replace(
                    /\.$/,
                    '',
                  )}
                </b>
                {s.nextToPay ? (
                  <button
                    type="button"
                    className="sx-do"
                    onClick={() => s.pick(s.nextToPay!.staff.id)}
                  >
                    {put(x.sPay, { n: f.first(s.nextToPay.staff.name) })}
                    <kbd>P</kbd>
                  </button>
                ) : null}
              </span>
            ) : pay.running ? (
              <span className="sx-stuck">
                <em>
                  <i aria-hidden />
                  {put(x.runsStill, { m: mName(pay.pointsMonth!) })}
                  {f.lastDay && staff.role === 'coach' && !part?.results
                    ? ` ${put(x.lacksLast, { p: f.first(staff.name) })}`
                    : null}
                </em>
              </span>
            ) : pay.clash ? (
              <span className="sx-stuck">
                <em>
                  <i aria-hidden />
                  {put(x.clash, { a: x.curs[pay.clash], b: x.curs[cur] })}
                </em>
                <button
                  type="button"
                  className="sx-do"
                  onClick={() => {
                    f.setParam('person', null);
                    f.setParam('who', staff.id);
                    f.setParam('set', 'value');
                  }}
                >
                  {x.clashGo}
                </button>
              </span>
            ) : own.blocked ? (
              <span className="sx-stuck">
                <em>
                  <i aria-hidden />
                  {put(x.blocked, {
                    w: part!.open
                      .map((w) => wsOf(w).name)
                      .join(locale === 'ar' ? ' و' : ' and '),
                    m: mName(part!.month),
                  })}
                  {part!.later ? (
                    <>. {put(x.blockedWill, { a: a(part!.later, cur) })}</>
                  ) : null}
                </em>
                <button
                  type="button"
                  className="sx-do"
                  onClick={() => {
                    f.setParam('person', null);
                    f.setParam('close', part!.open[0]!);
                  }}
                >
                  {put(x.closeIt, { m: mName(part!.month) })}
                </button>
              </span>
            ) : pay.base === null || s.draft ? null : (
              <>
                <Held
                  text={put(x.holdOne, { a: a(row.net!, cur) })}
                  onFill={(p) => {
                    s.climb.current = p;
                    s.redraw.current?.();
                  }}
                  onDone={() => s.pay([staff.id])}
                />
                <small className="sx-rule">{x.payRule}</small>
              </>
            )
          ) : null}
        </div>
      ))}
      <div
        className="sx-past-row"
        style={{ insetInlineStart: own.x0, insetBlockStart: own.H - 82 }}
      >
        <Months s={s} />
      </div>
      {s.unfold ? (
        <a
          className="sx-quiet sx-team"
          href={teamLink(staff.id, part!.month)}
          style={{
            insetInlineStart:
              (own.parts.find((p) => p.kind === 'group')?.x0 ?? own.x0) + 14,
            insetBlockStart: own.floor + 92,
          }}
        >
          {x.inTeam}
        </a>
      ) : null}
    </div>
  );
}
const egpSign = (m: number) =>
  `${m > 0 ? '+' : '−'}${whole(Math.abs(Math.round(m / 100)))}`;

export function Base({ s }: { s: TeamState }) {
  const { act, mName, month, say, x, whyNot } = useFin(),
    a = useAmount(),
    unit = useUnit(),
    row = s.row!,
    { staff, pay } = row,
    edit = s.draft?.kind === 'base' || pay.base === null,
    last = lastPay(staff, month);
  /* A currency can be chosen until something else in that currency is written beside it. */
  const free = !pay.lines.length,
    /* Nothing is set for this month: the last salary stands in the field, to be changed or kept. Only Save writes it. */ offer =
      pay.base === null && last && (free || last.cur === staff.cur)
        ? last
        : null;
  const [cur, setCur] = useState<Cur>(offer?.cur ?? staff.cur);
  const [raw, setRaw] = useState(
      String((pay.base ?? offer?.minor ?? 0) / 100 || ''),
    ),
    [lost, setLost] = useState(false),
    minor = toMinor(raw);
  if (!edit || s.theirs)
    return (
      <span className="sx-part-in">
        <b dir="ltr">{pay.base === null ? '0' : egp(pay.base)}</b>
        <span>{x.base}</span>
        {!pay.paid && !s.theirs && s.own ? (
          <button
            type="button"
            className="sx-pen"
            aria-label={x.change}
            data-tip={x.change}
            onClick={() => {
              setRaw(pay.base ? String(pay.base / 100) : '');
              s.setDraft({ kind: 'base', minor: pay.base ?? 0 });
            }}
          >
            <Pencil size={14} aria-hidden />
          </button>
        ) : null}
      </span>
    );
  return (
    <form
      className="sx-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!minor) return;
        void act.base(staff.id, minor, cur).then((ok) => {
          if (ok) {
            s.setDraft(null);
            say(`${x.base}: ${a(minor, cur)}`);
          } else setLost(true);
        });
      }}
    >
      <label className="sx-ink" dir="ltr">
        <span className="sr-only">{x.base}</span>
        <input
          autoFocus
          autoComplete="off"
          inputMode="decimal"
          value={raw}
          placeholder={last ? whole(last.minor / 100) : '0'}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const r = latin(e.target.value).slice(0, 9);
            setRaw(r);
            setLost(false);
            s.setDraft({ kind: 'base', minor: toMinor(r) ?? 0 });
          }}
        />
        {free ? null : <small>{unit(cur)}</small>}
        {free ? (
          <Choice
            label={x.currency}
            value={cur}
            onChange={(c) => {
              setCur(c);
              setLost(false);
            }}
            options={(['EGP', 'USD', 'SAR'] as const).map((c) => ({
              id: c,
              text: unit(c),
            }))}
          />
        ) : null}
      </label>
      <span>{x.base}</span>
      {offer && offer.minor === minor && offer.cur === cur ? (
        <span className="sx-from">
          {put(x.baseFrom, { m: mName(offer.month) })}
        </span>
      ) : null}
      {last &&
      (last.minor !== minor || last.cur !== cur) &&
      (free || last.cur === cur) ? (
        <button
          type="button"
          className="sx-quiet"
          onClick={() => {
            setRaw(String(last.minor / 100));
            setCur(last.cur);
            s.setDraft({ kind: 'base', minor: last.minor });
          }}
        >
          {put(x.sameAs, { m: mName(last.month), a: a(last.minor, last.cur) })}
        </button>
      ) : null}
      <span className="sx-row">
        <button type="submit" className="sx-go" disabled={!minor}>
          {x.save}
        </button>
        {pay.base !== null ? (
          <button
            type="button"
            className="sx-quiet"
            onClick={() => s.setDraft(null)}
          >
            {x.cancel}
          </button>
        ) : null}
      </span>
      {lost ? (
        <p className="sx-bad" role="alert">
          {whyNot}
        </p>
      ) : null}
    </form>
  );
}
/** They see the reason too, so it stays when the owner looks through their eyes. */
function LinePart({ line }: { line: Line }) {
  const { x } = useFin();
  return (
    <span className="sx-part-in">
      <b dir="ltr">
        {egpSign(line.kind === 'extra' ? line.minor : -line.minor)}
      </b>
      <span>{line.kind === 'extra' ? x.extra : x.cut}</span>
      <bdi className="sx-why">{line.why}</bdi>
    </span>
  );
}
function GroupLine({
  g,
  minor,
  onBack,
}: {
  g: Group;
  minor: number;
  onBack: () => void;
}) {
  const { locale, mName, x } = useFin(),
    old = g.id.startsWith('old:');
  return (
    <button type="button" className="sx-part-in" onClick={onBack}>
      <b dir="ltr">{minor ? egpSign(minor) : '0'}</b>
      <span>
        {old
          ? put(x.kinds.old, { m: mName(g.id.slice(4)) })
          : `${g.id === 'results' || g.id === 'hand' || g.id === 'given' || g.id === 'coverRestore' ? '' : `${g.n} `}${kindOf(locale, g.id, g.n)}`}
      </span>
      <small dir="ltr">
        {g.c > 0 ? '+' : '−'}
        {pts(Math.abs(g.c))}
      </small>
    </button>
  );
}
/** Written on the step it makes: the step grows or cuts while the amount is typed, and waits for its reason. */
export function DraftLine({ s }: { s: TeamState }) {
  const { act, first, say, x, whyNot } = useFin(),
    a = useAmount(),
    unit = useUnit(),
    id = useId(),
    d = s.draft!,
    kind = d.kind as Line['kind'],
    cur = s.row!.staff.cur,
    [raw, setRaw] = useState(''),
    [why, setWhy] = useState(''),
    [miss, setMiss] = useState<'amount' | 'why' | 'lost' | null>(null),
    box = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={box}
      className="sx-form"
      onSubmit={(e) => {
        e.preventDefault();
        const m = toMinor(raw);
        if (!m) {
          setMiss('amount');
          box.current?.querySelector('input')?.focus();
          return;
        }
        if (why.trim().length < 3) {
          setMiss('why');
          box.current?.querySelectorAll('input')[1]?.focus();
          return;
        }
        void act.line(s.row!.staff.id, kind, m, why.trim()).then((ok) => {
          if (ok) {
            s.setDraft(null);
            say(
              `${kind === 'extra' ? x.extra : x.cut}: ${a(kind === 'extra' ? m : -m, cur, true)}`,
            );
          } else setMiss('lost');
        });
      }}
    >
      <label
        className="sx-ink"
        dir="ltr"
        data-bad={miss === 'amount' || undefined}
      >
        <b>{kind === 'extra' ? '+' : '−'}</b>
        <span className="sr-only">{x.amount}</span>
        <input
          autoFocus
          autoComplete="off"
          inputMode="decimal"
          value={raw}
          placeholder="0"
          onChange={(e) => {
            const r = latin(e.target.value).slice(0, 8);
            setRaw(r);
            setMiss(null);
            s.setDraft({ kind, minor: toMinor(r) ?? 0 });
          }}
        />
        <small>{unit(cur)}</small>
      </label>
      <label className="sx-reason" data-bad={miss === 'why' || undefined}>
        <span className="sr-only">{x.why}</span>
        <input
          dir="auto"
          autoComplete="off"
          value={why}
          maxLength={80}
          placeholder={x.why}
          aria-describedby={`${id}s`}
          onChange={(e) => {
            setWhy(e.target.value);
            setMiss(null);
          }}
        />
        <button
          type="submit"
          aria-label={x.add}
          data-tip={x.add}
          data-ready={(!!toMinor(raw) && why.trim().length > 2) || undefined}
        >
          <Check size={16} strokeWidth={3} aria-hidden />
        </button>
        <button
          type="button"
          aria-label={x.cancel}
          data-tip={x.cancel}
          data-tip-key="Esc"
          onClick={() => s.setDraft(null)}
        >
          <X size={15} strokeWidth={2.6} aria-hidden />
        </button>
      </label>
      <p
        id={`${id}s`}
        data-bad={miss === 'why' || miss === 'lost' || undefined}
        role={miss ? 'alert' : undefined}
      >
        {miss === 'lost'
          ? whyNot
          : miss === 'why'
            ? x.whyNeed
            : put(x.whoSees, { p: first(s.row!.staff.name) })}
      </p>
    </form>
  );
}

export function FindPerson({ s }: { s: TeamState }): ReactNode {
  const { x } = useFin(),
    box = useRef<HTMLInputElement>(null);
  return (
    <label className="sx-find" data-on={!!s.q || undefined}>
      <Search size={17} aria-hidden />
      <span className="sr-only">{x.findPerson}</span>
      <input
        ref={box}
        data-find
        value={s.q}
        placeholder={x.findPerson}
        autoComplete="off"
        onChange={(e) => s.setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && s.found?.size) {
            s.pick([...s.found][0]!);
            box.current?.blur();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            s.setQ('');
            box.current?.blur();
          }
        }}
      />
      {s.q ? (
        <button
          type="button"
          aria-label={x.clear}
          onClick={() => {
            s.setQ('');
            box.current?.focus();
          }}
        >
          <X size={15} aria-hidden />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </label>
  );
}
export { Door };
