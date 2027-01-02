'use client';

/** Choosing a package. One outline travels with the pointer and the arrow keys; a press fills the circle and moves on. */
import { Search, X } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import { Kbd } from '../deck/shared';
import { calm, Money, offerName, useWords } from './logic';
import { css } from './parts';
import { copyFor } from './copy';
import { accentOf, Seg, Tile } from './ui';

/** Past this many, looking for a package is quicker than reading them all. */
const FEW = 5;
type Market = 'all' | 'Egypt' | 'International';

/** The letters that were looked for, marked in the name. */
function Found({ text, term }: { text: string; term: string }) {
  const at = term ? text.toLowerCase().indexOf(term) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}

export function Packages({
  offers,
  chosen,
  most,
  onPick,
}: {
  offers: LinkOffer[];
  chosen: LinkOffer | null;
  /** The package most of the earlier links sold, when there is a clear one. */
  most: string | null;
  onPick: (id: string) => void;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const id = useId();
  const [text, setText] = useState('');
  const [market, setMarket] = useState<Market>('all');
  const term = useDeferredValue(text.trim().toLowerCase());
  const markets = new Set(offers.map((o) => o.market));
  const many = offers.length > FEW;
  const list = offers.filter(
    (o) =>
      (market === 'all' || o.market === market) &&
      (!term ||
        o.nameEn.toLowerCase().includes(term) ||
        o.nameAr.toLowerCase().includes(term)),
  );
  const [at, setAt] = useState(() =>
    Math.max(0, chosen ? offers.indexOf(chosen) : 0),
  );
  const active = Math.min(at, list.length - 1);
  const [pressed, setPressed] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  /* What the keys reach is kept in view; what the pointer reaches already is. */
  const byKey = useRef(true);
  useLayoutEffect(() => {
    if (!byKey.current) return;
    box.current
      ?.querySelector(`[data-at="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    /* A finger did not ask for a keyboard. */
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    /* After the dialog has opened: opening it moves focus too. */
    const id = requestAnimationFrame(() =>
      (many && fine ? field.current : box.current)?.focus({
        preventScroll: true,
      }),
    );
    return () => cancelAnimationFrame(id);
  }, [many]);

  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pick = (o: LinkOffer) => {
    if (pressed) return;
    setPressed(o.versionId);
    timer.current = window.setTimeout(
      () => onPick(o.versionId),
      calm() ? 0 : 170,
    );
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('.rx-seg')) return;
    const n = list.length;
    const to =
      e.key === 'ArrowDown'
        ? (active + 1) % n
        : e.key === 'ArrowUp'
          ? (active - 1 + n) % n
          : e.key === 'Home' && !text
            ? 0
            : e.key === 'End' && !text
              ? n - 1
              : null;
    if (to !== null && n) {
      e.preventDefault();
      byKey.current = true;
      setAt(to);
    } else if (e.key === 'Enter' && list[active]) {
      e.preventDefault();
      pick(list[active]);
    } else if (e.key === 'Escape' && text) {
      e.preventDefault();
      e.stopPropagation();
      setText('');
    }
  };
  const now = list.length ? `${id}-${active}` : undefined;
  return (
    <div className="rx-packs" onKeyDown={onKeyDown}>
      {many ? (
        <div className="rx-packs-find">
          <label className="rx-find">
            <Search size={18} aria-hidden />
            <input
              ref={field}
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={now}
              aria-autocomplete="list"
              aria-label={t.findPackage}
              placeholder={t.findPackage}
              value={text}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => {
                setText(e.target.value);
                byKey.current = true;
                setAt(0);
              }}
            />
            <button
              type="button"
              aria-label={t.clearSearch}
              hidden={!text}
              onClick={() => {
                setText('');
                field.current?.focus();
              }}
            >
              <X size={16} aria-hidden />
            </button>
          </label>
          {markets.size > 1 ? (
            <Seg<Market>
              calm
              fill
              label={t.fMarket}
              value={market}
              onChange={(m) => {
                setMarket(m);
                setAt(0);
              }}
              options={[
                { key: 'all', text: t.all },
                { key: 'Egypt', text: t.market.Egypt! },
                { key: 'International', text: t.market.International! },
              ]}
            />
          ) : null}
        </div>
      ) : null}
      {list.length ? (
        <div className="rx-packs-scroll" data-many={many || undefined}>
          <div
            ref={box}
            id={`${id}-list`}
            role="listbox"
            aria-label={t.package}
            data-pressed={pressed ? true : undefined}
            tabIndex={many ? -1 : 0}
            className="rx-packs-list"
            style={css({ '--at': active })}
            aria-activedescendant={many ? undefined : now}
          >
            <span
              className="rx-packs-on"
              data-accent={accentOf(list[active]!.nameEn)}
              aria-hidden
            />
            {list.map((o, i) => {
              const on = pressed
                ? pressed === o.versionId
                : chosen?.versionId === o.versionId;
              const name = offerName(o);
              return (
                <div
                  key={o.versionId}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={on}
                  data-at={i}
                  data-flip={i === active ? 'pack' : undefined}
                  data-on={i === active || undefined}
                  className="rx-pack"
                  style={css({ '--i': Math.min(i, 8) })}
                  title={name.length > 34 ? name : undefined}
                  onPointerMove={(e) => {
                    if (e.pointerType !== 'mouse' || i === active) return;
                    byKey.current = false;
                    setAt(i);
                  }}
                  onClick={() => {
                    byKey.current = false;
                    setAt(i);
                    pick(o);
                  }}
                >
                  <Tile
                    name={o.nameEn}
                    days={o.durationDays}
                    months={o.durationMonths}
                  />
                  <span className="rx-pack-name">
                    <bdi>
                      <Found text={name} term={term} />
                    </bdi>
                    <small>
                      {t.term(o.durationDays, o.durationMonths)}
                      {o.market
                        ? `${locale === 'ar' ? '،' : ','} ${t.market[o.market] ?? o.market}`
                        : ''}
                      {o.versionId === most ? <em>{c.most}</em> : null}
                    </small>
                  </span>
                  <Money minor={o.priceMinor} currency={o.currency} />
                  <span className="rx-radio" data-on={on || undefined}>
                    <svg viewBox="0 0 22 22" width="22" height="22" aria-hidden>
                      <circle cx="11" cy="11" r="9.6" />
                      <path
                        d="m6.900 11.300 2.700 2.700 5.500-6"
                        pathLength={1}
                      />
                    </svg>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rx-none" role="status">
          <strong>{t.noPackage}</strong>
          <button
            type="button"
            className="rx-text-btn"
            onClick={() => {
              setText('');
              setMarket('all');
              field.current?.focus();
            }}
          >
            {t.clear}
          </button>
        </div>
      )}
      <p className="rx-keys" aria-hidden>
        <span>
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {c.move}
        </span>
        <span>
          <Kbd>↵</Kbd>
          {c.pick}
        </span>
      </p>
    </div>
  );
}
