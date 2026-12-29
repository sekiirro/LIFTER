'use client';

/** The payments behind a piece. Each opens in its place and shows the same cut the month has. */
import { ChevronLeft, CircleAlert, Undo2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { recordsKey, useRead } from '../book';
import type { Money, Pay } from '../model';
import { sum, whole, type Words } from '../words';
import { useDesk } from './desk-context';

const SHOWN = 6;
export function Payments({
  w,
  money,
  cut,
  at,
  open,
  setOpen,
}: {
  w: Words;
  money: Money;
  /** `whole`: the latest of the month, whatever they were for. */
  cut: 'whole' | 'packs' | 'days';
  at: string;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const { t, date, to } = w;
  const { month } = money;
  const day = cut === 'days' ? Number(at) : null;
  const keep = day ? { day } : cut === 'packs' ? { pack: at } : {};
  const [got, again] = useRead(recordsKey(month.month, keep), (p) =>
    p.records(month.month, keep, open),
  );
  const self = useRef<HTMLDivElement>(null);
  /* Another day in the same cut is only another answer: it doesn't make an entrance. */
  const [first] = useState(at);
  const iso = (d: number) => `${month.month}-${String(d).padStart(2, '0')}`;
  const shown = useMemo(() => {
    const rows = got?.rows.slice(0, SHOWN) ?? [];
    /* Somebody came back to a payment that isn't among the first ones: it is still there. */
    const asked = open ? got?.rows.find((p) => p.id === open) : undefined;
    return asked && !rows.includes(asked)
      ? [asked, ...rows.slice(0, -1)]
      : rows;
  }, [got, open]);
  const all = `/payments?show=in&month=${month.month}${day ? `&day=${day}` : cut === 'packs' ? `&pack=${at}` : ''}`;
  return (
    <div className="pa" ref={self} tabIndex={-1}>
      {got === null ? (
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{t.noList}</b>
            <span>{t.noListSay}</span>
          </p>
          <button
            type="button"
            className="mn-do"
            onClick={() => {
              /* The button goes away; somebody on the keyboard stays with the list. */
              self.current?.focus({ preventScroll: true });
              again();
            }}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <ul
          className="pa-list"
          key={at}
          aria-busy={got === undefined}
          data-same={at !== first || undefined}
        >
          {got === undefined
            ? Array.from({ length: SHOWN }, (_, i) => (
                <li key={i} className="mn-wait" aria-hidden />
              ))
            : null}
          {shown.map((p) => (
            <Row
              key={p.id}
              w={w}
              p={p}
              sub={cut === 'packs' ? date(iso(p.day)) : p.packName}
              month={month.month}
              open={open === p.id}
              toggle={() => setOpen(open === p.id ? null : p.id)}
            />
          ))}
        </ul>
      )}
      {got && got.lines > SHOWN ? (
        <Link className="mn-link pa-all" href={to(all)} prefetch={false}>
          {t.all(whole(got.lines * 100))}
          <ChevronLeft size={16} className="mn-back" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

/** One payment. Opened, it shows the same cut the month has. */
export function Row({
  w,
  p,
  sub,
  month,
  open,
  toggle,
}: {
  w: Words;
  p: Pay;
  sub: string;
  month: string;
  open: boolean;
  toggle: () => void;
}) {
  const { t, date, monthName } = w;
  const { show } = useDesk();
  const still = !!useReducedMotion();
  const on = date(`${month}-${String(p.day).padStart(2, '0')}`);
  if (p.kind)
    return (
      <li data-back>
        <span className="pa-row">
          <span className="pa-who">
            <b>
              <bdi>{p.client}</bdi>
            </b>
            <small>
              <Undo2
                size={13}
                strokeWidth={2.2}
                className="dk-flip"
                aria-hidden
              />
              {p.kind === 'back' ? t.back : t.undone}
            </small>
          </span>
          <span className="pa-sum" dir="ltr">
            <b>−{sum(p.minor, p.cur)}</b>
          </span>
        </span>
      </li>
    );
  return (
    <li
      data-open={open || undefined}
      style={{ '--fee': p.fee / p.minor } as CSSProperties}
    >
      <button
        type="button"
        className="pa-row"
        aria-expanded={open}
        data-stand={p.id}
        onClick={toggle}
      >
        <span className="pa-who">
          <b>
            <bdi>{p.client}</bdi>
          </b>
          <small>
            <bdi>{sub}</bdi>
            {p.received ? <span>{t.received(date(p.received))}</span> : null}
            {p.unrated ? <span>{t.noRateRow}</span> : null}
          </small>
        </span>
        <span className="pa-sum" dir="ltr">
          <b>{sum(p.minor, p.cur)}</b>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            className="pa-slip"
            initial={still ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={still ? undefined : { height: 0, opacity: 0 }}
            transition={GYM_SETTLE}
          >
            <div>
              {/* The bar of the row, grown to the width of the slip. */}
              <div className="pa-cut">
                <p data-k="gym">
                  <i aria-hidden />
                  <span>{t.gymHead}</span>
                  <b dir="ltr">{sum(p.minor - p.fee, p.cur)}</b>
                </p>
                <p data-k="fee">
                  <i aria-hidden />
                  <span>{t.fee}</span>
                  <b dir="ltr">{sum(p.fee, p.cur)}</b>
                </p>
              </div>
              <dl>
                <div>
                  <dt>{t.recorded}</dt>
                  <dd>{on}</dd>
                </div>
                <div>
                  <dt>{t.arrived}</dt>
                  <dd>{p.received ? date(p.received) : t.sameDay}</dd>
                </div>
                {p.part ? (
                  <div>
                    <dt>{t.plan}</dt>
                    <dd className="pa-part">
                      <span aria-hidden>
                        {Array.from({ length: p.part[1] }, (_, i) => (
                          <i
                            key={i}
                            data-is={
                              i + 1 < p.part![0]
                                ? 'paid'
                                : i + 1 === p.part![0]
                                  ? 'this'
                                  : undefined
                            }
                          />
                        ))}
                      </span>
                      {t.partOf(...p.part)}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {p.received ? (
                <p className="pa-say">{t.counts(monthName(month))}</p>
              ) : null}
              <button
                type="button"
                className="mn-chip pa-plan"
                onClick={() => show({ who: p.who })}
              >
                {t.plan}
                <ChevronLeft size={16} className="mn-back" aria-hidden />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}
