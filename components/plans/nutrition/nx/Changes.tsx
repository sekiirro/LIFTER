'use client';

/* What is different between two versions, line by line: what kind of change it is, then what it was and what it is. */
import {
  ArrowRightLeft,
  ArrowUpDown,
  CalendarDays,
  Dumbbell,
  Minus,
  Pencil,
  Plus,
  Scale,
  StickyNote,
  Target,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { foodKey } from '../../../../lib/nutrition-lab/foods';
import type { Change } from '../../../../lib/nutrition-lab/review';
import { changeText } from './change-text';
import { unitName } from './foods-ui';
import { nameOf, useLab, useLabStore, useT } from './store';
import { To } from './ui';

const KIND: Record<Change['kind'], [LucideIcon, string]> = {
  added: [Plus, 'more'],
  'meal-added': [Plus, 'more'],
  removed: [Minus, 'less'],
  'meal-removed': [Minus, 'less'],
  amount: [Scale, 'size'],
  replaced: [ArrowRightLeft, 'size'],
  moved: [Undo2, 'plain'],
  note: [StickyNote, 'plain'],
  'meal-note': [StickyNote, 'plain'],
  'plan-note': [StickyNote, 'plain'],
  alternatives: [ArrowRightLeft, 'plain'],
  'meal-renamed': [Pencil, 'plain'],
  title: [Pencil, 'plain'],
  'training-only': [Dumbbell, 'plain'],
  targets: [Target, 'size'],
  order: [ArrowUpDown, 'plain'],
  days: [CalendarDays, 'plain'],
};
/** What the client notices first comes first. */
const RANK: Change['kind'][] = [
  'targets',
  'days',
  'meal-added',
  'meal-removed',
  'added',
  'removed',
  'replaced',
  'amount',
  'moved',
];
const rank = (change: Change) => {
  const at = RANK.indexOf(change.kind);
  return at < 0 ? RANK.length : at;
};

export function Changes({
  changes,
  take = 8,
}: {
  changes: readonly Change[];
  take?: number;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const index = useLab((s) => s.index);
  const [all, setAll] = useState(false);
  const rows = new Map<string, Change>();
  for (const change of [...changes].sort((a, b) => rank(a) - rank(b))) {
    const text = changeText(change, lab, t);
    if (text && !rows.has(text)) rows.set(text, change);
  }
  const list = [...rows];
  const shown = all || list.length <= take + 1 ? list : list.slice(0, take);
  return (
    <>
      <ul className="nx-diff">
        {shown.map(([text, change]) => {
          const [Icon, tone] = KIND[change.kind];
          if (change.kind !== 'amount')
            return (
              <li key={text} data-tone={tone}>
                <Icon size={14} strokeWidth={2.4} aria-hidden />
                <span>{text}</span>
              </li>
            );
          const food = index.byKey.get(
            foodKey(change.item.foodId, change.item.foodVersion),
          );
          const units = [change.from, change.to].map((quantity) =>
            unitName(food, quantity, locale),
          );
          return (
            <li key={text} data-tone={tone}>
              <Icon size={14} strokeWidth={2.4} aria-hidden />
              <span>
                {nameOf(food?.names, locale) || t('أكلة', 'A food')}{' '}
                <small>{nameOf(change.meal.name, locale)}</small>
              </span>
              <span>
                <bdi dir="ltr">{change.from.value}</bdi>
                {units[0] !== units[1] && ` ${units[0]}`}
                <To />
                <b>
                  <bdi dir="ltr">{change.to.value}</bdi>
                </b>{' '}
                {units[1]}
              </span>
            </li>
          );
        })}
      </ul>
      {shown.length < list.length && (
        <button type="button" className="nx-link" onClick={() => setAll(true)}>
          {t(
            `و${list.length - shown.length} كمان`,
            `and ${list.length - shown.length} more`,
          )}
        </button>
      )}
    </>
  );
}
