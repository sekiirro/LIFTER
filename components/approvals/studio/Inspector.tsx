'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { DetailData } from '../../../lib/registration-approval/read';
import { amountText } from '../inbox/format';
import {
  activationDay,
  cairoDay,
  money,
  stops,
  type Stop,
  type Tr,
} from './model';
import { Avatar, Icon, Money } from './ui';

export function Pass({
  d,
  tr,
  today,
  dialog,
  hi,
}: {
  d: DetailData;
  tr: Tr;
  today: number;
  dialog?: boolean;
  hi?: number | null;
}) {
  const { t, num } = tr;
  const st =
    d.approval_state === 'pending-approval' ? 'pending' : d.approval_state;
  const n = d.installments.length;
  const first = d.installments[0]!.amount_minor;
  const rest = (BigInt(d.price_minor) - BigInt(first)).toString();
  const list = stops(d, today);
  const label =
    st === 'approved'
      ? t('pass_recorded')
      : st === 'rejected'
        ? t('pass_none')
        : t('pass_due');
  const received = d.receipt_date ? list[0]?.day : null;
  return (
    <div
      className={`pass ${st}${dialog ? ' in-dlg' : ''}`}
      id={dialog ? 'ra-dpass' : 'ra-pass'}
      data-cur={d.currency}
    >
      <div className="pt">
        <span className="pl">{label}</span>
        {st === 'pending' && (
          <span className="pc">
            {n === 1 ? t('plan_single') : t('plan_nOfN', { i: '1', n: num(n) })}
          </span>
        )}
      </div>
      <div className={`pa${st === 'rejected' ? ' off' : ''}`}>
        <bdi dir="ltr">
          <span className="big tnum">{amountText(first)}</span>
          <span className="cc">{d.currency}</span>
        </bdi>
      </div>
      <div
        className="pbar"
        role="img"
        aria-label={t('pbarL', {
          f: money(first, d.currency),
          p: money(d.price_minor, d.currency),
          n: num(n),
        })}
      >
        {d.installments.map((i, at) => (
          <i
            key={i.seq}
            className={`sg${i.seq === 1 ? ' f' : ''}${st === 'approved' && list[at]!.kind === 'paid' ? ' pd' : ''}${hi === i.seq ? ' hi' : ''}`}
            style={{ flex: Number(i.amount_minor) }}
          />
        ))}
      </div>
      <div className="pf">
        <span>
          {t('pass_of')}{' '}
          <bdi dir="ltr" className="tnum">
            {money(d.price_minor, d.currency)}
          </bdi>
        </span>
        {n > 1 && (
          <span>
            {t('pass_rest')}{' '}
            <bdi dir="ltr" className="tnum">
              {money(rest, d.currency)}
            </bdi>
          </span>
        )}
      </div>
      <div className="pnote">
        <span>
          {st === 'approved'
            ? received != null
              ? t('pass_recv', { d: tr.onDay(received, today, true) })
              : t('na')
            : st === 'rejected'
              ? t('pass_noneS')
              : n === 1
                ? t('pass_single')
                : t('pass_later', { n: num(n - 1) })}
        </span>
      </div>
    </div>
  );
}

function Schedule({
  d,
  tr,
  today,
  hi,
  setHi,
}: {
  d: DetailData;
  tr: Tr;
  today: number;
  hi: number | null;
  setHi: (n: number | null) => void;
}) {
  const { t, pl } = tr;
  const list = stops(d, today);
  const act = activationDay(d);
  const many = list.length > 4;
  const maxOff = Math.max(30, ...list.map((s) => s.offset ?? 0));
  const noOff = list.some((s) => s.seq > 1 && s.offset == null);
  const gap = list.length === 1 ? 0 : 22; // approval → activation: unknown length, fixed dotted gap
  const pos = (s: Stop) =>
    s.seq === 1
      ? 0
      : noOff
        ? gap + ((100 - gap) * (s.seq - 1)) / (list.length - 1)
        : gap + (100 - gap) * ((s.offset ?? 0) / maxOff);
  const label = (s: Stop) => {
    if (s.seq === 1) {
      if (d.approval_state === 'approved')
        return s.day != null
          ? t('tl_paidAt', { d: tr.onDay(s.day, today) })
          : t('na');
      return d.approval_state === 'rejected' ? t('tl_notRec') : t('tl_atAppr');
    }
    if (s.kind === 'none') return t('tl_notRec');
    if (s.kind === 'unset') return t('tl_unset');
    if (s.kind === 'after') return t('tl_after', { n: pl(s.offset!, 'day') });
    if (s.kind === 'paid')
      return s.day != null
        ? t('tl_paid', { d: tr.onDay(s.day, today) })
        : t('na');
    return t(s.kind === 'passed' ? 'tl_passed' : 'tl_due', {
      d: tr.onDay(s.day!, today),
    });
  };
  const hover = (seq: number) => ({
    onMouseEnter: () => setHi(seq),
    onMouseLeave: () => setHi(null),
  });
  return (
    <div className={`tl-wrap${list.length === 1 ? ' single' : ''}`}>
      {list.length > 1 && (
        <>
          <div className="track">
            <span className="rail" />
            <span
              className="gap"
              style={{ '--w': `${gap}%` } as React.CSSProperties}
            />
            <span
              className={`tact${act != null ? ' on' : ''}`}
              style={{ '--p': `${gap}%` } as React.CSSProperties}
              aria-hidden="true"
            />
            {list.map((s) => (
              <button
                type="button"
                key={s.seq}
                className={`tdot k-${s.kind}${s.seq === 1 ? ' f' : ''}${hi === s.seq ? ' hi' : ''}`}
                style={{ '--p': `${pos(s)}%` } as React.CSSProperties}
                aria-label={t('tl_dotL', {
                  i: String(s.seq),
                  a: money(s.amount, d.currency),
                  l: label(s),
                })}
                onFocus={() => setHi(s.seq)}
                onBlur={() => setHi(null)}
                {...hover(s.seq)}
              >
                <span className="dd" aria-hidden="true" />
                {!many && (
                  <span className="dn tnum" aria-hidden="true">
                    {s.seq}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="taxis" aria-hidden="true">
            <span style={{ '--p': '0%' } as React.CSSProperties}>
              {d.approval_state === 'approved' ? t('ax_appr') : t('ax_appr0')}
            </span>
            <span
              style={{ '--p': `${gap}%` } as React.CSSProperties}
              className={act != null ? '' : 'q'}
            >
              {act != null ? t('ax_actOn', { d: tr.short(act) }) : t('ax_act')}
            </span>
          </div>
        </>
      )}
      <ol className="tlist">
        {list.map((s) => (
          <li
            key={s.seq}
            className={`k-${s.kind}${hi === s.seq ? ' hi' : ''}`}
            {...hover(s.seq)}
          >
            <span className="sq tnum" aria-hidden="true">
              {s.seq}
            </span>
            <span className="tl">{label(s)}</span>
            <span className="ta">
              <Money minor={s.amount} currency={d.currency} />
            </span>
          </li>
        ))}
      </ol>
      <p className="fine">
        {list.length === 1
          ? t('tl_note1')
          : noOff
            ? t('tl_noteNoOff')
            : act != null
              ? t('tl_noteAct')
              : t('tl_note')}
      </p>
    </div>
  );
}

export type InspectorProps = {
  d: DetailData;
  tr: Tr;
  today: number;
  role: 'platform_owner' | 'workspace_owner';
  workspaceId: string;
  tab: DetailData['approval_state'];
  position: number;
  total: number;
  stale: boolean;
  onStep: (delta: number) => void;
  onClose: () => void;
  onRefresh: () => void;
  onOpen: (kind: 'approve' | 'reject' | 'reconsider') => void;
};

export function Inspector({
  d,
  tr,
  today,
  role,
  workspaceId,
  tab,
  position,
  total,
  stale,
  onStep,
  onClose,
  onRefresh,
  onOpen,
}: InspectorProps) {
  const { t, num, pl } = tr;
  const [hi, setHi] = useState<number | null>(null);
  const st = d.approval_state;
  const first = d.installments[0]!.amount_minor;
  const n = d.installments.length;
  const act = activationDay(d);
  const ws = `?workspace=${encodeURIComponent(workspaceId)}`;
  const na = <span className="muted">{t('na')}</span>;
  return (
    <div className={`ib-in${hi != null ? ' hiing' : ''}`} data-cur={d.currency}>
      {stale && (
        <div className="fb warn ins" role="status">
          <Icon n="alert" c="s14" />
          <div>
            <b>{t('f_staleT')}</b>
            <span>{t('f_staleS2')}</span>
          </div>
          <button type="button" className="btn sm" onClick={onRefresh}>
            {t('f_refresh')}
          </button>
        </div>
      )}
      <div className="ih">
        <button type="button" className="mback" onClick={onClose}>
          <Icon n="chevl" c="s14" />
          <span>
            {t(`tab_${tab === 'pending-approval' ? 'pending' : tab}`)}
          </span>
        </button>
        {position > 0 && (
          <div className="qnav">
            <span className="qpos tnum">
              {t('qpos', { i: num(position), n: num(total) })}
            </span>
            <button
              type="button"
              className="ib"
              disabled={position <= 1}
              aria-label={t('prevReg')}
              onClick={() => onStep(-1)}
            >
              <Icon n="up" c="s14" />
            </button>
            <button
              type="button"
              className="ib"
              disabled={position >= total}
              aria-label={t('nextReg')}
              onClick={() => onStep(1)}
            >
              <Icon n="down" c="s14" />
            </button>
          </div>
        )}
        <button
          type="button"
          className="ib x"
          aria-label={t('close')}
          onClick={onClose}
        >
          <Icon n="x" />
        </button>
      </div>
      <div className="who">
        <Avatar name={d.name} lg />
        <div className="whot">
          <h2 id="ra-inspT" dir="auto" tabIndex={-1}>
            {d.name}
          </h2>
          <p className="wm">
            <span
              className={`spill ${st === 'pending-approval' ? 'pend' : st === 'approved' ? 'ok' : 'no'}`}
            >
              <Icon
                n={
                  st === 'pending-approval'
                    ? 'hour'
                    : st === 'approved'
                      ? 'checkc'
                      : 'xc'
                }
                c="s12"
              />
              {t(st === 'pending-approval' ? 'st_pending' : `st_${st}`)}
            </span>
            <span>
              {t('signedUp', { w: tr.when(Date.parse(d.signup_time), today) })}
            </span>
          </p>
        </div>
      </div>
      <Pass d={d} tr={tr} today={today} hi={hi} />
      {st !== 'pending-approval' && (
        <section className="blk dec" aria-labelledby="ra-dcT">
          <h3 id="ra-dcT">{t('dec_t')}</h3>
          <div className="kv">
            <span className="k">
              {t(st === 'approved' ? 'dec_appr' : 'dec_rej')}
            </span>
            <span className="v">{na}</span>
            <span className="k">{t('dec_by')}</span>
            <span className="v">{na}</span>
            {st === 'approved' ? (
              <>
                <span className="k">{t('dec_recv')}</span>
                <span className="v">
                  {d.receipt_date
                    ? tr.calDay(
                        cairoDay(Date.parse(`${d.receipt_date}T12:00:00Z`)),
                        today,
                        true,
                      )
                    : na}
                </span>
                <span className="k">{t('dec_act')}</span>
                <span className="v">
                  {act != null ? (
                    tr.calDay(act, today, true)
                  ) : d.obligations && n > 1 ? (
                    <span className="muted">{t('dec_notAct')}</span>
                  ) : (
                    na
                  )}
                </span>
              </>
            ) : (
              <>
                <span className="k">{t('dec_reason')}</span>
                <span className="v">{t('reason_general')}</span>
              </>
            )}
          </div>
          {st === 'rejected' && <p className="fine">{t('rej_after')}</p>}
        </section>
      )}
      <section className="blk" aria-labelledby="ra-pkT">
        <h3 id="ra-pkT">{t('pkg')}</h3>
        <div className="kv">
          <span className="k">{t('k_pkg')}</span>
          <span className="v">
            <bdi dir="auto">{d.package_name}</bdi>
          </span>
          <span className="k">{t('k_total')}</span>
          <span className="v">
            <Money minor={d.price_minor} currency={d.currency} />
          </span>
          <span className="k">{t('k_plan')}</span>
          <span className="v">
            {n === 1 ? t('plan_single') : pl(n, 'inst')}
          </span>
        </div>
      </section>
      <section className="blk" aria-labelledby="ra-plT">
        <h3 id="ra-plT">{t('sched')}</h3>
        <Schedule d={d} tr={tr} today={today} hi={hi} setHi={setHi} />
      </section>
      {st === 'pending-approval' && (
        <section className="blk next" aria-labelledby="ra-nxT">
          <h3 id="ra-nxT">{t('next_t')}</h3>
          <ol className="nx">
            {[
              t('nx_1', { a: money(first, d.currency) }),
              t('nx_2'),
              t('nx_3'),
              t(n > 1 ? 'nx_4' : 'nx_4s'),
            ].map((s, i) => (
              <li key={s}>
                <span className="n tnum" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="ispace" />
      <div className="iact">
        {st === 'pending-approval' ? (
          <>
            <button
              type="button"
              className="btn ghost"
              data-act="reject"
              disabled={stale}
              onClick={() => onOpen('reject')}
            >
              {t('reject')}
            </button>
            <button
              type="button"
              className="btn primary big"
              data-act="approve"
              disabled={stale}
              onClick={() => onOpen('approve')}
            >
              <Icon n="check" c="s14" />
              {t('approve')}
            </button>
          </>
        ) : st === 'approved' ? (
          <>
            <Link
              className="btn"
              href={
                d.subscription_id
                  ? `/payments/${d.subscription_id}${ws}`
                  : `/payments${ws}`
              }
            >
              <Icon n="wallet" c="s14" />
              {t('openPay')}
            </Link>
            <Link className="btn primary" href={`/clients/${d.client_id}${ws}`}>
              <Icon n="person" c="s14" />
              {t('openClient')}
            </Link>
          </>
        ) : (
          <>
            {d.has_record && (
              <Link
                className="lnk"
                href={`/registration-approvals/${d.client_id}${ws}`}
              >
                {t('review')}
              </Link>
            )}
            {role === 'platform_owner' ? (
              <button
                type="button"
                className="btn"
                disabled={stale}
                onClick={() => onOpen('reconsider')}
              >
                <Icon n="undo" c="s14" />
                {t('reconsider')}
              </button>
            ) : (
              <p className="fine">{t('rej_wo')}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
