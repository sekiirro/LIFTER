'use client';

/** The page is the sentence one says on the phone. Every choice in it is a word that can be turned. */
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Gets, Head, LinkButton, Share } from './parts';
import { monthly, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, num, spoken, wordsFor } from './words';

/** One word of the sentence. When it changes, the old one leaves upwards and the new one comes from below. */
function Turn({ k, children }: { k: string; children: ReactNode }) {
  return (
    <span className="of-turn">
      <span key={k}>{children}</span>
    </span>
  );
}
function Word({
  label,
  k,
  children,
  options,
}: {
  label: string;
  k: string;
  children: ReactNode;
  options: { id: string; on: boolean; text: ReactNode; go: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <span className="of-word" ref={box} data-open={open || undefined}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Turn k={k}>{children}</Turn>
        <ChevronDown size={22} strokeWidth={2.6} aria-hidden />
      </button>
      {open ? (
        <span className="of-options">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.on}
              onClick={() => {
                o.go();
                setOpen(false);
              }}
            >
              {o.text}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
export function Spoken({
  desk,
  l,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const { a, b, diff, offers, levels, take, hold, across } = desk;
  if (!a) return null;
  const inLevel = (o: Offer) =>
    offers
      .filter((x) => x.level === o.level)
      .sort((x, y) => x.days - y.days || +!!x.season - +!!y.season);
  const of = (o: Offer, go: (x: Offer) => void) =>
    inLevel(o).map((x) => ({
      id: x.id,
      on: x.id === o.id,
      go: () => go(x),
      text: (
        <>
          <span>
            {t.length(x.days)}
            {x.season ? (
              <small>
                {x.name}، {t.season(x.season.last, desk.shelf.today)}
              </small>
            ) : null}
          </span>
          <b dir="ltr">{num(x.minor)}</b>
        </>
      ),
    }));
  const line = (o: Offer, go: (x: Offer) => void, hand: boolean) => (
    <p className="of-line" data-hand={hand || undefined}>
      <Word
        label={t.shot}
        k={o.name}
        options={levels.map((x) => ({
          id: String(x),
          on: x === o.level,
          go: () => go(across(x, o)),
          text: <span>{desk.shelf.levels[x]}</span>,
        }))}
      >
        <bdi>{o.name}</bdi>
      </Word>{' '}
      <Word label={t.length(o.days)} k={String(o.days)} options={of(o, go)}>
        {t.length(o.days)}
      </Word>{' '}
      {l === 'ar' ? 'بـ' : 'for'}{' '}
      <Turn k={o.id}>
        <Money minor={o.minor} currency={o.currency} />
      </Turn>
      <small>
        <Turn k={`m${o.id}`}>
          <span dir="ltr">{num(monthly(o))}</span> {t.aMonth}
        </Turn>
      </small>
    </p>
  );
  return (
    <main className="of of-spoken">
      <Head desk={desk} t={t} />
      <section className="of-speech">
        {b ? line(b, hold, false) : null}
        {line(a, take, true)}
        {diff ? (
          <p className="of-diff" aria-live="polite">
            <Turn k={a.id + b?.id}>{spoken(diff, l)}</Turn>
          </p>
        ) : null}
        <div className="of-acts">
          <LinkButton o={a} t={t} onLink={onLink} />
          <Share o={a} b={b} t={t} />
        </div>
      </section>
      <Gets desk={desk} l={l} t={t} />
    </main>
  );
}
