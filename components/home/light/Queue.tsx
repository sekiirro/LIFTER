'use client';

/**
 * What needs the owner, in groups that are told apart by their sign. Every row opens in its own place, and the receipt stands
 * where the row stood, so the eye never has to look for what just happened or for who is next.
 */
import {
  Check,
  ChevronRight,
  Clock,
  HandCoins,
  MessageCircleReply,
  UserRoundPlus,
  X,
} from 'lucide-react';
import {
  animate,
  AnimatePresence,
  motion,
  useReducedMotion,
} from 'motion/react';
import Link from 'next/link';
import { memo, useEffect, useRef, useState } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { Fill, money } from '../day/bits';
import type { Kept } from '../day/memory';
import { hrefOf, type Item } from '../day/model';
import { Go, Newcomer, Sign, Steps, Sum, useDates } from './bits';
import {
  groupOf,
  useLight,
  type Decide,
  type Group,
  type Slot,
} from './decide';
import { Settle } from './Settle';
import { Several } from './Several';

/** Rows a phone starts with. The number is in home.css too. */
const FEW = 1;
const ICONS = {
  regs: UserRoundPlus,
  pays: HandCoins,
  works: MessageCircleReply,
};

export const Queue = memo(function Queue({ d }: { d: Decide }) {
  const { t, to } = useLight();
  const [many, setMany] = useState(false);
  /** A phone shows the first one until the rest is asked for. */
  const [all, setAll] = useState(false);
  const { items, slot, day } = d;
  const you = day.you!;
  const regs = items.filter((i) => i.kind === 'approval' && i.amountMinor);
  const n = { regs: you.approvals, pays: you.payments, works: you.works };
  const all_ = n.regs + n.pays + n.works;
  const ws = `?workspace=${day.gym.id}`;
  const more = {
    regs: `/registration-approvals${ws}`,
    pays: `/payments${ws}`,
    works: `/trainer-check-ins${ws}`,
  };
  /* Said only when every late one is on this page; otherwise the number would be a guess. */
  const late =
    you.payments <= items.filter((i) => i.kind === 'payment').length
      ? items.slice(FEW).filter((i) => i.kind === 'payment' && i.days > 0)
          .length
      : 0;
  return (
    <div
      className="hm-queue"
      data-part="queue"
      data-tour="wo-home-payments"
      data-all={all || undefined}
      aria-busy={!!d.sending || undefined}
    >
      {d.many ? (
        <p className="hm-got" role="status">
          <i aria-hidden>
            <Check size={16} strokeWidth={3} />
          </i>
          <b>{t.gotMany(d.many)}</b>
        </p>
      ) : null}
      {(['regs', 'pays', 'works'] as const).map((g) => {
        const rows = items.filter((i) => groupOf(i) === g);
        if (!rows.length && slot?.group !== g) return null;
        const list: (Item | Slot)[] = [...rows];
        if (slot?.group === g) list.splice(slot.at, 0, slot);
        const name = t[g];
        return (
          <section
            key={g}
            className="hm-group"
            data-g={g}
            data-lead={
              rows.some((i) => i.id === d.lead) ||
              slot?.group === g ||
              undefined
            }
            aria-label={name}
          >
            <header>
              <Sign icon={ICONS[g]} n={n[g]}>
                {name}
              </Sign>
              {g === 'regs' && regs.length > 1 ? (
                <button
                  type="button"
                  className="hm-link"
                  onClick={() => setMany(true)}
                >
                  {t.many}
                </button>
              ) : null}
            </header>
            <ul>
              <AnimatePresence initial={false}>
                {list.map((x) => (
                  <Row
                    key={'item' in x ? x.item.id : x.id}
                    x={x}
                    ws={day.gym.id}
                    show={d.show}
                    kept={d.kept}
                    lead={!('item' in x) && x.id === d.lead}
                    /* Only the one that is open needs to know everything; the others are not drawn again. */
                    d={!('item' in x) && d.open === x.id ? d : undefined}
                  />
                ))}
              </AnimatePresence>
            </ul>
            {n[g] > rows.length ? (
              <Go href={to(more[g])}>{t.restIn(n[g])}</Go>
            ) : null}
          </section>
        );
      })}
      {!all && all_ > FEW ? (
        <button type="button" className="hm-all" onClick={() => setAll(true)}>
          {t.moreLate(all_ - FEW, late)}
        </button>
      ) : null}
      <Several items={regs} open={many} onClose={() => setMany(false)} d={d} />
    </div>
  );
});

const Row = memo(function Row({
  x,
  ws,
  show,
  kept,
  lead,
  d,
}: {
  x: Item | Slot;
  ws: string;
  show: Decide['show'];
  kept: Kept;
  /** The one that is next has the one filled button. */
  lead: boolean;
  /** Given while it is open. */
  d?: Decide;
}) {
  const { t, to } = useLight();
  const still = !!useReducedMotion();
  const [moving, setMoving] = useState(false);
  const got = 'item' in x ? x : null;
  const i = got ? got.item : (x as Item);
  const open = !!d;
  /* What was opened is wholly in view while it opens: as far as needed, and never past its own top. */
  const box = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = open ? box.current : null;
    const set = el?.querySelector<HTMLElement>('.hm-set');
    if (!el || !set) return;
    const head = el.firstElementChild!.getBoundingClientRect();
    const frame = getComputedStyle(el);
    const low =
      head.bottom + set.offsetHeight + parseFloat(frame.scrollMarginBottom);
    const by = Math.min(
      low - window.innerHeight,
      head.top - parseFloat(frame.scrollMarginTop),
    );
    if (by <= 0) return;
    const from = window.scrollY;
    if (still) {
      window.scrollTo(0, from + by);
      return;
    }
    /* The browser gives up its own smooth scroll while a row grows. A hand on the page ends this one. */
    const run = animate(0, by, {
      ...GYM_SETTLE,
      visualDuration: 0.28,
      onUpdate: (v) => window.scrollTo(0, from + v),
    });
    const stop = () => run.stop();
    const ends = ['wheel', 'touchstart'] as const;
    ends.forEach((e) => addEventListener(e, stop, { passive: true }));
    return () => {
      stop();
      ends.forEach((e) => removeEventListener(e, stop));
    };
  }, [open, still]);
  const g: Group = groupOf(i);
  /* Without an amount there is nothing to confirm: the record says why. */
  const acts = g !== 'works' && !!i.amountMinor && !got;
  const sign =
    g === 'pays' ? (
      <Steps at={i.part?.[0] ?? 1} of={i.part?.[1] ?? 1} />
    ) : (
      <Newcomer name={i.name} />
    );
  const head = (
    <>
      {sign}
      <span className="hm-who">
        <b>
          <bdi>{i.name}</bdi>
        </b>
        <small>
          {g === 'pays' ? (
            <>
              <span>{i.part ? t.part(...i.part) : t.onePay}</span>
              {i.days ? (
                <span data-late>
                  <Clock size={13} strokeWidth={2.6} aria-hidden />
                  {t.lateBy(i.days)}
                </span>
              ) : (
                <span>{t.dueToday}</span>
              )}
            </>
          ) : g === 'regs' ? (
            <span>{t.since(i.days)}</span>
          ) : (
            <span>{t.waits(i.kind, i.days)}</span>
          )}
          {/* Only when two people share the name. */}
          {i.username ? <bdi dir="ltr">{i.username}</bdi> : null}
        </small>
      </span>
      <Sum i={i} />
    </>
  );
  return (
    <motion.li
      ref={box}
      className="hm-item"
      data-open={open || undefined}
      data-got={!!got || undefined}
      data-first={lead || undefined}
      data-lead={(lead && acts) || undefined}
      exit={still ? undefined : { height: 0, opacity: 0 }}
      transition={GYM_SETTLE}
    >
      {got ? (
        <Receipt slot={got} />
      ) : acts ? (
        <button
          type="button"
          className="hm-row"
          aria-expanded={open}
          data-stand={i.id}
          onClick={() => show(open ? null : i.id)}
        >
          {head}
          <span className="hm-act">
            {open ? (
              <X size={17} strokeWidth={2.4} aria-label={t.shut} />
            ) : g === 'pays' ? (
              t.record
            ) : (
              t.approve
            )}
          </span>
        </button>
      ) : (
        <Link
          className="hm-row"
          data-stand={i.id}
          href={to(hrefOf(i, ws))}
          prefetch={false}
          onClick={() => {
            kept.last = i.id;
          }}
        >
          {head}
          <span className="hm-act" data-go>
            <ChevronRight size={18} className="dk-flip" aria-hidden />
          </span>
        </Link>
      )}
      <AnimatePresence initial={false}>
        {d ? (
          <motion.div
            className="hm-in"
            data-deciding
            data-moving={moving || undefined}
            initial={still ? false : { height: 0, opacity: 0 }}
            /* The work is there as the space opens, under a name and an amount that stay. Leaving, it goes first. */
            animate={{
              height: 'auto',
              opacity: 1,
              transition: {
                height: { ...GYM_SETTLE, visualDuration: 0.28 },
                opacity: { duration: 0.16 },
              },
            }}
            exit={
              still
                ? undefined
                : {
                    height: 0,
                    opacity: 0,
                    transition: {
                      height: { ...GYM_SETTLE, visualDuration: 0.28 },
                      opacity: { duration: 0.12 },
                    },
                  }
            }
            onAnimationStart={() => setMoving(true)}
            onAnimationComplete={() => setMoving(false)}
          >
            <Settle i={i} d={d} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
});

function Receipt({ slot }: { slot: Slot }) {
  const { t } = useLight();
  const say = useDates();
  const pay = slot.item.kind === 'payment';
  return (
    <div className="hm-got" role="status">
      <i aria-hidden>
        <Check size={18} strokeWidth={3} />
      </i>
      <span>
        <b>
          <Fill
            text={pay ? t.gotPay : t.gotReg}
            with={{ name: <bdi>{slot.item.name}</bdi> }}
          />
        </b>
        <small>
          {slot.answer === 'already'
            ? pay
              ? t.wasPay
              : t.wasReg
            : t.arrived(
                money(slot.item.amountMinor!, slot.item.currency),
                say.date(slot.on),
              )}
        </small>
      </span>
    </div>
  );
}
