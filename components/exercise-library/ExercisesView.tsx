'use client';

/*
 * Exercises tab (P17W, W9 from scratch). Large search + the two facets spec 016 FR-015 defines (primary muscle, equipment),
 * one flat C55 row per exercise (leading glyph, bidi-isolated name, "Muscle · Equipment", scope badge, chevron). Every state
 * lives in the URL (?q, ?muscle, ?equipment, ?cursor) so it is shareable and the server stays the source of truth.
 * The catalog read has no sort and no extra facet, so none is offered (PDN-P17W-1).
 */
import { Dumbbell, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { dirFor } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  detailHref,
  fill,
  fmtNumber,
  libraryHref,
  type ExerciseRowView,
} from '../../lib/exercise-library/model';
import { EQUIPMENT_CODES, MUSCLE_GROUP_CODES } from '../../lib/catalog/schemas';
import { buttonVariants } from '../ds/Button';
import { StatusPill } from '../ds/StatusPill';
import { TextField } from '../ds/TextField';
import { EmptyState, NoResults } from '../ui/States';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../ui/Item';
import { Select } from '../ui/Select';

const SEARCH_DELAY = 350;
const ALL = 'all';

export function ExercisesView({
  locale,
  workspaceId,
  q,
  muscle,
  equipment,
  cursor,
  rows,
  hasMore,
  nextCursor,
  addHref,
}: {
  locale: Locale;
  workspaceId: string | null;
  q: string;
  muscle: string;
  equipment: string;
  cursor: string | null;
  rows: readonly ExerciseRowView[];
  hasMore: boolean;
  nextCursor: string | null;
  addHref: string;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const dir = dirFor(locale);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typed, setTyped] = useState(q);
  const statusId = useId();
  const latestFacets = useRef({ muscle, equipment });
  useEffect(() => {
    latestFacets.current = { muscle, equipment };
  }, [muscle, equipment]);

  useEffect(() => {
    const el = input.current;
    if (el && el.value.trim() !== q && document.activeElement !== el) {
      el.value = q;
      setTyped(q);
    }
  }, [q]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function go(next: { q: string; muscle: string; equipment: string }) {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    startTransition(() => {
      router.replace(libraryHref({ workspaceId, ...next }), { scroll: false });
    });
  }
  function onType(value: string) {
    setTyped(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        go({
          q: value.trim().slice(0, 120),
          muscle: latestFacets.current.muscle,
          equipment: latestFacets.current.equipment,
        }),
      SEARCH_DELAY,
    );
  }
  function flush() {
    if (timer.current) clearTimeout(timer.current);
    go({
      q: (input.current?.value ?? '').trim().slice(0, 120),
      muscle: latestFacets.current.muscle,
      equipment: latestFacets.current.equipment,
    });
  }

  const label = (kind: 'muscle' | 'equipment', code: string) =>
    m[`catalog.taxonomy.${kind}.${code}` as keyof typeof m] ?? code;
  const shown = rows.length;
  const count = hasMore
    ? fill(m['s93.ex.shownMore'], { count: fmtNumber(shown, locale) })
    : shown === 1
      ? m['s93.ex.shownOne']
      : fill(m['s93.ex.shown'], { count: fmtNumber(shown, locale) });
  const filtered = Boolean(q || muscle || equipment);

  return (
    <section
      aria-label={m['s93.ex.tabExercises']}
      className="grid min-w-0 gap-4"
      data-exercises-view
    >
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          flush();
        }}
        className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-3"
      >
        <TextField
          ref={input}
          type="search"
          name="q"
          label={m['s93.ex.search']}
          placeholder={m['s93.ex.searchPlaceholder']}
          defaultValue={q}
          maxLength={120}
          enterKeyHint="search"
          autoComplete="off"
          aria-describedby={statusId}
          onChange={(event) => onType(event.currentTarget.value)}
          className="min-w-0 flex-1 basis-72"
          start={
            <Search
              aria-hidden
              className="size-4 shrink-0 text-label-secondary"
            />
          }
          end={
            typed ? (
              <button
                type="button"
                aria-label={m['s93.ex.clear']}
                onClick={() => {
                  setTyped('');
                  if (input.current) input.current.value = '';
                  if (timer.current) clearTimeout(timer.current);
                  go({ q: '', muscle, equipment });
                  input.current?.focus();
                }}
                className="-me-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-label-secondary hover:bg-fill-tertiary pointer-coarse:size-11"
              >
                <X aria-hidden className="size-4" />
              </button>
            ) : null
          }
        />
        <div className="grid w-full min-w-0 gap-1.5 sm:w-52">
          <Select
            label={m['catalog.filterMuscle']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={muscle || ALL}
            onChange={(value) =>
              go({
                q: typed.trim().slice(0, 120),
                muscle: value === ALL ? '' : value,
                equipment,
              })
            }
            data={[
              { value: ALL, label: m['s93.ex.allMuscles'] },
              ...MUSCLE_GROUP_CODES.map((code) => ({
                value: code,
                label: label('muscle', code),
              })),
            ]}
          />
        </div>
        <div className="grid w-full min-w-0 gap-1.5 sm:w-52">
          <Select
            label={m['catalog.filterEquipment']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={equipment || ALL}
            onChange={(value) =>
              go({
                q: typed.trim().slice(0, 120),
                muscle,
                equipment: value === ALL ? '' : value,
              })
            }
            data={[
              { value: ALL, label: m['s93.ex.allEquipment'] },
              ...EQUIPMENT_CODES.map((code) => ({
                value: code,
                label: label('equipment', code),
              })),
            ]}
          />
        </div>
      </form>

      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className="m-0 text-footnote text-label-secondary"
      >
        {pending ? m['s93.ex.searching'] : shown ? count : ''}
      </p>

      {rows.length === 0 ? (
        filtered ? (
          <NoResults
            title={m['states.noResults.title']}
            description={m['s93.ex.noResultsDescription']}
          />
        ) : (
          <EmptyState
            title={m['s93.ex.emptyTitle']}
            description={m['s93.ex.emptyDescription']}
          >
            <Link
              href={addHref}
              className={buttonVariants({ variant: 'filled', size: 'lg' })}
            >
              {m['catalog.addExercise']}
            </Link>
          </EmptyState>
        )
      ) : (
        <ItemGroup
          aria-label={m['s93.ex.tabExercises']}
          aria-busy={pending || undefined}
          className={pending ? 'opacity-60 transition-opacity' : undefined}
        >
          {rows.map((row) => (
            <li key={row.id} data-exercise-id={row.id}>
              <Item
                asChild
                className="rounded-xl px-2 py-3 hover:bg-fill-quaternary/60"
              >
                <Link
                  href={detailHref(row.id, { workspaceId, scope: row.scope })}
                >
                  <ItemMedia variant="icon" aria-hidden>
                    <Dumbbell />
                  </ItemMedia>
                  <ItemContent className="basis-0">
                    <ItemTitle>
                      <bdi className="[overflow-wrap:anywhere]">{row.name}</bdi>
                    </ItemTitle>
                    <ItemDescription>
                      {row.muscle ? label('muscle', row.muscle) : '—'} ·{' '}
                      {row.equipment ? label('equipment', row.equipment) : '—'}
                    </ItemDescription>
                  </ItemContent>
                  {row.scope === 'workspace' ? (
                    <ItemActions className="shrink-0 gap-2">
                      <StatusPill tone="purple">
                        {m['s93.ex.scopeWorkspace']}
                      </StatusPill>
                    </ItemActions>
                  ) : null}
                </Link>
              </Item>
            </li>
          ))}
        </ItemGroup>
      )}

      {rows.length > 0 && (hasMore || cursor) ? (
        <nav
          aria-label={m['catalog.paginationLabel']}
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          {cursor ? (
            <Link
              href={libraryHref({ workspaceId, q, muscle, equipment })}
              className={buttonVariants({ variant: 'gray', size: 'lg' })}
            >
              {m['s93.ex.firstPage']}
            </Link>
          ) : null}
          {hasMore && nextCursor ? (
            <Link
              href={libraryHref({
                workspaceId,
                q,
                muscle,
                equipment,
                cursor: nextCursor,
              })}
              className={buttonVariants({ variant: 'filled', size: 'lg' })}
            >
              {m['catalog.nextPage']}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
