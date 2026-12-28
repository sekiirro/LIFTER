'use client';

/* Small pieces the page is made of. The sorting menu is its own button, grown (after 21st.dev's Morph Select, @starc007). */
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  Copy,
  Ellipsis,
  Pencil,
  Star,
  Tag,
  Send,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useRef, type CSSProperties } from 'react';
import type { SearchOptions } from '../../lib/plan-discovery/match';
import type {
  Goal,
  PlanEntry,
  Plate,
  VersionFacts,
} from '../../lib/plan-discovery/types';
import { GOAL_WORD } from '../../lib/plan-discovery/write';
import type { LibraryActions } from './actions';
import { discoveryCopy, num, signed, type Locale } from './copy';
import type { Unified } from './use-unified';
import { GoalGlyph } from './art';
import { shareWords } from './share-words';

export const cap = (word: string) =>
  word.charAt(0).toUpperCase() + word.slice(1);
const wordsIn = (name: string) => name.trim().split(/\s+/);
/** What a person is called for short. A sign in front of the name is not the name. */
export const firstName = (name: string) =>
  wordsIn(name).find((word) => /\p{L}/u.test(word)) ?? name.trim();
/** The way a name is written, so a long one is cut at its end in either page. Nothing for a name without letters. */
export function wayOf(name: string): 'rtl' | 'ltr' | undefined {
  const letter = name.match(/\p{L}/u)?.[0];
  if (!letter) return undefined;
  return /[\u0590-\u08ff\ufb1d-\ufefc]/.test(letter) ? 'rtl' : 'ltr';
}
export const css = (vars: Record<string, string | number>) =>
  vars as CSSProperties;

/** How far a plan is from what is wanted: quiet when it is close enough, spoken when it is not. */
export function Gap({
  value,
  unit,
  near,
}: {
  value: number;
  unit?: string;
  near?: number;
}) {
  const v = Math.round(value);
  return (
    <span
      className="nt-gap"
      data-far={(near !== undefined && Math.abs(v) > near) || undefined}
    >
      <bdi dir="ltr">{signed(v)}</bdi>
      {unit && <> {unit}</>}
    </span>
  );
}

/** Plates of the day shown first; drawn as equal ones when the facts do not carry them yet. */
export function platesOf(version: VersionFacts, day = 0): Plate[] {
  const facts = version.days[day] ?? version.days[0]!;
  if (facts.plates?.length) return facts.plates;
  return Array.from({ length: facts.meals }, (_, i) => ({
    id: `m${i}`,
    name: { ar: `وجبة ${i + 1}`, en: `Meal ${i + 1}` },
    slot: i === 0 ? 'breakfast' : i === facts.meals - 1 ? 'dinner' : 'lunch',
    all: { kcal: facts.all.kcal / facts.meals, protein: 0, carbs: 0, fat: 0 },
    foods: [],
  }));
}
export const foodsOf = (version: VersionFacts, plate: Plate) =>
  plate.foods.flatMap((id) => version.foods.find((f) => f.id === id) ?? []);
const HUES = 5;
export function Face({
  name,
  size = 32,
  ring,
}: {
  name: string;
  size?: number;
  ring?: boolean;
}) {
  const hue = [...name].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % HUES;
  // Whole characters, so a sign in front of the name is never cut in half.
  const own = wordsIn(name).filter((word) => /^\p{L}/u.test(word));
  const latin = /^[a-z]/i.test(own[0] ?? '');
  const letters = own.length
    ? (latin ? own.slice(0, 2) : own.slice(0, 1))
        .map((word) => [...word][0])
        .join('')
        .toUpperCase()
    : [...name.trim()][0];
  return (
    <span
      className="nt-face"
      data-hue={hue}
      data-ring={ring || undefined}
      style={{
        inlineSize: size,
        blockSize: size,
        fontSize: Math.round(size * (latin ? 0.38 : 0.47)),
      }}
      aria-hidden
    >
      {letters}
    </span>
  );
}
export function GoalWord({
  goal,
  locale,
  size = 16,
}: {
  goal: Goal | null;
  locale: Locale;
  size?: number;
}) {
  return (
    <span className="nt-goal-word">
      <GoalGlyph goal={goal} size={size} />
      {goal ? cap(GOAL_WORD[locale][goal]) : discoveryCopy(locale).goalNone}
    </span>
  );
}

/** Two or three days are named; a week is seven calendar leaves. */
export function Days({
  version,
  at,
  onPick,
  locale,
}: {
  version: VersionFacts;
  at: number;
  onPick: (i: number) => void;
  locale: Locale;
}) {
  const c = discoveryCopy(locale);
  const { days } = version;
  if (days.length < 2) return null;
  const nameOf = (i: number) =>
    days[i]!.name?.[locale] ??
    c.which({ kind: 'one-day', index: days[i]!.index });
  if (days.length <= 3)
    return (
      <div className="nt-seg" role="tablist" aria-label={c.days(days.length)}>
        {days.map((x, i) => (
          <button
            key={x.index}
            type="button"
            role="tab"
            aria-selected={i === at}
            onClick={() => onPick(i)}
          >
            {nameOf(i)}
          </button>
        ))}
      </div>
    );
  return (
    <div
      className="nt-week"
      role="tablist"
      aria-label={c.days(days.length)}
      data-long={days.length > 7 || undefined}
    >
      {days.map((x, i) => (
        <button
          key={x.index}
          type="button"
          role="tab"
          aria-selected={i === at}
          aria-label={`${nameOf(i)}: ${num(x.all.kcal)} ${c.kcal}`}
          onClick={() => onPick(i)}
        >
          <i aria-hidden />
          <b>{i + 1}</b>
        </button>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------- menus */
/** The button is the first line of its own menu: nothing opens somewhere else. */
export function Sort({ d }: { d: Unified }) {
  const c = discoveryCopy(d.locale);
  const list: NonNullable<SearchOptions['sort']>[] = [
    'closest',
    'recent',
    'used',
    'name',
    'kcal',
  ];
  return (
    <DropdownMenu.Root dir={d.locale === 'ar' ? 'rtl' : 'ltr'} modal={false}>
      <DropdownMenu.Trigger
        className="nt-sort"
        aria-label={`${c.sortBy}: ${c.sort[d.sort]}`}
      >
        <span>{c.sort[d.sort]}</span>
        <ChevronDown size={16} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="nt-menu"
          data-grown
          align="end"
          sideOffset={-40}
          collisionPadding={8}
        >
          <DropdownMenu.Label>
            <span>{c.sortBy}</span>
            <ChevronDown size={16} aria-hidden />
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={d.sort}
            onValueChange={(v) => d.setSort(v as typeof d.sort)}
          >
            {list.map((key) => (
              <DropdownMenu.RadioItem key={key} value={key}>
                <span>{c.sort[key]}</span>
                <DropdownMenu.ItemIndicator>
                  <Check size={16} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function PlanActions({
  entry,
  actions,
  onDetails,
  locale,
}: {
  entry: PlanEntry;
  actions?: LibraryActions;
  onDetails: (from: DOMRect | null) => void;
  locale: Locale;
}) {
  const c = discoveryCopy(locale);
  const button = useRef<HTMLButtonElement>(null);
  if (!actions || entry.source !== 'templates') return null;
  const at = () => button.current?.getBoundingClientRect() ?? null;
  return (
    <DropdownMenu.Root dir={locale === 'ar' ? 'rtl' : 'ltr'} modal={false}>
      <DropdownMenu.Trigger
        ref={button}
        className="nt-icon"
        aria-label={c.actions}
      >
        <Ellipsis size={18} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="nt-menu"
          align="end"
          sideOffset={6}
          collisionPadding={8}
        >
          {entry.archived ? (
            <DropdownMenu.Item onSelect={() => actions.restore(entry)}>
              <ArchiveRestore size={17} aria-hidden />
              <span>{c.restore}</span>
            </DropdownMenu.Item>
          ) : (
            <>
              <DropdownMenu.Item onSelect={() => actions.edit(entry)}>
                <Pencil size={17} aria-hidden />
                <span>{c.edit}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => {
                  const from = at();
                  requestAnimationFrame(() => onDetails(from));
                }}
              >
                <Tag size={17} aria-hidden />
                <span>{c.rename}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => actions.duplicate(entry)}>
                <Copy size={17} aria-hidden />
                <span>{c.duplicate}</span>
              </DropdownMenu.Item>
              {actions.share ? (
                <DropdownMenu.Item
                  onSelect={() => {
                    const from = at();
                    requestAnimationFrame(() => actions.share!(entry, from));
                  }}
                >
                  <Send size={17} aria-hidden />
                  <span>{shareWords(locale).send}</span>
                </DropdownMenu.Item>
              ) : null}
              <DropdownMenu.Separator />
              <DropdownMenu.Item onSelect={() => actions.archive(entry)}>
                <Archive size={17} aria-hidden />
                <span>{c.archive}</span>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function Favourite({
  entry,
  actions,
  locale,
}: {
  entry: PlanEntry;
  actions?: LibraryActions;
  locale: Locale;
}) {
  const c = discoveryCopy(locale);
  if (!actions || entry.source !== 'templates' || entry.archived) return null;
  return (
    <button
      type="button"
      className="nt-icon nt-star"
      aria-pressed={entry.favourite}
      aria-label={entry.favourite ? c.unfavourite : c.favourite}
      onClick={() => actions.favourite(entry)}
    >
      <Star size={18} aria-hidden />
    </button>
  );
}
export function layerNode(): HTMLElement {
  let node = document.getElementById('pd-layer');
  if (!node) {
    node = document.createElement('div');
    node.id = 'pd-layer';
    document.body.append(node);
  }
  // The refined Day has its own colours; what it opens belongs to it.
  node.className = document.querySelector('.d3') ? 'pd nt d3' : 'pd nt';
  return node;
}

/* ---------------------------------------------------------------- pieces */
export const MACRO = ['protein', 'carbs', 'fat'] as const;
