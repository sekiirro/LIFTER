'use client';

/** The title, LIFTER's share, and the empty page. */
import {
  CloudOff,
  LockKeyhole,
  PackageOpen,
  RotateCw,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { samePackage, shareOf, twinOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, wordsFor, type Words } from './words';

/** Three lengths of one level: the page's own mark. */
const Mark = () => (
  <span className="of-mark" aria-hidden>
    <svg viewBox="0 0 52 52" width="52" height="52">
      <rect x="29" y="14" width="10" height="7" rx="2.5" opacity="0.45" />
      <rect x="22" y="23" width="17" height="7" rx="2.5" opacity="0.7" />
      <rect x="13" y="32" width="26" height="7" rx="2.5" />
    </svg>
  </span>
);
export function Head({
  desk,
  t,
  children,
}: {
  /** Absent when there is no price list to choose from. */
  desk?: Desk;
  t: Words;
  children?: ReactNode;
}) {
  return (
    <header className="of-head">
      <Mark />
      <h1 tabIndex={-1}>{t.title}</h1>
      <div className="of-head-end">
        {children}
        {desk && desk.lists.length > 1 ? (
          <div
            className="of-lists"
            role="group"
            aria-label={t.lists}
            /* On a phone the currency names a list, as long as no two share one. */
            data-brief={
              new Set(desk.lists.map((x) => x.currency)).size ===
                desk.lists.length || undefined
            }
          >
            {desk.lists.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={x.key === desk.key}
                onClick={() => desk.show(x.key)}
              >
                <span>{t[x.market]}</span> <small dir="ltr">{x.currency}</small>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </header>
  );
}
/** Opened on purpose, beside its own button, and shut again as soon as anything else is chosen: the caller may be looking. */
export function Share({ desk, l }: { desk: Desk; l: Locale }) {
  const t = wordsFor(l);
  const at = `${desk.key}|${desk.a?.id}|${desk.b?.id}`;
  const [open, setOpen] = useState('');
  const on = open === at;
  const box = useRef<HTMLDivElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!on) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen('');
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen('');
      key.current?.focus();
    };
    const gone = () => setOpen('');
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc, true);
    document.addEventListener('visibilitychange', gone);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc, true);
      document.removeEventListener('visibilitychange', gone);
    };
  }, [on]);
  if (!desk.a) return null;
  /* Which of the two that stand at one level and length is meant. */
  const priceOf = (o: Offer) => {
    const other = twinOf(o, desk.offers);
    return other && !samePackage(o, other, desk.shelf.levels[o.level])
      ? `${t.comma} ${o.name}`
      : o.season
        ? `${t.comma} ${other ? t.offerPrice : t.seasonal}`
        : null;
  };
  return (
    <div className="of-share" ref={box}>
      <button
        ref={key}
        type="button"
        className="of-share-key"
        aria-expanded={on}
        aria-controls={on ? id : undefined}
        onClick={() => setOpen(on ? '' : at)}
      >
        <LockKeyhole size={16} aria-hidden />
        {t.share}
      </button>
      {on ? (
        <section id={id} className="of-secret" aria-label={t.shareTitle}>
          <header>
            <LockKeyhole size={18} aria-hidden />
            <h2>
              {t.share}
              <small>{t.shareOwn}</small>
            </h2>
          </header>
          <dl>
            {desk.pair.map((o, i) =>
              o ? (
                <div key={i} data-hand={i === desk.hand || undefined}>
                  <dt>
                    <bdi>{desk.shelf.levels[o.level]}</bdi> {t.length(o)}
                    {priceOf(o)}
                  </dt>
                  <dd>
                    <Money minor={shareOf(o)} currency={o.currency} />
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
          <button
            type="button"
            aria-label={t.close}
            onClick={() => {
              setOpen('');
              key.current?.focus();
            }}
          >
            <X size={18} aria-hidden />
          </button>
        </section>
      ) : null}
    </div>
  );
}

export const Empty = ({ l, off }: { l: Locale; off?: boolean }) => {
  const t = wordsFor(l);
  return (
    <div className="of-empty">
      {off ? (
        <Unlink size={28} aria-hidden />
      ) : (
        <PackageOpen size={28} aria-hidden />
      )}
      <h2>{off ? t.off : t.empty}</h2>
      <p>{off ? t.offWhy : t.emptyWhy}</p>
    </div>
  );
};
/** The page couldn't be read. Nothing is known, so nothing is said about packages. */
export const Unread = ({
  l,
  busy,
  onAgain,
}: {
  l: Locale;
  busy: boolean;
  onAgain: () => void;
}) => {
  const t = wordsFor(l);
  return (
    <div className="of-empty" role="alert">
      <CloudOff size={28} aria-hidden />
      <h2>{t.unread}</h2>
      <p>{t.unreadWhy}</p>
      <button
        type="button"
        className="of-again"
        aria-disabled={busy || undefined}
        onClick={() => !busy && onAgain()}
      >
        <RotateCw size={17} aria-hidden data-busy={busy || undefined} />
        {busy ? t.asking : t.again}
      </button>
    </div>
  );
};
/** The page while its first answer is on the way: its own shapes, no invented figure. */
export const Waiting = ({ l }: { l: Locale }) => (
  <main className="of" aria-busy>
    <header className="of-head">
      <Mark />
      <h1>{wordsFor(l).title}</h1>
    </header>
    <p role="status" className="sr-only">
      {wordsFor(l).asking}
    </p>
    <div className="of-wait" aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </div>
  </main>
);
