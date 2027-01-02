'use client';

/**
 * One client's money: what they agreed to pay, as one length cut into its instalments, and the one that is next opened for
 * recording. The recording itself is the panel Home uses, with the same day keys, calendar, hold and answers.
 */
import {
  ArrowUp,
  ArrowUpCircle,
  Check,
  ChevronLeft,
  CircleAlert,
  Clock3,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import '../css';
import type { Item } from '../../home/day/model';
import {
  LightContext,
  useWords as useLightWords,
} from '../../home/light/decide';
import { Settle, type Settling } from '../../home/light/Settle';
import { useBook, useRead } from '../book';
import type { Plan, Step } from '../model';
import { whole, type Words } from '../words';
import { useDesk } from './desk-context';
import { MonthNow, useAddress } from './bits';
import { Close, isOf, late, Length } from './plan';
import { UpgradeView } from './UpgradeView';

type Got = { step: Step; on: string; already: boolean };

export function Client({ w, id, up }: { w: Words; id: string; up: boolean }) {
  const { t, date, to } = w;
  const [plan, again] = useRead(`plan|${id}`, (p) => p.plan(id));
  const [, put] = useAddress();
  const [got, setGot] = useState<Got | null>(null);
  /* Recording makes the page read everything again; what was on the sheet stays until the new plan is there. */
  const [last, setLast] = useState<Plan | null>(null);
  if (plan && plan !== last) setLast(plan);
  const seen = plan ?? last;
  /* What was on the sheet, a receipt above all, isn't taken away because a later read failed. */
  if (plan === null && !last)
    return (
      <div className="cl">
        <header className="cl-head">
          <h2 tabIndex={-1}>{t.plan}</h2>
          <Close w={w} />
        </header>
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{t.noPlan}</b>
            <span>{t.noPlanSay}</span>
          </p>
          <button type="button" className="mn-do" onClick={again}>
            {t.retry}
          </button>
        </div>
      </div>
    );
  if (!seen)
    return (
      <div className="cl" aria-busy>
        <header className="cl-head">
          <span className="cl-wait" data-k="name" />
          <Close w={w} />
        </header>
        <span className="cl-wait" data-k="sum" />
        <span className="cl-wait" data-k="bar" />
        <span className="cl-wait" data-k="row" />
        <span className="cl-wait" data-k="row" />
      </div>
    );
  if (up)
    return (
      <UpgradeView
        w={w}
        plan={seen}
        pack={seen.packName}
        back={() => put({ up: null }, 'replace')}
      />
    );
  const pack = seen.termName ?? seen.packName;
  return (
    <div className="cl">
      <header className="cl-head">
        <span className="cl-face" aria-hidden>
          <bdi>{seen.client.trim().slice(0, 1)}</bdi>
        </span>
        <div>
          <h2 tabIndex={-1}>
            <bdi>{seen.client}</bdi>
          </h2>
          <p>
            <bdi dir="ltr">{pack}</bdi>
          </p>
        </div>
        <Close w={w} />
      </header>
      {got ? (
        <Receipt w={w} plan={seen} got={got} />
      ) : (
        <Body w={w} plan={seen} pack={pack} finish={setGot} again={again} />
      )}
      {got ? null : (
        <footer className="cl-foot">
          <button
            type="button"
            className="mn-chip"
            onClick={() => put({ up: '1' }, 'replace')}
          >
            <ArrowUpCircle size={17} strokeWidth={2.1} aria-hidden />
            {t.upgrade}
          </button>
          <Link
            className="mn-chip"
            href={to(`/clients/${encodeURIComponent(seen.clientId)}`)}
            prefetch={false}
          >
            <UserRound size={17} strokeWidth={2.1} aria-hidden />
            {t.openClient}
          </Link>
          {seen.until ? <p>{t.until(date(seen.until))}</p> : null}
        </footer>
      )}
    </div>
  );
}

function Body({
  w,
  plan,
  pack,
  finish,
  again,
}: {
  w: Words;
  plan: Plan;
  pack: string;
  finish: (g: Got) => void;
  again: () => void;
}) {
  const { t, date } = w;
  const { money, port } = useBook();
  const { hand } = useDesk();
  const { today } = money;
  const light = useLightWords();
  const next = plan.steps.find((s) => s.payable);
  const shut = !next && plan.steps.some((s) => !s.paid);
  const [open, setOpen] = useState<number | null>(next?.seq ?? null);
  const step = plan.steps.find((s) => s.seq === open && s.payable);
  const item = useMemo(
    (): Item | null =>
      step
        ? {
            id: step.id,
            client: plan.clientId,
            name: plan.client,
            kind: 'payment',
            days: step.due ? late(step.due, today) : 0,
            since: step.due ?? plan.from,
            amountMinor: String(step.minor),
            currency: plan.cur ?? 'EGP',
            pack,
            part: [step.n, step.of],
            pay: {
              subscription: plan.sub,
              seq: step.seq,
              revision: step.revision,
              event: step.tail,
            },
          }
        : null,
    [step, plan, pack, today],
  );
  const d = useMemo(
    (): Settling | null =>
      step
        ? {
            ...hand,
            port: {
              record: (_, on, key) => port.record(plan, step, on, key),
              approve: async () => 'denied',
              /* As it is now: paid means it no longer waits, nothing means nobody could say. */
              look: async (i) => {
                const now = await port.plan(plan.id);
                const s = now?.steps.find((x) => x.id === step.id);
                if (!now || !s) throw new Error('unknown');
                return s.paid
                  ? null
                  : {
                      ...i,
                      amountMinor: String(s.minor),
                      pay: {
                        ...i.pay!,
                        revision: s.revision,
                        event: s.tail,
                      },
                    };
              },
            },
            finish: (x) =>
              finish({ step, on: x.on, already: x.answer === 'already' }),
            renew: again,
          }
        : null,
    [hand, port, step, plan, finish, again],
  );
  return (
    <>
      <Length plan={plan} today={today} w={w} now={open ?? undefined} />
      <ol className="cl-steps">
        {plan.steps.map((s) => {
          const is = isOf(s, today);
          const mine = s.seq === open && !!item && !!d;
          const days = s.due ? late(s.due, today) : 0;
          /* Instalments are paid in their order. */
          const can = s === next;
          const head = (
            <>
              <span className="cl-dot" data-is={is} aria-hidden>
                {s.paid ? (
                  <Check size={15} strokeWidth={3} />
                ) : is === 'late' ? (
                  <Clock3 size={15} strokeWidth={2.4} />
                ) : (
                  <b>{s.n}</b>
                )}
              </span>
              <span className="cl-what">
                <b>{s.of === 1 ? t.partOf(1, 1) : t.part(s.n, s.of)}</b>
                <small data-late={(is === 'late' && !!days) || undefined}>
                  {s.paid
                    ? t.stepPaid(date(s.paid.received))
                    : !s.due
                      ? t.stepNoDay
                      : days
                        ? t.lateSince(t.lateBy(days), date(s.due))
                        : t.stepDue(date(s.due))}
                </small>
              </span>
              <span className="cl-minor" dir="ltr">
                {whole(s.minor)}
              </span>
            </>
          );
          return (
            <li key={s.seq} data-is={is} data-open={mine || undefined}>
              {can ? (
                <button
                  type="button"
                  className="cl-row"
                  aria-expanded={mine}
                  onClick={() => setOpen(mine ? null : s.seq)}
                >
                  {head}
                  {mine ? null : <span className="ow-act">{t.record}</span>}
                </button>
              ) : (
                <div className="cl-row">{head}</div>
              )}
              {mine ? (
                <LightContext value={light}>
                  <div className="hm cl-settle" lang={w.locale}>
                    <Settle
                      key={item.id}
                      i={item}
                      d={d}
                      mark={s.due ? undefined : t.began}
                    />
                    <p className="cl-warn">{t.noUndo}</p>
                  </div>
                </LightContext>
              ) : null}
            </li>
          );
        })}
        {plan.ups.map((u) => (
          <li key={u.id} data-is="paid">
            <div className="cl-row">
              <span className="cl-dot" data-is="paid" aria-hidden>
                <ArrowUp size={15} strokeWidth={2.8} />
              </span>
              <span className="cl-what">
                <b>{t.upStep}</b>
                <small>
                  <bdi dir="ltr">{u.packName}</bdi>{' '}
                  <span>{t.stepPaid(date(u.on))}</span>
                </small>
              </span>
              <span className="cl-minor" dir="ltr">
                {whole(u.minor)}
              </span>
            </div>
          </li>
        ))}
      </ol>
      {shut ? <p className="cl-warn">{t.notYet}</p> : null}
    </>
  );
}

/** What was recorded, where the money went, and who is next. The figures are read again, never added up here. */
function Receipt({ w, plan, got }: { w: Words; plan: Plan; got: Got }) {
  const { t, date } = w;
  const { money } = useBook();
  const { show, close } = useDesk();
  const { step } = got;
  const next = money.open.late.list.find((o) => o.id !== step.id);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  const mine: Plan = plan.steps.some((s) => s.seq === step.seq && s.paid)
    ? plan
    : {
        ...plan,
        steps: plan.steps.map((s) =>
          s.seq === step.seq
            ? { ...s, paid: { on: money.today, received: got.on } }
            : s,
        ),
      };
  return (
    <div className="cl-got">
      <div className="cl-seal">
        <i aria-hidden>
          <Check size={18} strokeWidth={3.2} />
        </i>
        <h3 ref={head} tabIndex={-1}>
          {got.already ? t.gotAlready : t.gotIt}
        </h3>
        <p dir="ltr" className="cl-big">
          {whole(step.minor)}
          <small> {plan.cur ?? 'EGP'}</small>
        </p>
        <p>{t.gotSay(date(got.on))}</p>
      </div>
      <Length plan={mine} today={money.today} w={w} now={step.seq} />
      <div
        className="pa-cut cl-cut"
        style={{ '--fee': step.fee / step.minor } as CSSProperties}
      >
        <p data-k="gym">
          <i aria-hidden />
          <span>{t.gymHead}</span>
          <b dir="ltr">{whole(step.minor - step.fee)}</b>
        </p>
        <p data-k="fee">
          <i aria-hidden />
          <span>{t.fee}</span>
          <b dir="ltr">{whole(step.fee)}</b>
        </p>
      </div>
      <MonthNow cur={plan.cur} month={money.month} today={money.today} w={w} />
      <div className="cl-after">
        {next ? (
          <button
            type="button"
            className="mn-do"
            onClick={() => show({ who: next.id })}
          >
            <span>
              {t.nextIs}: <bdi>{next.client}</bdi>
            </span>
            <ChevronLeft size={18} className="mn-back" aria-hidden />
          </button>
        ) : null}
        <button
          type="button"
          className={next ? 'mn-chip' : 'mn-do'}
          onClick={close}
        >
          {t.done}
        </button>
      </div>
      <p className="cl-mistake">{t.mistake}</p>
    </div>
  );
}
