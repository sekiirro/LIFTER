'use client';

// 21st @geekles007 Select. Keep the pill-to-card morph and staggered option rows.
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import * as Primitive from '@radix-ui/react-select';
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from 'motion/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export type SelectOption = {
  value: string;
  label: string;
  /** Optional rich label (e.g. bidi-isolated Latin text inside RTL); `label` stays plain text for aria/typeahead. */
  labelNode?: ReactNode;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

type Props = {
  label: string;
  placeholder?: string;
  closeLabel: string;
  data: readonly SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  dir?: 'ltr' | 'rtl';
  name?: string;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  maxVisibleOptions?: number;
  showingCountText?: (shown: number, total: number) => string;
  noMatchesText?: string;
  triggerClassName?: string;
  appearance?: 'menu';
};

/**
 * Radix hides everything outside the open listbox with aria-hidden. Those
 * subtrees still contain focusable controls (axe aria-hidden-focus), so make
 * them inert for as long as the listbox is open and restore them on close.
 */
export function useInertWhileOpen(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const marked = new Set<HTMLElement>();
    const FOCUSABLE =
      'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
    const apply = () => {
      document
        .querySelectorAll<HTMLElement>('[aria-hidden="true"]')
        .forEach((el) => {
          if (
            marked.has(el) ||
            el.hasAttribute('inert') ||
            el.hasAttribute('data-radix-select-native') ||
            el.closest('[inert]') ||
            el.querySelector('[role="listbox"]') ||
            (!el.matches(FOCUSABLE) && el.querySelector(FOCUSABLE) === null)
          )
            return;
          el.setAttribute('inert', '');
          marked.add(el);
        });
    };
    apply();
    // Radix applies aria-hidden after the listbox mounts, so keep watching.
    const observer = new MutationObserver(apply);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['aria-hidden'],
      childList: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      marked.forEach((el) => el.removeAttribute('inert'));
    };
  }, [open]);
}

const noopSubscribe = () => () => {};

function useHydratedReducedMotion() {
  const reduced = useReducedMotion() ?? false;
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  return mounted ? reduced : false;
}

export function Select({
  label,
  placeholder,
  closeLabel,
  data,
  value,
  defaultValue,
  onChange,
  dir,
  name,
  id,
  invalid,
  describedBy,
  disabled,
  searchable = false,
  searchPlaceholder,
  maxVisibleOptions,
  showingCountText,
  noMatchesText,
  triggerClassName,
  appearance,
}: Props) {
  const reduce = useHydratedReducedMotion();
  const compactMenu = appearance === 'menu';
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState(defaultValue ?? '');
  const [query, setQuery] = useState('');
  useInertWhileOpen(open);
  const currentValue = value ?? internal;
  const selected = data.find((item) => item.value === currentValue);
  const normalizedQuery = searchable ? query.trim().toLowerCase() : '';
  const filtered = normalizedQuery
    ? data.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
    : data;
  const limit =
    maxVisibleOptions && maxVisibleOptions > 0 ? maxVisibleOptions : null;
  const visible = (() => {
    if (!limit || filtered.length <= limit) return filtered;
    const sliced = filtered.slice(0, limit);
    if (
      selected &&
      !normalizedQuery &&
      !sliced.some((item) => item.value === selected.value)
    ) {
      return [selected, ...sliced.slice(0, limit - 1)];
    }
    return sliced;
  })();
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) setQuery('');
  };
  return (
    <MotionConfig
      reducedMotion="user"
      transition={
        reduce
          ? { duration: 0 }
          : { type: 'spring', stiffness: 300, damping: 25 }
      }
    >
      <Primitive.Root
        name={name}
        dir={dir}
        disabled={disabled}
        value={currentValue}
        open={open}
        onOpenChange={handleOpenChange}
        onValueChange={(next) => {
          setInternal(next);
          onChange?.(next);
        }}
      >
        <Primitive.Trigger
          asChild
          id={id}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          aria-label={selected ? `${label} · ${selected.label}` : label}
        >
          <motion.button
            whileTap={reduce ? undefined : { scale: 0.95 }}
            className={cn(
              'flex min-h-11 w-full items-center justify-between gap-3 rounded-full border border-input bg-background px-3 py-1 text-start text-foreground',
              triggerClassName,
            )}
          >
            <Primitive.Value placeholder={placeholder ?? label}>
              {selected && <SelectItem item={selected} />}
            </Primitive.Value>
            <Primitive.Icon asChild>
              <ChevronDown size={18} aria-hidden />
            </Primitive.Icon>
          </motion.button>
        </Primitive.Trigger>
        <AnimatePresence>
          {open && (
            <Primitive.Portal forceMount>
              <Primitive.Content
                asChild
                position="popper"
                aria-label={label}
                align="start"
                sideOffset={6}
                collisionPadding={12}
              >
                <motion.div
                  data-lifter-brand
                  initial={
                    reduce
                      ? false
                      : compactMenu
                        ? { opacity: 0, scale: 0.97, y: -5 }
                        : { opacity: 0, scale: 0.96, y: -5, borderRadius: 30 }
                  }
                  animate={
                    compactMenu
                      ? { opacity: 1, scale: 1, y: 0 }
                      : { opacity: 1, scale: 1, y: 0, borderRadius: 20 }
                  }
                  exit={
                    reduce
                      ? undefined
                      : compactMenu
                        ? {
                            opacity: 0,
                            scale: 0.98,
                            transition: { duration: 0.15, ease: 'easeOut' },
                          }
                        : { opacity: 0, scale: 0.96, borderRadius: 30 }
                  }
                  style={{
                    transformOrigin:
                      'var(--radix-select-content-transform-origin)',
                  }}
                  className={cn(
                    'z-[var(--z-popover)] max-w-[var(--radix-select-content-available-width)] overflow-hidden bg-grouped-secondary text-foreground shadow-popover',
                    compactMenu
                      ? 'w-[max(var(--radix-select-trigger-width),16rem)] rounded-xl p-1.5 focus-visible:outline-1! focus-visible:outline-separator-opaque! focus-visible:outline-offset-[-1px]!'
                      : 'w-96 rounded-[20px] border border-separator py-2',
                  )}
                >
                  <div
                    aria-hidden
                    className={
                      compactMenu
                        ? 'px-2.5 py-1.5 text-footnote font-semibold text-label-secondary'
                        : 'flex items-center justify-between gap-3 px-4'
                    }
                  >
                    <strong>{label}</strong>
                    {!compactMenu && (
                      <button
                        type="button"
                        aria-label={closeLabel}
                        tabIndex={-1}
                        onClick={() => setOpen(false)}
                        className="grid size-11 place-items-center rounded-full border-0 bg-secondary"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    )}
                  </div>
                  {searchable ? (
                    <div className="px-4 pb-2 pt-1">
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Escape') event.stopPropagation();
                        }}
                        placeholder={searchPlaceholder ?? label}
                        aria-label={searchPlaceholder ?? label}
                        className="min-h-11 w-full rounded-lg border border-[var(--separator)] bg-[var(--bg)] px-3 text-body text-label placeholder:text-label-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tint)]"
                      />
                      {showingCountText &&
                      (filtered.length > visible.length ||
                        normalizedQuery.length > 0) ? (
                        <p className="m-0 pt-1.5 text-footnote text-label-secondary tabular-nums">
                          {showingCountText(visible.length, filtered.length)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <Primitive.Viewport className="max-h-[min(18rem,var(--radix-select-content-available-height))] overflow-auto">
                    {visible.length === 0 && noMatchesText ? (
                      <p className="m-0 px-4 py-3 text-footnote text-label-secondary">
                        {noMatchesText}
                      </p>
                    ) : null}
                    {visible.map((item, index) => (
                      <Primitive.Item
                        key={item.value}
                        value={item.value}
                        textValue={item.label}
                        disabled={item.disabled}
                        asChild
                      >
                        <motion.div
                          initial={
                            reduce || compactMenu
                              ? false
                              : { opacity: 0, y: 10 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            delay: reduce ? 0 : Math.min(index, 6) * 0.035,
                            duration: reduce ? 0 : 0.2,
                          }}
                          className={cn(
                            'flex cursor-default items-center justify-between gap-2 data-[disabled]:opacity-50',
                            compactMenu
                              ? 'min-h-[var(--control-lg)] rounded-lg px-2.5 py-1.5 text-subheadline leading-snug transition-colors focus-visible:outline-1! focus-visible:outline-[var(--label-3)]! focus-visible:outline-offset-[-1px]! data-[state=checked]:bg-fill-quaternary data-[state=checked]:font-semibold data-[highlighted]:bg-fill-secondary [&_strong]:[font-weight:inherit] [@media(pointer:coarse)]:min-h-11'
                              : 'min-h-11 px-4 py-1 focus-visible:outline-offset-[-2px] data-[highlighted]:bg-accent',
                          )}
                        >
                          <Primitive.ItemText>
                            <SelectItem item={item} expanded />
                          </Primitive.ItemText>
                          <Primitive.ItemIndicator
                            className={
                              compactMenu
                                ? 'shrink-0 text-[var(--tint-text)]'
                                : undefined
                            }
                          >
                            {compactMenu ? (
                              <motion.span
                                className="block"
                                initial={
                                  reduce ? false : { opacity: 0, scale: 0.8 }
                                }
                                animate={{ opacity: 1, scale: 1 }}
                              >
                                <Check size={15} strokeWidth={2} aria-hidden />
                              </motion.span>
                            ) : (
                              <Check size={18} aria-hidden />
                            )}
                          </Primitive.ItemIndicator>
                        </motion.div>
                      </Primitive.Item>
                    ))}
                  </Primitive.Viewport>
                </motion.div>
              </Primitive.Content>
            </Primitive.Portal>
          )}
        </AnimatePresence>
      </Primitive.Root>
    </MotionConfig>
  );
}

function SelectItem({
  item,
  expanded,
}: {
  item: SelectOption;
  expanded?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      {item.icon && (
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full border border-input"
        >
          {item.icon}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <strong className="text-sm font-semibold">
          {item.labelNode ?? item.label}
        </strong>
        {expanded && item.description && (
          <>
            {' '}
            <span className="text-xs text-muted-foreground">
              {item.description}
            </span>
          </>
        )}
      </span>
    </span>
  );
}
export default Select;
