'use client';

/** The owner's private questions, one at a time. Nothing here is visible to anyone else until it is answered. */
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EQUIPMENT,
  type Equipment,
  type Exercise,
  type Muscle,
  type Question,
} from '../../../lib/exercise-catalog/types';
import { EQUIPMENT_NAMES } from '../../../lib/exercise-catalog/vocabulary';
import { nameOf, settled } from './model';
import {
  MuscleChooser,
  MusclesSentence,
  Name,
  Picker,
  Pop,
  Say,
  useBody,
} from './parts';
import type { Answer, Seen } from './port';
import { useLibrary } from './store';

type Option = {
  label: React.ReactNode;
  answer: Answer | 'choose';
  quiet?: boolean;
};
/** Quick ones first: a tool is a glance, a repeated record is a comparison, a muscle is a thought. */
const EASE: Record<Question['code'], number> = {
  equipment: 0,
  same_as: 1,
  setup: 2,
  muscle: 3,
  muscle_missing: 4,
};

const pieces = (e: Exercise) => e.en.split(/(?<=[\s-])/);
const bare = (w: string) => w.toLowerCase().replace(/[^a-z0-9°]/g, '');

/** One name, with the words the other one shares set back. */
function Against({ e, other }: { e: Exercise; other: Exercise }) {
  const theirs = new Set(pieces(other).map(bare));
  return (
    <div className="xlb-beside-row">
      <p lang="en" dir="ltr">
        {pieces(e).map((w, i) => (
          <span key={i} data-same={theirs.has(bare(w)) ? '' : undefined}>
            {w}
          </span>
        ))}
      </p>
      <small>
        <Say p={e.defaults} />
      </small>
    </div>
  );
}

export function Settle({ onBack }: { onBack: () => void }) {
  const {
    t,
    locale,
    queue,
    list,
    open,
    index,
    shared,
    everything,
    settle,
    setState,
    restore,
    port,
  } = useLibrary();
  const body = useBody();
  const [later, setLater] = useState<string[]>([]);
  /* The one being answered stays until nothing about it is open. */
  const [on, setOn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [allTools, setAllTools] = useState(false);
  const [merging, setMerging] = useState(false);
  const [done, setDone] = useState<{
    before: Exercise[];
    said: string;
    name: Exercise;
  } | null>(null);
  const [choosing, setChoosing] = useState<{
    primary: Muscle | null;
    secondary: Muscle[];
  } | null>(null);
  const [seen, setSeen] = useState<{ key: string; rows: Seen[] } | null>(null);
  const order = useMemo(
    () =>
      [...queue].sort(
        (a, b) =>
          Number(later.includes(a.key)) - Number(later.includes(b.key)) ||
          later.indexOf(a.key) - later.indexOf(b.key) ||
          Number(b.key === on) - Number(a.key === on) ||
          EASE[a.ask[0]!.code] - EASE[b.ask[0]!.code] ||
          a.en.localeCompare(b.en),
      ),
    [queue, later, on],
  );
  /* Once everything left has been put off, that is said, instead of asking it all again. */
  const e = order[0] && !later.includes(order[0].key) ? order[0] : null;
  const q = e?.ask[0] ?? null;
  const heading = useRef<HTMLHeadingElement>(null);
  const waiting = queue.filter((x) => later.includes(x.key)).length;
  const other = q?.other ? everything.get(q.other) : null;

  /* A new question starts clean. */
  const [asked, setAsked] = useState(e);
  if (asked !== e) {
    setAsked(e);
    setChoosing(null);
    setFailed(false);
    setAllTools(false);
    setMerging(false);
  }
  useEffect(() => {
    if (!e) return;
    let live = true;
    port.seen(e.key).then(
      (r) => live && setSeen({ key: e.key, rows: r.rows }),
      () => {},
    );
    return () => void (live = false);
  }, [e, port]);
  useEffect(() => {
    if (e) body.point(e);
    return () => body.point(null);
  }, [e, body]);

  const options: Option[] = useMemo(() => {
    if (!e || !q) return [];
    if (q.code === 'equipment') {
      /* With this tool it may be an exercise that is already published: then the answer says so, and joins them. */
      const twin = (k: Equipment) =>
        open.find(
          (x) =>
            x.movement === e.movement &&
            x.equipment[0] === k &&
            x.traits.length === e.traits.length &&
            x.traits.every((w) => e.traits.includes(w)),
        );
      const first = q.options ?? [];
      return [
        ...first,
        // With nothing to suggest, all of them are the question.
        ...(allTools || !first.length
          ? EQUIPMENT.filter((k) => !first.includes(k))
          : []),
      ].map((k): Option => {
        const there = twin(k);
        return there
          ? {
              label: (
                <>
                  {EQUIPMENT_NAMES[k][locale]}{' '}
                  <small>{t.sameAsThat(nameOf(there, locale))}</small>
                </>
              ),
              answer: { kind: 'same', into: there.key },
            }
          : {
              label: EQUIPMENT_NAMES[k][locale],
              answer: { kind: 'equipment', equipment: k },
            };
      });
    }
    if (q.code === 'same_as')
      return [
        { label: t.sameOne, answer: { kind: 'same', into: q.other! } },
        { label: t.keepBoth, answer: { kind: 'different' } },
      ];
    if (q.code === 'setup')
      return [
        {
          label: t.cableAngle,
          answer: { kind: 'setup', note: 'Cable at 45°.' },
        },
        {
          label: t.bodyAngle,
          answer: { kind: 'setup', note: 'Body leaning at 45°.' },
        },
      ];
    if (q.code === 'muscle')
      return [
        ...(e.primary
          ? [
              {
                label: (
                  <MusclesSentence
                    primary={e.primary}
                    secondary={e.secondary}
                  />
                ),
                answer: {
                  kind: 'muscle',
                  primary: e.primary,
                  secondary: e.secondary,
                } as Answer,
              },
            ]
          : []),
        {
          label: e.primary ? t.other : t.setMuscles,
          answer: 'choose' as const,
        },
      ];
    return [
      { label: t.waits, answer: { kind: 'wait' }, quiet: true },
      { label: t.other, answer: 'choose' as const, quiet: true },
    ];
  }, [e, q, locale, t, open, allTools]);

  const answer = useCallback(
    async (a: Answer | 'choose') => {
      if (!e || busy) return;
      if (a === 'choose')
        return setChoosing({ primary: e.primary, secondary: e.secondary });
      if (a.kind === 'wait')
        return (
          setLater((l) => [...l.filter((k) => k !== e.key), e.key]),
          setDone({ before: [], said: t.settledAs.wait!, name: e })
        );
      setBusy(true);
      setFailed(false);
      const before = [
        e,
        ...(a.kind === 'same'
          ? [everything.get(a.into)].filter((x): x is Exercise => !!x)
          : []),
      ];
      const ok = await settle(e.key, a);
      setBusy(false);
      if (!ok) return setFailed(true);
      setOn(e.key);
      setDone({
        before,
        said: settled(e, a, list).ask.length
          ? t.settledAs.more!
          : a.kind === 'different'
            ? t.settledAs.keep!
            : a.kind === 'same'
              ? t.settledAs.same_as!
              : t.settledAs[a.kind]!,
        name: e,
      });
    },
    [e, busy, settle, everything, list, t],
  );
  const archive = async () => {
    if (!e || busy) return;
    setBusy(true);
    setFailed(false);
    const before = [shared(e.key) ?? e];
    const ok = await setState(e.key, 'archived');
    setBusy(false);
    if (!ok) return setFailed(true);
    setDone({ before, said: t.archived, name: e });
  };
  const undo = useCallback(async () => {
    if (!done || busy) return;
    setBusy(true);
    setFailed(false);
    const ok = !done.before.length || (await restore(done.before));
    setBusy(false);
    if (!ok) return setFailed(true);
    setLater((l) => l.filter((k) => k !== done.name.key));
    setOn(done.name.key);
    setDone(null);
  }, [done, busy, restore]);
  useEffect(() => {
    const key = (k: KeyboardEvent) => {
      if (
        (k.target as HTMLElement).closest('input, textarea, [role=dialog]') ||
        merging
      )
        return;
      if ((k.ctrlKey || k.metaKey) && k.key.toLowerCase() === 'z' && done) {
        k.preventDefault();
        return void undo();
      }
      if (k.ctrlKey || k.metaKey || k.altKey) return;
      const n = Number(
        k.key.replace(/[٠-٩]/, (d) => String(d.charCodeAt(0) - 0x660)),
      );
      const run =
        !choosing && n >= 1 && n <= options.length
          ? () => void answer(options[n - 1]!.answer)
          : k.key.toLowerCase() === 'l' && e
            ? () => void answer({ kind: 'wait' })
            : k.key === 'Escape'
              ? () => (choosing ? setChoosing(null) : onBack())
              : null;
      if (!run) return;
      k.preventDefault();
      run();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [options, answer, e, done, undo, choosing, merging, onBack]);

  /* After an answer the reader is at the next question, wherever the key was pressed. */
  useEffect(() => {
    if (done) heading.current?.focus({ preventScroll: true });
  }, [done, e]);

  const rows = seen && e && seen.key === e.key ? seen.rows : [];
  const says = [...new Map(rows.map((r) => [`${r[1]}`, r])).values()].slice(
    0,
    4,
  );
  return (
    <section className="xlb-settle" aria-labelledby="xlb-settle-t">
      <div className="xlb-record-top">
        <button
          type="button"
          className="xlb-round"
          aria-label={t.settleBack}
          onClick={onBack}
          data-back=""
        >
          <ArrowLeft aria-hidden size={18} className="xlb-flip" />
        </button>
        <div>
          <h1 id="xlb-settle-t" className="xlb-title">
            {t.settleTitle}
          </h1>
          <p className="xlb-soft">
            {queue.length ? t.settleFacts(queue.length) : t.settleDone}
            {waiting > 0 &&
              `${locale === 'ar' ? '، ' : ', '}${t.putOff(waiting)}`}
          </p>
        </div>
      </div>
      {e && q ? (
        <div className="xlb-question" key={`${e.key}:${e.ask.length}`}>
          <h2 ref={heading} tabIndex={-1} className="xlb-record-name">
            <Name e={e} />
          </h2>
          <p className="xlb-ask">{locale === 'ar' ? q.ar : q.en}</p>
          {other && (
            <div className="xlb-beside">
              <Against e={e} other={other} />
              <Against e={other} other={e} />
            </div>
          )}
          {q.code === 'muscle_missing' && (
            <p className="xlb-soft">{t.waitsWhy}</p>
          )}
          {choosing ? (
            <div className="xlb-settle-choose">
              <MuscleChooser
                primary={choosing.primary}
                secondary={choosing.secondary}
                onChange={(primary, secondary) =>
                  setChoosing({ primary, secondary })
                }
              />
              <div className="xlb-actions">
                <button
                  type="button"
                  className="xlb-go"
                  disabled={!choosing.primary || busy}
                  onClick={() =>
                    void answer({
                      kind: 'muscle',
                      primary: choosing.primary!,
                      secondary: choosing.secondary,
                    })
                  }
                >
                  {t.doneMuscles}
                </button>
                <button
                  type="button"
                  className="xlb-quiet"
                  onClick={() => setChoosing(null)}
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          ) : (
            <ol className="xlb-options">
              {options.map((o, i) => (
                <li key={i}>
                  <button
                    type="button"
                    disabled={busy}
                    data-quiet={o.quiet || undefined}
                    onClick={() => void answer(o.answer)}
                    onPointerEnter={() =>
                      o.answer !== 'choose' &&
                      o.answer.kind === 'muscle' &&
                      body.point(e)
                    }
                  >
                    <kbd aria-hidden="true">{i + 1}</kbd>
                    <span>{o.label}</span>
                  </button>
                </li>
              ))}
              {q.code !== 'muscle_missing' && (
                <li>
                  <button
                    type="button"
                    data-quiet=""
                    disabled={busy}
                    onClick={() => void answer({ kind: 'wait' })}
                  >
                    <kbd aria-hidden="true">L</kbd>
                    <span>{t.later}</span>
                  </button>
                </li>
              )}
            </ol>
          )}
          {!choosing && (
            <div className="xlb-otherwise">
              {q.code === 'equipment' && !allTools && !!q.options?.length && (
                <button
                  type="button"
                  className="xlb-quiet"
                  onClick={() => setAllTools(true)}
                >
                  {t.otherTool}
                </button>
              )}
              {q.code !== 'same_as' && (
                <Pop
                  wide
                  label={t.isOne}
                  open={merging}
                  onOpenChange={setMerging}
                  trigger={
                    <button type="button" className="xlb-quiet">
                      {t.isOne}
                    </button>
                  }
                >
                  <Picker
                    label={t.isOne}
                    start={index
                      .alternatives(e, { limit: 6 })
                      .map((a) => ({ exercise: a.exercise }))}
                    exclude={[e.key]}
                    onPick={(into) => (
                      setMerging(false),
                      void answer({ kind: 'same', into: into.key })
                    )}
                  />
                </Pop>
              )}
              <button
                type="button"
                className="xlb-quiet"
                disabled={busy}
                onClick={() => void archive()}
              >
                {t.archive}
              </button>
            </div>
          )}
          {failed && (
            <p className="xlb-problem" role="alert">
              {t.failed}
            </p>
          )}
          {says.length > 0 && (
            <div className="xlb-says">
              <h3>{t.sourceSays}</h3>
              <ul>
                {says.map((r, i) => (
                  <li key={i}>
                    <bdi dir="ltr">
                      <bdi>{r[1].replace(/([a-z])([A-Z0-9])/g, '$1 $2')}</bdi>{' '}
                      <small>
                        {r[2] !== null && `${r[2]} ×`}{' '}
                        {Array.isArray(r[3])
                          ? r[3].join('–')
                          : r[3]
                            ? `${r[3].min}–${r[3].max}`
                            : ''}
                        {r[6]?.length ? ` ${r[6].join('. ')}` : ''}
                      </small>
                    </bdi>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="xlb-question">
          <p className="xlb-record-name">
            {queue.length ? t.settleRest(queue.length) : t.settleDone}
          </p>
          {queue.length > 0 && (
            <ul className="xlb-instead xlb-put-off">
              {order.map((x) => (
                <li key={x.key}>
                  <button
                    type="button"
                    className="xlb-link-ink"
                    onPointerEnter={() => body.point(x)}
                    onPointerLeave={() => body.point(null)}
                    onClick={() =>
                      setLater((l) => l.filter((k) => k !== x.key))
                    }
                  >
                    <Name e={x} />
                  </button>
                  <small>{locale === 'ar' ? x.ask[0]!.ar : x.ask[0]!.en}</small>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="xlb-link" onClick={onBack}>
            {t.settleBack}
          </button>
        </div>
      )}
      <p className="xlb-settled" role="status" data-on={done ? '' : undefined}>
        {done && (
          <>
            <span>
              <Name e={done.name} />: {done.said}
            </span>{' '}
            <button
              type="button"
              className="xlb-link"
              disabled={busy}
              onClick={() => void undo()}
            >
              {t.undo}
            </button>
          </>
        )}
      </p>
    </section>
  );
}
