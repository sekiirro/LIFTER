/* What is said about a client in more than one place: their goal, their day, how long ago, and the small drawings. */
import type { ReactNode } from 'react';
import type { CheckinQuestion } from '../../../../lib/client-record/checkin-compare';
import type { ClientNutritionProfile } from '../../../../lib/nutrition-lab/types';

export type Submission = {
  id: string;
  title: string;
  submittedAt: string;
  questions: CheckinQuestion[];
};

type T = (ar: string, en: string) => string;

export function ago(at: string, t: T, locale: 'ar' | 'en') {
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86400000);
  if (Number.isNaN(days) || days < 0) return '';
  if (days === 0) return t('النهارده', 'today');
  return new Intl.RelativeTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    {
      numeric: 'auto',
    },
  ).format(
    days < 45 ? -days : -Math.round(days / 30),
    days < 45 ? 'day' : 'month',
  );
}

export const GOAL: Record<string, [string, string]> = {
  cutting: ['تنشيف', 'Cutting'],
  extreme_cutting: ['تنشيف عنيف', 'Aggressive cut'],
  muscle_gain: ['زيادة عضل', 'Muscle gain'],
  recomposition: ['إعادة تكوين الجسم', 'Recomposition'],
  fat_loss: ['نزول دهون', 'Fat loss'],
  maintenance: ['ثبات', 'Maintenance'],
};
export const BUDGET: Record<string, [string, string]> = {
  low: ['على القد', 'Low'],
  medium: ['متوسطة', 'Medium'],
  high: ['مفتوحة', 'High'],
};
export const LIFE: Record<string, [string, string]> = {
  sedentary: ['قعاد معظم اليوم', 'Mostly sitting'],
  light: ['حركة خفيفة', 'Light movement'],
  moderate: ['حركة متوسطة', 'Moderate movement'],
  high: ['شغل بدني', 'Physical work'],
};
export const say = (
  map: Record<string, [string, string]>,
  key: string,
  t: T,
) => (map[key] ? t(...map[key]) : key);
export const no = (value: string | undefined) =>
  !value || /^(no|لا|لأ)$/i.test(value);
/** Something was written, and it is not "no". */
export const isYes = (value: string) => !no(value);
export const yes = (value: string) => /^(yes|نعم|اه|آه)$/i.test(value);

export function clientGoal(profile: ClientNutritionProfile, t: T) {
  const goal = profile.goal?.value ?? profile.clientGoalType?.value;
  return goal ? say(GOAL, goal, t) : null;
}
export function clientWeight(profile: ClientNutritionProfile) {
  const later = profile.laterWeights[0];
  return later
    ? { kg: later.kg, at: later.at, source: 'checkin' as const }
    : profile.weightKg
      ? {
          kg: profile.weightKg.value,
          at: profile.weightKg.at,
          source: 'intake' as const,
        }
      : null;
}

/** One line for the folded card. */
export function clientLine(
  profile: ClientNutritionProfile | null | undefined,
  t: T,
): ReactNode {
  if (profile === undefined) return t('بنقرا الاستمارة…', 'Reading the form…');
  if (!profile) return t('الاستمارة مش متاحة', 'Form unavailable');
  const weight = clientWeight(profile);
  const parts = [
    weight && t(`${weight.kg} كجم`, `${weight.kg} kg`),
    clientGoal(profile, t),
    !no(profile.allergies?.value) &&
      t(
        yes(profile.allergies!.value)
          ? 'فيه حساسية'
          : `حساسية: ${profile.allergies!.value}`,
        yes(profile.allergies!.value)
          ? 'Has an allergy'
          : `Allergy: ${profile.allergies!.value}`,
      ),
  ].filter(Boolean);
  return parts.length
    ? parts.join(t('، ', ', '))
    : t('مفيش استمارة تغذية', 'No nutrition form yet');
}

/** Low, medium, open: one, two or three coins. */
export const Budget = ({ level }: { level: 'low' | 'medium' | 'high' }) => {
  const n = { low: 1, medium: 2, high: 3 }[level];
  return (
    <span className="nx-coins" aria-hidden>
      {[1, 2, 3].map((i) => (
        <i key={i} data-on={i <= n || undefined} />
      ))}
    </span>
  );
};
export const Dots = ({ n, of }: { n: number; of: number }) => (
  <span className="nx-dotrow" aria-hidden>
    {Array.from({ length: of }, (_, i) => (
      <i key={i} data-on={i < n || undefined} />
    ))}
  </span>
);

/**
 * Two letters for a face. An Arabic name gives its first two, joined as they are written: one alone can look like a sign,
 * «إ» reads as "!". A Latin name gives its initials, as everywhere in the app.
 */
export const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  const letters = [...(words[0] ?? '')];
  if (/\p{Script=Arabic}/u.test(letters[0] ?? ''))
    return letters.slice(0, 2).join('');
  const last = words.length > 1 ? ([...words.at(-1)!][0] ?? '') : '';
  return `${letters[0] ?? ''}${last}`.toUpperCase();
};
