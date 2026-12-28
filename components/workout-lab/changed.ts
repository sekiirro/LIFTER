/* What differs from the version that went out last. The header, the review and the template ask the same question. */
import { diffPrograms, type DayChange } from '../../lib/workout-lab/diff';
import type { Program } from '../../lib/workout-lab/types';
import type { Version } from './client';

const NOTHING: Program = { note: '', days: [] };
const kept = new WeakMap<Program, { base: Program; days: DayChange[] }>();
/** Kept per pair, because it is asked for again with every number that is written. */
export function changesOf(
  program: Program,
  versions: readonly Version[],
): DayChange[] {
  const base = versions[0]?.program ?? NOTHING;
  const have = kept.get(program);
  if (have?.base === base) return have.days;
  const days = diffPrograms(base, program);
  kept.set(program, { base, days });
  return days;
}
export type Whole = { what: 'name' | 'note'; was: string; now: string };
/** The name goes out with a version, and so does the note for the whole plan. */
export function wholeChanges(
  name: string,
  program: Program,
  versions: readonly Version[],
): Whole[] {
  const last = versions[0];
  if (!last) return [];
  const now = name.trim().slice(0, 120).trim();
  return [
    ...(last.name !== undefined && last.name !== now
      ? [{ what: 'name' as const, was: last.name, now }]
      : []),
    ...(last.program.note !== program.note
      ? [{ what: 'note' as const, was: last.program.note, now: program.note }]
      : []),
  ];
}
