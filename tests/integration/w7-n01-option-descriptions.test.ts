import { afterAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import starter from '../../lib/forms/s14-starter-content.json';

const db = sql();
afterAll(() => db.end());

describe('W7 N01 option descriptions', () => {
  it('accepts approved localized copy and rejects malformed localized arrays in the DB validator', async () => {
    const accepted = await db`select app_private.f15_valid_builder_definition(
      ${db.json(starter)}, true) as valid`;
    expect(accepted[0]?.valid).toBe(true);

    const n01 = starter.questions.find((question) => question.id === 'N01');
    const malformed = structuredClone(starter);
    const malformedN01 = malformed.questions.find(
      (question) => question.id === 'N01',
    )!;
    malformedN01.optionDescriptions = n01?.optionDescriptions?.slice(0, 4);
    const rejected = await db`select app_private.f15_valid_builder_definition(
      ${db.json(malformed)}, true) as valid`;
    expect(rejected[0]?.valid).toBe(false);
  });
});
