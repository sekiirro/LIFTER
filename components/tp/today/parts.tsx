'use client';
import { FileText, FolderOpen, Send } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { telegramHref } from '../../../lib/trainer-portal/contact';
import { Peep } from '../../po/people/Peep';
import { personOf, useToday, useWords } from './ctx';
import type { Item, Kind, Person, Source } from './model';
import { first } from './words';

export function Face({
  who,
  outline,
  of,
}: {
  who: string;
  outline?: boolean;
  /** Somebody of a list, who is not part of the day on the page. */
  of?: Person;
}) {
  const { day } = useToday();
  return (
    <span className={outline ? 'tdy-shape' : 'tdy-face'} aria-hidden>
      <Peep
        f={(of ?? personOf(day, who)).look}
        tone={outline ? 'line' : 'full'}
      />
    </span>
  );
}

/** A name as it was typed, in the face of its own script. */
export function Name({
  who,
  short,
  of,
}: {
  who: string;
  short?: boolean;
  of?: Person;
}) {
  const { day } = useToday();
  const name = (of ?? personOf(day, who)).name;
  return (
    <bdi
      className="tdy-name"
      data-ar={/[\u0600-\u06ff]/.test(name) || undefined}
    >
      {short ? first(name) : name}
    </bdi>
  );
}

/** A client's own words: their direction, their script, but on the reading side of the page. */
export function Said({
  children,
  quote,
}: {
  children: string;
  quote?: boolean;
}) {
  const Tag = quote ? 'q' : 'p';
  return (
    <Tag
      className="tdy-said"
      dir="auto"
      data-ar={/[\u0600-\u06ff]/.test(children) || undefined}
    >
      {children}
    </Tag>
  );
}

export function KindIcon({ kind }: { kind: Kind }) {
  return (
    <svg className="tdy-kind" viewBox="0 0 20 20" aria-hidden>
      {kind === 'checkin' ? (
        <path d="M7.500 4.500H6A1.500 1.500 0 0 0 4.500 6v9A1.500 1.500 0 0 0 6 16.500h8a1.500 1.500 0 0 0 1.500-1.500V6A1.500 1.500 0 0 0 14 4.500h-1.500M8 3h4a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.5.5H8a.5.5 0 0 1-.5-.5v-2A.5.5 0 0 1 8 3M7.500 10h5M7.500 13h3" />
      ) : kind === 'plan' ? (
        <path d="M6.500 5.500v9M13.500 5.500v9M6.500 10h7M3.800 7.500v5M16.200 7.500v5" />
      ) : (
        <path d="M4 7.500h10.500M11.700 4.500l3 3-3 3M16 12.500H5.500M8.300 9.500l-3 3 3 3" />
      )}
    </svg>
  );
}

/** A press that leaves the page is answered on the button itself. It says that something opened, never that it is done. */
function useWent() {
  const [went, setWent] = useState(0);
  useEffect(() => {
    if (!went) return;
    const t = setTimeout(() => setWent(0), 900);
    return () => clearTimeout(t);
  }, [went]);
  return [went || undefined, () => setWent((n) => n + 1)] as const;
}

/** Contact: a plain link the coach presses. Without a name it says so instead of offering a dead button. */
export function Telegram({
  who,
  icon,
  main,
  tint,
  of,
}: {
  who: string;
  of?: Person;
  icon?: boolean;
  main?: boolean;
  /** Writing is the main thing to do here. */
  tint?: boolean;
}) {
  const { day, away, port } = useToday();
  const w = useWords();
  const [went, go] = useWent();
  const p = of ?? personOf(day, who);
  const href = telegramHref(p.telegram);
  if (!href) return <span className="tdy-none">{w('noTelegram')}</span>;
  return (
    <a
      className={
        main
          ? 'tdy-btn tdy-soft'
          : icon
            ? `tdy-icon${tint ? ' tdy-tint' : ''}`
            : 'tdy-btn tdy-plain'
      }
      data-went={went}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${w('telegram')}: ${p.name}`}
      data-tip={icon ? w('telegram') : undefined}
      /* In the showcase the names are invented and could belong to somebody, so nothing opens. */
      onClick={(e) => {
        go();
        if (port.live) return;
        e.preventDefault();
        away('telegram', who);
      }}
    >
      <Send className="tdy-plane" aria-hidden />
      {icon ? null : w('telegram')}
    </a>
  );
}

/** The task itself, on the page where it is done. Never fetched ahead: a check-in that is handed over counts as seen. */
export function Go({
  i,
  className = 'tdy-btn tdy-go',
  children,
}: {
  i: Item;
  className?: string;
  children: ReactNode;
}) {
  const { open, port, leave } = useToday();
  return port.to ? (
    <Link
      className={className}
      href={port.to('task', i.who, i)}
      prefetch={false}
      onClick={() => leave(i)}
    >
      {children}
    </Link>
  ) : (
    <button type="button" className={className} onClick={() => open(i)}>
      {children}
    </button>
  );
}

export function FileLink({
  who,
  icon,
  of,
}: {
  who: string;
  icon?: boolean;
  of?: Person;
}) {
  const { day, away, port, leave } = useToday();
  const w = useWords();
  const [went, go] = useWent();
  const same = {
    className: icon ? 'tdy-icon' : 'tdy-btn tdy-plain',
    'aria-label': `${w('file')}: ${(of ?? personOf(day, who)).name}`,
    'data-tip': icon ? w('file') : undefined,
    'data-went': went,
  };
  const inside = (
    <>
      {icon ? <FolderOpen aria-hidden /> : <FileText aria-hidden />}
      {icon ? null : w('file')}
    </>
  );
  return port.to ? (
    <Link
      {...same}
      href={port.to('file', who)}
      prefetch={false}
      onClick={() => {
        go();
        leave();
      }}
    >
      {inside}
    </Link>
  ) : (
    <button
      type="button"
      {...same}
      onClick={() => {
        go();
        away('file', who);
      }}
    >
      {inside}
    </button>
  );
}

/** One part that could not be read: says which, keeps the button under the hand while it tries, then gives the part back. */
export function Failed({
  children,
  what,
  onRetry,
  big,
}: {
  big?: boolean;
  children: ReactNode;
  what?: Source[];
  onRetry?: () => void;
}) {
  const { again } = useToday();
  const w = useWords();
  const [busy, setBusy] = useState(false);
  return (
    <div className="tdy-failed" role="status">
      {big ? <h2 tabIndex={-1}>{children}</h2> : <span>{children}</span>}
      <button
        type="button"
        className={big ? 'tdy-btn tdy-go' : 'tdy-btn tdy-plain'}
        aria-disabled={busy || undefined}
        onClick={(e) => {
          if (busy) return;
          if (onRetry) return onRetry();
          const home = e.currentTarget.closest('.tdy-below > section, .tdy');
          setBusy(true);
          /* Long enough to be seen trying, however fast the answer is. */
          void Promise.all([
            again(what!),
            new Promise((r) => setTimeout(r, 500)),
          ]).then(([ok]) => {
            setBusy(false);
            if (ok) home?.querySelector<HTMLElement>('h1, h2')?.focus();
          });
        }}
      >
        {w(busy ? 'trying' : 'retry')}
      </button>
    </div>
  );
}
