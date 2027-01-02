'use client';

/**
 * One decision, open inside its own row: what it is about, the day the money came, and the button that is held. A
 * registration is approved and an instalment is recorded: two commands that never stand in for each other. What is being
 * confirmed is frozen the moment it is sent, and nothing says "done" before the answer does.
 */
import { CircleAlert, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Hold, HoldSays, type HoldNote } from '../../po/approvals/Hold';
import '../../po/approvals/approvals.css';
import '../../po/approvals/arrival.css';
import '../../po/approvals/journey.css';
import '../../po/approvals/hold.css';
import { money } from '../day/bits';
import { wish, type Sent } from '../day/memory';
import { hrefOf, type Answer, type Item } from '../day/model';
import { useDates } from './bits';
import { Days } from './Days';
import { useLight, type Decide } from './decide';

type Trouble = Exclude<Answer, 'done' | 'already'>;
/** How long the controls take to go. */
const CLEAR = 120;

/** The part of the page's decisions that one opened row needs. Another page can hand over the same. */
export type Settling = Pick<
  Decide,
  'days' | 'choose' | 'sending' | 'setSending' | 'finish' | 'renew'
> & {
  day: { today: string; gym: { id: string } };
  kept: Pick<Decide['kept'], 'unheard' | 'keyFor' | 'leave'>;
  port: Pick<Decide['port'], 'record' | 'approve' | 'look'>;
};

export function Settle({
  i,
  d,
  mark,
}: {
  i: Item;
  d: Settling;
  /** What `since` is, when it isn't the day the money was due. */
  mark?: string;
}) {
  const { t, to } = useLight();
  const say = useDates();
  const ask = useId();
  const pay = i.kind === 'payment';
  const { today } = d.day;
  const { since } = i;
  const saved = d.days[i.id] || null;
  /** It went out before and nobody knows what became of it. That is asked first, also after a visit elsewhere. */
  const [unheard] = useState(() => d.kept.unheard.get(i.id) ?? null);
  const [note, setNote] = useState<HoldNote>(null);
  const [won, setWon] = useState(false);
  /** Read and done with: the controls go first, then their place closes under the receipt. */
  const [gone, setGone] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(
    unheard ? 'lost' : null,
  );
  const [was, setWas] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** Exactly what was sent. While it is out, the page may learn new things; this doesn't change. */
  const [sent, setSent] = useState<Sent | null>(unheard);
  const busy = d.sending === i.id;
  const item = sent?.item ?? i;
  const on = sent?.on ?? saved;
  /* The button that was held is gone. Whoever held it stands on the one that took its place. */
  const next = useRef<HTMLButtonElement>(null);
  const fresh = useRef(!unheard);
  useEffect(() => {
    if (trouble && fresh.current) next.current?.focus({ preventScroll: true });
    fresh.current = true;
  }, [trouble]);
  const send = async () => {
    if (d.sending || !on) return;
    const what = sent ?? { item: i, on };
    setSent(what);
    d.setSending(i.id);
    /* Written down before it goes out: if nothing comes back, this is what has to be asked again. */
    d.kept.unheard.set(i.id, what);
    const key = d.kept.keyFor(what.item, what.on);
    const answer = await (
      pay
        ? d.port.record(what.item, what.on, key)
        : d.port.approve(what.item, what.on, key)
    ).catch((): Answer => 'lost');
    d.setSending(null);
    if (answer === 'done' || answer === 'already') {
      setTrouble(null);
      setWon(true);
      const rest = answer === 'done' ? 760 : CLEAR;
      setTimeout(() => setGone(true), rest - CLEAR);
      setTimeout(() => d.finish({ ...what, answer }), rest);
      /* The button has to know it is done before its own promise ends, or it empties again. */
      await new Promise((r) => setTimeout(r, 80));
      return;
    }
    if (answer !== 'lost') {
      setSent(null);
      d.kept.unheard.delete(i.id);
    }
    setTrouble(answer);
  };
  const look = async () => {
    setLooking(true);
    const before = i.amountMinor;
    const now = await d.port.look(i).catch(() => undefined);
    setLooking(false);
    /* Not known: the question stays on the screen. */
    if (now === undefined) return;
    if (now === null)
      return d.finish({ item: i, on: on ?? today, answer: 'already' });
    if (now.amountMinor !== before) setWas(money(before!, i.currency));
    d.renew(now);
    setTrouble(null);
  };
  const day = on ? say.date(on) : '';
  return (
    <div className="hm-set ap" data-gone={gone || undefined}>
      <dl>
        <div>
          <dt>{pay ? t.due : t.asked}</dt>
          <dd>{say.date(since)}</dd>
        </div>
        <div>
          <dt>{t.pack}</dt>
          <dd>
            <bdi dir="ltr">{item.pack}</bdi>
          </dd>
        </div>
      </dl>
      {was && !trouble ? (
        <p className="hm-tell" role="status">
          <CircleAlert size={16} aria-hidden />
          {t.changedNow(was, money(i.amountMinor!, i.currency))}
        </p>
      ) : null}
      <p className="hm-ask" id={ask}>
        {pay ? t.when : t.whenReg}
      </p>
      <Days
        value={on}
        onPick={(x) => {
          setTrouble(null);
          d.choose(i.id, x);
        }}
        today={today}
        marked={since}
        mark={mark ?? (pay ? t.due : t.asked)}
        label={pay ? t.when : t.whenReg}
        about={
          <>
            <bdi>{i.name}</bdi>
            <span>{money(item.amountMinor!, item.currency)}</span>
          </>
        }
        off={busy || won || trouble === 'lost'}
      />
      {trouble ? (
        <div className="hm-trouble" role="alert">
          <p>
            <CircleAlert size={18} aria-hidden />
            <span>
              {t.trouble[trouble]}
              {trouble === 'lost' ? <small>{t.lostHint}</small> : null}
            </span>
          </p>
          {trouble === 'denied' ||
          trouble === 'full' ||
          trouble === 'open' ? null : (
            <button
              ref={next}
              type="button"
              className="hm-do"
              aria-disabled={busy || looking}
              onClick={() => {
                if (busy || looking) return;
                void (trouble === 'lost' ? send() : look());
              }}
            >
              <RotateCw
                size={16}
                aria-hidden
                data-spin={busy || looking || undefined}
              />
              {trouble === 'lost'
                ? busy
                  ? t.checking
                  : t.check
                : looking
                  ? t.looking
                  : t.look}
            </button>
          )}
        </div>
      ) : (
        <>
          <Hold
            tone="go"
            subject={wish(item, on ?? '')}
            ready={!!on && !busy}
            busy={busy}
            done={won}
            words={{
              blocked: on ? undefined : pay ? t.pickPay : t.pickReg,
              idle: pay ? t.holdPay(day) : t.holdReg(day),
              idleShort: pay ? t.shortPay : t.shortReg,
              idleTwice: pay ? t.twicePay : t.twiceReg,
              holding: t.holding,
              armed: pay ? t.againPay : t.againReg,
              busy: pay ? t.doingPay : t.doingReg,
              done: pay ? t.donePay : t.doneReg,
            }}
            onNote={setNote}
            onConfirm={send}
          />
          <HoldSays
            note={note}
            no={false}
            words={pay ? t.pays3 : undefined}
            onSwitch={() => setNote(null)}
          />
        </>
      )}
      <Link
        className="hm-link"
        href={to(hrefOf(i, d.day.gym.id))}
        prefetch={false}
        onClick={() => d.kept.leave(i.id)}
      >
        {pay ? t.wholePay : t.wholeReg}
      </Link>
    </div>
  );
}
