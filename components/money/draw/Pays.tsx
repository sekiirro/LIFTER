'use client';

/** The payments behind a piece. Each opens in its place and shows the same cut the month has. */
import { ChevronLeft, CircleAlert, Undo2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { recordsKey, useRead } from '../book';
import type { Money, Pay } from '../model';
import { whole, type Words } from '../words';
import { useDesk } from './Desk';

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
  cut: 'packs' | 'days';
  at: string;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const { t, date, to } = w;
  const { month } = money;
  const day = cut === 'days' ? Number(at) : null;
  const keep = day ? { day } : { pack: at };
  const [list, again] = useRead(recordsKey(month.month, keep), (p) =>
    p.records(month.month, keep),
  );
  const self = useRef<HTMLDivElement>(null);
  /* Another day in the same cut is only another answer: it doesn't make an entrance. */
  const [first] = useState(at);
  const iso = (d: number) => `${month.month}-${String(d).padStart(2, '0')}`;
  const name = useMemo(
    () => new Map(month.packs.map((p) => [p.id, p.name])),
    [month],
  );
  const backs = month.backs.filter((b) =>
    day ? b.day === day : b.pack === at,
  );
  /* The newest first for a package; a day keeps the order things came in. */
  const shown = useMemo(() => {
    const all = list ? (day ? list : list.slice().reverse()) : [];
    const first = all.slice(0, SHOWN - Math.min(2, backs.length));
    /* Somebody came back to a payment that isn't among the first ones: it is still there. */
    const asked = open ? all.find((p) => p.id === open) : undefined;
    return asked && !first.includes(asked)
      ? [asked, ...first.slice(0, -1)]
      : first;
  }, [list, day, backs.length, open]);
  const all = `/payments?show=in&month=${month.month}&${day ? `day=${day}` : `pack=${at}`}`;
  return (
    <div className="pa" ref={self} tabIndex={-1}>
      {list === null ? (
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
          aria-busy={list === undefined}
          data-same={at !== first || undefined}
        >
          {list === undefined
            ? Array.from({ length: SHOWN }, (_, i) => (
                <li key={i} className="mn-wait" aria-hidden />
              ))
            : null}
          {list
            ? backs.slice(0, 2).map((b) => (
                <li key={b.id} data-back>
                  <span className="pa-row">
                    <span className="pa-who">
                      <b>
                        <bdi>{b.client}</bdi>
                      </b>
                      <small>
                        <Undo2
                          size={13}
                          strokeWidth={2.2}
                          className="dk-flip"
                          aria-hidden
                        />
                        {t.back}
                      </small>
                    </span>
                    <span className="pa-sum" dir="ltr">
                      <b>−{whole(b.minor)}</b>
                    </span>
                  </span>
                </li>
              ))
            : null}
          {shown.map((p) => (
            <Row
              key={p.id}
              w={w}
              p={p}
              sub={day ? name.get(p.pack)! : date(iso(p.day))}
              month={month.month}
              open={open === p.id}
              toggle={() => setOpen(open === p.id ? null : p.id)}
            />
          ))}
        </ul>
      )}
      {list && list.length > SHOWN ? (
        <Link className="mn-link pa-all" href={to(all)} prefetch={false}>
          {t.all(whole(list.length * 100))}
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
          </small>
        </span>
        <span className="pa-sum" dir="ltr">
          <b>{whole(p.minor)}</b>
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
                  <b dir="ltr">{whole(p.minor - p.fee)}</b>
                </p>
                <p data-k="fee">
                  <i aria-hidden />
                  <span>{t.fee}</span>
                  <b dir="ltr">{whole(p.fee)}</b>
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
                onClick={() => show({ who: `${month}~${p.id}` })}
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
