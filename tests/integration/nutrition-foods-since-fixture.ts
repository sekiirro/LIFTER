import type postgres from 'postgres';
import {
  have,
  listOf,
  NO_PARTS,
  readAnswer,
  takeParts,
  type FoodParts,
  type Have,
} from '../../lib/nutrition-lab/food-parts';

export async function askSince(tx: postgres.TransactionSql, asked: Have) {
  const [row] = await tx<{ r: string }[]>`
    select public.nutrition_foods_since(${asked ? tx.json(asked as never) : null}) r`;
  return readAnswer(row!.r)!;
}
/** Asks as a device does, until it has everything. */
export async function partsSince(
  tx: postgres.TransactionSql,
  kept: FoodParts = NO_PARTS,
) {
  const sent: number[] = [];
  for (;;) {
    const answer = await askSince(tx, have(kept));
    kept = takeParts(kept, answer);
    sent.push(...answer.parts.map(({ part }) => part));
    if (!answer.more) return { kept, sent };
  }
}
export const foodsSince = async (tx: postgres.TransactionSql) =>
  listOf((await partsSince(tx)).kept);
