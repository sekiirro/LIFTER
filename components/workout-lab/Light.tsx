'use client';

/* What the pointer is on, lit in every place at once. It is one rule of style, not a change to a hundred rows, so it is
   as quick with four weeks as with one day. */
import { exercise, useLab, useLabStore } from './store';

const safe = (m: string) => m.replace(/[^a-z_]/g, '');
export function Light() {
  const lab = useLabStore();
  const muscle = useLab((s) => s.lit?.muscle ?? null),
    open = useLab((s) => s.muscle),
    items = useLab((s) => s.lit?.items ?? null);
  const rules: string[] = [];
  const main = muscle ?? open;
  if (main)
    rules.push(
      `.ec [data-main='${safe(main)}'],.ec .ec-led-row[data-m='${safe(main)}']{--mark:var(--blue)}`,
    );
  if (muscle)
    rules.push(
      `.ec :is(.ec-line,.ec-row,.ec-ph-row):not([data-main='${safe(muscle)}'],[data-help~='${safe(muscle)}']){opacity:.6}`,
      `.ec .ec-line:not([data-main='${safe(muscle)}'],[data-help~='${safe(muscle)}']){opacity:.75}`,
    );
  if (items?.size) {
    const first = new Set<string>(),
      help = new Set<string>();
    for (const id of items) {
      const i = lab.itemOf(id, lab.shown());
      if (!i) continue;
      const e = exercise(i.ex);
      first.add(e.primary);
      for (const h of e.secondary) help.add(h);
    }
    if (first.size)
      rules.push(
        [...first]
          .map((m) => `.ec .ec-led-row[data-m='${safe(m)}']`)
          .join(',') + '{--mark:var(--blue)}',
        [...first, ...help]
          .map((m) => `.ec .ec-led-row[data-m='${safe(m)}'] .ec-led-name`)
          .join(',') + '{color:var(--ink);font-weight:600}',
      );
  }
  return rules.length ? <style>{rules.join('')}</style> : null;
}
