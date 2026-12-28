'use client';

/* Small shared pieces of the lab: tips with their shortcut, menus, number fields, switches and marks. */
import {
  Apple,
  Check,
  CloudSun,
  Dumbbell,
  Moon,
  MoonStar,
  Sun,
  Sunrise,
  Utensils,
} from 'lucide-react';
import { DropdownMenu, Slot, Tooltip } from 'radix-ui';
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithRef,
  type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { mealKind, type MealKind } from '../../../../lib/nutrition-lab/meals';
import {
  readAmount,
  toQuantityString,
} from '../../../../lib/nutrition-lab/text';
import { comboNow } from './keys';
import { LabContext, useLabStore } from './store';

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

const mac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const never = () => () => {};
/** The key a button has for this coach: the usual one, their own, or none. */
function useComboNow(usual: string): string | null {
  const lab = useContext(LabContext);
  return useSyncExternalStore(
    lab?.subscribe ?? never,
    () => (lab ? comboNow(usual, lab.get().settings) : usual),
    () => (lab ? comboNow(usual, lab.first().settings) : usual),
  );
}

/** "mod+z" becomes ⌘Z or Ctrl Z. Keys keep their Latin letters in Arabic, as on the keyboard. */
export function Keys({ combo: usual }: { combo: string }) {
  const combo = useComboNow(usual);
  return combo ? <KeyCaps combo={combo} /> : null;
}
/** Exactly the keys it is given. */
export function KeyCaps({ combo }: { combo: string }) {
  const names: Record<string, string> = {
    mod: mac() ? '⌘' : 'Ctrl',
    alt: mac() ? '⌥' : 'Alt',
    shift: '⇧',
    enter: '↵',
    up: '↑',
    down: '↓',
    esc: 'Esc',
    del: 'Del',
    space: 'Space',
  };
  return (
    <span className="nx-keys" dir="ltr" aria-hidden>
      {combo.split('+').map((key) => (
        <kbd key={key}>{names[key] ?? key.toUpperCase()}</kbd>
      ))}
    </span>
  );
}

export function Tip({
  label,
  title,
  combo,
  side = 'bottom',
  children,
}: {
  label: ReactNode;
  /** With a title it is a small note: the name first, then what it means. */
  title?: ReactNode;
  combo?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="nx-tip"
          data-rich={title ? '' : undefined}
          side={side}
          sideOffset={title ? 9 : 6}
          collisionPadding={8}
        >
          {title && <b>{title}</b>}
          {title ? <span>{label}</span> : label}
          {combo && <Keys combo={combo} />}
          {title && <Tooltip.Arrow width={12} height={6} />}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/**
 * For what is the first thing to read in a page that just opened: it has the keyboard once, when it appears. A ref
 * callback that focuses runs again on every redraw, and takes the keyboard out of the field someone is typing in.
 */
export function useArrival<T extends HTMLElement>() {
  const node = useRef<T>(null);
  useEffect(() => node.current?.focus({ preventScroll: true }), []);
  return node;
}

export function IconButton({
  label,
  combo,
  side,
  children,
  className,
  ...rest
}: {
  label: string;
  combo?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
} & ComponentPropsWithRef<'button'>) {
  return (
    <Tip label={label} combo={combo} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cx('nx-icon', className)}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
}

export type MenuItem =
  | {
      id: string;
      label: ReactNode;
      icon?: ReactNode;
      combo?: string;
      hint?: ReactNode;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      /** What would be lost. The row says it first, in its own place, and acts on the second press. */
      confirm?: { label: ReactNode; hint: ReactNode };
      run: () => void;
    }
  | { id: string; heading: ReactNode }
  | { id: string; line: true }
  | { id: string; label: ReactNode; icon?: ReactNode; items: MenuItem[] };

type Row = Extract<MenuItem, { run: () => void }>;
function MenuRow({
  item,
  onRun,
}: {
  item: Row;
  onRun: (run: () => void) => void;
}) {
  const [asked, setAsked] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!asked) return;
    // The answer stands where the question was, so it waits out a double press.
    const timer = window.setTimeout(() => setArmed(true), 350);
    return () => window.clearTimeout(timer);
  }, [asked]);
  const asking = asked && item.confirm;
  return (
    <DropdownMenu.Item
      className="nx-menu-item"
      data-danger={item.danger || undefined}
      data-asking={asking ? '' : undefined}
      disabled={item.disabled}
      onSelect={(event) => {
        if (item.confirm && !armed) {
          event.preventDefault();
          setAsked(true);
          return;
        }
        onRun(item.run);
      }}
    >
      <span className="nx-menu-icon">
        {item.checked ? <Check size={16} strokeWidth={2.4} /> : item.icon}
      </span>
      <span className="nx-menu-words" key={asking ? 'ask' : 'say'}>
        {asking ? item.confirm!.label : item.label}
        {(asking || item.hint) && (
          <small>{asking ? item.confirm!.hint : item.hint}</small>
        )}
      </span>
      {item.combo && !asking && <Keys combo={item.combo} />}
    </DropdownMenu.Item>
  );
}

function MenuRows({
  items,
  onRun,
}: {
  items: MenuItem[];
  onRun: (run: () => void) => void;
}) {
  return items.map((item) => {
    if ('line' in item)
      return <DropdownMenu.Separator key={item.id} className="nx-menu-line" />;
    if ('heading' in item)
      return (
        <DropdownMenu.Label key={item.id} className="nx-menu-head">
          {item.heading}
        </DropdownMenu.Label>
      );
    if ('items' in item)
      return (
        <DropdownMenu.Sub key={item.id}>
          <DropdownMenu.SubTrigger className="nx-menu-item">
            <span className="nx-menu-icon">{item.icon}</span>
            <span className="nx-menu-words">{item.label}</span>
            <span className="nx-menu-more" aria-hidden />
          </DropdownMenu.SubTrigger>
          <DropdownMenu.Portal>
            <DropdownMenu.SubContent
              className="nx-menu"
              sideOffset={4}
              alignOffset={-6}
              collisionPadding={8}
            >
              <MenuRows items={item.items} onRun={onRun} />
            </DropdownMenu.SubContent>
          </DropdownMenu.Portal>
        </DropdownMenu.Sub>
      );
    return <MenuRow key={item.id} item={item} onRun={onRun} />;
  });
}

/** What is in a menu is worked out when it opens: every food has one, and a long week has two hundred foods. */
export type MenuItems = MenuItem[] | (() => MenuItem[]);
function MenuBody({
  items,
  onRun,
}: {
  items: MenuItems;
  onRun: (run: () => void) => void;
}) {
  return (
    <MenuRows
      items={typeof items === 'function' ? items() : items}
      onRun={onRun}
    />
  );
}

/** A command may move focus itself; the menu must not pull it back. */
function useRunner() {
  const ran = useRef(false);
  return {
    onOpenChange: () => {
      ran.current = false;
    },
    onRun: (run: () => void) => {
      ran.current = true;
      requestAnimationFrame(run);
    },
    onCloseAutoFocus: (event: Event) => {
      if (ran.current) event.preventDefault();
    },
  };
}

const edge = (within?: string) =>
  within && typeof document !== 'undefined'
    ? (document.querySelector(within) ?? undefined)
    : undefined;

export function Menu({
  trigger,
  items,
  align = 'end',
  label,
  within,
  onOpen,
}: {
  trigger: ReactNode;
  items: MenuItems;
  align?: 'start' | 'end' | 'center';
  label?: string;
  /** The menu keeps inside this part of the page while there is room. */
  within?: string;
  onOpen?: () => void;
}) {
  const lab = useLabStore();
  const dir = lab.get().init.locale === 'ar' ? 'rtl' : 'ltr';
  const { onRun, onOpenChange, onCloseAutoFocus } = useRunner();
  return (
    <DropdownMenu.Root
      dir={dir}
      modal={false}
      onOpenChange={(open) => {
        onOpenChange();
        if (open) onOpen?.();
      }}
    >
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="nx-menu"
          align={align}
          sideOffset={6}
          collisionBoundary={edge(within)}
          collisionPadding={within ? 0 : 8}
          aria-label={label}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <MenuBody items={items} onRun={onRun} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * The same menu where the pointer is: right click, a long press, or the menu key. It opens towards the end of the line,
 * so in Arabic it falls to the left of the hand. `under` hangs it from the thing itself instead.
 */
export function RightClick({
  children,
  items,
  label,
  under,
  within,
  onOpen,
}: {
  children: ReactNode;
  items: () => MenuItem[];
  label?: string;
  under?: boolean;
  within?: string;
  onOpen?: () => void;
}) {
  const lab = useLabStore();
  const dir = lab.get().init.locale === 'ar' ? 'rtl' : 'ltr';
  const [at, setAt] = useState<{
    x: number;
    y: number;
    n: number;
    list: MenuItem[];
  } | null>(null);
  const [open, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const { onRun, onOpenChange, onCloseAutoFocus } = useRunner();
  const show = (node: Element, point: { x: number; y: number } | null) => {
    const box = node.getBoundingClientRect();
    back.current = document.activeElement as HTMLElement | null;
    const edge = {
      x: dir === 'rtl' ? box.right : box.left,
      y: box.bottom + 4,
    };
    setAt((was) => ({
      ...(under || !point ? edge : point),
      n: (was?.n ?? 0) + 1,
      list: items(),
    }));
    setOpen(true);
    onOpenChange();
    onOpen?.();
  };
  const hold = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') return;
    const node = event.currentTarget;
    const start = { x: event.clientX, y: event.clientY };
    /* The finger that opened the menu does not also press what is under it. */
    const swallow = (click: Event) => {
      click.preventDefault();
      click.stopPropagation();
    };
    let shown = false;
    const timer = window.setTimeout(() => {
      shown = true;
      window.addEventListener('click', swallow, true);
      show(node, start);
    }, 460);
    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - start.x, next.clientY - start.y) > 8) end();
    };
    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (shown)
        window.setTimeout(
          () => window.removeEventListener('click', swallow, true),
          60,
        );
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  return (
    <>
      <Slot.Root
        onPointerDown={hold}
        onContextMenu={(event: React.MouseEvent<HTMLElement>) => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          const { pointerType } = event.nativeEvent as PointerEvent;
          // A long press has already answered; the menu key has no place of its own.
          if (pointerType === 'touch' || pointerType === 'pen') return;
          show(
            event.currentTarget,
            event.button === 2 || event.ctrlKey
              ? { x: event.clientX, y: event.clientY }
              : null,
          );
        }}
      >
        {children}
      </Slot.Root>
      {at && (
        <DropdownMenu.Root
          key={at.n}
          dir={dir}
          modal={false}
          open={open}
          onOpenChange={setOpen}
        >
          {createPortal(
            <DropdownMenu.Trigger asChild>
              <span
                aria-hidden
                style={{ position: 'fixed', left: at.x, top: at.y }}
              />
            </DropdownMenu.Trigger>,
            document.body,
          )}
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="nx-menu"
              align="start"
              sideOffset={2}
              collisionBoundary={edge(within)}
              collisionPadding={within ? 0 : 8}
              aria-label={label}
              onCloseAutoFocus={(event) => {
                onCloseAutoFocus(event);
                if (event.defaultPrevented) return;
                event.preventDefault();
                back.current?.focus({ preventScroll: true });
              }}
            >
              <MenuRows items={at.list} onRun={onRun} />
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  label: string;
  size?: 'sm';
}) {
  const box = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const active = box.current?.querySelector<HTMLElement>(
        '[aria-checked="true"]',
      );
      if (!active || !thumb.current) return;
      thumb.current.style.width = `${active.offsetWidth}px`;
      thumb.current.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    place();
    const watch = new ResizeObserver(place);
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, [value, options.length]);
  return (
    <div
      ref={box}
      className="nx-seg"
      data-size={size}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        const step =
          event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
              ? -1
              : 0;
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const by = rtl && event.key.match(/Left|Right/) ? -step : step;
        const list = options.filter((option) => !option.disabled);
        const at = list.findIndex((option) => option.value === value);
        const next = list[(at + by + list.length) % list.length]!;
        onChange(next.value);
        requestAnimationFrame(() =>
          box.current
            ?.querySelector<HTMLElement>('[aria-checked="true"]')
            ?.focus(),
        );
      }}
    >
      <span ref={thumb} className="nx-seg-thumb" aria-hidden />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          title={option.title}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="nx-switch"
      onClick={() => onChange(!checked)}
    >
      <span>{children}</span>
      <i aria-hidden />
    </button>
  );
}

/**
 * A number that is saved while it is typed. Arrows step, Enter goes on, Escape brings back what was there.
 * An unusable value is shown as such and never reaches the plan.
 */
export function NumberField({
  value,
  onValue,
  step = 5,
  label,
  onNext,
  className,
  allowEmpty,
  grouped,
  placeholder,
  ...rest
}: {
  value: string;
  onValue: (value: string) => void;
  step?: number;
  label: string;
  onNext?: (back: boolean) => void;
  allowEmpty?: boolean;
  /** Reads as 2,050 at rest and as 2050 while it is being edited. */
  grouped?: boolean;
} & Omit<ComponentPropsWithRef<'input'>, 'value' | 'step'>) {
  const [text, setText] = useState<string | null>(null);
  const first = useRef(value);
  const [editing, setEditing] = useState(false);
  const shown =
    text ??
    (grouped && !editing && Number(value) >= 1000
      ? Number(value).toLocaleString('en-US')
      : value);
  const bad =
    text !== null && readAmount(text) === null && !(allowEmpty && !text.trim());
  const commit = (next: string) => {
    setText(next);
    const amount = readAmount(next);
    if (amount !== null) {
      const clean = toQuantityString(amount);
      if (clean !== value) onValue(clean);
    } else if (allowEmpty && !next.trim() && value !== '') onValue('');
  };
  return (
    <input
      {...rest}
      className={cx('nx-num', className)}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint={onNext ? 'next' : 'done'}
      dir="ltr"
      aria-label={label}
      aria-invalid={bad || undefined}
      placeholder={placeholder}
      value={shown}
      onFocus={(event) => {
        first.current = value;
        if (grouped) {
          flushSync(() => setEditing(true));
        }
        event.currentTarget.select();
        rest.onFocus?.(event);
      }}
      onBlur={(event) => {
        setText(null);
        setEditing(false);
        rest.onBlur?.(event);
      }}
      onChange={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          const now = readAmount(shown) ?? 0;
          const by = event.shiftKey ? step * 5 : step;
          const next =
            event.key === 'ArrowUp'
              ? Math.floor(now / by + 1e-9) * by + by
              : Math.ceil(now / by - 1e-9) * by - by;
          if (next > 0) commit(toQuantityString(next));
        } else if (event.key === 'Enter' && onNext) {
          event.preventDefault();
          onNext(event.shiftKey);
        } else if (event.key === 'Escape') {
          event.stopPropagation();
          if (first.current !== value) onValue(first.current);
          setText(null);
          event.currentTarget.blur();
          event.currentTarget.closest<HTMLElement>('[data-row]')?.focus();
        }
      }}
    />
  );
}

/** "Was, now". The arrow follows the reading direction. */
export const To = () => (
  <svg
    className="nx-to nx-mirror"
    viewBox="0 0 14 8"
    width="14"
    height="8"
    aria-hidden
  >
    <path
      d="M1 4h11.5M9.5 1l3 3-3 3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SKY: Record<MealKind, [string, typeof Sun]> = {
  suhoor: ['night', MoonStar],
  breakfast: ['dawn', Sunrise],
  lunch: ['noon', Sun],
  snack: ['day', Apple],
  pre: ['iron', Dumbbell],
  post: ['iron', Dumbbell],
  iftar: ['dusk', Sunrise],
  dinner: ['night', Moon],
  meal: ['plain', Utensils],
};
export const skyOf = (name: { ar: string; en: string }) =>
  SKY[mealKind(name)][0];

/** Each meal carries the light of its hour: the same mark in the list, the sheet and on the phone. */
export function Sky({
  name,
  size = 28,
}: {
  name: { ar: string; en: string };
  size?: number;
}) {
  const [tone, Icon] = SKY[mealKind(name)];
  return (
    <span
      className="nx-sky"
      data-sky={tone}
      style={{ inlineSize: size, blockSize: size }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.56)} strokeWidth={2.1} />
    </span>
  );
}
export { CloudSun };

export { Window } from './Window';

/** A note that opens in place, grows with its text and closes when it is empty. */
export function NoteField({
  id,
  value,
  onValue,
  placeholder,
  label,
  autoFocus,
  onDone,
}: {
  id?: string;
  value: string;
  onValue: (value: string) => void;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const own = useId();
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const shown = busy ? text : value;
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || CSS.supports('field-sizing', 'content')) return;
    node.style.height = '0';
    node.style.height = `${node.scrollHeight}px`;
  }, [shown]);
  useEffect(() => {
    if (autoFocus) field.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <textarea
      id={id ?? own}
      ref={field}
      className="nx-note"
      rows={1}
      dir="auto"
      maxLength={2000}
      aria-label={label}
      placeholder={placeholder}
      value={shown}
      onFocus={() => {
        setText(value);
        setBusy(true);
      }}
      onBlur={() => {
        setBusy(false);
        onDone?.();
      }}
      onChange={(event) => {
        setText(event.currentTarget.value);
        onValue(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' ||
          (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
        ) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
