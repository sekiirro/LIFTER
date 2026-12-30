'use client';

/**
 * Moving a client to a bigger package. The rules and their order are those of the shared upgrade (po/finance/Deal): approved prices
 * only, what they paid counts, open payments first. The server's amount is confirmed as it was shown, or refused.
 */
import { Check, CircleAlert, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Hold, HoldSays, type HoldNote } from '../../po/approvals/Hold';
import '../css';
import { useBook, useRead } from '../book';
import type { Offer, Plan } from '../model';
import { whole, type Words } from '../words';
import { Close, Length } from './plan';
import { useDesk } from './desk-context';
import { MonthNow } from './bits';

export function UpgradeView({
  w,
  plan,
  pack,
  back,
}: {
  w: Words;
  plan: Plan;
  pack: string;
  /** To the plan it was opened from. Without one it stands alone. */
  back?: () => void;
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
  /* The amount that was on the screen when the price moved: it stays beside the new one. */
  const [moved, setMoved] = useState<{ id: string; add: number } | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  /* It went out before and nobody knows what became of it: that is asked first, also after the sheet was closed or the page left. */
  const [sent, setSent] = useState(() => unheard(plan.sub));
  const [lost, setLost] = useState<'lost' | 'denied' | null>(
    sent ? 'lost' : null,
  );
  /* On a phone the new amount and the button may stand below the edge. */
  useEffect(() => {
    if (moved && got) said.current?.scrollIntoView({ block: 'center' });
  }, [moved, got]);
  const cur = plan.cur ?? 'EGP';
  const paid =
    plan.had ??
    [...plan.steps.filter((s) => s.paid), ...plan.ups].reduce(
      (a, s) => a + s.minor - (s.back ?? 0),
      0,
    );
  const o = got?.offers.find((x) => x.id === pick) ?? null;
  const top = Math.max(1, ...(got?.offers.map((x) => x.price) ?? []));
  const send = async () => {
    /* Asked again, it is exactly what was sent: the same package, amount, version and key, whatever was read since. */
    const what =
      sent ??
      (o && got
        ? {
            sub: plan.sub,
            key: crypto.randomUUID(),
            rev: got.rev,
            to: o,
            from: pack,
            until: plan.until,
            had: paid,
            cur,
          }
        : null);
    if (!what || busy) return;
    keep(what);
    setSent(what);
    setBusy(true);
    const a = await port
      .upgrade(plan, what.to, what.rev, what.key)
      .catch(() => 'lost' as const);
    setBusy(false);
    if (a !== 'done' && a !== 'already' && a !== 'changed' && a !== 'denied')
      return setLost('lost');
    /* An answer, whichever: the next wish is a new one. */
    forget(plan.sub);
    setSent(null);
    setLost(null);
    if (a === 'done' || a === 'already') {
      setDone(what);
      await new Promise((r) => setTimeout(r, 60));
    } else if (a === 'changed') {
      setMoved({ id: what.to.id, add: what.to.add });
      again();
    } else setLost('denied');
  };
  /* The list may have been read again since, and no longer hold what was sent. */
  const asks = lost === 'lost' && sent && !o ? sent : null;
  return (
    <div className="cl">
      <header className="cl-head">
        <button
          type="button"
          className="mn-shut"
          aria-label={t.back2}
          onClick={back}
          hidden={!!done || !back}
        >
          <ChevronRight
            size={20}
            strokeWidth={2.3}
            className="mn-back"
            aria-hidden
          />
        </button>
        <div>
          <h2 tabIndex={-1}>{done ? <bdi>{plan.client}</bdi> : t.upgrade}</h2>
          <p>
            {done ? (
              <bdi dir="ltr">{done.to.name}</bdi>
            ) : (
              <bdi>{plan.client}</bdi>
            )}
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
      {done ? (
        <Upgraded w={w} was={done} back={back} />
      ) : asks ? (
        <>
          <dl className="up-sum">
            <div>
              <dt>
                <bdi dir="ltr">{asks.to.name}</bdi>
              </dt>
              <dd dir="ltr">
                +{whole(asks.to.add)}
                <small> {asks.cur}</small>
              </dd>
            </div>
          </dl>
          <Unsure t={t} lost="lost" busy={busy} send={send} />
        </>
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
                  <small> {cur}</small>
                </b>
              </p>
              <Length plan={plan} today={money.today} w={w} bare />
            </>
          ) : null}
          {back ? (
            <button type="button" className="mn-do" onClick={back}>
              {got.why === 'owes' ? t.plan : t.back2}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <fieldset className="up-list" disabled={busy || lost === 'lost'}>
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
                    setMoved(null);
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
                      <small>
                        {moved?.id === x.id && moved.add !== x.add
                          ? t.upWas(whole(moved.add))
                          : t.upPays}
                      </small>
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
                {/* After a renewal only the first purchase counts: the server's rule, another sum than what they paid for this package. */}
                <dt>{o.price - o.add === paid ? t.upCredit : t.upCounts}</dt>
                <dd dir="ltr">−{whole(o.price - o.add)}</dd>
              </div>
              <div data-total>
                <dt>{t.upPays}</dt>
                <dd dir="ltr">
                  {whole(o.add)}
                  <small> {cur}</small>
                </dd>
              </div>
              <p>
                {o.until ? t.upUntil(date(o.until)) : t.upOnceBegun(o.days)}
              </p>
            </dl>
          ) : null}
          {moved ? (
            <p className="up-moved" role="alert" ref={said}>
              <CircleAlert size={17} aria-hidden />
              {t.upMoved}
            </p>
          ) : null}
          {lost ? (
            <Unsure t={t} lost={lost} busy={busy} send={send} />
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
                    idleShort: o?.add ? t.upShort(whole(o.add)) : t.upHoldFree,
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

/** Nobody knows what became of it, or it isn't allowed. */
function Unsure({
  t,
  lost,
  busy,
  send,
}: {
  t: Words['t'];
  lost: 'lost' | 'denied';
  busy: boolean;
  send: () => Promise<void>;
}) {
  return (
    <div className="mn-fail" role="alert">
      <CircleAlert size={20} aria-hidden />
      <p>
        <b>{lost === 'lost' ? t.upLost : t.upDenied}</b>
        {lost === 'lost' ? <span>{t.upLostSay}</span> : null}
      </p>
      {lost === 'lost' ? (
        <button
          type="button"
          className="mn-do"
          aria-disabled={busy}
          onClick={() => void send()}
        >
          {t.upCheck}
        </button>
      ) : null}
    </div>
  );
}

/*
 * What was sent and never answered, one for each subscription. It outlives the sheet, the page and a reload: sent under a new key,
 * an upgrade whose answer got lost could be made twice.
 */
type Sent = Moved & { sub: string; key: string; rev: number };
const out = new Map<string, Sent>();
const place = (sub: string) => `wo-upgrade:${sub}`;
function unheard(sub: string): Sent | null {
  const had = out.get(sub);
  if (had) return had;
  try {
    const x = JSON.parse(
      sessionStorage.getItem(place(sub)) ?? 'null',
    ) as Sent | null;
    return x?.sub === sub && x.key && x.to ? x : null;
  } catch {
    return null;
  }
}
function keep(x: Sent) {
  out.set(x.sub, x);
  try {
    sessionStorage.setItem(place(x.sub), JSON.stringify(x));
  } catch {
    /* Without a store it is remembered until the page is left. */
  }
}
function forget(sub: string) {
  out.delete(sub);
  try {
    sessionStorage.removeItem(place(sub));
  } catch {
    /* Nothing was stored. */
  }
}

type Moved = {
  from: string;
  until: string | null;
  had: number;
  cur: string;
  to: Offer;
};
/** The receipt of an upgrade: what was added today grows out of what they had paid, and stands over the package it became. */
function Upgraded({
  w,
  was,
  back,
}: {
  w: Words;
  was: Moved;
  /** To the plan it was opened from. Without one it stands alone. */
  back?: () => void;
}) {
  const { t, date } = w;
  const { money } = useBook();
  const { close } = useDesk();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  const { to, had, cur } = was;
  return (
    <div className="cl-got">
      <div className="cl-seal">
        <i aria-hidden>
          <Check size={18} strokeWidth={3.2} />
        </i>
        <h3 ref={head} tabIndex={-1}>
          {t.upGot}
        </h3>
        {to.add ? (
          <p dir="ltr" className="cl-big">
            +{whole(to.add)}
            <small> {cur}</small>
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
        <p>
          <span>{t.paidSoFar}</span>
          <b dir="ltr">
            {whole(had + to.add)}
            <small> {cur}</small>
          </b>
        </p>
        <u aria-hidden />
        <dl>
          <div>
            <dt>{t.upHad}</dt>
            <dd>
              <bdi dir="ltr">{was.from}</bdi>
              {was.until ? <small>{t.upEnds(date(was.until))}</small> : null}
            </dd>
          </div>
          <div data-new>
            <dt>{t.upHas}</dt>
            <dd>
              <bdi dir="ltr">{to.name}</bdi>
              {to.until ? <small>{t.upEnds(date(to.until))}</small> : null}
            </dd>
          </div>
        </dl>
      </div>
      {to.add ? (
        <MonthNow cur={cur} month={money.month} today={money.today} w={w} />
      ) : null}
      <div className="cl-after">
        <button type="button" className="mn-do" onClick={close}>
          {t.done}
        </button>
        {back ? (
          <button type="button" className="mn-chip" onClick={back}>
            {t.plan}
          </button>
        ) : null}
      </div>
      {money.platform ? null : <p className="cl-mistake">{t.upMistake}</p>}
    </div>
  );
}
