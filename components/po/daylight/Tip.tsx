'use client';

/** A short explanation that grows out of what it explains. It waits a moment the first time and not at all right after. */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  cloneElement,
} from 'react';

let warm = 0;
export function Tip({
  text,
  children,
  wide,
  side = 'below',
}: {
  text: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  wide?: boolean;
  side?: 'below' | 'above' | 'end';
}) {
  const id = useId();
  const [on, setOn] = useState(false);
  const wait = useRef(0);
  const show = (now: boolean) => {
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(
      () => {
        setOn(true);
      },
      now || performance.now() - warm < 400 ? 0 : 420,
    );
  };
  const hide = () => {
    window.clearTimeout(wait.current);
    if (on) warm = performance.now();
    setOn(false);
  };
  useEffect(() => () => window.clearTimeout(wait.current), []);
  return (
    <span
      className="dl-tip-at"
      data-side={side}
      onPointerEnter={(e) => e.pointerType !== 'touch' && show(false)}
      onPointerLeave={hide}
      onFocus={(e) =>
        (e.target as HTMLElement).matches(':focus-visible') && show(true)
      }
      onBlur={hide}
      onPointerDown={(e) =>
        wide && e.pointerType === 'touch' ? (on ? hide() : show(true)) : hide()
      }
      onKeyDown={(e) => {
        if (e.key === 'Escape' && on) {
          e.stopPropagation();
          hide();
        }
      }}
    >
      {cloneElement(children, { 'aria-describedby': on ? id : undefined })}
      <span
        id={id}
        role="tooltip"
        className="dl-tip"
        data-on={on || undefined}
        data-wide={wide || undefined}
      >
        {text}
      </span>
    </span>
  );
}
