'use client';

/**
 * Source port: 21st.dev @chetanverma16/components/input-with-tags (id 346)
 * Archived verbatim: docs/vendor-provenance/intake-controls.md
 * LIFTER adaptations: Apple/S91 semantic tokens, safe catalog RPC autocomplete,
 * liked/disliked conflict validation, comma/Arabic-comma/Enter/Backspace/arrow support,
 * IME composition guard, blur preservation, and prefers-reduced-motion.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { type CatalogSuggestion } from '../../../lib/forms/intake-suggestions';
import {
  encodeCatalogTag,
  formatTagEntryLabel,
  hasTagConflict,
  normalizeTagKey,
} from '../../../lib/forms/tag-entries';
import {
  MAX_CUSTOM_ENTRY_BYTES,
  measureTextAnswerBytes,
} from '../../../lib/forms/validation';
import styles from './IntakeControls.module.css';

export type SuggestionSearch = (
  kind: 'exercises' | 'foods',
  query: string,
  limit: number,
) => Promise<CatalogSuggestion[]>;

/**
 * Where typed names are looked up. Null is the client's own catalog search on the server; a preview
 * provides its own source so it never needs a client's session.
 */
export const SuggestionSource = createContext<SuggestionSearch | null>(null);

const serverSearch: SuggestionSearch = async (kind, query, limit) => {
  const { searchIntakeSuggestions } =
    await import('../../../lib/forms/intake-suggestions');
  return searchIntakeSuggestions(kind, query, limit);
};

export function TagPreferenceInput({
  id,
  label,
  labelHidden = false,
  value,
  otherList = [],
  tone = 'neutral',
  autocompleteSource,
  freeEntryOnly = false,
  locale,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  /** The question's own heading already says it: keep the label for assistive tech only. */
  labelHidden?: boolean;
  value: readonly string[];
  otherList?: readonly string[];
  tone?: 'neutral' | 'positive' | 'negative';
  autocompleteSource?: 'exercises' | 'foods';
  freeEntryOnly?: boolean;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  const reduced = useReducedMotion();
  const search = useContext(SuggestionSource);
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const listId = `${uid}-list`;
  const [draft, setDraft] = useState('');
  const [suggestions, setSuggestions] = useState<CatalogSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (freeEntryOnly || !autocompleteSource || !open) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void (search ?? serverSearch)(autocompleteSource, draft, 10)
        .then((rows) => {
          if (!cancelled) {
            setSuggestions(rows);
            setActiveIndex(0);
            activeRef.current = 0;
            setError(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setError(
              locale === 'ar'
                ? 'مقدرناش نجيب الاقتراحات. جرّب تاني.'
                : 'Suggestions could not be loaded. Try again.',
            );
          }
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [freeEntryOnly, autocompleteSource, draft, open, locale, search]);

  function addRawEntry(raw: string) {
    const labelText = formatTagEntryLabel(raw).trim();
    if (!labelText) return;
    const key = normalizeTagKey(raw);
    if (value.some((item) => normalizeTagKey(item) === key)) {
      setError(locale === 'ar' ? 'الاختيار ده مضاف بالفعل.' : 'Already added.');
      return;
    }
    if (hasTagConflict(raw, otherList)) {
      setError(
        locale === 'ar'
          ? 'مينفعش تحط نفس الاختيار في المفضّل وغير المفضّل.'
          : 'Cannot appear in both liked and disliked lists.',
      );
      return;
    }
    if (measureTextAnswerBytes(raw) > MAX_CUSTOM_ENTRY_BYTES) {
      setError(
        locale === 'ar'
          ? 'الاسم ده طويل، اختصره شوية.'
          : 'That name is too long. Shorten it a little.',
      );
      return;
    }
    if (value.length >= 50) {
      setError(
        locale === 'ar' ? 'وصلت للحد الأقصى (50).' : 'Maximum of 50 items.',
      );
      return;
    }
    setError(null);
    onChange([...value, raw]);
    setDraft('');
  }

  function commitFreeText() {
    const cleaned = freeEntryOnly
      ? draft.trim()
      : draft.trim().replace(/\s+/g, ' ');
    if (!cleaned) return;
    addRawEntry(cleaned);
  }

  function removeAt(index: number) {
    onChange(value.filter((_, i) => i !== index));
    setError(null);
  }

  const filteredSuggestions = suggestions.filter((row) => {
    const candidateLabel =
      (locale === 'ar' ? row.name_ar : row.name_en) ||
      row.name_en ||
      row.name_ar;
    const key = normalizeTagKey(candidateLabel);
    return !value.some((v) => normalizeTagKey(v) === key);
  });

  const tagInitial = reduced
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.8, y: -10, filter: 'blur(10px)' };
  const tagAnimate = reduced
    ? { opacity: 1 }
    : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' };

  return (
    <div
      className={styles.tagField}
      data-control="tag-preference-input"
      data-tone={tone}
    >
      <label
        htmlFor={inputId}
        className={labelHidden ? 'sr-only' : styles.tagFieldLabel}
      >
        {label}
      </label>
      <motion.div
        initial={
          reduced ? false : { opacity: 0, scale: 0.98, filter: 'blur(4px)' }
        }
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        transition={
          reduced
            ? { duration: 0.01 }
            : { duration: 0.35, type: 'spring', stiffness: 260, damping: 24 }
        }
        className={styles.tagBox}
        data-tone={tone}
      >
        <AnimatePresence initial={false}>
          {value.map((raw, index) => {
            const text = formatTagEntryLabel(raw);
            return (
              <motion.span
                key={raw}
                layout={!reduced}
                initial={tagInitial}
                animate={tagAnimate}
                exit={tagInitial}
                transition={
                  reduced
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 380, damping: 28 }
                }
                className={styles.tagChip}
                data-tone={tone}
              >
                <span>{text}</span>
                <motion.button
                  type="button"
                  whileHover={reduced || disabled ? undefined : { scale: 1.12 }}
                  whileTap={reduced || disabled ? undefined : { scale: 0.9 }}
                  disabled={disabled}
                  aria-label={
                    locale === 'ar' ? `حذف ${text}` : `Remove ${text}`
                  }
                  className={styles.tagRemove}
                  onClick={() => removeAt(index)}
                >
                  <X size={12} aria-hidden />
                </motion.button>
              </motion.span>
            );
          })}
        </AnimatePresence>
        <input
          id={inputId}
          type="text"
          role={freeEntryOnly ? undefined : 'combobox'}
          aria-autocomplete={freeEntryOnly ? undefined : 'list'}
          aria-expanded={
            freeEntryOnly ? undefined : open && filteredSuggestions.length > 0
          }
          aria-controls={freeEntryOnly ? undefined : listId}
          disabled={disabled}
          value={draft}
          dir={draft ? 'auto' : locale === 'ar' ? 'rtl' : 'ltr'}
          placeholder={
            freeEntryOnly
              ? locale === 'ar'
                ? 'أضف تمريناً…'
                : 'Add exercise…'
              : locale === 'ar'
                ? 'اكتب واضغط Enter للإضافة...'
                : 'Type and press Enter to add...'
          }
          className={styles.tagInput}
          onFocus={() => {
            if (!freeEntryOnly) setOpen(true);
          }}
          onBlur={() => {
            // Preserve last typed value on blur / Next without dropping it.
            if (draft.trim()) commitFreeText();
            if (!freeEntryOnly) window.setTimeout(() => setOpen(false), 160);
          }}
          onChange={(e) => {
            setDraft(e.currentTarget.value);
            setError(null);
            if (!freeEntryOnly) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              if (
                !freeEntryOnly &&
                open &&
                filteredSuggestions.length > 0 &&
                draft.trim().length > 0 &&
                activeIndex < filteredSuggestions.length
              ) {
                const picked = filteredSuggestions[activeIndex];
                if (picked) {
                  const pickLabel =
                    (locale === 'ar' ? picked.name_ar : picked.name_en) ||
                    picked.name_en ||
                    picked.name_ar;
                  addRawEntry(encodeCatalogTag(picked.id, pickLabel));
                  return;
                }
              }
              commitFreeText();
            } else if (!freeEntryOnly && (e.key === ',' || e.key === '،')) {
              e.preventDefault();
              commitFreeText();
            } else if (e.key === 'Backspace' && !draft && value.length > 0) {
              removeAt(value.length - 1);
            } else if (
              !freeEntryOnly &&
              e.key === 'ArrowDown' &&
              filteredSuggestions.length > 0
            ) {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((i) => (i + 1) % filteredSuggestions.length);
            } else if (
              !freeEntryOnly &&
              e.key === 'ArrowUp' &&
              filteredSuggestions.length > 0
            ) {
              e.preventDefault();
              setActiveIndex(
                (i) =>
                  (i - 1 + filteredSuggestions.length) %
                  filteredSuggestions.length,
              );
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {freeEntryOnly ? (
          <button
            type="button"
            disabled={disabled || !draft.trim()}
            className={styles.tagAddBtn}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => commitFreeText()}
          >
            {locale === 'ar' ? 'إضافة' : 'Add'}
          </button>
        ) : null}
      </motion.div>

      <AnimatePresence>
        {!freeEntryOnly &&
        open &&
        autocompleteSource &&
        filteredSuggestions.length > 0 ? (
          <motion.ul
            id={listId}
            role="listbox"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0.01 : 0.14 }}
            className={styles.tagSuggestions}
          >
            {filteredSuggestions.map((item, idx) => {
              const display =
                (locale === 'ar' ? item.name_ar : item.name_en) ||
                item.name_en ||
                item.name_ar;
              return (
                <li
                  key={item.id}
                  role="option"
                  aria-selected={idx === activeIndex}
                >
                  <button
                    type="button"
                    data-active={idx === activeIndex ? 'true' : undefined}
                    className={styles.tagSuggestionBtn}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      addRawEntry(encodeCatalogTag(item.id, display));
                      setOpen(false);
                    }}
                  >
                    <span>{display}</span>
                  </button>
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>

      {error ? (
        <p role="alert" className={styles.tagError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
