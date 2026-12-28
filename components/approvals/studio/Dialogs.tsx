'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  approveRegistrationAction,
  reconsiderRegistrationAction,
  rejectRegistrationAction,
  registrationApprovalDetailAction,
} from '../../../app/(app)/registration-approvals/actions';
import type { DetailData } from '../../../lib/registration-approval/read';
import type { createApprovalRequestKeyStore } from '../../registration-approval/approval-request-keys';
import { Pass } from './Inspector';
import { cairoDay, isoOfDay, money, reducedMotion, type Tr } from './model';
import { Avatar, Icon, Money, Sprite } from './ui';

export type Keys = ReturnType<typeof createApprovalRequestKeyStore>;
type Fail =
  | 'uncertain'
  | 'stale'
  | 'conflict'
  | 'denied'
  | 'invalid'
  | 'intake'
  | 'translation'
  | null;
const failureOf = (status: string): Exclude<Fail, null> =>
  status === 'stale_state'
    ? 'stale'
    : status === 'key_conflict'
      ? 'conflict'
      : status === 'not_permitted'
        ? 'denied'
        : status === 'missing_intake'
          ? 'intake'
          : status === 'invalid_translation'
            ? 'translation'
            : status === 'invalid_input'
              ? 'invalid'
              : 'uncertain';

/** Modal shell: focus trap, inert background, 180ms close, focus return. */
function Shell({
  cls,
  alert,
  busy,
  onClose,
  children,
}: {
  cls: string;
  alert?: boolean;
  busy: boolean;
  onClose: () => void;
  children: (close: () => void) => React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (busy) return; // never close while the server is deciding
    if (reducedMotion()) return onClose();
    setClosing(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>('[data-owner-shell]');
    shell?.setAttribute('inert', '');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const el = box.current!;
    (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus();
    return () => {
      shell?.removeAttribute('inert');
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key !== 'Tab') return;
    const f = [
      ...box.current!.querySelectorAll<HTMLElement>(
        'button:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]',
      ),
    ];
    if (!f.length) return e.preventDefault();
    const a = f[0]!;
    const b = f[f.length - 1]!;
    if (
      e.shiftKey &&
      (document.activeElement === a || document.activeElement === box.current)
    ) {
      e.preventDefault();
      b.focus();
    } else if (!e.shiftKey && document.activeElement === b) {
      e.preventDefault();
      a.focus();
    }
  };
  return (
    <div
      className={`dlg${closing ? ' closing' : ''}${busy ? ' busy' : ''}`}
      role={alert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby="ra-dlgT"
      onKeyDown={trap}
    >
      <div className="bk" onClick={close} />
      <div className={`box ${cls}`} ref={box} tabIndex={-1}>
        {children(close)}
      </div>
    </div>
  );
}

export function Portal({ children }: { children: React.ReactNode }) {
  return createPortal(
    <div className="ra ra-portal">
      <Sprite />
      {children}
    </div>,
    document.body,
  );
}

/** Shared-layout open: the dialog grows out of the first-payment pass in the inspector. */
function morph(box: HTMLElement) {
  const src = document.getElementById('ra-pass');
  const dst = document.getElementById('ra-dpass');
  if (!src || !dst || !box.animate || reducedMotion()) return;
  const a = src.getBoundingClientRect();
  const b = dst.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const r = box.getBoundingClientRect();
  box.style.animation = 'none';
  box.animate(
    [
      {
        transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width})`,
        transformOrigin: `${b.left - r.left}px ${b.top - r.top}px`,
        opacity: 0.4,
      },
      {
        transform: 'none',
        transformOrigin: `${b.left - r.left}px ${b.top - r.top}px`,
        opacity: 1,
      },
    ],
    { duration: 440, easing: 'cubic-bezier(.32,.72,0,1)' },
  );
  box.querySelectorAll<HTMLElement>('.dstag').forEach((e, i) =>
    e.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 360,
        delay: 120 + i * 45,
        easing: 'cubic-bezier(.22,1,.36,1)',
        fill: 'backwards',
      },
    ),
  );
}

function Calendar({
  tr,
  today,
  value,
  signup,
  locked,
  focusDay,
  setFocusDay,
  onPick,
}: {
  tr: Tr;
  today: number;
  value: number | null;
  signup: number;
  locked: boolean;
  focusDay: number;
  setFocusDay: (d: number) => void;
  onPick: (d: number) => void;
}) {
  const { t, ar } = tr;
  const root = useRef<HTMLDivElement>(null);
  const move = useRef(true);
  const date = new Date(focusDay * 864e5);
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const dayOf = (yy: number, mm: number, dd: number) =>
    Math.floor(Date.UTC(yy, mm, dd) / 864e5);
  const weekIndex = (d: number) => {
    const dow = new Date(d * 864e5).getUTCDay();
    return ar ? (dow + 1) % 7 : dow;
  };
  const first = dayOf(y, m, 1);
  const lead = weekIndex(first);
  const length = dayOf(y, m + 1, 1) - first;
  const bound = (d: number) => Math.min(today, d);
  const atMax = first + length > today;
  useEffect(() => {
    if (!move.current) return;
    move.current = false;
    root.current?.scrollIntoView?.({ block: 'nearest' });
    root.current
      ?.querySelector<HTMLElement>(`[data-cd="${focusDay}"]`)
      ?.focus({ preventScroll: true });
  }, [focusDay]);
  const key = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = {
      ArrowLeft: ar ? 1 : -1,
      ArrowRight: ar ? -1 : 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let d: number;
    if (e.key in step) d = focusDay + step[e.key]!;
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      d = dayOf(
        y,
        m + (e.key === 'PageUp' ? -1 : 1),
        Math.min(date.getUTCDate(), 28),
      );
    else if (e.key === 'Home') d = focusDay - weekIndex(focusDay);
    else if (e.key === 'End') d = focusDay + 6 - weekIndex(focusDay);
    else return;
    e.preventDefault();
    move.current = true;
    setFocusDay(bound(d));
  };
  const cells = Array.from(
    { length: Math.ceil((lead + length) / 7) * 7 },
    (_, i) => first - lead + i,
  );
  return (
    <div ref={root}>
      <div className="calh">
        <button
          type="button"
          className="ib"
          disabled={locked}
          aria-label={t('c_prev')}
          onClick={() => setFocusDay(dayOf(y, m, 0))}
        >
          <Icon n="chevl" c="s14 flip" />
        </button>
        <span className="calm" id="ra-calM" aria-live="polite">
          {tr.day(first + 14, { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          className="ib"
          disabled={locked || atMax}
          aria-label={t('c_next')}
          onClick={() => setFocusDay(bound(first + length))}
        >
          <Icon n="chev" c="s14 flip" />
        </button>
      </div>
      <div role="grid" aria-labelledby="ra-calM" className="cg" onKeyDown={key}>
        <div role="row" className="cw">
          {cells.slice(0, 7).map((d) => (
            <span
              key={d}
              role="columnheader"
              aria-label={tr.day(d, { weekday: 'long' })}
            >
              {tr.day(d, { weekday: 'narrow' })}
            </span>
          ))}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, w) => (
          <div role="row" className="cr" key={w}>
            {cells.slice(w * 7, w * 7 + 7).map((d) => {
              if (d < first || d >= first + length)
                return <span key={d} role="gridcell" className="cd out" />;
              const future = d > today;
              const label = `${tr.day(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}${d === today ? `, ${t('today')}` : ''}${d === signup ? `, ${t('c_signup')}` : ''}${future ? `, ${t('c_future')}` : ''}`;
              return (
                <span key={d} role="gridcell" aria-selected={value === d}>
                  <button
                    type="button"
                    className={`cd${d === today ? ' td' : ''}${value === d ? ' on' : ''}${d === signup ? ' sg' : ''}`}
                    data-cd={d}
                    tabIndex={d === focusDay ? 0 : -1}
                    aria-disabled={future || undefined}
                    disabled={locked}
                    aria-label={label}
                    onClick={() => !future && onPick(d)}
                  >
                    <span className="tnum">
                      {tr.day(d, { day: 'numeric' })}
                    </span>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="clegend">
        <span>
          <i className="lg-td" />
          {t('today')}
        </span>
        <span>
          <i className="lg-sg" />
          {t('c_signup')}
        </span>
        <span className="muted">{t('c_tz')}</span>
      </p>
    </div>
  );
}

export type ApproveProps = {
  d: DetailData;
  tr: Tr;
  today: number;
  workspaceId: string;
  keys: Keys;
  next: { id: string; name: string } | null;
  onDecided: (clientId: string) => void;
  onStale: () => void;
  onNext: (id: string) => void;
  onClose: () => void;
};

export function ApproveDialog({
  d,
  tr,
  today,
  workspaceId,
  keys,
  next,
  onDecided,
  onStale,
  onNext,
  onClose,
}: ApproveProps) {
  const { t, pl, num } = tr;
  const [day, setDay] = useState<number | null>(null);
  const [ok, setOk] = useState(false);
  const [phase, setPhase] = useState<'edit' | 'busy' | 'done'>('edit');
  const [fail, setFail] = useState<Fail>(null);
  const [cal, setCal] = useState(false);
  const [focusDay, setFocusDay] = useState(today);
  const [nudge, setNudge] = useState(0);
  const [receipt, setReceipt] = useState<number>(today);
  const generation = useRef(0);
  const uncertainDay = useRef<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const first = d.installments[0]!.amount_minor;
  const amount = money(first, d.currency);
  const n = d.installments.length;
  const signup = cairoDay(Date.parse(d.signup_time));
  /** Rejected before: the same review, date and confirmation, and only the last button changes anything. */
  const again = d.approval_state === 'rejected';
  const stale = fail === 'stale';
  const busy = phase === 'busy';
  const locked = busy || stale || fail === 'denied';
  const ready = day != null && day <= today && ok && !locked;

  useEffect(() => {
    const el = document.getElementById('ra-cal');
    if (!cal || !el?.animate || reducedMotion()) return;
    el.animate(
      [
        { opacity: 0, transform: 'translateY(-4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
  }, [cal]);
  useLayoutEffect(() => {
    const box = root.current?.closest<HTMLElement>('.box');
    if (box) morph(box);
  }, []);
  useEffect(() => {
    if (phase === 'done')
      root.current
        ?.closest('.box')
        ?.querySelector<HTMLElement>('[data-success-focus]')
        ?.focus();
  }, [phase]);

  const pick = (value: number) => {
    setDay(value);
    setFocusDay(value);
    if (fail === 'uncertain' && uncertainDay.current !== value) setFail(null);
  };
  const submit = async () => {
    if (busy || locked) return;
    if (!ready) {
      setNudge((v) => v + 1);
      if (day == null) setCal(true);
      else root.current?.querySelector<HTMLInputElement>('#ra-dConf')?.focus();
      return;
    }
    setPhase('busy');
    setFail(null);
    const fallback: Fail = 'uncertain';
    try {
      // A different date after an unconfirmed attempt: reconcile before a second, conflicting request.
      if (uncertainDay.current != null && uncertainDay.current !== day) {
        const now = await registrationApprovalDetailAction({
          workspaceId,
          clientId: d.client_id,
        });
        if (now.status !== 'ok') throw new Error('unreconciled');
        if (now.item.approval_state !== d.approval_state) {
          setPhase('edit');
          setFail('stale');
          return;
        }
      }
      const res = await (
        again ? reconsiderRegistrationAction : approveRegistrationAction
      )({
        workspaceId,
        clientId: d.client_id,
        requestKey: keys(
          again ? 'reconsider' : 'approve',
          `${d.client_id}:${isoOfDay(day)}:${generation.current}`,
        ),
        expectedAmountMinor: first,
        currency: d.currency,
        collectedOn: isoOfDay(day),
        paymentConfirmed: true,
      });
      if (res.status === 'ok') {
        const got = (res as { receipt?: { collected_on?: unknown } }).receipt
          ?.collected_on;
        setReceipt(
          typeof got === 'string'
            ? cairoDay(Date.parse(`${got}T12:00:00Z`))
            : day,
        );
        setPhase('done');
        onDecided(d.client_id);
        return;
      }
      const why = failureOf(String(res.status));
      if (why === 'uncertain') uncertainDay.current = day;
      setFail(why);
      setPhase('edit');
    } catch {
      uncertainDay.current = day;
      setFail(fallback);
      setPhase('edit');
    }
  };

  const hint = busy
    ? t('d_busy')
    : stale
      ? t('f_staleH')
      : day == null && !ok
        ? t('h_both')
        : day == null
          ? t('h_date')
          : !ok
            ? t('h_conf')
            : t('h_ready');
  const other = day != null && day < today - 1;
  const chip = (value: number, label: string) => (
    <button
      type="button"
      className="qchip"
      aria-pressed={day === value}
      disabled={locked}
      onClick={() => {
        pick(value);
        setCal(false);
      }}
    >
      <span>{label}</span>
      <small>{tr.short(value)}</small>
    </button>
  );
  const second = d.installments[1];
  const what = [
    t('w_1', {
      a: amount,
      d: day != null ? tr.onDay(day, today, true) : t('d_theDay'),
    }),
    t('w_2'),
    t('w_3'),
    t('w_4'),
    ...(n > 1 ? [t('w_5', { n: num(n - 1) })] : []),
  ];
  const [confBefore, confRest = ''] = t('d_conf').split('{a}');
  const [confMid, confAfter] = confRest.split('{n}');
  const title = t(again ? 'd_titleAgain' : 'd_title');

  return (
    <Shell cls={phase === 'done' ? '' : 'appr'} busy={busy} onClose={onClose}>
      {(close) =>
        phase === 'done' ? (
          <div className="succ" ref={root}>
            <svg className="okm" viewBox="0 0 52 52" aria-hidden="true">
              <circle cx="26" cy="26" r="24" />
              <path d="M15 27l7 7 15-16" />
            </svg>
            <h2
              id="ra-dlgT"
              tabIndex={-1}
              data-success-focus={next ? undefined : ''}
            >
              {t('s_title')}
            </h2>
            <p className="ss" role="status">
              {t('s_sub', { n: `⁨${d.name}⁩` })}
            </p>
            <div className="rcpt">
              <div className="rr">
                <span>{t('s_first')}</span>
                <b>
                  <Money minor={first} currency={d.currency} />
                </b>
              </div>
              <div className="rr">
                <span>{t('s_recv')}</span>
                <span>{tr.calDay(receipt, today, true)}</span>
              </div>
              <div className="rr">
                <span>{t('s_sub2')}</span>
                <span className="wait">{t('s_subV')}</span>
              </div>
              {second && (
                <div className="rr">
                  <span>{t('s_nextI')}</span>
                  <span>
                    {second.day_offset == null
                      ? t('tl_unset')
                      : t('s_nextIV', {
                          a: money(second.amount_minor, d.currency),
                          n: pl(second.day_offset, 'day'),
                        })}
                  </span>
                </div>
              )}
            </div>
            <div className="sact">
              <button type="button" className="btn ghost" onClick={close}>
                {t('s_back')}
              </button>
              <Link
                className="btn"
                href={`/clients/${d.client_id}?workspace=${encodeURIComponent(workspaceId)}`}
              >
                {t('openClient')}
              </Link>
              {next && (
                <button
                  type="button"
                  className="btn primary"
                  data-success-focus=""
                  onClick={() => onNext(next.id)}
                >
                  <span>{t('s_next')}</span>
                  <bdi dir="auto" className="cut nn">
                    {next.name}
                  </bdi>
                  <Icon n="chev" c="s14 flip" />
                </button>
              )}
            </div>
            {!next && !again && <p className="fine c">{t('s_last')}</p>}
          </div>
        ) : (
          <>
            <button
              type="button"
              className="ib x"
              aria-label={t('close')}
              disabled={busy}
              onClick={close}
            >
              <Icon n="x" />
            </button>
            <div className="dh dstag" ref={root}>
              <Avatar name={d.name} />
              <div className="cut">
                <h2 id="ra-dlgT">{title}</h2>
                <p className="dsub cut">
                  <bdi dir="auto">{d.name}</bdi>
                  <span className="sep" aria-hidden="true">
                    ·
                  </span>
                  <span dir="auto">{d.package_name}</span>
                </p>
              </div>
            </div>
            <div
              className="dbody"
              data-cur={d.currency}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void submit();
                }
              }}
            >
              <Pass
                d={{ ...d, approval_state: 'pending-approval' }}
                tr={tr}
                today={today}
                dialog
              />
              {again && (
                <p className="dwarn dstag">
                  <Icon n="info" c="s14" />
                  <span>{t('d_again')}</span>
                </p>
              )}
              <section className="dfield dstag" aria-labelledby="ra-dDate">
                <h3 id="ra-dDate">{t('d_when')}</h3>
                <div className="qd" role="group" aria-labelledby="ra-dDate">
                  {chip(today, t('today'))}
                  {chip(today - 1, t('yest'))}
                  <button
                    type="button"
                    className="qchip pickd"
                    id="ra-calBtn"
                    aria-expanded={cal}
                    aria-controls="ra-cal"
                    aria-pressed={other}
                    disabled={locked}
                    onClick={() => {
                      setFocusDay(day ?? today);
                      setCal((v) => !v);
                    }}
                  >
                    <Icon n="cal" c="s14" />
                    <span>
                      {other ? tr.calDay(day, today, true) : t('d_other')}
                    </span>
                  </button>
                </div>
                <div
                  className="cal"
                  id="ra-cal"
                  hidden={!cal}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setCal(false);
                      document.getElementById('ra-calBtn')?.focus();
                    }
                  }}
                >
                  {cal && (
                    <Calendar
                      tr={tr}
                      today={today}
                      value={day}
                      signup={signup}
                      locked={locked}
                      focusDay={focusDay}
                      setFocusDay={setFocusDay}
                      onPick={pick}
                    />
                  )}
                </div>
                <div aria-live="polite">
                  {day == null ? null : day < signup ? (
                    <p className="dwarn">
                      <Icon n="info" c="s14" />
                      <span>
                        {t('d_before', { d: tr.calDay(signup, today, true) })}
                      </span>
                    </p>
                  ) : day < today - 60 ? (
                    <p className="dwarn">
                      <Icon n="info" c="s14" />
                      <span>{t('d_old', { n: pl(today - day, 'day') })}</span>
                    </p>
                  ) : (
                    <p className="dsel">
                      <Icon n="checkc" c="s14" />
                      <span>
                        {t('d_selected', { d: tr.onDay(day, today, true) })}
                      </span>
                    </p>
                  )}
                </div>
              </section>
              <label className={`conf dstag${ok ? ' on' : ''}`}>
                <input
                  type="checkbox"
                  id="ra-dConf"
                  checked={ok}
                  disabled={locked}
                  aria-describedby="ra-dConfS"
                  onChange={(e) => setOk(e.target.checked)}
                />
                <span className="cb" aria-hidden="true">
                  <Icon n="check" c="s12" />
                </span>
                <span className="ct">
                  <span>
                    {confBefore}
                    <b>
                      <bdi dir="ltr">{amount}</bdi>
                    </b>
                    {confMid}
                    <bdi dir="auto">{d.name}</bdi>
                    {confAfter}
                  </span>
                  <small id="ra-dConfS">{t('d_confS')}</small>
                </span>
              </label>
              <section className="dwhat dstag" aria-labelledby="ra-dWhat">
                <h3 id="ra-dWhat">{t('d_what')}</h3>
                <ul>
                  {what.map((s, i) => (
                    <li key={i} className={i === 2 ? 'em' : ''}>
                      {s}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="dfail" aria-live="assertive">
              {fail && (
                <div
                  className={`fb ${fail === 'uncertain' ? 'warn' : 'bad'}`}
                  role="alert"
                >
                  <Icon n={fail === 'uncertain' ? 'alert' : 'xc'} c="s14" />
                  <div>
                    <b>{t(`f_${fail}T`)}</b>
                    <span>{t(`f_${fail}S`)}</span>
                  </div>
                  {stale && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        onStale();
                        onClose();
                      }}
                    >
                      {t('f_refresh')}
                    </button>
                  )}
                  {fail === 'conflict' && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        generation.current += 1;
                        setFail(null);
                      }}
                    >
                      {t('f_restart')}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="dft dstag">
              <p
                className={`dhint${nudge ? ' nudge' : ''}`}
                key={nudge}
                id="ra-dHint"
                aria-live="polite"
              >
                {hint}
              </p>
              <button
                type="button"
                className="btn ghost"
                id="ra-dCancel"
                disabled={busy}
                onClick={close}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                className={`btn primary go${busy ? ' busy' : ''}`}
                aria-disabled={!ready || undefined}
                aria-describedby="ra-dHint"
                onClick={() => void submit()}
              >
                {busy ? (
                  <>
                    <span className="spin" aria-hidden="true" />
                    <span>{t('d_busyB')}</span>
                  </>
                ) : fail === 'uncertain' ? (
                  <>
                    <Icon n="retry" c="s14" />
                    <span>{t('d_retry')}</span>
                  </>
                ) : (
                  <span>{t('d_go', { a: amount })}</span>
                )}
              </button>
            </div>
          </>
        )
      }
    </Shell>
  );
}

export function RejectDialog({
  d,
  tr,
  workspaceId,
  keys,
  onDecided,
  onStale,
  onClose,
}: {
  d: DetailData;
  tr: Tr;
  workspaceId: string;
  keys: Keys;
  onDecided: (clientId: string) => void;
  onStale: () => void;
  onClose: () => void;
}) {
  const { t } = tr;
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<Fail>(null);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFail(null);
    try {
      const res = await rejectRegistrationAction({
        workspaceId,
        clientId: d.client_id,
        // Scoped per client: one actor/key may never target two clients.
        requestKey: keys('reconsider', `reject:${d.client_id}`),
        reasonCode: 'registration_rejected',
      });
      if (res.status === 'ok') return onDecided(d.client_id);
      const why = failureOf(String(res.status));
      setFail(why);
      if (why === 'stale') onStale();
    } catch {
      setFail('uncertain');
    }
    setBusy(false);
  };
  const [before, after] = t('r_title').split('{n}');
  return (
    <Shell cls="rej" alert busy={busy} onClose={onClose}>
      {(close) => (
        <>
          <div className="rjh">
            <span className="rji">
              <Icon n="xc" />
            </span>
            <h2 id="ra-dlgT">
              {before}
              <bdi dir="auto">{d.name}</bdi>
              {after}
            </h2>
          </div>
          <p className="rjs">{t('r_s1')}</p>
          <ul className="rjl">
            <li>{t('r_l1')}</li>
            <li>{t('r_l2')}</li>
            <li>{t('r_l3')}</li>
          </ul>
          {fail && (
            <div className="fb bad" role="alert">
              <Icon n="xc" c="s14" />
              <div>
                <b>
                  {t(fail === 'uncertain' ? 'f_uncertainRT' : `f_${fail}T`)}
                </b>
                <span>
                  {t(fail === 'uncertain' ? 'f_uncertainRS' : `f_${fail}S`)}
                </span>
              </div>
            </div>
          )}
          <div className="dft">
            <button
              type="button"
              className="btn"
              data-autofocus=""
              disabled={busy}
              onClick={close}
            >
              {t('r_keep')}
            </button>
            <button
              type="button"
              className="btn danger"
              data-reject=""
              aria-disabled={busy || undefined}
              disabled={fail === 'stale' || fail === 'denied'}
              onClick={() => void submit()}
            >
              {busy ? (
                <>
                  <span className="spin" aria-hidden="true" />
                  {t('r_busy')}
                </>
              ) : (
                t('r_go')
              )}
            </button>
          </div>
        </>
      )}
    </Shell>
  );
}
