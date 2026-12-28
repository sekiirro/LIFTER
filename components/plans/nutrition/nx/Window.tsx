'use client';

/*
 * A window over the lab. The page behind it is covered, dimmed and out of focus, and it is not told to change: holding
 * a page with "pointer-events" or a native modal makes the browser work out the style of every element in it again,
 * twice. The cover takes the presses, the keyboard is kept inside, and screen readers are told what is behind.
 * On a phone it is a sheet: it rises from the bottom and can be pulled down.
 */
import {
  DismissableLayer as Layer,
  FocusScope as Scope,
} from 'radix-ui/internal';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { reduced } from './motion';
import { useLabStore } from './store';

const OUT = 200;

export function Window({
  title,
  description,
  onClose,
  children,
  footer,
  wide,
  sheet,
  stage,
  onEscape,
  fits,
}: {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  sheet?: boolean;
  /** Which step it is on. A new step is the same window: it takes the size of what it now holds. */
  stage?: string;
  /** Escape was for something inside: true keeps the window open. */
  onEscape?: () => boolean;
  /** Something in it arrived. The window grows for it instead of jumping. */
  fits?: string;
}) {
  const lab = useLabStore();
  const { locale } = lab.get().init;
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const going = useRef(false);
  const close = (after = OUT) => {
    if (going.current) return;
    going.current = true;
    setLeaving(true);
    window.setTimeout(onClose, reduced() ? 0 : after);
  };

  /* What is behind stays as it is on screen, and is out of reach for a screen reader. */
  useEffect(() => {
    const hidden: Element[] = [];
    for (const node of document.body.children) {
      if (
        node.hasAttribute('aria-hidden') ||
        node.contains(body.current) ||
        /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(node.tagName)
      )
        continue;
      node.setAttribute('aria-hidden', 'true');
      hidden.push(node);
    }
    return () => hidden.forEach((node) => node.removeAttribute('aria-hidden'));
  }, []);

  const tall = useRef(0);
  const is = `${stage}|${fits}`;
  const was = useRef(is);
  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const from = tall.current;
    tall.current = node.offsetHeight;
    if (was.current === is) return;
    was.current = is;
    if (!from || reduced() || Math.abs(from - tall.current) < 2) return;
    node.animate(
      [{ blockSize: `${from}px` }, { blockSize: `${tall.current}px` }],
      { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }, [is]);
  useEffect(() => {
    const node = body.current;
    if (!node) return;
    const watch = new ResizeObserver(() => {
      if (!node.getAnimations().length) tall.current = node.offsetHeight;
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const pull = (event: React.PointerEvent<HTMLElement>) => {
    const panel = body.current;
    if (!panel || !sheet) return;
    const from = event.clientY;
    const began = performance.now();
    let last = 0;
    const move = (next: PointerEvent) => {
      last = Math.max(0, next.clientY - from);
      panel.style.transition = 'none';
      panel.style.transform = `translateY(${last}px)`;
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      const speed = last / Math.max(1, performance.now() - began);
      panel.style.transition = '';
      if (last > panel.offsetHeight * 0.35 || speed > 0.55) {
        panel.style.transform = 'translateY(100%)';
        close(240);
      } else panel.style.transform = '';
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return createPortal(
    <>
      <div className="nx-veil" data-leaving={leaving || undefined} />
      <Scope.FocusScope
        asChild
        loop
        trapped
        onMountAutoFocus={(event) => {
          // Land on what the window is for: its marked field, or the window itself, never the close button.
          event.preventDefault();
          const panel = body.current;
          // On a phone a focused field raises the keyboard over the very list the window is for.
          (
            panel?.querySelector<HTMLElement>(
              sheet ? '[autofocus]' : '[autofocus], [data-first]',
            ) ?? panel
          )?.focus({ preventScroll: true });
        }}
      >
        <Layer.DismissableLayer
          ref={body}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${id}t`}
          aria-describedby={description ? `${id}d` : undefined}
          className="nx nx-window"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-wide={wide || undefined}
          data-sheet={sheet || undefined}
          data-leaving={leaving || undefined}
          tabIndex={-1}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            if (!onEscape?.()) close();
          }}
          onPointerDownOutside={(event) => {
            const press = event.detail.originalEvent;
            // A right click, or Ctrl with a click on a Mac, asks for a menu, not for the window to go.
            if (press.button === 2 || (press.button === 0 && press.ctrlKey))
              return;
            event.preventDefault();
            close();
          }}
          onFocusOutside={(event) => event.preventDefault()}
        >
          <header onPointerDown={pull}>
            {sheet && <i className="nx-pull" aria-hidden />}
            <div>
              <h2 id={`${id}t`}>{title}</h2>
              {description && <p id={`${id}d`}>{description}</p>}
            </div>
            <button
              type="button"
              className="nx-icon"
              aria-label={lab.t('اقفل', 'Close')}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => close()}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path
                  d="M3.5 3.5l9 9m0-9l-9 9"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>
          <div className="nx-window-body" key={stage}>
            {children}
          </div>
          {footer && <footer>{footer}</footer>}
        </Layer.DismissableLayer>
      </Scope.FocusScope>
    </>,
    document.body,
  );
}
