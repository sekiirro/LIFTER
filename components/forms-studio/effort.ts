/** About how long a form takes to answer, from what each answer asks for. Always shown as an estimate. */
import { kindOf, type KindId } from '../../lib/forms/engine/kinds';
import { placeForm } from '../../lib/forms/engine/tree';
import type { StaffFormDraft } from '../../lib/forms/staff-contracts';
import { count, type Lang } from '../../lib/forms-studio/dates';

const SECONDS: Partial<Record<KindId, number>> = {
  yesNo: 5,
  one: 8,
  many: 12,
  scale: 7,
  short: 14,
  long: 40,
  number: 10,
  weight: 12,
  measure: 20,
  days: 5,
  duration: 9,
  height: 8,
  date: 9,
  body: 14,
  tags: 22,
  photos: 9,
  note: 8,
};
/** Follow-ups count for a third: most clients skip them. */
export function minutes(form: StaffFormDraft): number {
  const s = placeForm(form)
    .flatMap((x) => x.items)
    .reduce(
      (n, i) =>
        n + (SECONDS[kindOf(i.question).id] ?? 4) * (i.depth > 0 ? 0.34 : 1),
      0,
    );
  return s / 60;
}
export function about(form: StaffFormDraft, lang: Lang): string {
  const m = minutes(form);
  if (m < 0.8) return lang === 'ar' ? 'أقل من دقيقة' : 'under a minute';
  const n = Math.round(m);
  return lang === 'ar'
    ? `حوالي ${count(n, lang, ['', ''], ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'])}`
    : `about ${n} min`;
}
