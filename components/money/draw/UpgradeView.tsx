'use client';

/**
 * Moving a client to a bigger package. The rules and their order are those of the shared upgrade (po/finance/Deal): approved prices
 * only, what they paid counts, open payments first. The server's amount is confirmed as it was shown, or refused.
 */
import { Check, CircleAlert, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Hold, HoldSays, type HoldNote } from '../../po/approvals/Hold';
import '../../po/approvals/approvals.css';
import '../../po/approvals/hold.css';
import { useBook, useRead } from '../book';
import { sumsOf, type Offer, type Plan } from '../model';
import { whole, type Words } from '../words';
import { Close, Length } from './Client';
import { useDesk } from './Desk';

export function UpgradeView({
  w,
  plan,
  pack,
  back,
}: {
  w: Words;
  plan: Plan;
  pack: string;
  back: () => void;
}) {
  const { t, date } = w;
  const { port, money } = useBook();
  const id = useId();
  const [got, again] = useRead(`up|${plan.id}`, (p) => p.upgrades(plan));
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState<HoldNote>(null);
  const [busy, setBusy] = useState(false);
  /* What it was before, kept as it was shown: the plan itself is read again at once. */
  const [done, setDone] = useState<Moved | null>(null);
  const [moved, setMoved] = useState(false);
  const [lost, setLost] = useState(false);
  const paid = plan.steps.reduce((a, s) => a + (s.paid ? s.minor : 0), 0);
  const o = got?.offers.find((x) => x.id === pick) ?? null;
  const top = Math.max(1, ...(got?.offers.map((x) => x.price) ?? []));
  const send = async () => {
    if (!o) return;
    setBusy(true);
    setLost(false);
    const a = await port
      .upgrade(plan, o.id, o.add, `${plan.id}|${o.id}|${o.add}`)
      .catch(() => 'lost' as const);
    setBusy(false);
    if (a === 'done' || a === 'already') {
      setDone({ from: pack, until: plan.until, had: paid, to: o });
      await new Promise((r) => setTimeout(r, 60));
    } else if (a === 'changed') {
      setMoved(true);
      again();
    } else setLost(true);
  };
  return (
    <div className="cl">
      <header className="cl-head">
        <button
          type="button"
          className="mn-shut"
          aria-label={t.back2}
          onClick={back}
        >
          <ChevronRight
            size={20}
            strokeWidth={2.3}
            className="mn-back"
            aria-hidden
          />
        </button>
        <div>
          <h2 tabIndex={-1}>{t.upgrade}</h2>
          <p>
            <bdi>{plan.client}</bdi>
          </p>
        </div>
        <Close w={w} />
      </header>
      <div className="up-now" hidden={!!done}>
        <b>
          <bdi dir="ltr">{pack}</bdi>
        </b>
        <small>{t.upNow(whole(paid))}</small>
      </div>
      {moved && !done ? (
        <p className="up-moved" role="alert">
          <CircleAlert size={17} aria-hidden />
          {t.upMoved}
        </p>
      ) : null}
      {done ? (
        <Upgraded w={w} plan={plan} was={done} back={back} />
      ) : got === undefined ? (
        <>
          <span className="cl-wait" data-k="row" />
          <span className="cl-wait" data-k="row" />
        </>
      ) : got === null ? (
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
      ) : got.why ? (
        <div className="up-no">
          <p>{t.upNo[got.why]}</p>
          {got.owes ? (
            <>
              <p className="up-left">
                <span>{t.upLeft}</span>
                <b dir="ltr">
                  {whole(got.owes)}
                  <small> EGP</small>
                </b>
              </p>
              <Length plan={plan} today={money.today} w={w} bare />
            </>
          ) : null}
          <button type="button" className="mn-do" onClick={back}>
            {got.why === 'owes' ? t.plan : t.back2}
          </button>
        </div>
      ) : (
        <>
          <fieldset className="up-list" disabled={busy}>
            <legend>{t.upTitle}</legend>
            {got.offers.map((x) => (
              <label key={x.id} data-on={x.id === pick || undefined}>
                <input
                  type="radio"
                  className="mn-sr"
                  name={id}
                  checked={x.id === pick}
                  onChange={() => {
                    setPick(x.id);
                    setNote(null);
                    setMoved(false);
                  }}
                />
                <i aria-hidden>
                  <Check size={13} strokeWidth={3.6} />
                </i>
                <span>
                  <bdi dir="ltr">{x.name}</bdi>
                  <u
                    aria-hidden
                    style={
                      {
                        '--had': (x.price - x.add) / top,
                        '--add': x.add / top,
                      } as CSSProperties
                    }
                  />
                </span>
                <b>
                  {x.add ? (
                    <>
                      <span dir="ltr">+{whole(x.add)}</span>
                      <small>{t.upPays}</small>
                    </>
                  ) : (
                    <small>{t.upFree}</small>
                  )}
                </b>
              </label>
            ))}
          </fieldset>
          {o ? (
            <dl className="up-sum" aria-live="polite">
              <div>
                <dt>{t.upPrice}</dt>
                <dd dir="ltr">{whole(o.price)}</dd>
              </div>
              <div>
                <dt>{t.upCredit}</dt>
                <dd dir="ltr">−{whole(o.price - o.add)}</dd>
              </div>
              <div data-total>
                <dt>{t.upPays}</dt>
                <dd dir="ltr">
                  {whole(o.add)}
                  <small> EGP</small>
                </dd>
              </div>
              <p>{t.upUntil(date(o.until))}</p>
            </dl>
          ) : null}
          {lost ? (
            <div className="mn-fail" role="alert">
              <CircleAlert size={20} aria-hidden />
              <p>
                <b>{t.noPlan}</b>
              </p>
              <button
                type="button"
                className="mn-do"
                onClick={() => void send()}
              >
                {t.retry}
              </button>
            </div>
          ) : (
            <div className="hm cl-settle">
              <div className="hm-set ap up-hold">
                <Hold
                  tone="go"
                  subject={o ? `${o.id}|${o.add}` : ''}
                  ready={!!o && !busy}
                  busy={busy}
                  done={!!done}
                  words={{
                    blocked: o ? undefined : t.upPick,
                    idle: o?.add ? t.upHold(whole(o.add)) : t.upHoldFree,
                    idleShort: t.upShort,
                    idleTwice: t.upTwice,
                    holding: t.upHolding,
                    armed: t.upAgain,
                    busy: t.upBusy,
                    done: t.upDone,
                  }}
                  onNote={setNote}
                  onConfirm={send}
                />
                <HoldSays
                  note={note}
                  no={false}
                  words={{
                    armed: t.upArmed,
                    twice: t.upTwiceSay,
                    hold: t.upEarly,
                  }}
                  onSwitch={() => setNote(null)}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

type Moved = { from: string; until: string; had: number; to: Offer };
/** The receipt of an upgrade: what was added today grows out of what they had paid, and stands over the package it became. */
function Upgraded({
  w,
  plan,
  was,
  back,
}: {
  w: Words;
  plan: Plan;
  was: Moved;
  back: () => void;
}) {
  const { t, date, monthName } = w;
  const { money } = useBook();
  const { close } = useDesk();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  const { to, had } = was;
  return (
    <div className="cl-got">
      <div className="cl-seal">
        <i aria-hidden>
          <Check size={18} strokeWidth={3.2} />
        </i>
        <h3 ref={head} tabIndex={-1}>
          <bdi>{t.upGot(plan.client)}</bdi>
        </h3>
        {to.add ? (
          <p dir="ltr" className="cl-big">
            +{whole(to.add)}
            <small> EGP</small>
          </p>
        ) : null}
        <p>{to.add ? t.upCame : t.upFree}</p>
      </div>
      <div
        className="up-became"
        style={
          {
            '--had': had / (had + to.add || 1),
          } as CSSProperties
        }
      >
        <u aria-hidden />
        <dl>
          <div>
            <dt>{t.upHad}</dt>
            <dd>
              <bdi dir="ltr">{was.from}</bdi>
              <small>{t.upEnds(date(was.until))}</small>
            </dd>
          </div>
          <div data-new>
            <dt>{t.upHas}</dt>
            <dd>
              <bdi dir="ltr">{to.name}</bdi>
              <small>{t.upEnds(date(to.until))}</small>
            </dd>
          </div>
        </dl>
      </div>
      {to.add && money.month.month === money.today.slice(0, 7) ? (
        <p className="cl-now">
          <span>{t.monthNow(monthName(money.month.month))}</span>
          <b dir="ltr">{whole(sumsOf(money.month).net)}</b>
        </p>
      ) : null}
      <div className="cl-after">
        <button type="button" className="mn-do" onClick={close}>
          {t.done}
        </button>
        <button type="button" className="mn-chip" onClick={back}>
          {t.plan}
        </button>
      </div>
      <p className="cl-mistake">{t.upMistake}</p>
    </div>
  );
}
