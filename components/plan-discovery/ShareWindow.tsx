'use client';

/*
 * Sending a template to other workspaces. The day being sent stays in sight; under it is every workspace and what is true of
 * it. Only the ones that can get a copy can be chosen, and nobody is chosen before the owner does it.
 */
import { Check, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  readTemplateSharing,
  shareTemplate,
  type Shared,
} from '../../app/(app)/nutrition-sharing-actions';
import type { Place, Sharing } from '../../lib/plan-discovery/sharing';
import type { PlanEntry } from '../../lib/plan-discovery/types';
import { discoveryCopy, num, type Locale } from './copy';
import { wayOf } from './kit';
import { Plates } from './Row';
import { shareWords } from './share-words';
import { Mark } from './signs';
import { Window } from './Window';
import './share.css';

/** The page is about all workspaces, opened from one: the owner's shell keeps that one open. */
export const sharedHref = (workspaceId: string) =>
  '/nutrition-templates/shared?' +
  new URLSearchParams({ workspace: workspaceId });

export function ShareWindow({
  workspaceId,
  template,
  entry,
  from,
  locale,
  onSent,
  onClose,
}: {
  workspaceId: string;
  template: string;
  /** Its day, when the page it was pressed on has it. */ entry?: PlanEntry;
  from: DOMRect | null;
  locale: Locale;
  onSent?: () => void;
  onClose: () => void;
}) {
  const w = shareWords(locale),
    c = discoveryCopy(locale),
    id = useId(),
    [found, setFound] = useState<Sharing | 'denied' | 'gone' | 'failed' | null>(
      null,
    ),
    [turn, setTurn] = useState(0),
    [picked, setPicked] = useState<ReadonlySet<string>>(new Set()),
    [state, setState] = useState<'choosing' | 'sending'>('choosing'),
    [why, setWhy] = useState<Exclude<Shared['status'], 'ok'> | null>(null),
    [done, setDone] = useState<{ sent: string[]; left: number } | null>(null),
    said = useRef<HTMLHeadingElement>(null),
    /* The same choice pressed again is the same request, also when its answer got lost. */
    key = useRef<{ of: string; is: string } | null>(null);
  useEffect(() => {
    let here = true;
    readTemplateSharing({ workspaceId, templateId: template })
      .catch(() => 'failed' as const)
      .then((s) => {
        if (here) setFound(s);
      });
    return () => {
      here = false;
    };
  }, [workspaceId, template, turn]);
  useEffect(() => {
    if (done) said.current?.focus();
  }, [done]);
  const again = useCallback(() => {
    setFound(null);
    setTurn((n) => n + 1);
  }, []);
  const known = found && typeof found !== 'string' ? found : null,
    open = known?.places.filter((p) => p.state === 'open') ?? [],
    /* Somebody who got one meanwhile is not chosen any more. */
    chosen = open.filter((p) => picked.has(p.id)),
    everybody = open.length > 0 && chosen.length === open.length,
    version = entry?.versions[0],
    name = known?.name ?? entry?.name ?? '',
    kcal = version?.days[0]?.all.kcal ?? 0;
  const toggle = (p: string) => {
    setWhy(null);
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(p)) next.add(p);
      return next;
    });
  };
  async function send() {
    if (!known || !chosen.length || state === 'sending') return;
    const to = chosen.map((p) => p.id).sort(),
      of = `${known.version}|${to.join()}`;
    if (key.current?.of !== of) key.current = { of, is: crypto.randomUUID() };
    setState('sending');
    setWhy(null);
    const r: Shared = await shareTemplate({
      workspaceId,
      templateId: template,
      version: known.version,
      to,
      operationKey: key.current.is,
    }).catch(() => ({ status: 'failed' }));
    setState('choosing');
    if (r.status === 'ok') {
      setDone(r);
      if (r.sent.length) onSent?.();
      return;
    }
    setWhy(r.status);
    if (r.status === 'stale') again();
  }
  return (
    <Window
      from={from}
      label={w.title}
      close={c.close}
      className="d3-assign d3-share"
      onClose={onClose}
    >
      {(close) => (
        <div data-done={done ? '' : undefined}>
          <header>
            <Mark
              source="templates"
              name={name}
              goal={entry?.goal ?? null}
              size={44}
            />
            <div>
              <h2
                ref={said}
                tabIndex={-1}
                className="d3-own"
                dir={done ? undefined : wayOf(name)}
              >
                {done ? w.sent(done.sent.length) : <bdi>{name}</bdi>}
              </h2>
              <p>
                {done ? (
                  <bdi>{name}</bdi>
                ) : version && !version.unreadable ? (
                  <>
                    <b>
                      <bdi>{num(kcal)}</bdi>
                    </b>{' '}
                    {c.kcal} · {c.meals(version.days[0]!.meals)}
                  </>
                ) : (
                  w.title
                )}
              </p>
            </div>
          </header>
          {version && !version.unreadable ? (
            <Plates version={version} max={Math.max(1, kcal)} locale={locale} />
          ) : null}
          {done ? (
            <>
              {done.sent.length ? (
                <ul className="d3-sent">
                  {known?.places
                    .filter((p) => done.sent.includes(p.id))
                    .map((p) => (
                      <li key={p.id}>
                        <Check size={15} strokeWidth={3} aria-hidden />
                        <bdi>{p.name}</bdi>
                      </li>
                    ))}
                </ul>
              ) : null}
              {done.left ? (
                <p className="d3-said">{w.left(done.left)}</p>
              ) : null}
              <footer>
                <button type="button" className="nt-go" onClick={close}>
                  {w.done}
                </button>
                <Link className="nt-soft" href={sharedHref(workspaceId)}>
                  {w.everything}
                </Link>
              </footer>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <p className="d3-said">{w.what}</p>
              {found === null ? (
                <div
                  role="status"
                  aria-label={w.loading}
                  className="d3-people d3-people-wait"
                >
                  {[62, 48, 70].map((q, i) => (
                    <p
                      key={i}
                      style={
                        { '--i': i, '--w': `${q}%` } as React.CSSProperties
                      }
                    >
                      <u />
                      <u />
                    </p>
                  ))}
                </div>
              ) : !known ? (
                <p className="d3-people-none" role="alert">
                  {found === 'gone'
                    ? w.gone
                    : found === 'denied'
                      ? w.why.denied
                      : w.lost}
                  {found === 'failed' ? (
                    <button type="button" onClick={again}>
                      <RotateCw size={15} aria-hidden />
                      {w.retry}
                    </button>
                  ) : null}
                </p>
              ) : known.places.length < 2 ? (
                <p className="d3-people-none">{w.alone}</p>
              ) : (
                <fieldset className="d3-people d3-places">
                  <legend className="sr-only">{w.list}</legend>
                  {open.length > 1 ? (
                    <label className="d3-all" data-on={everybody || undefined}>
                      <input
                        type="checkbox"
                        checked={everybody}
                        ref={(node) => {
                          if (node)
                            node.indeterminate = !everybody && !!chosen.length;
                        }}
                        onChange={() => {
                          setWhy(null);
                          setPicked(
                            new Set(everybody ? [] : open.map((p) => p.id)),
                          );
                        }}
                      />
                      <span>
                        <b>{w.all(open.length)}</b>
                      </span>
                    </label>
                  ) : null}
                  {[...known.places]
                    .sort(
                      (a, b) =>
                        Number(b.state === 'open') - Number(a.state === 'open'),
                    )
                    .map((p) => (
                      <label
                        key={p.id}
                        data-on={
                          (p.state === 'open' && picked.has(p.id)) || undefined
                        }
                        data-off={p.state !== 'open' || undefined}
                      >
                        <input
                          type="checkbox"
                          checked={p.state === 'open' && picked.has(p.id)}
                          disabled={p.state !== 'open'}
                          aria-describedby={
                            p.state === 'open' ? undefined : `${id}-${p.id}`
                          }
                          onChange={() => toggle(p.id)}
                        />
                        <span>
                          <b className="d3-own" dir={wayOf(p.name)}>
                            <bdi>{p.name}</bdi>
                          </b>
                          {p.state === 'open' ? null : (
                            <small id={`${id}-${p.id}`}>{tellOf(p, w)}</small>
                          )}
                        </span>
                      </label>
                    ))}
                </fieldset>
              )}
              <footer>
                <p role="status">
                  {why ? (
                    <strong>{w.why[why]}</strong>
                  ) : known && known.places.length > 1 && !open.length ? (
                    w.nobody
                  ) : null}
                </p>
                <button
                  type="submit"
                  className="nt-go"
                  disabled={!chosen.length || state === 'sending'}
                  aria-busy={state === 'sending' || undefined}
                >
                  {state === 'sending'
                    ? w.going
                    : chosen.length
                      ? w.go(chosen.length)
                      : w.pick}
                </button>
              </footer>
            </form>
          )}
        </div>
      )}
    </Window>
  );
}
const tellOf = (p: Place, w: ReturnType<typeof shareWords>) =>
  p.state === 'source'
    ? w.source
    : p.state === 'has'
      ? p.archived
        ? w.hasArchived
        : p.changed
          ? w.hasChanged
          : w.has
      : p.state === 'foods'
        ? w.foods(p.foods)
        : w.closed;
