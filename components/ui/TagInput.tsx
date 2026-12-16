'use client';

/*
 * C57 ddoemonn tag-input (21st 23567, interior.dev), Commit B adaptation.
 * Upstream: components/vendor/ddoemonn__tag-input/commit-a/upstream/component.tsx
 * Hook logic, keyboard model (Enter adds, Backspace arms then removes, arrows move, Escape disarms, paste splits),
 * chip spring motion and live-region announcements are upstream's. Every change is a row in DELTA-P11WR.md.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

const LEAVE = [0.4, 0, 1, 1] as const;
const CROSSFADE = {
  type: 'spring',
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const;
const CHIP = {
  type: 'spring',
  stiffness: 700,
  damping: 46,
  mass: 0.5,
} as const;
const EXIT = { duration: 0.18, ease: LEAVE } as const;
const INSTANT = { duration: 0 } as const;

const clean = (raw: string) => raw.trim().replace(/\s+/g, ' ');

const splitter = (separators: string[]) =>
  new RegExp(
    `[${separators.map((s) => s.replace(/[\\\]^-]/g, '\\$&')).join('')}\\n\\r\\t]+`,
  );

export type TagRejection = 'duplicate' | 'limit' | 'invalid';

export type TagInputCopy = {
  hint: string;
  duplicate: (tag: string) => string;
  limit: (max: number) => string;
  invalid: (tag: string) => string;
  remove: (tag: string) => string;
  added: (tag: string, total: number) => string;
  addedMany: (count: number, total: number) => string;
  removed: (tag: string, left: number) => string;
  armed: (tag: string) => string;
};

export const EN_TAG_COPY: TagInputCopy = {
  hint: 'Enter adds, Backspace removes',
  duplicate: (tag) => `${tag} is already in the list`,
  limit: (max) => `That is the limit of ${max} items`,
  invalid: (tag) => `${tag} is not allowed here`,
  remove: (tag) => `Remove ${tag}`,
  added: (tag, total) => `${tag} added, ${total} total.`,
  addedMany: (count, total) => `${count} items added, ${total} total.`,
  removed: (tag, left) => `${tag} removed, ${left} left.`,
  armed: (tag) => `${tag} selected, press Backspace again to remove it.`,
};

export type UseTagInputOptions = {
  copy?: TagInputCopy;
  dir?: 'ltr' | 'rtl';
  value?: string[];
  defaultValue?: string[];
  onChange?: (tags: string[]) => void;
  max?: number;
  separators?: string[];
  allowDuplicates?: boolean;
  validate?: (candidate: string, tags: string[]) => boolean;
};

type Rejection = { reason: TagRejection; tag: string; visible: boolean };

export function useTagInput({
  copy = EN_TAG_COPY,
  dir = 'ltr',
  value,
  defaultValue,
  onChange,
  max,
  separators = [','],
  allowDuplicates = false,
  validate,
}: UseTagInputOptions = {}) {
  const [internal, setInternal] = useState<string[]>(() => defaultValue ?? []);
  const [draft, setDraft] = useState('');
  const [armed, setArmed] = useState(-1);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [flashed, setFlashed] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const controlled = value !== undefined;
  const tags = value ?? internal;
  const armedIndex = armed >= tags.length ? -1 : armed;

  const emit = useRef(onChange);
  const check = useRef(validate);
  useEffect(() => {
    emit.current = onChange;
    check.current = validate;
  });

  const rejectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (rejectTimer.current) clearTimeout(rejectTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

  const dismiss = useCallback(() => {
    if (rejectTimer.current) clearTimeout(rejectTimer.current);
    rejectTimer.current = null;
    setRejection((prev) =>
      prev && prev.visible ? { ...prev, visible: false } : prev,
    );
  }, []);

  const refuse = useCallback(
    (reason: TagRejection, tag: string) => {
      if (rejectTimer.current) clearTimeout(rejectTimer.current);
      setRejection({ reason, tag, visible: true });
      rejectTimer.current = setTimeout(() => {
        setRejection((prev) => (prev ? { ...prev, visible: false } : prev));
      }, 2400);

      setAnnouncement(
        reason === 'duplicate'
          ? copy.duplicate(tag)
          : reason === 'limit'
            ? copy.limit(max ?? 0)
            : copy.invalid(tag),
      );

      if (reason !== 'duplicate') return;
      if (flashTimer.current) clearTimeout(flashTimer.current);
      setFlashed(tag);
      flashTimer.current = setTimeout(() => setFlashed(null), 460);
    },
    [max, copy],
  );

  const apply = useCallback(
    (next: string[]) => {
      if (!controlled) setInternal(next);
      emit.current?.(next);
    },
    [controlled],
  );

  const add = useCallback(
    (raws: string[]) => {
      const next = [...tags];
      let added = 0;
      let failure: { reason: TagRejection; tag: string } | null = null;

      for (const raw of raws) {
        const candidate = clean(raw);
        if (!candidate) continue;

        if (max !== undefined && next.length >= max) {
          failure = { reason: 'limit', tag: candidate };
          break;
        }

        if (!allowDuplicates) {
          const twin = next.find((t) => t === candidate);
          if (twin) {
            failure = { reason: 'duplicate', tag: twin };
            continue;
          }
        }

        if (check.current && !check.current(candidate, next)) {
          failure = { reason: 'invalid', tag: candidate };
          continue;
        }

        next.push(candidate);
        added += 1;
      }

      if (added > 0) {
        apply(next);
        setDraft('');
        setArmed(-1);
        dismiss();
        setAnnouncement(
          added === 1
            ? copy.added(next[next.length - 1] ?? '', next.length)
            : copy.addedMany(added, next.length),
        );
      }

      if (failure) refuse(failure.reason, failure.tag);
      return added > 0;
    },
    [tags, max, allowDuplicates, apply, dismiss, refuse, copy],
  );

  const removeAt = useCallback(
    (index: number) => {
      if (index < 0 || index >= tags.length) return;
      const gone = tags[index];
      const next = tags.filter((_, i) => i !== index);
      apply(next);
      setArmed(-1);
      dismiss();
      setAnnouncement(copy.removed(gone ?? '', next.length));
    },
    [tags, apply, dismiss, copy],
  );

  const arm = useCallback(
    (index: number) => {
      setArmed(index);
      setAnnouncement(copy.armed(tags[index] ?? ''));
    },
    [tags, copy],
  );

  const inputProps = {
    value: draft,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setDraft(e.target.value);
      setArmed(-1);
      dismiss();
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing) return;

      if (e.key === 'Enter' || separators.includes(e.key)) {
        e.preventDefault();
        add([draft]);
        return;
      }

      if (e.key === 'Backspace' && draft === '') {
        e.preventDefault();
        if (e.repeat) return;
        if (armedIndex >= 0) removeAt(armedIndex);
        else if (tags.length > 0) arm(tags.length - 1);
        return;
      }

      if (e.key === 'Delete' && armedIndex >= 0) {
        e.preventDefault();
        if (e.repeat) return;
        removeAt(armedIndex);
        return;
      }

      const backwardKey = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      const forwardKey = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';

      if (e.key === backwardKey) {
        const start = e.currentTarget.selectionStart;
        const end = e.currentTarget.selectionEnd;
        if (start !== 0 || end !== 0 || tags.length === 0) return;
        e.preventDefault();
        arm(armedIndex < 0 ? tags.length - 1 : Math.max(0, armedIndex - 1));
        return;
      }

      if (e.key === forwardKey && armedIndex >= 0) {
        e.preventDefault();
        if (armedIndex >= tags.length - 1) setArmed(-1);
        else arm(armedIndex + 1);
        return;
      }

      if (e.key === 'Escape' && armedIndex >= 0) {
        e.preventDefault();
        setArmed(-1);
      }
    },
    onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData('text');
      const pattern = splitter(separators);
      if (!pattern.test(text)) return;
      e.preventDefault();
      add(text.split(pattern));
    },
    onBlur: () => setArmed(-1),
  };

  return {
    tags,
    draft,
    setDraft,
    armedIndex,
    flashed,
    rejection,
    announcement,
    inputProps,
    add,
    removeAt,
    max,
  };
}

export type TagInputProps = UseTagInputOptions & {
  label?: string;
  placeholder?: string;
  hint?: string;
  className?: string;
  /** Accessible name when no visible label is used. */
  ariaLabel?: string;
  dir?: 'ltr' | 'rtl';
};

function CloseGlyph() {
  return (
    <svg
      viewBox="0 0 10 10"
      aria-hidden
      className="size-[9px]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
    >
      <path d="M2.6 2.6 7.4 7.4M7.4 2.6 2.6 7.4" />
    </svg>
  );
}

export function TagInput({
  label,
  placeholder = 'Add a tag',
  hint,
  className = '',
  ariaLabel,
  dir,
  ...options
}: TagInputProps) {
  const copy = options.copy ?? EN_TAG_COPY;
  const {
    tags,
    draft,
    armedIndex,
    flashed,
    rejection,
    announcement,
    inputProps,
    removeAt,
    max,
  } = useTagInput({ ...options, dir });

  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const inputId = `${uid}-tag-input`;
  const hintId = `${uid}-tag-hint`;

  const rows = useMemo(() => {
    const seen = new Map<string, number>();
    return tags.map((tag) => {
      const n = seen.get(tag) ?? 0;
      seen.set(tag, n + 1);
      return { tag, key: n === 0 ? tag : `${tag}#${n}` };
    });
  }, [tags]);

  const message = !rejection
    ? ''
    : rejection.reason === 'duplicate'
      ? copy.duplicate(rejection.tag)
      : rejection.reason === 'limit'
        ? copy.limit(max ?? 0)
        : copy.invalid(rejection.tag);

  const showMessage = rejection?.visible === true;

  return (
    <div className={cn('w-full', className)} dir={dir}>
      {label ? (
        <label
          htmlFor={inputId}
          className="mb-1.5 block text-footnote font-medium text-label-secondary"
        >
          {label}
        </label>
      ) : null}

      <ul
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          inputRef.current?.focus();
        }}
        className="relative flex max-h-32 min-h-11 list-none flex-wrap items-center gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-fill-tertiary p-2 transition-[background-color,box-shadow] duration-150 focus-within:bg-fill-secondary focus-within:outline-2 focus-within:outline-ring"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map(({ tag, key }, index) => {
            const lit = armedIndex === index || flashed === tag;
            return (
              <motion.li
                key={key}
                role="listitem"
                layout="position"
                initial={reduced ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  reduced
                    ? { opacity: 0, transition: INSTANT }
                    : { opacity: 0, scale: 0.9, transition: EXIT }
                }
                transition={reduced ? INSTANT : { default: CHIP, layout: CHIP }}
                className={cn(
                  'flex min-h-8 max-w-full shrink-0 select-none items-center gap-1 rounded-lg ps-2.5 pe-1 text-subheadline transition-[background-color,color] duration-150',
                  lit ? 'bg-label text-background' : 'bg-background text-label',
                )}
              >
                <span className="truncate">{tag}</span>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={copy.remove(tag)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    removeAt(index);
                    inputRef.current?.focus();
                  }}
                  className={cn(
                    "relative grid size-7 shrink-0 place-items-center rounded-md transition-colors duration-150 after:absolute after:-inset-2 after:content-['']",
                    lit
                      ? 'text-background/70 hover:text-background'
                      : 'text-label-secondary hover:text-label',
                  )}
                >
                  <CloseGlyph />
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>

        <motion.li
          layout={reduced ? false : 'position'}
          transition={reduced ? INSTANT : CHIP}
          className="relative flex min-h-8 min-w-24 flex-1"
        >
          <span
            aria-hidden
            className="pointer-events-none invisible max-w-56 overflow-hidden whitespace-pre px-1 text-body"
          >
            {draft || placeholder}
          </span>
          <input
            {...inputProps}
            ref={inputRef}
            id={inputId}
            type="text"
            aria-describedby={hintId}
            aria-label={label ? undefined : (ariaLabel ?? 'Tags')}
            placeholder={placeholder}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            className="absolute inset-0 h-full w-full bg-transparent px-1 text-body text-label outline-none placeholder:text-label-secondary"
          />
        </motion.li>
      </ul>

      <div className="mt-1.5 flex items-baseline justify-between gap-3">
        <div className="grid min-w-0 flex-1">
          <motion.p
            id={hintId}
            initial={false}
            animate={{ opacity: showMessage ? 0 : 1 }}
            transition={reduced ? INSTANT : CROSSFADE}
            className="col-start-1 row-start-1 truncate text-footnote text-label-secondary"
          >
            {hint ?? copy.hint}
          </motion.p>
          <motion.p
            aria-hidden
            initial={false}
            animate={{ opacity: showMessage ? 1 : 0 }}
            transition={reduced ? INSTANT : CROSSFADE}
            className="col-start-1 row-start-1 truncate text-footnote text-label"
          >
            {message}
          </motion.p>
        </div>

        {max === undefined ? null : (
          <p
            className="shrink-0 text-footnote tabular-nums text-label-secondary"
            dir="ltr"
          >
            <span className="inline-grid justify-items-end">
              <span aria-hidden className="invisible col-start-1 row-start-1">
                {max}
              </span>
              <span className="col-start-1 row-start-1">{tags.length}</span>
            </span>
            <span> / {max}</span>
          </p>
        )}
      </div>

      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </span>
    </div>
  );
}

export default TagInput;
