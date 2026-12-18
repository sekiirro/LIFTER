'use client';

/*
 * Alternatives picker (P17W, CUSTOM N13; no approved or 21st component fits a keyset-paged, typed-ref (`g:` / `w:`) list with
 * selections that survive paging, see PRE-DESIGN-AUDIT). Behaviour is spec 016 sc.11 / FR-025: at most three unique targets,
 * search is authorized server-side (<= 50 per page), every selected target stays selected and visible even when it is outside
 * the current result page, and the exercise itself is never offered. Rows are C55 Item; only canonical Apple tokens.
 */
import { Check, Dumbbell, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { searchAlternativeOptionsAction } from '../../app/(app)/exercise-library/actions';
import {
  alternativeName,
  alternativeOptionValue,
  type ExerciseAlternativeOption,
} from '../../lib/catalog/exercise-editor';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { fill, fmtNumber } from '../../lib/exercise-library/model';
import { Button } from '../ds/Button';
import { TextField } from '../ds/TextField';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '../ui/Item';

const MAX = 3;

type Page = { options: ExerciseAlternativeOption[]; nextCursor: string | null };

export function AlternativesPicker({
  locale,
  workspaceId,
  excludeId,
  value,
  onChange,
  initialOptions,
  initialCursor,
  initialFailed = false,
  disabled,
  error,
  id,
}: {
  locale: Locale;
  workspaceId: string | null;
  excludeId?: string | null;
  /** Typed refs `g:<uuid>` / `w:<uuid>`. */
  value: readonly string[];
  onChange: (next: string[]) => void;
  initialOptions: readonly ExerciseAlternativeOption[];
  initialCursor: string | null;
  initialFailed?: boolean;
  disabled?: boolean;
  error?: string;
  id: string;
}) {
  const m = getMessages(locale);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<ExerciseAlternativeOption[]>([
    ...initialOptions,
  ]);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(initialFailed);
  // Every option ever seen, so a selected target keeps its name when it is outside the current page.
  const [known, setKnown] = useState(
    () =>
      new Map<string, ExerciseAlternativeOption>(
        initialOptions.map((option) => [
          alternativeOptionValue(option),
          option,
        ]),
      ),
  );
  const remember = (list: readonly ExerciseAlternativeOption[]) =>
    setKnown((previous) => {
      const next = new Map(previous);
      for (const option of list)
        next.set(alternativeOptionValue(option), option);
      return next;
    });
  const first = useRef(true);
  const latest = useRef(0);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const mine = ++latest.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const result = await searchAlternativeOptionsAction({
          workspaceId,
          query: query.trim(),
          cursor: null,
          selectedIds: [...value],
          excludeId: excludeId ?? null,
        });
        if (mine !== latest.current) return;
        if (result.status !== 'ok') return setFailed(true);
        const data = result.data as Page;
        remember(data.options);
        setOptions(data.options);
        setCursor(data.nextCursor);
      } catch {
        if (mine === latest.current) setFailed(true);
      } finally {
        if (mine === latest.current) setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
    // `value` is deliberately not a dependency: toggling a selection must not re-query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, workspaceId, excludeId]);

  async function more() {
    if (!cursor || loading) return;
    const mine = latest.current;
    setLoading(true);
    setFailed(false);
    try {
      const result = await searchAlternativeOptionsAction({
        workspaceId,
        query: query.trim(),
        cursor,
        selectedIds: [...value],
        excludeId: excludeId ?? null,
      });
      if (mine !== latest.current) return;
      if (result.status !== 'ok') return setFailed(true);
      const data = result.data as Page;
      remember(data.options);
      setOptions((previous) => {
        const merged = new Map(
          previous.map((option) => [alternativeOptionValue(option), option]),
        );
        for (const option of data.options)
          merged.set(alternativeOptionValue(option), option);
        return [...merged.values()];
      });
      setCursor(data.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  function toggle(key: string) {
    if (disabled) return;
    if (value.includes(key)) onChange(value.filter((item) => item !== key));
    else if (value.length < MAX) onChange([...value, key]);
  }

  const nameOf = (key: string) => {
    const option = known.get(key);
    return option
      ? alternativeName(option, locale)
      : m['s93.ex.unknownExercise'];
  };
  const full = value.length >= MAX;
  const hintId = `${id}-hint`;

  return (
    <div className="grid min-w-0 gap-3" data-testid="alternatives-picker">
      <p id={hintId} className="m-0 text-footnote text-label-secondary">
        {fill(m['s93.ex.alternativesCount'], {
          count: fmtNumber(value.length, locale),
          max: fmtNumber(MAX, locale),
        })}
      </p>
      {value.length ? (
        <ul
          aria-label={m['s93.ex.selectedAlternatives']}
          className="m-0 flex min-w-0 max-w-full list-none flex-wrap gap-2 p-0"
        >
          {value.map((key) => (
            <li
              key={key}
              className="inline-flex min-h-8 min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-full bg-blue-tinted ps-3 pe-1 text-subheadline text-[var(--tint-text)]"
            >
              <bdi className="min-w-0 flex-1 truncate">{nameOf(key)}</bdi>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${m['s93.ex.removeAlternative']}: ${nameOf(key)}`}
                onClick={() => toggle(key)}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-fill-tertiary pointer-coarse:size-11"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <TextField
        id={id}
        type="search"
        label={m['s93.ex.alternativesSearch']}
        placeholder={m['s93.ex.alternativesSearchPlaceholder']}
        value={query}
        maxLength={120}
        disabled={disabled}
        autoComplete="off"
        aria-describedby={hintId}
        onChange={(event) => setQuery(event.currentTarget.value)}
        error={error}
        start={
          <Search
            aria-hidden
            className="size-4 shrink-0 text-label-secondary"
          />
        }
      />
      {failed ? (
        <p role="alert" className="m-0 text-footnote text-red-text">
          {m['s93.ex.alternativesError']}
        </p>
      ) : null}
      <ItemGroup
        aria-label={m['catalog.editorAlternatives']}
        aria-busy={loading || undefined}
        className="max-h-80 overflow-y-auto rounded-xl bg-fill-quaternary/50 p-1"
      >
        {options.length === 0 && !loading ? (
          <li className="px-3 py-3 text-subheadline text-label-secondary">
            {m['s93.ex.alternativesNone']}
          </li>
        ) : null}
        {options.map((option) => {
          const key = alternativeOptionValue(option);
          const selected = value.includes(key);
          const blocked = !selected && full;
          return (
            <li key={key}>
              <Item
                asChild
                size="sm"
                className="rounded-lg hover:bg-fill-quaternary"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  disabled={disabled || blocked}
                  onClick={() => toggle(key)}
                  className="w-full text-start disabled:opacity-40 pointer-coarse:min-h-11"
                >
                  <ItemMedia variant="icon" aria-hidden>
                    {selected ? <Check /> : <Dumbbell />}
                  </ItemMedia>
                  <ItemContent className="basis-0">
                    <ItemTitle>
                      <bdi className="[overflow-wrap:anywhere]">
                        {alternativeName(option, locale)}
                      </bdi>
                    </ItemTitle>
                  </ItemContent>
                  {option.kind === 'private' ? (
                    <span className="shrink-0 text-footnote text-label-secondary">
                      {m['s93.ex.scopeWorkspace']}
                    </span>
                  ) : null}
                </button>
              </Item>
            </li>
          );
        })}
      </ItemGroup>
      {cursor ? (
        <div>
          <Button
            type="button"
            variant="gray"
            size="md"
            disabled={loading || disabled}
            onClick={() => void more()}
          >
            {loading ? m['s93.ex.searching'] : m['s93.ex.loadMore']}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
