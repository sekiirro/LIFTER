'use client';

/** The phone, for one thumb: search and the body live at the bottom, numbers come one column at a time. */
import { ArrowLeft, Check, Search, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { pageKeyAllowed } from '../../po/deck/pageKeys';
import type { SearchResult } from '../../../lib/exercise-catalog/search';
import type { Exercise, Muscle } from '../../../lib/exercise-catalog/types';
import {
  EQUIPMENT_NAMES,
  MUSCLE_NAMES,
} from '../../../lib/exercise-catalog/vocabulary';
import type { Code } from './body';
import { Glyph } from './glyphs';
import { Results } from './Index';
import { NUMBER_FIELDS, WALK, parseNumber } from './model';
import { RoleSwitch, type Borrowed } from './parts';
import { Stage, type Lit } from './Stage';
import { useLibrary } from './store';
import { TorsoIcon } from './Torso';

const query = '(max-width: 767px)';
export const useNarrow = () =>
  useSyncExternalStore(
    (on) => {
      const m = matchMedia(query);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => matchMedia(query).matches,
    () => false,
  );

/** Holds the page still and gives Back something to close. */
function useLayer(onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const was = document.body.style.overflow;
    const before = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    // The page underneath cannot be reached, by a key or by a screen reader, while the layer is open.
    const behind = [...document.body.children].filter(
      (x): x is HTMLElement =>
        x instanceof HTMLElement &&
        !x.inert &&
        !x.querySelector('.xlb-layer, .xlb-sheet') &&
        !x.matches('script, style'),
    );
    behind.forEach((x) => (x.inert = true));
    const key = (k: KeyboardEvent) =>
      k.key === 'Escape' && (k.preventDefault(), close.current());
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = was;
      behind.forEach((x) => (x.inert = false));
      if (before?.isConnected) before.focus({ preventScroll: true });
      window.removeEventListener('keydown', key);
    };
  }, []);
}

function FindLayer({
  result,
  beyond,
  onOpen,
  onEnter,
  onAdd,
  onClose,
}: {
  result: SearchResult | null;
  beyond: boolean;
  onOpen: (e: Exercise) => void;
  onEnter: () => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const { t, locale, place, go, type, open } = useLibrary();
  const input = useRef<HTMLInputElement>(null);
  const text = place.q;
  useLayer(onClose);
  const tools = [...new Set(open.map((e) => e.equipment[0]!))];
  return (
    <div
      className="xlb-layer"
      role="dialog"
      aria-modal="true"
      aria-label={t.findLabel}
    >
      <div className="xlb-layer-top">
        <button
          type="button"
          className="xlb-round"
          aria-label={t.cancelFind}
          onClick={onClose}
        >
          <ArrowLeft aria-hidden size={19} className="xlb-flip" />
        </button>
        <div className="xlb-field">
          <input
            ref={input}
            autoFocus
            type="text"
            role="searchbox"
            value={text}
            onChange={(c) => type(c.target.value)}
            onKeyDown={(k) =>
              k.key === 'Enter' &&
              !k.nativeEvent.isComposing &&
              !k.repeat &&
              text.trim() &&
              (k.preventDefault(), input.current?.blur(), onEnter())
            }
            placeholder={t.find}
            aria-label={t.findLabel}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            dir="auto"
          />
          {text && (
            <button
              type="button"
              className="xlb-clear"
              aria-label={t.clear}
              onClick={() => (type(''), input.current?.focus())}
            >
              <X aria-hidden size={18} />
            </button>
          )}
        </div>
      </div>
      <div className="xlb-layer-in">
        {result ? (
          <Results
            result={result}
            beyond={beyond}
            onOpen={onOpen}
            onAdd={onAdd}
            onUp={() => input.current?.focus()}
          />
        ) : (
          <>
            <p className="xlb-label">{t.start}</p>
            <div className="xlb-start-list">
              {WALK.filter((m) => open.some((e) => e.primary === m)).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => (go({ muscle: m, q: '' }), onClose())}
                  >
                    {MUSCLE_NAMES[m][locale]}
                  </button>
                ),
              )}
            </div>
            <p className="xlb-label">{t.tools}</p>
            <div className="xlb-start-list">
              {tools.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => (go({ equipment: q, q: '' }), onClose())}
                >
                  <Glyph of={q} />
                  {EQUIPMENT_NAMES[q][locale]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The bar under the thumb. */
export function PhoneFind(props: {
  result: SearchResult | null;
  beyond: boolean;
  onOpen: (e: Exercise) => void;
  onEnter: () => void;
  onAdd: () => void;
  onBody: () => void;
}) {
  const { t, locale, place, go } = useLibrary();
  const [open, setOpen] = useState(!!place.q);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) return;
    const find = (e: KeyboardEvent) => {
      if (
        (e.code !== 'Slash' && e.key !== '/') ||
        e.shiftKey ||
        e.key === '؟' ||
        !pageKeyAllowed(e)
      )
        return;
      e.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', find);
    return () => document.removeEventListener('keydown', find);
  }, [open]);
  const close = () => (
    setOpen(false),
    go({ q: '' }, 'replace'),
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }))
  );
  const chosen = place.muscle
    ? MUSCLE_NAMES[place.muscle][locale]
    : place.equipment
      ? EQUIPMENT_NAMES[place.equipment][locale]
      : null;
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="xlb" lang={locale}>
      <div className="xlb-thumb">
        <button
          ref={button}
          type="button"
          className="xlb-thumb-find"
          onClick={() => setOpen(true)}
        >
          <Search aria-hidden size={19} />
          <span>{chosen ?? t.find}</span>
        </button>
        {chosen && (
          <button
            type="button"
            className="xlb-round"
            aria-label={t.remove(chosen)}
            onClick={() => go({ muscle: null, equipment: null })}
          >
            <X aria-hidden size={18} />
          </button>
        )}
        <button
          type="button"
          className="xlb-round"
          aria-label={t.chooseOnBody}
          onClick={props.onBody}
        >
          <TorsoIcon size={27} />
        </button>
      </div>
      {open && (
        <FindLayer
          result={props.result}
          beyond={props.beyond}
          onOpen={props.onOpen}
          onEnter={props.onEnter}
          onAdd={props.onAdd}
          onClose={close}
        />
      )}
    </div>,
    document.body,
  );
}

/** The body, large enough for a finger. Drag it down or press outside to close. */
export function BodySheet({
  lit,
  nameOf,
  borrowed,
  onPick,
  onClose,
}: {
  lit: Lit;
  nameOf: (c: Code) => string;
  borrowed: Borrowed | null;
  onPick: (c: Code) => void;
  onClose: () => void;
}) {
  const { t, locale, open } = useLibrary();
  const sheet = useRef<HTMLDivElement>(null);
  const from = useRef<{ y: number; dy: number; at: number } | null>(null);
  const veil = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  /** It leaves the way it came, from wherever the finger let go of it. */
  const leave = () => {
    const el = sheet.current;
    if (leaving.current) return;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return onClose();
    leaving.current = true;
    const at = el.style.transform || 'none';
    veil.current?.animate([{}, { opacity: 0 }], {
      duration: 200,
      easing: 'ease-out',
      fill: 'forwards',
    });
    const out = el.animate(
      [{ transform: at }, { transform: 'translateY(100%)' }],
      {
        duration: 220,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        fill: 'forwards',
      },
    );
    out.onfinish = onClose;
    out.oncancel = onClose;
  };
  useLayer(leave);
  useEffect(() => sheet.current?.focus({ preventScroll: true }), []);
  const move = (y: number) => {
    if (!from.current || !sheet.current) return;
    from.current.dy = Math.max(-8, y - from.current.y);
    sheet.current.style.transform = `translateY(${from.current.dy}px)`;
  };
  const drop = () => {
    const f = from.current;
    from.current = null;
    if (!f || !sheet.current) return;
    if (
      f.dy > 110 ||
      (f.dy > 30 && f.dy / Math.max(1, Date.now() - f.at) > 0.5)
    )
      return leave();
    const was = sheet.current.style.transform;
    sheet.current.style.transform = '';
    sheet.current.animate([{ transform: was }, { transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    });
  };
  return createPortal(
    <div className="xlb" lang={locale}>
      <div ref={veil} className="xlb-veil" onClick={leave} />
      <div
        ref={sheet}
        className="xlb-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={borrowed ? t.editMuscles : t.chooseOnBody}
        tabIndex={-1}
      >
        <div
          className="xlb-sheet-grip"
          onTouchStart={(x) =>
            (from.current = { y: x.touches[0]!.clientY, dy: 0, at: Date.now() })
          }
          onTouchMove={(x) => move(x.touches[0]!.clientY)}
          onTouchEnd={drop}
          onTouchCancel={drop}
        >
          <i aria-hidden="true" />
          {borrowed ? (
            <RoleSwitch role={borrowed.role} onRole={borrowed.ask} />
          ) : (
            <p>{t.body}</p>
          )}
          <button
            type="button"
            className={borrowed ? 'xlb-go' : 'xlb-round'}
            aria-label={borrowed ? undefined : t.close}
            onClick={leave}
          >
            {borrowed ? t.doneMuscles : <X aria-hidden size={18} />}
          </button>
        </div>
        <div className="xlb-sheet-body">
          <Stage
            lit={lit}
            focus={null}
            nameOf={nameOf}
            turn={t.turn}
            onPick={onPick}
          />
        </div>
        <div className="xlb-sheet-names">
          {WALK.filter(
            (m) => borrowed || open.some((e) => e.primary === m),
          ).map((m: Muscle) => {
            const state = borrowed
              ? lit.main.includes(m)
                ? 'main'
                : lit.help.includes(m)
                  ? 'help'
                  : undefined
              : undefined;
            return (
              <button
                key={m}
                type="button"
                className="xlb-pick-one"
                data-state={state}
                aria-pressed={borrowed ? !!state : undefined}
                onClick={() => onPick(m)}
              >
                {state && <Check aria-hidden size={15} />}
                {MUSCLE_NAMES[m][locale]}
                {state && (
                  <span className="xlb-sr">
                    {t.comma}
                    {state === 'main' ? t.main : t.helping}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const QUICK = {
  sets: ['1', '2', '3', '4'],
  reps: ['6-8', '8-12', '12-15', '15-20'],
  rir: ['0', '1', '2', '2 1 0'],
  rest: ['60', '90', '120', '180'],
} as const;

/** One column on screen, its usual values over the keyboard, and one key to the next thing not known. */
export function NumberKeys({ root }: { root: RefObject<HTMLElement | null> }) {
  const { t, place, go, setNumbers, locale } = useLibrary();
  const [on, setOn] = useState<string | null>(null);
  const [lift, setLift] = useState(0);
  const f = place.column;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const into = (x: FocusEvent) =>
      setOn((x.target as HTMLElement).dataset.cell ?? null);
    const out = (x: FocusEvent) =>
      !(x.relatedTarget as HTMLElement | null)?.closest(
        '.xlb-keys, [data-cell]',
      ) && setOn(null);
    el.addEventListener('focusin', into);
    el.addEventListener('focusout', out);
    const v = window.visualViewport;
    const measure = () =>
      v && setLift(Math.max(0, innerHeight - v.height - v.offsetTop));
    v?.addEventListener('resize', measure);
    v?.addEventListener('scroll', measure);
    return () => {
      el.removeEventListener('focusin', into);
      el.removeEventListener('focusout', out);
      v?.removeEventListener('resize', measure);
      v?.removeEventListener('scroll', measure);
    };
  }, [root]);
  const next = () => {
    const all = [
      ...(root.current?.querySelectorAll<HTMLInputElement>(
        `[data-cell$=":${f}"]`,
      ) ?? []),
    ];
    const from = all.findIndex((c) => c.dataset.cell === on);
    const to = [...all.slice(from + 1), ...all.slice(0, from + 1)].find(
      (c) => !c.value,
    );
    if (!to) return (document.activeElement as HTMLElement | null)?.blur();
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const put = (raw: string) => {
    const r = parseNumber(f, raw);
    if (!on || !r.ok) return;
    setNumbers([{ key: on.split(':')[0]!, value: r.value }]);
    next();
  };
  return (
    <>
      <div
        className="xlb-switch xlb-pick"
        role="radiogroup"
        aria-label={t.numbers}
        data-at={NUMBER_FIELDS.indexOf(f)}
      >
        {NUMBER_FIELDS.map((x) => (
          <button
            key={x}
            type="button"
            role="radio"
            aria-checked={x === f}
            onClick={() => go({ column: x }, 'replace')}
          >
            {t[x]}
          </button>
        ))}
      </div>
      {on &&
        createPortal(
          <div className="xlb" lang={locale}>
            <div className="xlb-keys" style={{ insetBlockEnd: lift }}>
              {QUICK[f].map((q) => (
                <button
                  key={q}
                  type="button"
                  onPointerDown={(p) => p.preventDefault()}
                  onClick={() => put(q)}
                >
                  <bdi dir="ltr">
                    {q.replace(/-/g, '–').replace(/ /g, ' / ')}
                  </bdi>
                </button>
              ))}
              <button
                type="button"
                className="xlb-keys-next"
                onPointerDown={(p) => p.preventDefault()}
                onClick={next}
              >
                {t.nextUnknown}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
