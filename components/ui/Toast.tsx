'use client';

/*
 * The product's one way to say something small in passing. A success says that something is done; a warning asks for a
 * second look and never stands in for a check: whatever must stop a person stays on the page.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons/Icon';
import styles from './Toast.module.css';

type WarningOptions = {
  /** What to do about it, in one short sentence. */
  detail?: string;
  /** Said again while it is still on screen, a warning with the same key stays where it is. */
  key?: string;
  /** What it is about. It stands beside that, so it never covers it or the button under it. */
  beside?: Element | null;
  /** What stays free when there is no room beside it: the buttons at its foot. */
  clear?: Element | null;
};
type ToastApi = {
  success: (message: string) => void;
  warning: (message: string, options?: WarningOptions) => void;
  /** Takes it away before its time, when what it said is no longer true. Without a key, whatever is shown. */
  dismiss: (key?: string) => void;
};
type Toast = {
  id: number;
  tone: 'success' | 'warning';
  message: string;
  detail?: string;
  key?: string;
  /** Where it stands, when that is not its usual place. */
  place?: CSSProperties;
};
const LIFE = { success: 5000, warning: 6000 };
/** As long as leaving takes in Toast.module.css. */
const LEAVING = 180;

const noChange = () => () => {};
/** Room for the widest warning: 23rem. */
const WIDEST = 368;
const GAP = 12;
/**
 * Just past the far edge of what it is about. Without room for it there it rises over the buttons it must leave free.
 * A phone has one place for it, and that is in the styles.
 */
function placeOf(
  beside: Element | null | undefined,
  clear: Element | null | undefined,
): CSSProperties | undefined {
  if (!beside || window.innerWidth < 768) return undefined;
  const rect = beside.getBoundingClientRect();
  const rtl = document.documentElement.dir === 'rtl';
  const at = GAP + (rtl ? window.innerWidth - rect.left : rect.right);
  if (at + WIDEST + GAP <= window.innerWidth)
    return { insetInlineStart: at, marginInlineStart: 0 };
  return clear
    ? {
        insetBlockEnd:
          window.innerHeight - clear.getBoundingClientRect().top + GAP,
      }
    : undefined;
}
const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({
  children,
  dismissLabel,
  placement = 'corner',
}: {
  children: ReactNode;
  dismissLabel: string;
  /** Beside the reading edge, or in the middle for a tool that fills the window. */
  placement?: 'corner' | 'middle';
}) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** Asked for again while it was shown: it stays, and its time starts over. */
  const [again, setAgain] = useState(0);
  const shown = useRef<Toast | null>(null);
  const nextId = useRef(0);
  const timing = useRef({ id: '', remaining: 0 });
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const paused = hovered || focused || hidden;

  const say = useCallback((next: Omit<Toast, 'id'>) => {
    const now = shown.current;
    setLeaving(false);
    setAgain((n) => n + 1);
    if (
      now &&
      next.key &&
      now.key === next.key &&
      now.message === next.message &&
      now.detail === next.detail
    )
      return;
    shown.current = { ...next, id: ++nextId.current };
    setToast(shown.current);
  }, []);
  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => say({ tone: 'success', message }),
      warning: (message, { beside, clear, ...options } = {}) =>
        say({
          tone: 'warning',
          message,
          ...options,
          place: placeOf(beside, clear),
        }),
      dismiss: (key) => {
        if (shown.current && (!key || shown.current.key === key))
          setLeaving(true);
      },
    }),
    [say],
  );

  useEffect(() => {
    const read = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, []);
  useEffect(() => {
    if (!toast || paused || leaving) return;
    const id = `${toast.id}:${again}`;
    if (timing.current.id !== id)
      timing.current = { id, remaining: LIFE[toast.tone] };
    const started = Date.now();
    const timeout = window.setTimeout(
      () => setLeaving(true),
      timing.current.remaining,
    );
    return () => {
      window.clearTimeout(timeout);
      timing.current.remaining = Math.max(
        0,
        timing.current.remaining - (Date.now() - started),
      );
    };
  }, [toast, paused, leaving, again]);
  useEffect(() => {
    if (!leaving) return;
    const timeout = window.setTimeout(() => {
      shown.current = null;
      setToast(null);
      setLeaving(false);
      setHovered(false);
      setFocused(false);
    }, LEAVING);
    return () => window.clearTimeout(timeout);
  }, [leaving]);

  /* In the middle it has to be seen over a sheet or a window, and those are drawn at the end of the page. */
  const layer = useSyncExternalStore(
    noChange,
    () => (placement === 'middle' ? document.body : null),
    () => null,
  );
  const card = (
    <div
      className={[styles.container, toast && !leaving && styles.visible]
        .filter(Boolean)
        .join(' ')}
      data-toast={toast?.tone}
      data-placement={placement}
      style={toast?.place}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
    >
      {toast && (
        <span key={toast.id} className={styles.mark} aria-hidden>
          <Icon name={toast.tone === 'warning' ? 'alert-triangle' : 'check'} />
        </span>
      )}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="toast-region"
      >
        {toast && (
          <span key={toast.id} className={styles.words}>
            {toast.message}
            {toast.detail && <small> {toast.detail}</small>}
          </span>
        )}
      </div>
      {toast && (
        <button
          type="button"
          className={styles.dismiss}
          aria-label={dismissLabel}
          data-testid="toast-dismiss"
          onClick={() => setLeaving(true)}
        >
          <Icon name="x" />
        </button>
      )}
    </div>
  );
  return (
    <ToastContext.Provider value={api}>
      {children}
      {layer === null ? card : createPortal(card, layer)}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast requires ToastProvider');
  return api;
}
