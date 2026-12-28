import type { Macros } from '../../lib/nutrition-lab/types';
import type { Goal, Match } from '../../lib/plan-discovery/types';
import { GOAL_WORD } from '../../lib/plan-discovery/write';
import { discoveryCopy, num, type Locale } from './copy';

export type SaveSubject = {
  facts: Macros;
  meals: number;
  days: number;
  name?: string;
  /** Set by a coach, or the client's own. Never worked out from the calories. */
  goal: Goal | null;
  tags: string[];
  /** A template that already exists: the same form changes its name, goal and tags. */
  editing: boolean;
};
/** What saving starts from, for any plan in the results. */
export function subjectOf({ entry, version }: Match): SaveSubject {
  const mine = entry.source === 'templates';
  return {
    facts: version.average,
    meals: version.days[0]!.meals,
    days: version.days.length,
    goal: entry.goal,
    tags: entry.tags,
    name: mine ? entry.name : undefined,
    editing: mine,
  };
}
/** The name writes itself: what it is for, how much and in how many meals. */
export function suggestedName(
  s: Pick<SaveSubject, 'facts' | 'meals' | 'goal'>,
  locale: Locale,
): string {
  const c = discoveryCopy(locale);
  const kcal = num(Math.round(s.facts.kcal / 10) * 10);
  const goal = s.goal ? GOAL_WORD[locale][s.goal] : null;
  if (locale === 'ar')
    return `${goal ? `${goal} ` : ''}${kcal}، ${c.meals(s.meals)}`;
  return `${goal ? `${goal[0]!.toUpperCase()}${goal.slice(1)} ` : ''}${kcal}, ${c.meals(s.meals)}`;
}
