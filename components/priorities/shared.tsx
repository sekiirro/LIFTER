'use client';

/* Pieces shared by the Priorities page and the bell panel. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRIORITY_THEME_CSS } from '../../lib/design/tokens';
import {
  readPriorityClientFactsAction,
  type ClientFact,
} from '../../lib/priorities/facts-actions';
import { copyFor, fill, type Lang, plural } from '../../lib/priorities/model';
import './priorities.css';

export function ThemeStyle() {
  return (
    <style href="pr-theme" precedence="medium">
      {PRIORITY_THEME_CSS}
    </style>
  );
}

const cache = new Map<string, Record<string, ClientFact>>();

/** Trainer and package names for ONLY the currently visible priority clients; cached per workspace. */
export function useClientFacts(
  workspaceId: string,
  version: number,
  clientIds?: readonly string[],
) {
  const [state, setState] = useState<{
    ws: string;
    facts: Record<string, ClientFact>;
  }>({ ws: workspaceId, facts: cache.get(workspaceId) ?? {} });
  const idsKey = clientIds
    ? [...new Set(clientIds.filter(Boolean))].sort().join(',')
    : '';
  useEffect(() => {
    if (!version || !idsKey) return;
    const existing = cache.get(workspaceId) ?? {};
    const missing = idsKey.split(',').filter((id) => !(id in existing));
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.resolve(readPriorityClientFactsAction(workspaceId, missing))
      .then((facts) => {
        if (cancelled || !facts) return;
        const merged = { ...(cache.get(workspaceId) ?? {}), ...facts };
        cache.set(workspaceId, merged);
        setState({ ws: workspaceId, facts: merged });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workspaceId, version, idsKey]);
  return state.ws === workspaceId
    ? state.facts
    : (cache.get(workspaceId) ?? {});
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function reducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

/** Sliding thumb under the checked segment. */
export function useSegPill(dep: unknown) {
  const ref = useRef<HTMLDivElement | null>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const seg = ref.current;
    if (!seg) return;
    const place = () => {
      const pill = seg.querySelector<HTMLElement>('.seg-pill');
      const on = seg.querySelector<HTMLElement>('[aria-checked=true]');
      if (!pill || !on) return;
      pill.classList.toggle('no-anim', !placed.current || reducedMotion());
      pill.style.left = `${on.offsetLeft}px`;
      pill.style.width = `${on.offsetWidth}px`;
      placed.current = true;
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(place);
    observer.observe(seg);
    return () => observer.disconnect();
  }, [dep]);
  return ref;
}

/** The number as the badge shows it. The name of its button has to say the same (WCAG 2.5.3). */
export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));

/** Accent unread badge with a rolling number; steps down after a bulk read. */
export function RollingBadge({ value }: { value: number }) {
  const [step, setStep] = useState<number | null>(null);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    const steps = Math.min(10, start - value);
    if (steps < 2 || reducedMotion()) return;
    let i = 0;
    const timer = window.setInterval(() => {
      i += 1;
      setStep(
        i >= steps ? null : Math.round(start - ((start - value) * i) / steps),
      );
      if (i >= steps) window.clearInterval(timer);
    }, 34);
    return () => {
      window.clearInterval(timer);
      setStep(null);
    };
  }, [value]);
  const shown = step ?? value;
  if (!value && step === null)
    return <span className="badge zero" aria-hidden="true" />;
  return (
    <span
      className="badge"
      aria-hidden="true"
      data-testid="staff-notifications-badge"
    >
      <span className="roll" key={shown}>
        <bdi dir="ltr">{badgeText(shown)}</bdi>
      </span>
    </span>
  );
}

/** Confirm before marking everything read. */
export function ConfirmPopover({
  anchor,
  count,
  lang,
  onCancel,
  onConfirm,
}: {
  anchor: HTMLElement;
  count: number;
  lang: Lang;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const c = copyFor(lang);
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const r = anchor.getBoundingClientRect();
    const w = 320;
    let left = lang === 'ar' ? r.left : r.right - w;
    left = Math.max(12, Math.min(window.innerWidth - w - 12, left));
    let top = r.bottom + 8;
    if (top + 190 > window.innerHeight) top = Math.max(12, r.top - 190);
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.querySelector<HTMLButtonElement>('[data-cf=no]')?.focus();
  }, [anchor, lang]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        onCancel();
      }
    };
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [onCancel]);
  return createPortal(
    <div
      className="pr cpop"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      ref={ref}
      role="alertdialog"
      aria-labelledby="pr-cp-t"
      aria-describedby="pr-cp-s"
      data-pr-layer
    >
      <h3 id="pr-cp-t">{fill(c.cf_t, { n: plural(count, 'prio', lang) })}</h3>
      <p id="pr-cp-s">{c.cf_s}</p>
      <div className="row2">
        <button type="button" className="btn" data-cf="no" onClick={onCancel}>
          {c.cancel}
        </button>
        <button type="button" className="btn primary" onClick={onConfirm}>
          {c.cf_ok}
        </button>
      </div>
    </div>,
    document.body,
  );
}
