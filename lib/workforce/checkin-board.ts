import { readTrainerCheckins, type ReadCheckinsResult } from './checkins';
import type { TrainerCheckinRow } from './types';

/** Counts, filters and sorting must cover the whole window, so every page is read (the RPC caps at 100). */
export async function readCheckinBoard(params: {
  workspaceId: string;
  from: string;
  to: string;
}): Promise<ReadCheckinsResult & { truncated?: boolean }> {
  const rows: TrainerCheckinRow[] = [];
  for (let offset = 0; offset <= 10_000; offset += 100) {
    const page = await readTrainerCheckins({ ...params, limit: 100, offset });
    if (page.status !== 'ok') return page;
    rows.push(...page.checkins);
    if (page.checkins.length < 100) return { status: 'ok', checkins: rows };
  }
  return { status: 'ok', checkins: rows, truncated: true };
}
