'use client';

import { DropdownMenu, Popover } from 'radix-ui';
import {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import type { Lang } from '../../../lib/releases/model';

type B = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: 'main' | 'tint' | 'soft' | 'quiet' | 'danger' | 'warm';
  icon?: ReactNode;
};
export const Btn = forwardRef<HTMLButtonElement, B>(function Btn(
  { look = 'soft', icon, className = '', children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`rd-btn rd-${look} ${className}`}
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
});
export const Tool = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }
>(function Tool({ label, className = '', children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={`rd-tool ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});

/** One of a few, moved through with the arrow keys. */
export function Tray<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; name?: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`rd-tray ${className}`}
    >
      {options.map((o) => (
        <label
          key={o.value}
          data-on={o.value === value || undefined}
          title={o.name}
        >
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
            aria-label={o.name}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

export function Pop({
  open,
  onOpenChange,
  trigger,
  children,
  lang,
  label,
  side = 'bottom',
  align = 'start',
  wide,
}: {
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  lang: Lang;
  label: string;
  side?: 'bottom' | 'top' | 'left' | 'right';
  align?: 'start' | 'end' | 'center';
  wide?: boolean;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="rd rd-pop"
          data-wide={wide || undefined}
          aria-label={label}
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          lang={lang}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export type Act = {
  label: string;
  hint?: string;
  onSelect: () => void;
  danger?: boolean;
  icon?: ReactNode;
  off?: boolean;
};
export function Menu({
  trigger,
  items,
  lang,
  align = 'end',
  title,
  open,
  onOpen,
  gallery,
}: {
  trigger: ReactNode;
  items: Act[];
  lang: Lang;
  align?: 'start' | 'end';
  title?: string;
  open?: boolean;
  onOpen?: (o: boolean) => void;
  /** Each choice is shown with its picture. */ gallery?: boolean;
}) {
  return (
    <DropdownMenu.Root
      open={open}
      onOpenChange={onOpen}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      modal={false}
    >
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="rd rd-menu"
          data-gallery={gallery || undefined}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          lang={lang}
        >
          {title ? <DropdownMenu.Label>{title}</DropdownMenu.Label> : null}
          {items.map((i) => (
            <DropdownMenu.Item
              key={i.label}
              onSelect={i.onSelect}
              disabled={i.off}
              data-danger={i.danger || undefined}
            >
              {i.icon}
              <span>
                {i.label}
                {i.hint ? <small>{i.hint}</small> : null}
              </span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Words that can be typed in where they are read. Plain text only. */
/** What stands in the line, as it is kept. */
const loose = (v: string) => v.replace(/\n$/, '').replaceAll('\u2011', '-');
/** "check-ins" stays in one piece, as it does when it is read. The length is the same, so the caret stays where it is. */
const solid = (v: string) => v.replace(/(\w)-(?=\w)/g, '$1\u2011');
export function EditText({
  value,
  onChange,
  label,
  placeholder,
  prompt,
  ghost,
  lang,
  many,
  onKeyDown,
  onFocus,
  refAs,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
  /** Shown instead of the ghost while the hand is on it. */ prompt?: string;
  /** The placeholder is what stands here in the other language. */ ghost?: Lang;
  lang: Lang;
  many?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onFocus?: () => void;
  refAs?: (el: HTMLElement | null) => void;
  className?: string;
}) {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (el.current && loose(el.current.innerText) !== value)
      el.current.textContent = solid(value);
  }, [value]);
  return (
    <span
      ref={(node) => {
        el.current = node;
        refAs?.(node);
      }}
      className={`rd-edit ${className}`}
      role="textbox"
      aria-multiline={many || undefined}
      aria-label={label}
      aria-placeholder={placeholder}
      data-ph={placeholder}
      data-ask={prompt}
      data-ghost={ghost}
      data-empty={value.trim() === '' || undefined}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      lang={lang}
      tabIndex={0}
      onFocus={() => {
        onFocus?.();
      }}
      onInput={(e) =>
        onChange(loose((e.currentTarget as HTMLElement).innerText))
      }
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        // Leaves the line. What was typed is already saved, so it is never taken away; Ctrl+Z does that.
        if (e.key === 'Escape') (e.currentTarget as HTMLElement).blur();
        else if (e.key === 'Enter' && !many) e.preventDefault();
        onKeyDown?.(e);
      }}
    />
  );
}

export function useSize<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!node) return;
    const read = () => setWidth(node.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, width] as const;
}
export function useMedia(query: string) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const read = () => setOn(m.matches);
    read();
    m.addEventListener('change', read);
    return () => m.removeEventListener('change', read);
  }, [query]);
  return on;
}
