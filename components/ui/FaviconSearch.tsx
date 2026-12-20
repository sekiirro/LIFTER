'use client';

/*
 * Adapted from 21st.dev @educalvolpz/components/favicon-search (id 28110).
 * Preserves keyboard combobox navigation, spring active-row highlight, staggered entrance,
 * highlighted matched text, skeleton loading rows, and reduced-motion handling while adapting
 * tokens, logical RTL properties, and single clear action to the LIFTER Design System.
 */
import { Search, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

const SPRING_DEFAULT = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.75,
} as const;

const DEFAULT_SKELETON_ROWS = 4;
const STAGGER_DELAY_S = 0.03;
const SKELETON_ROW_IDS = Array.from(
  { length: DEFAULT_SKELETON_ROWS },
  (_, index) => `skeleton-${index}`,
);

export interface FaviconSearchResult {
  id: string;
  title: string;
  description?: string;
  descriptionDir?: 'ltr' | 'rtl' | 'auto';
  favicon?: string;
  monogram?: string;
  badge?: string;
  url?: string;
}

export interface FaviconSearchProps {
  className?: string;
  dir?: 'ltr' | 'rtl';
  disabled?: boolean;
  emptyMessage?: string;
  loadingMessage?: string;
  clearLabel?: string;
  ariaLabel?: string;
  placeholder?: string;
  groupLabel?: string;
  hotkey?: string;
  loading?: boolean;
  maxResults?: number;
  maxLength?: number;
  onClear?: () => void;
  onSelect?: (result: FaviconSearchResult) => void;
  onSubmit?: (value: string) => void;
  onValueChange?: (value: string) => void;
  results: FaviconSearchResult[];
  showShortcut?: boolean;
  value?: string;
}

const getFaviconSrc = (result: FaviconSearchResult): string | undefined => {
  if (result.favicon) return result.favicon;
  if (!result.url) return undefined;
  try {
    const host = new URL(result.url).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  } catch {
    return undefined;
  }
};

const highlightMatch = (text: string, query: string): ReactNode => {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const index = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (index === -1) return text;
  const before = text.slice(0, index);
  const match = text.slice(index, index + trimmed.length);
  const after = text.slice(index + trimmed.length);
  return (
    <>
      {before}
      <mark className="rounded-[var(--radius-xs)] bg-[var(--tinted-blue)] px-0.5 text-[var(--sys-blue-text)]">
        {match}
      </mark>
      {after}
    </>
  );
};

function FaviconTile({ result }: { result: FaviconSearchResult }) {
  const [hasError, setHasError] = useState(false);
  const src = hasError ? undefined : getFaviconSrc(result);

  if (!src) {
    return (
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[var(--tinted-blue)] text-xs font-semibold text-[var(--sys-blue-text)] uppercase"
      >
        {result.monogram || Array.from(result.title.trim())[0] || '—'}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      aria-hidden="true"
      className="size-8 shrink-0 rounded-[9px] object-cover"
      loading="lazy"
      onError={() => setHasError(true)}
      src={src}
    />
  );
}

export default function FaviconSearch({
  results,
  value: valueProp,
  onValueChange,
  onSelect,
  onSubmit,
  onClear,
  loading = false,
  disabled = false,
  dir = 'ltr',
  ariaLabel = 'Search',
  placeholder = 'Search…',
  clearLabel = 'Clear search',
  emptyMessage = 'No results found',
  loadingMessage = 'Loading results…',
  groupLabel = 'Search results',
  showShortcut = false,
  hotkey = 'k',
  maxResults,
  maxLength = 120,
  className,
}: FaviconSearchProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const uid = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isControlled = valueProp !== undefined;
  const [internalValue, setInternalValue] = useState('');
  const value = isControlled ? valueProp : internalValue;

  const [isOpen, setIsOpen] = useState(false);
  const [activeState, setActiveState] = useState<{
    key: string;
    index: number;
  }>({ key: '', index: -1 });
  const resetKey = `${value}:${loading ? '1' : '0'}`;
  const activeIndex =
    activeState.key === resetKey ? activeState.index : -1;
  const setActiveIndex = (
    updater: number | ((prev: number) => number),
  ) => {
    setActiveState((prev) => {
      const current = prev.key === resetKey ? prev.index : -1;
      const next =
        typeof updater === 'function' ? updater(current) : updater;
      return { key: resetKey, index: next };
    });
  };

  const displayedResults =
    typeof maxResults === 'number' ? results.slice(0, maxResults) : results;

  const listboxId = `${uid}-listbox`;
  const activeId =
    activeIndex >= 0 && displayedResults[activeIndex]
      ? `${uid}-option-${activeIndex}`
      : undefined;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!showShortcut) return;
    const handleHotkey = (event: globalThis.KeyboardEvent) => {
      const isMeta = event.metaKey || event.ctrlKey;
      if (isMeta && event.key.toLowerCase() === hotkey.toLowerCase()) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleHotkey);
    return () => document.removeEventListener('keydown', handleHotkey);
  }, [showShortcut, hotkey]);

  const handleChange = (next: string) => {
    if (!isControlled) setInternalValue(next);
    if (!isOpen && next.trim().length > 0) setIsOpen(true);
    onValueChange?.(next);
  };

  const handleSelect = (result: FaviconSearchResult) => {
    onSelect?.(result);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleClear = () => {
    if (!isControlled) setInternalValue('');
    onValueChange?.('');
    onClear?.();
    setIsOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      } else if (value.length > 0) {
        event.preventDefault();
        handleClear();
      }
      return;
    }
    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      if (value.trim().length > 0 || displayedResults.length > 0) {
        setIsOpen(true);
      }
      return;
    }
    if (event.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && displayedResults[activeIndex]) {
        event.preventDefault();
        handleSelect(displayedResults[activeIndex]!);
      } else if (onSubmit) {
        event.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
        onSubmit(value.trim());
      }
      return;
    }
    if (displayedResults.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % displayedResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(
        (prev) =>
          (prev - 1 + displayedResults.length) % displayedResults.length,
      );
    }
  };

  const trimmed = value.trim();
  const showPanel =
    isOpen && (loading || displayedResults.length > 0 || trimmed.length > 0);

  const renderSkeletonRows = () =>
    SKELETON_ROW_IDS.map((rowId) => (
      <div
        aria-hidden="true"
        className="flex items-center gap-3 px-3 py-2"
        key={rowId}
      >
        <span
          className={cn(
            'size-8 shrink-0 rounded-[9px] bg-[var(--fill-3)]',
            !shouldReduceMotion && 'animate-pulse',
          )}
        />
        <span className="flex flex-1 flex-col gap-1.5">
          <span
            className={cn(
              'block h-3 w-2/3 rounded bg-[var(--fill-3)]',
              !shouldReduceMotion && 'animate-pulse',
            )}
          />
          <span
            className={cn(
              'block h-2.5 w-1/3 rounded bg-[var(--fill-4)]',
              !shouldReduceMotion && 'animate-pulse',
            )}
          />
        </span>
      </div>
    ));

  const renderResultRow = (result: FaviconSearchResult, index: number) => {
    const isActive = index === activeIndex;
    return (
      <motion.div
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
        aria-selected={isActive}
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0 } }
            : { opacity: 0 }
        }
        id={`${uid}-option-${index}`}
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
        key={result.id}
        role="option"
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { ...SPRING_DEFAULT, delay: index * STAGGER_DELAY_S }
        }
      >
        <button
          className={cn(
            'relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-3 py-2 text-start text-sm text-[var(--label)] transition-colors',
            shouldReduceMotion && isActive && 'bg-[var(--fill-4)]',
          )}
          onClick={() => handleSelect(result)}
          onMouseEnter={() => setActiveIndex(index)}
          type="button"
        >
          {isActive && !shouldReduceMotion ? (
            <motion.span
              className="absolute inset-0 rounded-[var(--radius-md)] bg-[var(--fill-4)]"
              layoutId={`${uid}-highlight`}
              transition={SPRING_DEFAULT}
            />
          ) : null}
          <span className="relative z-10 shrink-0">
            <FaviconTile result={result} />
          </span>
          <span className="relative z-10 min-w-0 flex-1">
            <span className="block truncate font-semibold text-[var(--label)]">
              <bdi>{highlightMatch(result.title, trimmed)}</bdi>
            </span>
            {result.description ? (
              <span className="block truncate text-xs text-[var(--label-2)]">
                <bdi dir={result.descriptionDir ?? 'auto'}>
                  {highlightMatch(result.description, trimmed)}
                </bdi>
              </span>
            ) : null}
          </span>
          {result.badge ? (
            <span className="relative z-10 shrink-0 rounded-full bg-[var(--fill-3)] px-2 py-0.5 text-[11px] font-medium text-[var(--label-2)]">
              {result.badge}
            </span>
          ) : null}
        </button>
      </motion.div>
    );
  };

  const renderPanelBody = () => {
    if (loading) return renderSkeletonRows();
    if (displayedResults.length > 0) {
      return (
        <AnimatePresence mode="popLayout">
          {displayedResults.map((result, index) =>
            renderResultRow(result, index),
          )}
        </AnimatePresence>
      );
    }
    return (
      <div className="px-4 py-6 text-center text-sm text-[var(--label-2)]">
        {emptyMessage}
      </div>
    );
  };

  return (
    <div
      className={cn('relative w-full min-w-0', className)}
      dir={dir}
      ref={containerRef}
    >
      <div
        className={cn(
          'relative flex min-h-9 items-center rounded-[var(--radius-lg)] border border-transparent bg-[var(--pr-panel,var(--bg-grouped-secondary))] transition-[border-color,background-color,box-shadow] duration-150',
          'hover:border-[var(--separator)] focus-within:border-[var(--tint)] focus-within:ring-2 focus-within:ring-[var(--tint)]/25',
          'max-lg:min-h-11',
          disabled && 'pointer-events-none opacity-55',
        )}
      >
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--label-2)]"
        />
        <input
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={showPanel}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          autoComplete="off"
          className="min-h-9 w-full min-w-0 flex-1 appearance-none bg-transparent ps-9 pe-9 text-sm text-[var(--label)] placeholder:text-[var(--label-2)] outline-none! focus:outline-none! focus-visible:outline-none! max-lg:min-h-11"
          disabled={disabled}
          enterKeyHint="search"
          inputMode="search"
          maxLength={maxLength}
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => {
            if (trimmed.length > 0 || displayedResults.length > 0) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          ref={inputRef}
          role="combobox"
          spellCheck={false}
          type="text"
          value={value}
        />
        {value.length > 0 ? (
          <button
            aria-label={clearLabel}
            className="absolute end-1.5 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[var(--label-2)] transition-colors hover:bg-[var(--fill-3)] hover:text-[var(--label)] focus-visible:outline-2 focus-visible:outline-[var(--tint)] max-lg:size-9"
            onClick={handleClear}
            type="button"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        ) : showShortcut ? (
          <kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 rounded border border-[var(--separator)] bg-[var(--fill-4)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--label-2)]">
            {`⌘${hotkey.toUpperCase()}`}
          </kbd>
        ) : null}
      </div>

      <p aria-live="polite" className="sr-only" role="status">
        {loading ? loadingMessage : ''}
      </p>

      <AnimatePresence>
        {showPanel ? (
          <motion.div
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-[var(--radius-xl,12px)] border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] shadow-[var(--shadow-popover)]"
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, y: -4 }
            }
            initial={
              shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }
            }
            transition={shouldReduceMotion ? { duration: 0 } : SPRING_DEFAULT}
          >
            <div
              aria-busy={loading}
              aria-label={groupLabel}
              className="max-h-80 overflow-y-auto p-1.5"
              id={listboxId}
              role="listbox"
            >
              {renderPanelBody()}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
