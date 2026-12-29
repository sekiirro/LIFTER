'use client';

import { pageKeyAllowed } from '../../po/deck/pageKeys';

/** The search field. It says where it looks: everywhere, or in the muscle that is chosen. */
import { Search, X } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { MUSCLE_NAMES } from '../../../lib/exercise-catalog/vocabulary';
import { WALK } from './model';
import { useBody } from './parts';
import { useLibrary } from './store';

export const Field = forwardRef<
  HTMLInputElement,
  { onEnter: () => void; onDown: () => void }
>(function Field({ onEnter, onDown }, out) {
  const { t, locale, place, go, type: write, open } = useLibrary();
  const body = useBody();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(out, () => input.current!);
  const [focused, setFocused] = useState(false);
  const text = place.q;
  const type = (q: string) =>
    write(q, {
      open: null,
      view: place.view === 'numbers' ? 'numbers' : 'names',
    });
  useEffect(() => {
    const key = (k: globalThis.KeyboardEvent) => {
      const at = k.target as HTMLElement;
      // The same place on every keyboard: an Arabic layout writes another letter there. The Deck's own search is on Ctrl K.
      if (
        (k.key !== '/' && k.code !== 'Slash') ||
        !pageKeyAllowed(k) ||
        k.shiftKey ||
        k.ctrlKey ||
        k.metaKey ||
        k.altKey ||
        at.closest('input, textarea, select, [contenteditable=true]')
      )
        return;
      k.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    // First in line: on this page the slash means its own search.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  const starting =
    focused &&
    !text &&
    !place.muscle &&
    !place.equipment &&
    !place.video &&
    !place.ours;
  const onKey = (k: KeyboardEvent<HTMLInputElement>) => {
    if (k.key === 'Escape') {
      if (text) type('');
      else if (place.equipment) go({ equipment: null });
      else if (place.muscle) go({ muscle: null });
      else input.current?.blur();
      k.stopPropagation();
    } else if (
      k.key === 'Backspace' &&
      !text &&
      (place.equipment || place.muscle)
    )
      go(place.equipment ? { equipment: null } : { muscle: null });
    else if (k.key === 'Enter' && text.trim()) {
      k.preventDefault();
      onEnter();
    } else if (k.key === 'ArrowDown') {
      k.preventDefault();
      if (starting)
        (
          box.current?.querySelector('.xlb-start button') as HTMLElement | null
        )?.focus();
      else onDown();
    }
  };
  const walk = (k: KeyboardEvent<HTMLDivElement>) => {
    const all = [...k.currentTarget.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const rtl = locale === 'ar' ? -1 : 1;
    const by = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl, ArrowLeft: -rtl }[
      k.key
    ];
    if (k.key !== 'Escape' && !by) return;
    k.preventDefault();
    if (by && i + by >= 0)
      return all[Math.min(i + by, all.length - 1)]?.focus();
    k.stopPropagation();
    input.current?.focus();
  };
  const choose = (next: { muscle: (typeof WALK)[number] }) => {
    body.point(null);
    go(next);
    input.current?.blur();
    setFocused(false);
  };
  return (
    <div
      ref={box}
      className="xlb-find"
      data-focus={focused || undefined}
      onFocus={() => setFocused(true)}
      onBlur={(b) =>
        !b.currentTarget.contains(b.relatedTarget) && setFocused(false)
      }
    >
      <div
        className="xlb-field"
        onPointerDown={(p) =>
          p.target === p.currentTarget &&
          (p.preventDefault(), input.current?.focus())
        }
      >
        <Search aria-hidden size={18} />
        <input
          ref={input}
          type="text"
          role="searchbox"
          value={text}
          onChange={(c) => type(c.target.value)}
          onKeyDown={onKey}
          placeholder={
            place.muscle ? t.findIn(MUSCLE_NAMES[place.muscle][locale]) : t.find
          }
          aria-label={t.findLabel}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          dir="auto"
          data-tour="exercise-search"
        />
        {text ? (
          <button
            type="button"
            className="xlb-clear"
            aria-label={t.clear}
            onClick={() => (type(''), input.current?.focus())}
          >
            <X aria-hidden size={16} />
          </button>
        ) : (
          <kbd aria-hidden="true">/</kbd>
        )}
      </div>
      {starting && (
        <div className="xlb-start" onKeyDown={walk}>
          <p id="xlb-start-m">{t.start}</p>
          <div
            className="xlb-start-list"
            role="group"
            aria-labelledby="xlb-start-m"
          >
            {WALK.filter((m) => open.some((e) => e.primary === m)).map((m) => (
              <button
                key={m}
                type="button"
                onPointerEnter={() => body.point(m)}
                onPointerLeave={() => body.point(null)}
                onFocus={() => body.point(m)}
                onClick={() => choose({ muscle: m })}
              >
                {MUSCLE_NAMES[m][locale]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
