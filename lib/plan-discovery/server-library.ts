/**
 * The web server's side of a search. The database checks permission on every call and sends a library again only when its
 * stamp changed. The same engine as on the device answers. Plan documents and notes are never part of it.
 */
import { answerFrom, pageOf, summaryOf } from './answer';
import { isOwnTag } from './ask';
import { foodWordsOf } from './context';
import type { Answer, Ask, LibrarySummary } from './contract';
import { examplesFor } from './examples';
import { entriesFrom, type LibraryRows } from './library-rows';
import type { PlanEntry, Source } from './types';

/** `nutrition_plan_library` as the signed-in coach. Must throw when the database refuses. */
export type ReadLibrary = (
  workspaceId: string,
  source: 'template' | 'plan',
  known: string | null,
) => Promise<LibraryRows | { stamp: string }>;
export type Library = { stamp: string; entries: PlanEntry[] };
/** What the reader needs before the first word is typed. */
export type Vocabulary = {
  foods: string[];
  tags: string[];
  summary: LibrarySummary;
  examples: string[];
};

const KEEP = 12;
const MOST = 400;
const kept = new Map<string, Library>();
/** `userId` keeps one coach's favourites out of another coach's library. */
export async function openLibrary(
  read: ReadLibrary,
  workspaceId: string,
  source: Source,
  userId: string,
): Promise<Library> {
  const key = `${workspaceId}:${source}:${source === 'templates' ? userId : ''}`;
  const old = kept.get(key);
  const rows = await read(
    workspaceId,
    source === 'templates' ? 'template' : 'plan',
    old?.stamp ?? null,
  );
  const library =
    'plans' in rows
      ? { stamp: rows.stamp ?? '', entries: entriesFrom(rows, source) }
      : old!;
  kept.delete(key);
  kept.set(key, library);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return library;
}
export const answerOne = ({ entries }: Library, ask: Ask): Answer =>
  pageOf(answerFrom(entries, ask), Math.min(MOST, ask.limit ?? 80));
export const vocabularyOf = (
  { entries }: Library,
  lang: 'ar' | 'en',
  now: number,
): Vocabulary => ({
  foods: [...foodWordsOf(entries).keys()],
  tags: [...new Set(entries.flatMap((e) => e.tags))].filter(isOwnTag),
  summary: summaryOf(entries, now),
  examples: examplesFor(entries, lang),
});
