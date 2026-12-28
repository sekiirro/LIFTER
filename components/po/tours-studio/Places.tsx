'use client';

/** The same places as on the page, as a list: for a keyboard, a finger, or a name the owner already knows. */
import { ChevronDown, Hand, Search, X } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Portal } from '../../../lib/platform-owner/releases';
import { pageFor, pagesFor } from '../../../lib/platform-owner/tour-pages';
import { canPress } from '../../../lib/tours/places';
import type { Device, Known } from '../../../lib/tours/health';
import { partName, type Look } from './known';
import { Chip } from './Picture';
import type { Aim, Seen } from './Stage';
import { Icon, Pop, useWords } from './ui';

const inMenu = (anchor: string) => /^(tp-nav|wo-nav|tab)-/.test(anchor);

export function Places({
  portal,
  path,
  device,
  look,
  seen,
  known,
  aim,
  title,
  onAim,
  onPick,
  onMiddle,
  onPage,
  onAsk,
  onCancel,
  onShow,
  autoFocus,
}: {
  portal: Portal;
  path: string;
  device: Device;
  look: Look;
  seen: Seen | null;
  /** What the page's last photograph shows, until the page itself is there. */
  known: Known;
  aim: Aim | null;
  title: string;
  onAim: (aim: Aim | null) => void;
  onPick: (aim: Aim) => void;
  onMiddle: (() => void) | null;
  onPage: (path: string) => void;
  /** Nothing is pointed at yet, so another page means the question again. */
  onAsk: (() => void) | null;
  onCancel: (() => void) | null;
  onShow: (anchor: string) => void;
  autoFocus: boolean;
}) {
  const { c, locale } = useWords();
  const id = useId();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(-1);
  const [choosing, setChoosing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (autoFocus) field.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another page, another list
    setQ('');
    setAt(-1);
  }, [path]);

  const here = seen?.path === path && seen.device === device ? seen : null;
  const items = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const census = here?.census ?? known(portal, path, device) ?? {};
    const order =
      here?.order ??
      Object.keys(census).map((anchor) => ({
        anchor,
        name: partName(portal, path, anchor, look.locale),
      }));
    const all = order.map(({ anchor, name }) => ({
      anchor,
      name,
      visible: (census[anchor] ?? 0) > 0,
    }));
    return (
      all
        .filter((o) => words.every((w) => o.name.toLowerCase().includes(w)))
        // What belongs to this page first; the menu, which is on every page, after it.
        .sort(
          (a, b) =>
            Number(b.visible) - Number(a.visible) ||
            Number(inMenu(a.anchor)) - Number(inMenu(b.anchor)),
        )
    );
  }, [here, q, known, portal, path, device, look.locale]);
  const choices = items.filter((i) => i.visible);
  const active = choices[at];
  const page = pageFor(portal, path);

  const light = (i: number) => {
    const next = choices[i];
    setAt(i);
    if (!next) return onAim(null);
    onAim({ anchor: next.anchor, name: next.name, danger: null });
    onShow(next.anchor);
    list.current
      ?.querySelector(`[data-i="${i}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <section className="tg-side-places" aria-label={c.placesHere}>
      <header>
        <h2>{title}</h2>
        {onCancel ? (
          <Icon
            small
            label={c.cancel}
            keys="Esc"
            side="bottom"
            onClick={onCancel}
          >
            <X size={17} strokeWidth={2.2} aria-hidden />
          </Icon>
        ) : null}
      </header>
      {onAsk ? (
        <button type="button" className="tg-page-now" onClick={onAsk}>
          <span>{page?.name[locale]}</span>
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden />
          <span className="tg-only">{c.pageOf}</span>
        </button>
      ) : (
        <Pop
          open={choosing}
          onOpenChange={setChoosing}
          title={c.pageOf}
          width={260}
          className="tg-pages-pop"
          trigger={
            <button type="button" className="tg-page-now">
              <span>{page?.name[locale]}</span>
              <ChevronDown size={16} strokeWidth={2.2} aria-hidden />
              <span className="tg-only">{c.pageOf}</span>
            </button>
          }
        >
          <ul className="tg-page-words">
            {pagesFor(portal)
              .filter((p) => p.preview)
              .map((p) => (
                <li key={p.path}>
                  <button
                    type="button"
                    aria-current={p.path === path || undefined}
                    onClick={() => {
                      setChoosing(false);
                      onPage(p.path);
                    }}
                  >
                    {p.name[locale]}
                  </button>
                </li>
              ))}
          </ul>
        </Pop>
      )}
      <label className="tg-find">
        <Search size={16} aria-hidden />
        <span className="tg-only">{c.findPlace}</span>
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={active ? `${id}-${active.anchor}` : undefined}
          autoComplete="off"
          value={q}
          dir={q ? 'auto' : undefined}
          placeholder={c.findPlace}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(-1);
            onAim(null);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (choices.length)
                light(
                  at < 0
                    ? e.key === 'ArrowDown'
                      ? 0
                      : choices.length - 1
                    : (at + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) %
                        choices.length,
                );
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const pick = active ?? (choices.length === 1 ? choices[0] : null);
              if (pick)
                onPick({ anchor: pick.anchor, name: pick.name, danger: null });
            } else if (e.key === 'Escape' && q) {
              e.stopPropagation();
              setQ('');
            }
          }}
        />
      </label>
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={c.placesHere}
        className="tg-place-list"
        onPointerLeave={() => onAim(null)}
      >
        {items.map((item, n) => {
          const i = choices.indexOf(item);
          const before = items[n - 1];
          const starts =
            item.visible &&
            inMenu(item.anchor) &&
            before !== undefined &&
            !inMenu(before.anchor);
          return (
            <Fragment key={item.anchor}>
              {starts ? (
                <li role="presentation" className="tg-place-head">
                  {c.menuPlaces}
                </li>
              ) : null}
              <li
                id={`${id}-${item.anchor}`}
                data-i={i}
                role="option"
                aria-selected={aim?.anchor === item.anchor}
                aria-disabled={!item.visible || undefined}
                onPointerMove={() =>
                  item.visible &&
                  aim?.anchor !== item.anchor &&
                  onAim({ anchor: item.anchor, name: item.name, danger: null })
                }
                onClick={() =>
                  item.visible &&
                  onPick({ anchor: item.anchor, name: item.name, danger: null })
                }
              >
                <Chip
                  portal={portal}
                  path={path}
                  anchor={item.anchor}
                  look={look}
                  device={device}
                />
                <span>
                  {item.name}
                  {item.visible ? null : <small>{c.offscreen[device]}</small>}
                </span>
                {canPress(item.anchor) && item.visible ? (
                  <Hand size={16} aria-label={c.canPress} />
                ) : null}
              </li>
            </Fragment>
          );
        })}
        {here && items.length === 0 ? (
          <li className="tg-place-none">{c.noMatch}</li>
        ) : null}
      </ul>
      {onMiddle ? (
        <button
          type="button"
          className="tg-item tg-to-middle"
          onClick={onMiddle}
        >
          <Chip portal={portal} path={path} anchor={null} look={look} />
          {c.noPlace}
        </button>
      ) : null}
    </section>
  );
}
