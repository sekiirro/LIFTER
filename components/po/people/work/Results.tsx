'use client';

/**
 * A month's results of one coach, written as three small sums: how many, times what one is worth, makes so many points. The bar
 * under them weighs what adds against what takes away. A field with nothing in it was never written; a zero was.
 */
import { Lock, Minus, Plus, RotateCcw } from 'lucide-react';
import { useId, useRef, useState, type CSSProperties } from 'react';
import {
  last,
  phaseOf,
  resultsOf,
  USUAL,
  type Results as All,
} from '../../../../lib/platform-owner/performance';
import { Roll, Scrub } from '../../../plans/nutrition/nx/numbers';
import { dateText, put } from '../copy';
import { useTeam } from '../store';
import { monthName, pts } from '../words';
import { draftKey, putDraft, useDraft } from './drafts';
import { useBook, useWork, type Written } from './store';
import { own, say } from './words';

const ROWS = [
  { k: 'change', e: 'changeEach', label: 'rChange' },
  { k: 'good', e: 'goodEach', label: 'rGood' },
  { k: 'bad', e: 'badEach', label: 'rBad' },
] as const;
const MOST = 99_999;
/** What the longer side of the bar stands for: five points at least, then in steps, so six and thirteen never look alike. */
const REACH = [5, 10, 20, 50, 100, 200, 500, 1000, 5000, 20_000].map(
  (x) => x * 100,
);
const signed = (c: number) =>
  `${c > 0 ? '+' : c < 0 ? '−' : ''}${(Math.abs(c) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export function Results({ id }: { id: string }) {
  const { locale, now } = useTeam(),
    { write } = useWork(),
    b = useBook(),
    w = say(locale),
    r = resultsOf(b, id),
    t = last(r.transformation),
    f = last(r.feedback),
    usual = b.worth[id] ?? USUAL,
    M = monthName(b.month, locale),
    shut = phaseOf(b) === 'closed',
    key = draftKey(b.ws, b.month, id),
    kept = useDraft(key),
    draft = shut ? null : kept,
    form = useRef<HTMLDivElement>(null),
    why = useId();
  const saved: Written = {
    change: t ? t.good : null,
    changeEach: t?.plus ?? usual.change,
    good: f ? f.good : null,
    goodEach: f?.plus ?? usual.good,
    bad: f ? f.bad : null,
    badEach: f?.minus ?? usual.bad,
  };
  const [odd, setOdd] = useState<{ k: keyof Written; x: string } | null>(null),
    [held, setHeld] = useState<number | null>(null),
    [zero, setZero] = useState(false),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  const v = shut ? saved : (draft ?? saved),
    differs = (k: keyof Written) => v[k] !== saved[k],
    dirty = ROWS.some((x) => differs(x.k) || (v[x.k] !== null && differs(x.e))),
    empty = ROWS.every((x) => v[x.k] === null);
  /* What was typed stays when the page is left for another tab, person or month. */
  const set = (x: Partial<Written>) => {
    const next = { ...v, ...x };
    /* Both kinds of clients are one entry. Once one of them is written the other is a zero, and that is seen before it is saved. */
    for (const [k, o] of [
      ['good', 'bad'],
      ['bad', 'good'],
    ] as const)
      if (k in x) {
        if (next[k] !== null) next[o] ??= 0;
        else if (next[o]) next[k] = 0;
        else next[o] = null;
      }
    putDraft(
      key,
      (Object.keys(next) as (keyof Written)[]).some((k) => next[k] !== saved[k])
        ? next
        : null,
    );
    setZero(false);
    setDone(false);
  };
  const drop = () => {
    putDraft(key, null);
    setOdd(null);
    setZero(false);
  };
  const lines = ROWS.map((x) => ({
      ...x,
      n: v[x.k],
      each: v[x.e],
      c: (v[x.k] ?? 0) * v[x.e],
    })),
    sum = lines.reduce((n, x) => n + x.c, 0),
    up = lines.reduce((n, x) => n + Math.max(0, x.c), 0),
    off = lines.reduce((n, x) => n + Math.max(0, -x.c), 0),
    /* Both sides on one scale, and five points are the least it shows, so one point never fills it. */
    fits = REACH.find((x) => x >= up && x >= off) ?? Math.max(up, off),
    /* Under the hand the scale stands still: a side that did not change never moves. It is set once, when the hand lets go. */
    reach = held ?? fits;
  const can = dirty && !empty && !busy;
  const field = (k: keyof Written) =>
    form.current?.querySelector<HTMLInputElement>(`[data-f="${k}"] input`);
  /** Enter goes down the column, and from its end to Save. */
  const next = (k: keyof Written) => (back: boolean) => {
    const col = k.endsWith('Each') ? 'e' : 'k',
      to = ROWS[ROWS.findIndex((x) => x[col] === k) + (back ? -1 : 1)];
    if (to) field(to[col])?.focus();
    else if (!back)
      form.current?.parentElement
        ?.querySelector<HTMLElement>('[data-big]')
        ?.focus();
  };
  const hear = (k: keyof Written) => (x: string | null) =>
    setOdd((o) => (x === null ? (o?.k === k ? null : o) : { k, x }));
  const save = async () => {
    /* What did not fit is not in the sum, so it is looked at once more before the rest is saved. */
    if (odd) {
      setOdd(null);
      return field(odd.k)?.focus();
    }
    if (!can) return;
    if (!zero && lines.every((x) => !x.n)) return setZero(true);
    setBusy(true);
    const ok = await write(id, { transformation: t, feedback: f }, v);
    setBusy(false);
    setZero(false);
    if (ok) {
      drop();
      setDone(true);
    }
  };
  const at = Math.max(t?.at ?? 0, f?.at ?? 0);
  return (
    <div className="wk-results" data-shut={shut || undefined}>
      <section
        aria-label={put(w.rTitle, { m: M })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void save();
          }
        }}
      >
        <header>
          <h3>{put(w.rTitle, { m: M })}</h3>
          <p
            className="wk-state"
            role="status"
            data-s={shut ? 'shut' : dirty ? 'draft' : at ? 'saved' : 'none'}
          >
            <i aria-hidden>{shut ? <Lock size={12} /> : null}</i>
            {shut
              ? put(at ? w.rClosed : w.rClosedNone, { m: M })
              : dirty
                ? w.draft
                : at
                  ? put(done ? w.rJust : w.rSaved, {
                      d: dateText(new Date(at).toISOString(), locale, now),
                    })
                  : put(w.rNone, { m: M })}
          </p>
        </header>
        <div
          ref={form}
          className="wk-sums"
          role="group"
          aria-label={put(w.rTitle, { m: M })}
        >
          {lines.map((x) => {
            const label = w[x.label],
              was = saved[x.k],
              moved = !shut && (differs(x.k) || (x.n !== null && differs(x.e)));
            return (
              <div
                key={x.k}
                className="wk-sumrow"
                data-row
                tabIndex={-1}
                data-k={x.k}
                data-none={x.n === null || undefined}
                data-minus={x.c < 0 || undefined}
                data-zero={!x.c || undefined}
              >
                <p>
                  <b>{label}</b>
                  {moved ? (
                    <button
                      type="button"
                      onClick={() =>
                        set({ [x.k]: saved[x.k], [x.e]: saved[x.e] })
                      }
                      aria-label={put(w.rBack, { x: label })}
                    >
                      <RotateCcw size={12} aria-hidden />
                      {was === null ? w.rWasNone : put(w.rWas, { n: was })}
                    </button>
                  ) : x.n === null ? (
                    <small>{w.notWritten}</small>
                  ) : null}
                </p>
                <span
                  className="wk-step"
                  data-f={x.k}
                  data-still={shut || undefined}
                >
                  {shut ? null : (
                    <button
                      type="button"
                      aria-label={put(w.fewer, { x: label })}
                      disabled={!x.n}
                      onClick={() =>
                        set({ [x.k]: Math.max(0, (x.n ?? 0) - 1) })
                      }
                    >
                      <Minus size={16} aria-hidden />
                    </button>
                  )}
                  <Scrub
                    className="wk-num"
                    value={x.n}
                    onValue={(n) => set({ [x.k]: n })}
                    label={label}
                    step={1}
                    fine={1}
                    max={MOST}
                    pace={9}
                    grouped
                    onNext={next(x.k)}
                    onPull={(on) => setHeld(on ? fits : null)}
                    onOdd={hear(x.k)}
                    hint={odd?.k === x.k ? why : undefined}
                    allowEmpty
                    readOnly={shut}
                    placeholder="–"
                  />
                  {shut ? null : (
                    <button
                      type="button"
                      aria-label={put(w.plus, { x: label })}
                      disabled={x.n === MOST}
                      onClick={() =>
                        set({ [x.k]: Math.min(MOST, (x.n ?? 0) + 1) })
                      }
                    >
                      <Plus size={16} aria-hidden />
                    </button>
                  )}
                </span>
                <span className="wk-each" data-f={x.e}>
                  <i aria-hidden>×</i>
                  <Scrub
                    className="wk-num"
                    value={x.each / 100}
                    onValue={(n) =>
                      n !== null && set({ [x.e]: Math.round(n * 100) })
                    }
                    label={`${w.rEach}: ${label}`}
                    step={0.5}
                    fine={0.05}
                    min={-MOST}
                    max={MOST}
                    digits={2}
                    pace={9}
                    signed
                    onNext={next(x.e)}
                    onPull={(on) => setHeld(on ? fits : null)}
                    onOdd={hear(x.e)}
                    hint={odd?.k === x.e ? why : undefined}
                    leans={x.k === 'bad' ? -1 : 1}
                    readOnly={shut}
                  />
                </span>
                <output aria-label={put(w.rLine, { x: label })}>
                  <i aria-hidden>=</i>
                  {x.n === null ? <em>–</em> : <Roll>{signed(x.c)}</Roll>}
                </output>
                {odd && (odd.k === x.k || odd.k === x.e) ? (
                  <small id={why} className="wk-odd" role="alert">
                    {put(w.rOdd, {
                      x: own(odd.x),
                      why: odd.k === x.k ? w.rBadN : w.rBadW,
                    })}
                  </small>
                ) : null}
              </div>
            );
          })}
        </div>
        <p
          className="wk-total"
          data-minus={sum < 0 || undefined}
          data-zero={!sum || undefined}
          data-none={empty || undefined}
        >
          <span className="wk-total-of">
            {empty ? put(w.rTotalNone, { m: M }) : put(w.rTotal, { m: M })}
          </span>
          {empty ? <b>–</b> : <Roll>{signed(sum)}</Roll>}
        </p>
        <div
          className="wk-scale"
          role="img"
          aria-label={put(w.rScale, { up: signed(up), off: signed(-off) })}
        >
          <span data-side="off">
            <i style={{ '--w': Math.min(1, off / reach) } as CSSProperties} />
            {off > reach ? <em>{signed(-off)}</em> : null}
          </span>
          <span data-side="up">
            {lines.map((x) =>
              x.k === 'bad' && x.c <= 0 ? null : (
                <i
                  key={x.k}
                  data-k={x.k}
                  style={{ '--w': Math.max(0, x.c) / reach } as CSSProperties}
                />
              ),
            )}
            {up > reach ? <em>{signed(up)}</em> : null}
          </span>
        </div>
        <footer>
          {shut ? null : zero ? (
            <div className="wk-zero" role="alert">
              <p>{w.rZero}</p>
              <div className="wk-row">
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-main
                  autoFocus
                  onClick={() => void save()}
                >
                  {w.rZeroGo}
                </button>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  onClick={() => setZero(false)}
                >
                  {w.cancel}
                </button>
              </div>
            </div>
          ) : (
            <div className="wk-row">
              {dirty ? (
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  onClick={drop}
                >
                  {w.rDrop}
                </button>
              ) : null}
              <button
                type="button"
                className="ptr-tm-btn"
                data-main={can || undefined}
                data-big
                aria-disabled={!can || undefined}
                data-busy={busy || undefined}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                onClick={() => void save()}
              >
                {busy
                  ? w.rSaving
                  : at && !dirty
                    ? w.rDone
                    : put(w.rSave, { m: M })}
              </button>
            </div>
          )}
        </footer>
        {shut ? null : <p className="ptr-tm-help wk-pull">{w.rPull}</p>}
      </section>
      <Before r={r} now={now} />
    </div>
  );
}
function Before({ r, now }: { r: All; now: number }) {
  const { locale } = useTeam(),
    w = say(locale);
  const all = [
    ...r.transformation.map((x) => ({
      ...x,
      of: 'transformation' as const,
      on: x === last(r.transformation),
    })),
    ...r.feedback.map((x) => ({
      ...x,
      of: 'feedback' as const,
      on: x === last(r.feedback),
    })),
  ].sort((x, y) => y.at - x.at || y.n - x.n);
  if (!all.length) return null;
  return (
    <aside className="wk-before">
      <h4>{w.rOld}</h4>
      <ol>
        {all.map((x) => (
          <li key={`${x.of}${x.n}`} data-on={x.on || undefined}>
            <span>
              {x.of === 'transformation'
                ? `${w.rChange} ${own(x.good)}`
                : `${w.rGood} ${own(x.good)}${locale === 'ar' ? '، ' : ', '}${w.rBad} ${own(x.bad)}`}
              <em>{pts(x.good * x.plus + x.bad * x.minus, locale)}</em>
            </span>
            <small>
              {dateText(new Date(x.at).toISOString(), locale, now)}
              {x.on ? <b>{w.rCounts}</b> : null}
            </small>
          </li>
        ))}
      </ol>
    </aside>
  );
}
