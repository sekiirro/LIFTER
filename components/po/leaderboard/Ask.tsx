'use client';

/** The last question before a decision. It says what everybody will see, and that there is no way back. */
import { useEffect, useId, useRef, useState } from 'react';
import { own, put, type Copy, type Words } from './copy';
import { curve } from './shape';
import type { Answer } from './Board';
import { lastDay, publicOf, type Entry, type Result } from './model';

export type Verdict = 'approve' | 'reject';

export function Ask({
  what,
  result: nowResult,
  old: nowOld,
  visible: nowVisible,
  ws,
  today,
  on,
  busy,
  failed,
  still,
  changed,
  onDo,
  onClose,
  c,
  w,
}: {
  what: Verdict | null;
  result: Result;
  /** The order it is held against. */
  old?: Result;
  visible?: Result;
  ws: string;
  today: string;
  busy: boolean;
  /** Whether the leaderboard is switched on here. */
  on: boolean;
  /** `lost`: nobody knows whether it was saved. Then the button asks, it doesn't decide again. */
  failed: Answer | null;
  still?: boolean;
  /** The public names are not the ones that were shown a moment ago. */
  changed: { gone: string[]; came: string[] } | null;
  onDo: () => void;
  onClose: () => void;
  c: Copy;
  w: Words;
}) {
  const box = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (what && !el.open) el.showModal();
    if (!what && el.open) el.close();
  }, [what]);
  /* While it leaves, it still says what it said. */
  const now = {
      what: what ?? 'approve',
      result: nowResult,
      old: nowOld,
      visible: nowVisible,
      busy,
    },
    [last, setLast] = useState(now);
  if (
    what &&
    (what !== last.what ||
      nowResult !== last.result ||
      nowVisible !== last.visible ||
      busy !== last.busy)
  )
    setLast(now);
  const { result, old, visible, busy: working } = what ? now : last,
    yes = (what ?? last.what) === 'approve',
    month = w.month(result.month);
  /* New names have to be read before the button works again: a second press must not approve them by habit. */
  const [checked, setChecked] = useState<object | null>(null),
    lost = failed === 'lost',
    unread = !lost && !!changed && checked !== changed;
  const ids = (r?: Result) => publicOf(r).map((e) => e.id),
    [a, b] = [ids(result), ids(old)],
    reordered =
      a.length === b.length &&
      a.every((x) => b.includes(x)) &&
      a.some((x, i) => x !== b[i]),
    named = result.entries.filter((e) => e.name).length,
    who = named > a.length ? c.askWho : named === 1 ? c.askWhoOne : c.askWhoAll;
  const five = publicOf(result),
    end = lastDay(result.month),
    /* Only the running month can be prepared once more. */
    again =
      end.slice(0, 7) === today.slice(0, 7)
        ? put(c.askAgain, { day: w.day(end), month })
        : null;
  return (
    <dialog
      ref={box}
      className="lb-ask"
      aria-labelledby={`${id}t`}
      aria-describedby={`${id}b`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="lb-ask-in">
        <h2 id={`${id}t`}>{put(yes ? c.askT : c.noT, { month })}</h2>
        <div id={`${id}b`}>
          {yes ? (
            <>
              <p>
                {who.split('{ws}')[0]}
                <bdi>{ws}</bdi>
                {who.split('{ws}')[1]}
              </p>
              {changed ? (
                <div className="lb-changed" role="alert">
                  <p className="lb-strong">{c.changedT}</p>
                  <p>
                    {[
                      changed.gone.length
                        ? put(c.changedOut, {
                            names: changed.gone.map(own).join(c.comma),
                          })
                        : '',
                      changed.came.length
                        ? put(c.changedIn, {
                            names: changed.came.map(own).join(c.comma),
                          })
                        : '',
                    ].join(' ')}
                  </p>
                </div>
              ) : null}
              {reordered ? <p>{c.sameNew}</p> : null}
              <Swap
                fresh={changed?.came ?? []}
                now={five}
                old={publicOf(old)}
                w={w}
                result={result}
                was={old}
              />
              {result.prepared.slice(0, 10) < end ? (
                <p className="lb-soft">
                  {put(c.askUp, { day: w.day(result.prepared) })}
                </p>
              ) : null}
              <p className="lb-strong">
                {visible
                  ? put(
                      visible.month === result.month
                        ? c.askOverSame
                        : c.askOver,
                      {
                        month: w.month(visible.month),
                        day: w.day(visible.decided!),
                      },
                    )
                  : c.askFirst}
              </p>
              {changed ? (
                <label className="lb-tickbox">
                  <input
                    type="checkbox"
                    checked={!unread}
                    onChange={(e) =>
                      setChecked(e.target.checked ? changed : null)
                    }
                  />
                  {c.changedOk}
                </label>
              ) : (
                <p className="lb-strong">{c.askWhats}</p>
              )}
            </>
          ) : (
            <>
              <p>
                {!on
                  ? put(c.noOff, { month })
                  : visible
                    ? put(c.noB, { month: w.month(visible.month) })
                    : c.noB0}
              </p>
              {again && on ? <p className="lb-soft">{again}</p> : null}
            </>
          )}
        </div>
        <p className="lb-wrong" role="alert">
          {failed === 'off'
            ? c.isOff
            : lost
              ? still
                ? c.lostStill
                : c.lost
              : failed === 'unsaved'
                ? c.unsaved
                : failed && failed !== 'changed'
                  ? c.failed
                  : ''}
        </p>
        <footer>
          <button
            type="button"
            className="lb-btn"
            disabled={busy}
            onClick={onClose}
          >
            {c.cancel}
          </button>
          <button
            type="button"
            className={yes || lost ? 'lb-btn lb-go' : 'lb-btn lb-no'}
            aria-disabled={working || (yes && unread)}
            onClick={() => !busy && !(yes && unread) && onDo()}
          >
            {lost
              ? working
                ? c.checking
                : c.check
              : working
                ? yes
                  ? c.working
                  : c.rejecting
                : put(yes ? c.approve : c.noDo, { month })}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/** What the approval does, drawn: the names everyone sees now, and the names they will see. */
function Swap({
  fresh,
  now,
  old,
  result,
  was,
  w,
}: {
  /** Names that came in while the page was open. */
  fresh: string[];
  now: Entry[];
  old: Entry[];
  result: Result;
  was?: Result;
  w: Words;
}) {
  const same = was?.month === result.month;
  const H = 40,
    rows = Math.max(now.length, old.length),
    y = (i: number) => i * H + H / 2;
  return (
    <div className="lb-swap" data-alone={!old.length || undefined}>
      {old.length ? (
        <>
          <section aria-label={w.month(was!.month)}>
            <h3>{same ? w.day(was!.decided!) : w.month(was!.month)}</h3>
            <ol>
              {old.map((e) => (
                <li
                  key={e.id}
                  data-out={!now.some((n) => n.id === e.id) || undefined}
                >
                  <bdi>{e.name}</bdi>
                </li>
              ))}
            </ol>
          </section>
          <svg
            viewBox={`0 0 100 ${rows * H}`}
            preserveAspectRatio="none"
            style={{ blockSize: rows * H }}
            aria-hidden
          >
            <defs>
              <linearGradient id="lb-swap-on" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" />
                <stop offset="1" />
              </linearGradient>
              <linearGradient id="lb-swap-new" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" />
                <stop offset="1" />
              </linearGradient>
              <linearGradient id="lb-swap-off" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" />
                <stop offset="1" />
              </linearGradient>
            </defs>
            {old.map((e, i) =>
              now.some((n) => n.id === e.id) ? null : (
                <path
                  key={e.id}
                  data-out
                  vectorEffect="non-scaling-stroke"
                  /* A hair off level: a flat line has no box for its colour. */
                  d={curve(y(i), y(i) + 9, 4, 52)}
                />
              ),
            )}
            {now.map((e, i) => {
              const from = old.findIndex((o) => o.id === e.id),
                /* Whoever comes in rises from below the five, clear of everybody else's line. */
                d =
                  from < 0
                    ? curve(rows * H + 12, y(i), 26, 96)
                    : curve(y(from), y(i) + 0.05, 4, 96);
              return (
                <g key={e.id} data-new={from < 0 || undefined}>
                  <path data-case d={d} vectorEffect="non-scaling-stroke" />
                  <path d={d} vectorEffect="non-scaling-stroke" />
                </g>
              );
            })}
          </svg>
        </>
      ) : null}
      <section aria-label={w.month(result.month)}>
        {old.length ? (
          <h3>{same ? w.day(result.prepared) : w.month(result.month)}</h3>
        ) : null}
        <ol>
          {now.map((e, i) => (
            <li key={e.id} data-fresh={fresh.includes(e.name!) || undefined}>
              <span className="lb-n">{i + 1}</span>
              <bdi>{e.name}</bdi>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
