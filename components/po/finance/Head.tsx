'use client';

/** The page's head: where you are, which month, and the one thing to do next. */
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isHere, pointsMonthOf, priceIn, read, shiftMonth } from './model';
import { layerOpen, pageKeyAllowed, typing } from '../deck/pageKeys';
import { useClosing } from './parts';
import { useFin } from './store';
import { useExport, useUnit } from './ui';
import { OUT, travel } from './motion';
import { useAmount } from './bits';
import { put, waitsFor } from './words';

const ICON = {
  money: (
    <svg viewBox="0 0 32 32" aria-hidden>
      <path d="M4 27v-5.500a2 2 0 0 1 2-2h5.500v-6a2 2 0 0 1 2-2H19v-6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2V27a1.500 1.500 0 0 1-1.500 1.500h-21A1.500 1.500 0 0 1 4 27z" />
    </svg>
  ),
  payments: (
    <svg viewBox="0 0 32 32" aria-hidden>
      <rect x="4" y="5.500" width="24" height="8.500" rx="2.600" />
      <rect x="4" y="17" width="24" height="4" rx="2" opacity="0.66" />
      <rect x="4" y="24" width="15" height="4" rx="2" opacity="0.66" />
    </svg>
  ),
  salaries: (
    <svg viewBox="0 0 32 32" aria-hidden>
      <rect x="3" y="21" width="26" height="6.500" rx="2" />
      <rect x="7" y="13.500" width="18" height="6" rx="2" opacity="0.78" />
      <circle cx="16" cy="7.500" r="4.200" opacity="0.92" />
    </svg>
  ),
};

type Todo = { id: string; text: string; go: () => void };
/** What waits for the owner, the most urgent first. Each one is a way to it, and it leaves when it is done. */
export function useTodo(): Todo[] {
  const f = useFin(),
    {
      TODAY,
      THIS_MONTH,
      FIRST_MONTH,
      book,
      now,
      month,
      locale,
      n,
      go,
      first,
      wsOf,
      mName,
      param,
      setParam,
      place,
      x,
    } = f,
    unit = useUnit(),
    c = useClosing();
  return useMemo(() => {
    if (month !== THIS_MONTH) return [];
    const late =
        now.lateSummary?.count ??
        now.dues.filter((d) => d.on && d.on < TODAY).length,
      oldestLate =
        now.lateSummary?.oldestId ??
        now.dues
          .filter((d) => d.on && d.on < TODAY)
          .sort((p, q) => p.on!.localeCompare(q.on!))[0]
          ?.id.replace(/^d-/, '') ??
        '',
      rows = now.salaries.rows,
      ready = rows.filter(
        (r) =>
          r.net !== null &&
          !r.pay.paid &&
          !r.part?.open.length &&
          !r.pay.clash &&
          !r.pay.running,
      ),
      none = rows.filter((r) => r.net === null),
      out: Todo[] = [];
    const to =
      (p: 'money' | 'payments' | 'salaries', more: Record<string, string>) =>
      () => {
        if (place === p) {
          for (const k of [
            'person',
            'show',
            'close',
            'set',
            'open',
            'at',
            'from',
          ])
            if (param(k)) setParam(k, null);
          for (const [k, v] of Object.entries(more)) setParam(k, v);
        } else go(p, more);
      };
    if (late)
      out.push({
        id: 'late',
        text: put(x.sLate, { n: n(late, 'payment') }),
        go: to('payments', {
          at: 'late',
          ...(oldestLate ? { open: oldestLate } : {}),
        }),
      });
    for (const g of c.groups)
      for (const w of g.ws)
        out.push({
          id: `close${w}${g.month}`,
          text: `${put(x.sClose, { m: mName(g.month), w: wsOf(w).name })}${c.groups.length > 1 ? ` · ${x.who[g.who]}` : ''}`,
          go: to('salaries', { close: w }),
        });
    if (none.length)
      out.push({
        id: 'none',
        text:
          none.length === 1
            ? put(x.sSalary, { p: first(none[0]!.staff.name) })
            : put(x.sSalaries, { n: n(none.length, 'salary') }),
        go: to(
          'salaries',
          none.length === 1 ? { person: none[0]!.staff.id } : {},
        ),
      });
    if (ready.length)
      out.push({
        id: 'pay',
        text: put(x.sPay, { n: n(ready.length, 'person') }),
        go: to('salaries', {}),
      });
    /* Last month's salaries are often paid in the first days of this one. */
    const last = shiftMonth(THIS_MONTH, -1);
    /* Every month before this one that somebody was not paid for, the oldest first. */
    for (let m = shiftMonth(THIS_MONTH, -11); m <= last; m = shiftMonth(m, 1)) {
      if (m < FIRST_MONTH) continue;
      const owed = isHere(book, m)
        ? read(book, m).salaries.rows.filter(
            (r) => r.net !== null && !r.pay.paid,
          ).length
        : (book.pastPay ?? []).filter(
            (q) => q.month === m && q.minor !== null && !q.paid,
          ).length;
      if (owed)
        out.push({
          id: `pay-last${m}`,
          text: put(x.sPayLast, { n: n(owed, 'salary'), m: mName(m) }),
          go: to('salaries', { month: m }),
        });
    }
    /* Only where the bank had its time and gave none. The last days of a month can be typed in the next one. */
    for (const m of last < FIRST_MONTH ? [month] : [month, last]) {
      const cur = [
        ...new Set(
          (m === month ? now : read(book, m)).waiting
            .filter((w) => !w.bankMay)
            .map((w) => w.cur),
        ),
      ];
      if (cur.length)
        out.push({
          id: m === month ? 'rate' : 'last-rate',
          text: `${put(x.sRate, {
            c: cur.map((k) => unit(k)).join(locale === 'ar' ? ' و' : ', '),
          })}${m === month ? '' : ` (${mName(m)})`}`,
          go: to('money', {
            ...(m === month ? {} : { month: m }),
            show: 'rate',
          }),
        });
    }
    /* The page you are on speaks first. */
    const near = (t: Todo) =>
      (
        place === 'payments'
          ? t.id === 'late'
          : place === 'money'
            ? t.id === 'rate'
            : t.id !== 'late' && t.id !== 'rate'
      )
        ? 0
        : 1;
    return out.sort((a, b) => near(a) - near(b));
  }, [
    book,
    c,
    first,
    go,
    locale,
    mName,
    month,
    n,
    now,
    param,
    place,
    setParam,
    unit,
    wsOf,
    x,
    TODAY,
    THIS_MONTH,
    FIRST_MONTH,
  ]);
}

/**
 * What waits for the owner anywhere in finance, in one quiet place. The page they are on already shows its own, so it is not
 * repeated here.
 */
const OWN = {
  money: ['rate'],
  payments: ['late'],
  salaries: ['close', 'none', 'pay'],
};
function Waits() {
  const { locale, place } = useFin(),
    all = useTodo(),
    list = all.filter(
      (t) =>
        t.id.startsWith('pay-last') ||
        t.id === 'last-rate' ||
        !OWN[place ?? 'money'].some((k) => t.id.startsWith(k)),
    ),
    [open, setOpen] = useState(false),
    box = useRef<HTMLDivElement>(null),
    id = useId();
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  if (!list.length) return null;
  const walk = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    }
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by || !open) return;
    e.preventDefault();
    e.stopPropagation();
    const to = [...box.current!.querySelectorAll<HTMLElement>('ul button')],
      at = to.indexOf(document.activeElement as HTMLElement);
    to[(at + by + to.length) % to.length]?.focus();
  };
  return (
    <div ref={box} className="sx-waits" onKeyDown={walk}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {waitsFor(locale, list.length)}
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.ul
            id={id}
            initial={{ opacity: 0, scale: 0.97, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.18, ease: OUT }}
          >
            {list.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    t.go();
                  }}
                >
                  <span>{t.text}</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function Head({ search }: { search?: ReactNode }) {
  const f = useFin(),
    {
      THIS_MONTH,
      FIRST_MONTH,
      place,
      month,
      stepMonth,
      mName,
      param,
      setParam,
      status,
      book,
      busy,
      x,
    } = f,
    a = useAmount(),
    save = useExport(),
    year = param('view') === 'year' && place === 'money',
    live =
      status === 'ready' &&
      (Object.keys(book.clients).length > 0 ||
        (place === 'salaries' && book.staff.length > 0));
  const cur = book.staff.some((s) => s.cur === 'EGP' && s.ws.length)
      ? 'EGP'
      : 'USD',
    first = book.staff.find((s) => s.cur === cur && s.ws.length),
    worthMonth = pointsMonthOf(THIS_MONTH, first),
    worth = priceIn(book.prices, first?.id ?? '', worthMonth),
    /* Named once coaches and sales no longer share a points month. */
    namesMonth = book.staff.some(
      (s) => s.pay[THIS_MONTH]?.pointsMonth === THIS_MONTH,
    );
  const last = month === THIS_MONTH,
    id = place ?? 'money';
  return (
    <header
      className="sx-head"
      data-inner={(place === 'salaries' && !!param('person')) || undefined}
    >
      <span className="sx-icon" key={id}>
        {ICON[id]}
      </span>
      <div>
        <h1 aria-busy={busy || undefined}>{x[id]}</h1>
        <p className="sx-when">
          {live ? (
            <>
              <span
                className="sx-month"
                dir="ltr"
                data-year={year || undefined}
              >
                <button
                  type="button"
                  aria-label={x.prev}
                  data-tip={x.prev}
                  disabled={month <= FIRST_MONTH || year}
                  onClick={() => stepMonth(-1)}
                >
                  <ChevronLeft size={16} aria-hidden />
                </button>
                <b dir="auto" aria-live="polite">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={month}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.08 } }}
                      transition={travel}
                    >
                      {mName()}
                    </motion.span>
                  </AnimatePresence>
                </b>
                <button
                  type="button"
                  aria-label={x.next}
                  data-tip={x.next}
                  disabled={last || year}
                  onClick={() => stepMonth(1)}
                >
                  <ChevronRight size={16} aria-hidden />
                </button>
              </span>
              {place === 'money' ? (
                <button
                  type="button"
                  className="sx-year-door"
                  aria-pressed={year}
                  onClick={() => {
                    for (const k of ['show', 'person'])
                      if (param(k)) setParam(k, null);
                    setParam('view', year ? null : 'year');
                  }}
                >
                  {put(x.year, { y: yearName(THIS_MONTH) })}
                </button>
              ) : null}
              {place === 'salaries' && last ? (
                <button
                  type="button"
                  className="sx-year-door"
                  aria-pressed={param('set') === 'value'}
                  onClick={() => {
                    setParam('person', null);
                    setParam('close', null);
                    setParam('set', param('set') === 'value' ? null : 'value');
                  }}
                >
                  {worth ? (
                    <>
                      <span className="sx-long">
                        {put(x.worth, { a: a(worth.minor, worth.cur) })}
                        {namesMonth
                          ? ` · ${put(x.worthFromM, { m: mName(worthMonth) })}`
                          : null}
                      </span>
                      <span className="sx-brief">
                        {put(x.worthShort, { a: a(worth.minor, worth.cur) })}
                      </span>
                    </>
                  ) : (
                    x.worthNone
                  )}
                </button>
              ) : null}
            </>
          ) : (
            <span>{shiftMonth(THIS_MONTH, 0).slice(0, 4)}</span>
          )}
        </p>
      </div>
      <div className="sx-head-end">
        {live && !year && last ? <Waits key={id} /> : null}
        {search}
        {live ? (
          <button
            type="button"
            className="sx-tool"
            aria-label={x.export}
            data-tip={x.export}
            onClick={save}
          >
            <Download size={18} aria-hidden />
          </button>
        ) : null}
      </div>
    </header>
  );
}
/** The year view covers twelve months. Unless they are one calendar year, it is named by both. */
export const yearName = (now: string) =>
  now.endsWith('-12')
    ? now.slice(0, 4)
    : `${shiftMonth(now, -11).slice(0, 4)}–${now.slice(2, 4)}`;
export function useKeys(on: boolean, map: Record<string, () => void>) {
  const live = useRef(map);
  useEffect(() => {
    live.current = map;
  });
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.shiftKey) return;
      if (e.key === 'Escape' || e.key.startsWith('Arrow')) {
        if (
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.defaultPrevented ||
          e.repeat ||
          e.isComposing ||
          e.keyCode === 229 ||
          typing(e.target) ||
          layerOpen() ||
          document.querySelector('[data-hinting]') ||
          (e.target instanceof Element &&
            e.target.closest('[role="radiogroup"], [role="tablist"]'))
        )
          return;
      } else if (!pageKeyAllowed(e)) return;
      const code =
        e.code === 'Slash'
          ? '/'
          : /^Key[A-Z]$/.test(e.code)
            ? e.code.slice(3).toLowerCase()
            : e.key;
      const go = live.current[code];
      if (go) {
        e.preventDefault();
        go();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [on]);
}
