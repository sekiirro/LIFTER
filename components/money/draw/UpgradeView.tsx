'use client';

/**
 * Moving a client to a bigger package. The rules and their order are those of the shared upgrade (po/finance/Deal): approved prices
 * only, what they paid counts, open payments first. The server's amount is confirmed as it was shown, or refused.
 */
import { Check, CircleAlert, ChevronRight } from 'lucide-react';
import { useId, useState, type CSSProperties } from 'react';
import { Hold, HoldSays, type HoldNote } from '../../po/approvals/Hold';
import '../../po/approvals/approvals.css';
import '../../po/approvals/hold.css';
import { useBook, useRead } from '../book';
import type { Plan } from '../model';
import { whole, type Words } from '../words';
import { Close } from './Client';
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
  const { port } = useBook();
  const { close } = useDesk();
  const id = useId();
  const [got, again] = useRead(`up|${plan.id}`, (p) => p.upgrades(plan));
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState<HoldNote>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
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
      setDone(true);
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
      <div className="up-now" hidden={done}>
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
      {got === undefined ? (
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
            <b dir="ltr">
              {whole(got.owes)}
              <small> EGP</small>
            </b>
          ) : null}
          <button type="button" className="mn-do" onClick={back}>
            {got.why === 'owes' ? t.plan : t.back2}
          </button>
        </div>
      ) : done && o ? (
        <div className="cl-seal">
          <i aria-hidden>
            <Check size={18} strokeWidth={3.2} />
          </i>
          <h3>
            <bdi>{t.upGot(plan.client)}</bdi>
          </h3>
          <p>
            <bdi dir="ltr">{o.name}</bdi>
          </p>
          {o.add ? (
            <p dir="ltr" className="cl-big">
              +{whole(o.add)}
              <small> EGP</small>
            </p>
          ) : null}
          <p>{t.upUntil(date(o.until))}</p>
          <button type="button" className="mn-do" onClick={close}>
            {t.done}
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
                  done={done}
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
