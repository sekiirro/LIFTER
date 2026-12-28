'use client';

/**
 * Money that went back to a client, and a client who moved to a bigger package. Both open in the hand of the payment they belong to,
 * because that is where the owner already is. What is possible, and for how much, is the server's answer; nothing is worked out here.
 */
import { Check, Minus, RotateCcw } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { Cur, Purchase } from './model';
import type { Item, PayState } from './Pay';
import { latin, pts, toMinor } from './parts';
import { useFin } from './store';
import { Held } from './Team';
import { useUnit } from './ui';
import { dayText, money, put } from './words';

export type DealKind = 'refund' | 'upgrade';
/** The purchase behind a line. The sample has none, so there the client stands for it. */
export const subOf = (i: Item) =>
  i.pay?.ref?.sub ?? i.due?.ref?.sub ?? i.back?.sub ?? i.client.id;

/** To the piaster: this is money somebody has already sent. */
function useExact() {
  const unit = useUnit();
  return (minor: number, cur: Cur, plus = '') =>
    `\u2066${plus}${money(minor)}\u2069 ${unit(cur)}`;
}

export function Deal({ s, i, kind }: { s: PayState; i: Item; kind: DealKind }) {
  const { act, x, whyNot } = useFin(),
    sub = subOf(i),
    [got, setGot] = useState<Purchase | null | undefined>(undefined),
    [turn, setTurn] = useState(0),
    /* What was typed stays when the numbers are read again. */
    [draft, setDraft] = useState(BLANK),
    [moved, setMoved] = useState(false),
    head = useRef<HTMLHeadingElement>(null),
    ask = useRef(act.purchase);
  useEffect(() => {
    ask.current = act.purchase;
  });
  useEffect(() => {
    let here = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another purchase starts from nothing
    setGot(undefined);
    void ask.current(sub).then((p) => {
      if (here) setGot(p);
    });
    return () => {
      here = false;
    };
  }, [sub, turn]);
  /* The panel has changed under the button that was pressed, so the reader is taken to its new title. */
  useEffect(() => head.current?.focus({ preventScroll: true }), [kind]);
  /* All of the form comes into view once it is known how tall it is. */
  const ready = !!got;
  useEffect(() => {
    if (!ready) return;
    head.current?.closest('.pay-hand')?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  }, [ready]);
  const again = () => {
    setTurn((n) => n + 1);
    head.current?.focus({ preventScroll: true });
  };
  /* Somebody was here first. The new numbers come with the reason why, and what was written stays. */
  const changed = () => {
    setMoved(true);
    again();
  };
  return (
    <section className="pay-deal" aria-busy={got === undefined || undefined}>
      <h3 ref={head} tabIndex={-1}>
        {kind === 'refund' ? x.refundTitle : x.upgradeTitle}
      </h3>
      {moved ? (
        <p className="sx-bad" role="alert">
          {whyNot}
        </p>
      ) : null}
      {got === undefined ? (
        <p className="pay-wait" role="status">
          <span className="sr-only">{x.loading}</span>
          <i aria-hidden />
          <i aria-hidden />
        </p>
      ) : got === null ? (
        <>
          <p className="sx-bad" role="alert">
            {x.dealLost}
          </p>
          <div className="pay-acts">
            <button type="button" className="sx-quiet" onClick={again}>
              <RotateCcw size={15} aria-hidden />
              {x.retry}
            </button>
            <Leave s={s} />
          </div>
        </>
      ) : kind === 'refund' ? (
        <Refund
          key={turn}
          {...{ s, i, sub, p: got, again: changed, draft, setDraft }}
        />
      ) : (
        <Upgrade key={turn} {...{ s, i, sub, p: got, again: changed }} />
      )}
    </section>
  );
}
const Leave = ({ s, text }: { s: PayState; text?: string }) => {
  const { x } = useFin();
  return (
    <button type="button" className="sx-quiet" onClick={() => s.setDeal(null)}>
      {text ?? x.cancel}
    </button>
  );
};
type Part = {
  s: PayState;
  i: Item;
  sub: string;
  p: Purchase;
  /** Read it again: what is on screen is not true any more. */ again: () => void;
};

type Draft = {
  how: 'part' | 'all' | null;
  raw: string;
  about: 'coach' | 'other' | null;
  coach: string | null;
  points: string;
  why: string;
};
const BLANK: Draft = {
  how: null,
  raw: '',
  about: null,
  coach: null,
  points: '',
  why: '',
};
/** One of a few, a line each. The name is the choice, and what follows from it is said under it. */
function Options<T extends string>({
  title,
  rows,
  value,
  onPick,
}: {
  title: string;
  rows: { id: T; name: string; more?: string }[];
  value: T | null;
  onPick: (id: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="pay-offers pay-choice">
      <legend>{title}</legend>
      {rows.map((r) => (
        <label key={r.id} data-on={r.id === value || undefined}>
          <input
            type="radio"
            className="sr-only"
            name={id}
            checked={r.id === value}
            onChange={() => onPick(r.id)}
          />
          <i aria-hidden>
            <Check size={11} strokeWidth={4} />
          </i>
          <span>
            <bdi>{r.name}</bdi>
            {r.more ? <small>{r.more}</small> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** A part of the money and the plan goes on, or all of it and the plan ends. They are two choices, never one that turns into the other. */
function Refund({
  s,
  i,
  sub,
  p,
  again,
  draft,
  setDraft,
}: Part & { draft: Draft; setDraft: (d: Draft) => void }) {
  const f = useFin(),
    { act, n, x } = f,
    exact = useExact(),
    unit = useUnit(),
    id = useId(),
    r = p.refund,
    { how, raw, about, points, why } = draft,
    set = (more: Partial<Draft>) => setDraft({ ...draft, ...more }),
    [left, setLeft] = useState(false),
    typed = toMinor(raw),
    over = how === 'part' && !!typed && typed > r.left,
    all = how === 'part' && !!typed && typed === r.left,
    minor =
      how === 'all' ? r.left : how === 'part' && !over && !all ? typed : null,
    /* This client's own coach first. */
    coaches = [...r.coaches].sort((a, b) => Number(b.own) - Number(a.own)),
    /* Somebody who left the workspace meanwhile is not a choice any more. */
    coach = r.coaches.find((c) => c.id === draft.coach) ?? null,
    cost = toMinor(points),
    /* Letters as the server counts them. */ letters = [...why.trim()].length,
    said =
      about === 'coach'
        ? !!coach && !!cost && (!letters || letters > 2)
        : about === 'other' && letters > 2,
    short =
      left && (about === 'other' ? letters < 3 : !!letters && letters < 3);
  if (!r.left)
    return (
      <>
        <p className="pay-tell">
          {r.back ? put(x.refundAll, { a: exact(r.back, p.cur) }) : x.refundNil}
          {r.renewed ? ` ${x.refundRenewal}` : ''}
        </p>
        <div className="pay-acts">
          <Leave s={s} text={x.back} />
        </div>
      </>
    );
  return (
    <>
      <Options
        title={x.refundHow}
        value={how}
        onPick={(v) => set({ how: v })}
        rows={[
          {
            id: 'part',
            name: x.refundPart,
            more: r.ended ? undefined : x.refundPartIs,
          },
          {
            id: 'all',
            name: put(x.refundFull, { a: exact(r.left, p.cur) }),
            more: r.ended ? undefined : x.refundFullIs,
          },
        ]}
      />
      {how === 'part' ? (
        <>
          <label
            className="sx-ink"
            dir="ltr"
            data-bad={over || all || undefined}
          >
            <span className="sr-only">{x.amount}</span>
            <input
              autoComplete="off"
              inputMode="decimal"
              value={raw}
              placeholder="0"
              aria-invalid={over || all || undefined}
              aria-describedby={`${id}a`}
              onFocus={(e) => e.target.select()}
              onChange={(e) => set({ raw: latin(e.target.value).slice(0, 11) })}
            />
            <small>{unit(p.cur)}</small>
          </label>
          <p
            id={`${id}a`}
            className={over || all ? 'sx-bad' : 'pay-tell'}
            role={over || all ? 'alert' : undefined}
          >
            {all
              ? x.refundIsAll
              : over
                ? put(x.refundOver, { a: exact(r.left, p.cur) })
                : put(r.back ? x.refundRest : x.refundMost, {
                    a: exact(r.left, p.cur),
                    b: exact(r.back, p.cur),
                  })}
          </p>
        </>
      ) : null}
      <Options
        title={x.refundWhy}
        value={about}
        onPick={(v) => {
          setLeft(false);
          set({ about: v });
        }}
        rows={[
          { id: 'coach', name: x.refundCoach, more: x.refundCoachIs },
          { id: 'other', name: x.refundOther },
        ]}
      />
      {about === 'coach' ? (
        r.coaches.length ? (
          <>
            <Options
              title={x.refundWho}
              value={coach?.id ?? null}
              onPick={(v) => set({ coach: v })}
              rows={coaches.map((c) => ({
                id: c.id,
                name: c.name,
                more: c.own ? x.refundOwn : undefined,
              }))}
            />
            <label className="pay-reason">
              <span>{x.refundPoints}</span>
              <input
                dir="ltr"
                autoComplete="off"
                inputMode="decimal"
                value={points}
                placeholder="0"
                aria-describedby={`${id}p`}
                onChange={(e) =>
                  set({ points: latin(e.target.value).slice(0, 9) })
                }
              />
            </label>
            <p id={`${id}p`} className="pay-tell">
              {x.refundPointsIs}
            </p>
          </>
        ) : (
          <p className="pay-tell">{x.refundNoCoach}</p>
        )
      ) : null}
      {about === 'other' || (about === 'coach' && r.coaches.length) ? (
        <>
          <label className="pay-reason">
            <span>{about === 'coach' ? x.refundNote : x.refundTell}</span>
            <input
              dir="auto"
              autoComplete="off"
              maxLength={500}
              value={why}
              aria-invalid={short || undefined}
              aria-describedby={`${id}w`}
              onBlur={() => setLeft(true)}
              onChange={(e) => set({ why: e.target.value })}
            />
          </label>
          <p
            id={`${id}w`}
            className={short ? 'sx-bad' : 'pay-tell'}
            role={short ? 'alert' : undefined}
            hidden={!short && about === 'coach'}
          >
            {short ? x.refundWhyNeed : x.refundWhySees}
          </p>
        </>
      ) : null}
      {how ? (
        <>
          <h4>{x.refundThen}</h4>
          <ul className="pay-then">
            {how === 'part' && !r.ended ? <Then text={x.refundKeeps} /> : null}
            {how === 'all' && r.unpaid ? (
              <Then
                text={put(x.refundStops, {
                  n: n(r.unpaid, 'payment'),
                  a: exact(r.owes, p.cur),
                })}
              />
            ) : null}
            <Then text={x.refundShare} />
            {about === 'coach' && coach && cost ? (
              <Then
                text={put(x.refundTakes, {
                  p: `\u2068${coach.name}\u2069`,
                  n: pts(cost),
                })}
              />
            ) : null}
            {r.renewed ? <Then text={x.refundRenewal} /> : null}
          </ul>
        </>
      ) : null}
      <p className="pay-tell">{x.refundRule}</p>
      <Held
        ready={!!minor && said}
        text={
          minor
            ? put(x.refundHold, { a: exact(minor, p.cur) })
            : x.refundHoldAny
        }
        onDone={async () => {
          const ok = await act.refund(
            {
              ws: i.ws,
              client: i.client.id,
              sub,
              minor: minor!,
              cur: p.cur,
              whole: how === 'all',
              about: about!,
              reason: why.trim(),
              coach: about === 'coach' ? coach!.id : null,
              points: about === 'coach' ? cost! : 0,
              rev: r.rev,
              back: r.back,
            },
            {
              pack: i.pack ?? i.client.pack,
              share: i.yours / (i.minor || 1),
              ...(about === 'coach' ? { coach: coach!.name } : {}),
            },
          );
          if (ok === true)
            s.settled(
              put(x.refunded, {
                p: i.client.name,
                a: exact(minor!, p.cur),
              }),
            );
          else if (ok === 'changed') again();
          return ok === true;
        }}
      />
      <div className="pay-acts">
        <Leave s={s} />
      </div>
    </>
  );
}
const Then = ({ text }: { text: string }) => (
  <li>
    <Minus size={14} strokeWidth={2.6} aria-hidden />
    {text}
  </li>
);

function Upgrade({ s, i, sub, p, again }: Part) {
  const { act, locale, n, x } = useFin(),
    exact = useExact(),
    id = useId(),
    u = p.upgrade,
    [pick, setPick] = useState<string | null>(
      u.offers.length === 1 ? u.offers[0]!.id : null,
    ),
    o = u.offers.find((q) => q.id === pick) ?? null,
    /* What counts is the same for every package: its price less what it adds. One that adds nothing does not say how much. */
    counts = u.offers.find((q) => q.add > 0);
  if (u.why || !u.offers.length)
    return (
      <>
        <p className="pay-tell">
          {put(x.upgradeNo[u.why ?? 'none'], {
            a: exact(u.owes, p.cur),
          })}
        </p>
        <div className="pay-acts">
          <Leave s={s} text={x.back} />
        </div>
      </>
    );
  return (
    <>
      <p className="pay-tell">
        {put(x.upgradeNow, { p: `\u2068${p.pack}\u2069`, d: n(p.days, 'day') })}
      </p>
      {u.back && counts ? (
        <p className="pay-tell">
          {put(x.upgradeLess, {
            a: exact(u.back, p.cur),
            b: exact(counts.price - counts.add, p.cur),
          })}
        </p>
      ) : null}
      <fieldset
        className="pay-offers"
        data-one={u.offers.length === 1 || undefined}
      >
        <legend className="sr-only">{x.upgradeTitle}</legend>
        {u.offers.map((q) => (
          <label key={q.id} data-on={q.id === pick || undefined}>
            <input
              type="radio"
              className="sr-only"
              name={id}
              checked={q.id === pick}
              onChange={() => setPick(q.id)}
            />
            <i aria-hidden>
              <Check size={11} strokeWidth={4} />
            </i>
            <span>
              <bdi>{q.name}</bdi>
              <small>{n(q.days, 'day')}</small>
            </span>
            <b>{q.add ? exact(q.add, p.cur, '+') : x.upgradeFree}</b>
          </label>
        ))}
      </fieldset>
      {o ? (
        <p className="pay-tell" aria-live="polite">
          {o.add
            ? put(x.upgradeSay, { b: exact(o.share, p.cur) })
            : x.upgradeSayFree}
          {o.until
            ? ` ${put(x.upgradeUntil, { d: dayText(o.until, locale) })}`
            : ''}
        </p>
      ) : null}
      <p className="pay-tell">{x.upgradeRule}</p>
      <Held
        ready={!!o}
        text={
          !o
            ? x.upgradePick
            : o.add
              ? put(x.upgradeHold, { a: exact(o.add, p.cur) })
              : x.upgradeHoldFree
        }
        onDone={async () => {
          const ok = await act.upgrade(
            {
              ws: i.ws,
              client: i.client.id,
              sub,
              offer: o!.id,
              add: o!.add,
              cur: p.cur,
              rev: u.rev,
            },
            { pack: o!.name, share: o!.share },
          );
          if (ok === true)
            s.settled(put(x.upgraded, { p: i.client.name, k: o!.name }));
          else if (ok === 'changed') again();
          return ok === true;
        }}
      />
      <div className="pay-acts">
        <Leave s={s} />
      </div>
    </>
  );
}
