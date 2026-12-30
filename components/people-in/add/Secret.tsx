'use client';

/** A password: covered until somebody asks to see it, and covered again when the window goes away. */
import { Copy } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { wordsFor } from '../words';

function useVeil(home: RefObject<HTMLElement | null>, cover = '') {
  const [seen, setSeen] = useState(false);
  const [was, setWas] = useState(cover);
  if (was !== cover) {
    setWas(cover);
    setSeen(false);
  }
  useEffect(() => {
    const el = home.current;
    if (!seen || !el) return;
    const cover = () => setSeen(false);
    const away = () => document.hidden && cover();
    el.addEventListener('close', cover);
    document.addEventListener('visibilitychange', away);
    return () => {
      el.removeEventListener('close', cover);
      document.removeEventListener('visibilitychange', away);
    };
  }, [seen, home]);
  return [seen, useCallback(() => setSeen((v) => !v), [])] as const;
}
function Eye({
  seen,
  onPress,
  l,
}: {
  seen: boolean;
  onPress: () => void;
  l: Locale;
}) {
  const t = wordsFor(l);
  return (
    <button
      type="button"
      className="ad-tool ad-eye"
      aria-label={t.m.showPassword}
      aria-pressed={seen}
      title={seen ? t.m.hide : t.m.show}
      onClick={onPress}
    >
      <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden>
        <path d="M2.100 12.300a1 1 0 0 1 0-.7 10.700 10.700 0 0 1 19.800 0 1 1 0 0 1 0 .7 10.700 10.700 0 0 1-19.800 0" />
        <circle cx="12" cy="12" r="3" />
        <path d="M3 3l18 18" pathLength={1} />
      </svg>
    </button>
  );
}
export function SecretInput({
  home,
  l,
  tools,
  cover,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  home: RefObject<HTMLElement | null>;
  l: Locale;
  /** Covered again whenever this changes. */
  cover: string;
  /** What else can be done with it, after the eye. */
  tools?: ReactNode;
}) {
  const [seen, flip] = useVeil(home, cover);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span className="ad-in" data-secret={seen ? 'seen' : 'covered'}>
      <input
        ref={ref}
        {...input}
        type={seen ? 'text' : 'password'}
        /* The client's, not the reader's own: nothing may fill it in or offer to keep it. */
        autoComplete="new-password"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore
        dir="ltr"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Eye seen={seen} onPress={flip} l={l} />
      {tools}
    </span>
  );
}
export function SecretText({
  home,
  l,
  value,
  onCopy,
}: {
  home: RefObject<HTMLElement | null>;
  l: Locale;
  value: string;
  onCopy: () => void;
}) {
  const t = wordsFor(l);
  const [seen, flip] = useVeil(home);
  return (
    <span className="ad-secret">
      <bdi dir="ltr" key={String(seen)}>
        {seen ? (
          value
        ) : (
          <>
            <span aria-hidden>••••••••</span>
            <span className="sr-only">{t.m.covered}</span>
          </>
        )}
      </bdi>
      <Eye seen={seen} onPress={flip} l={l} />
      <button
        type="button"
        className="ad-tool"
        aria-label={t.copySign}
        title={t.copySign}
        onClick={onCopy}
      >
        <Copy size={17} aria-hidden />
      </button>
    </span>
  );
}
