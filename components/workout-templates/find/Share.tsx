'use client';

/* Sending a program to other workspaces: what they will call it, what stays here, who gets it, and exactly how many copies that makes. Nobody is
   chosen before the owner does it, and nothing is sent before the last button. */
import { Check, CircleAlert, RotateCw, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog } from 'radix-ui';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  readWorkoutSharing,
  shareWorkoutTemplate,
  type WorkoutShared,
} from '../../../app/(app)/workout-sharing-actions';
import type {
  Place,
  Trouble,
  WorkoutSharing,
} from '../../../lib/workout-templates/sharing';
import type { Locale } from './program';
import { shareWords, type ShareWords } from './share-words';
import './assign.css';
import './share.css';

/** The page is about all workspaces, opened from one: the owner's shell keeps that one open. */
export const sharedHref = (workspaceId: string) =>
  `/workout-templates/shared?${new URLSearchParams({ workspace: workspaceId })}`;

type Bad = Exclude<WorkoutShared['status'], 'ok' | 'unsafe' | 'title'>;

export function Share({
  workspaceId,
  template,
  name,
  l,
  close: closeWord,
  onSent,
  onLeave,
  onClose,
}: {
  workspaceId: string;
  template: string;
  name: string;
  l: Locale;
  /** The word of the page for closing a window. */ close: string;
  onSent?: () => void;
  onLeave?: () => void;
  onClose: () => void;
}) {
  const w = shareWords(l),
    id = useId();
  const [found, setFound] = useState<
      WorkoutSharing | 'denied' | 'gone' | 'failed' | null
    >(null),
    [turn, setTurn] = useState(0),
    [title, setTitle] = useState<string | null>(null),
    [first, setFirst] = useState(false),
    [picked, setPicked] = useState<ReadonlySet<string>>(new Set()),
    [busy, setBusy] = useState(false),
    [badTitle, setBadTitle] = useState(false),
    [why, setWhy] = useState<Bad | null>(null),
    [trouble, setTrouble] = useState<Trouble | null>(null),
    [done, setDone] = useState<{ sent: string[]; left: number } | null>(null);
  const said = useRef<HTMLHeadingElement>(null),
    field = useRef<HTMLInputElement>(null),
    before = useRef<HTMLElement | null>(null),
    /* The same choice pressed again is the same request, also when its answer got lost. */
    key = useRef<{ of: string; is: string } | null>(null);
  useEffect(() => {
    let here = true;
    readWorkoutSharing({ workspaceId, templateId: template })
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
    stop = trouble ?? known?.trouble ?? null,
    open = known?.places.filter((p) => p.state === 'open') ?? [],
    fresh = open.filter((p) => p.fresh),
    /* Somebody who got one meanwhile is not chosen any more. */
    chosen = first ? fresh : open.filter((p) => picked.has(p.id)),
    everybody = open.length > 0 && chosen.length === open.length,
    keep = known?.places.filter((p) => p.state === 'has').length ?? 0,
    called = title ?? known?.title ?? '';
  const toggle = (p: string) => {
    setWhy(null);
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(p)) next.add(p);
      return next;
    });
  };
  async function send() {
    if (!known || !chosen.length || busy) return;
    if (!called.trim()) {
      setBadTitle(true);
      field.current?.focus();
      return;
    }
    const to = chosen.map((p) => p.id).sort(),
      of = JSON.stringify([known.version, called.trim(), first, to]);
    if (key.current?.of !== of) key.current = { of, is: crypto.randomUUID() };
    setBusy(true);
    setWhy(null);
    const r: WorkoutShared = await shareWorkoutTemplate({
      workspaceId,
      templateId: template,
      version: known.version,
      title: called.trim(),
      first,
      to,
      operationKey: key.current.is,
    }).catch(() => ({ status: 'failed' as const }));
    setBusy(false);
    if (r.status === 'ok') {
      setDone(r);
      if (r.sent.length) onSent?.();
    } else if (r.status === 'title') {
      setBadTitle(true);
      field.current?.focus();
    } else if (r.status === 'unsafe') setTrouble(r.trouble);
    else {
      setWhy(r.status);
      if (r.status === 'stale' || r.status === 'places') again();
    }
  }
  const sep = l === 'ar' ? '، ' : ', ';

  return (
    <Dialog.Root open onOpenChange={(o) => !o && !busy && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="sp-veil" />
        <Dialog.Content
          className="sp-window sp-share"
          lang={l}
          dir={l === 'ar' ? 'rtl' : 'ltr'}
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            before.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const back =
              before.current?.isConnected && before.current !== document.body
                ? before.current
                : document.querySelector<HTMLElement>('[data-share]');
            back?.focus({ preventScroll: true });
          }}
        >
          <header>
            <Dialog.Title ref={said} tabIndex={-1}>
              {done ? w.sent(done.sent.length) : w.send}
            </Dialog.Title>
            <Dialog.Close
              className="sp-icon"
              aria-label={closeWord}
              disabled={busy}
            >
              <X size={19} aria-hidden />
            </Dialog.Close>
          </header>
          {done ? (
            <div className="sh-body">
              <p className="sp-what">
                <bdi>{called}</bdi>
              </p>
              <ul className="sh-sent">
                {known?.places
                  .filter((p) => done.sent.includes(p.id))
                  .map((p) => (
                    <li key={p.id}>
                      <Check size={15} strokeWidth={3} aria-hidden />
                      <bdi>{p.name}</bdi>
                    </li>
                  ))}
              </ul>
              {done.left ? (
                <p className="sp-what">{w.left(done.left)}</p>
              ) : null}
              <div className="sp-window-do">
                <Link
                  className="sp-soft"
                  href={sharedHref(workspaceId)}
                  onClick={onLeave}
                >
                  {w.everything}
                </Link>
                <Dialog.Close className="sp-go">{w.done}</Dialog.Close>
              </div>
            </div>
          ) : !known ? (
            <div className="sh-body">
              <p className="sp-what">
                <bdi>{name}</bdi>
              </p>
              {found === null ? (
                <div role="status" aria-label={w.loading} className="sh-wait">
                  <i />
                  <i />
                  <i />
                </div>
              ) : (
                <p className="sp-warn" role="alert">
                  <CircleAlert size={17} aria-hidden />
                  {found === 'gone'
                    ? w.goneAway
                    : found === 'denied'
                      ? w.why.denied
                      : w.lost}
                  {found === 'failed' ? (
                    <button type="button" className="sp-link" onClick={again}>
                      <RotateCw size={15} aria-hidden /> {w.retry}
                    </button>
                  ) : null}
                </p>
              )}
            </div>
          ) : (
            <form
              className="sh-body"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <p className="sp-what">
                <bdi>{known.name}</bdi>
              </p>
              {stop ? (
                <div className="sh-stop" role="alert">
                  <h3>{w.cant}</h3>
                  {stop.own.length ? <p>{w.own(stop.own.join(sep))}</p> : null}
                  {stop.gone.length ? (
                    <p>{w.gone(stop.gone.join(sep))}</p>
                  ) : null}
                  {stop.stop ? <p>{w.stop[stop.stop]}</p> : null}
                </div>
              ) : (
                <>
                  <p className="sp-what">{w.what}</p>
                  <div className="sh-name">
                    <label htmlFor={`${id}t`}>{w.title}</label>
                    <input
                      id={`${id}t`}
                      ref={field}
                      dir="auto"
                      maxLength={200}
                      autoComplete="off"
                      value={called}
                      aria-invalid={badTitle || undefined}
                      aria-describedby={
                        badTitle || known.title === null ? `${id}n` : undefined
                      }
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setBadTitle(false);
                      }}
                    />
                    {badTitle || known.title === null ? (
                      <p
                        id={`${id}n`}
                        data-bad={badTitle || undefined}
                        role={badTitle ? 'alert' : undefined}
                      >
                        {badTitle ? w.titleBad : w.titleWhy}
                      </p>
                    ) : null}
                  </div>
                  <Stays found={known} w={w} />
                  <fieldset className="sh-who">
                    <legend>{w.who}</legend>
                    {(
                      [
                        [false, w.some, w.someWhy, false],
                        [
                          true,
                          w.first,
                          w.firstWhy(fresh.length),
                          !fresh.length,
                        ],
                      ] as const
                    ).map(([is, label, more, off]) => (
                      <label
                        key={label}
                        data-on={first === is || undefined}
                        data-off={off || undefined}
                      >
                        <input
                          type="radio"
                          name={`${id}w`}
                          checked={first === is}
                          disabled={off}
                          onChange={() => {
                            setFirst(is);
                            setWhy(null);
                          }}
                        />
                        <span>
                          <b>{label}</b>
                          <small>{more}</small>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  {known.places.length < 2 ? (
                    <p className="sp-what">{w.alone}</p>
                  ) : first ? (
                    <div className="sh-places" data-read>
                      <ul aria-label={w.list} tabIndex={0}>
                        {fresh.map((p) => (
                          <li key={p.id}>
                            <bdi>{p.name}</bdi>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <fieldset className="sh-places">
                      <legend className="sr-only">{w.list}</legend>
                      {open.length > 1 ? (
                        <label data-on={everybody || undefined}>
                          <input
                            type="checkbox"
                            checked={everybody}
                            ref={(node) => {
                              if (node)
                                node.indeterminate =
                                  !everybody && !!chosen.length;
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
                            Number(b.state === 'open') -
                            Number(a.state === 'open'),
                        )
                        .map((p) => (
                          <label
                            key={p.id}
                            data-on={
                              (p.state === 'open' && picked.has(p.id)) ||
                              undefined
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
                              <b>
                                <bdi>{p.name}</bdi>
                              </b>
                              {p.state === 'open' ? null : (
                                <small id={`${id}-${p.id}`}>
                                  {tellOf(p, w)}
                                </small>
                              )}
                            </span>
                          </label>
                        ))}
                    </fieldset>
                  )}
                  <p className="sp-what" role="status">
                    {why ? (
                      <strong className="sh-bad">{w.why[why]}</strong>
                    ) : chosen.length ? (
                      `${w.impact(chosen.length, first ? 0 : keep)}${first ? ` ${w.firstOnce}` : ''}`
                    ) : known.places.length > 1 && !open.length ? (
                      w.nobody
                    ) : null}
                  </p>
                </>
              )}
              {stop ? null : (
                <div className="sp-window-do sh-do">
                  <button
                    type="submit"
                    className="sp-go"
                    disabled={!chosen.length || busy}
                    aria-busy={busy || undefined}
                  >
                    {busy
                      ? w.going
                      : chosen.length
                        ? w.go(chosen.length)
                        : w.pick}
                  </button>
                </div>
              )}
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What was written here and does not go along, in its own words. */
function Stays({ found, w }: { found: WorkoutSharing; w: ShareWords }) {
  const { count, lines } = found.left;
  if (!count)
    return (
      <p className="sp-what">
        {w.staysNone} {w.staysWhy}
      </p>
    );
  return (
    <details className="sh-stays">
      <summary>{w.stays(count)}</summary>
      <p>{w.staysWhy}</p>
      <ul aria-label={w.stays(count)} tabIndex={0}>
        {lines.map((x, i) => (
          <li key={i}>
            <small>
              {[x.day ? w.day(x.day) : null, x.at].filter(Boolean).map((s) => (
                <span key={s}>
                  <bdi>{s}</bdi> ·{' '}
                </span>
              ))}
              {w.kinds[x.kind]}
            </small>
            {x.kind === 'version' ? null : <bdi>{x.said}</bdi>}
          </li>
        ))}
      </ul>
      {count > lines.length ? <p>{w.staysMore(count - lines.length)}</p> : null}
    </details>
  );
}
const tellOf = (p: Place, w: ShareWords) =>
  p.state === 'source'
    ? w.source
    : p.state === 'has'
      ? p.archived
        ? w.hasArchived
        : p.changed
          ? w.hasChanged
          : w.has
      : w.closed;
