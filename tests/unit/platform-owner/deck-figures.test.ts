import { expect, it } from 'vitest';
import {
  clientsText,
  deckCopies,
  figure,
  workspacesText,
} from '../../../components/po/deck/copy';
import { ownerPlan } from '../../../components/po/deck/ownerPlan';

it('counts in the frame have a separator from 1,000 and Western digits in both languages', () => {
  expect([999, 1000, 4079, 12345].map(figure)).toEqual([
    '999',
    '1,000',
    '4,079',
    '12,345',
  ]);
  for (const locale of ['en', 'ar'] as const) {
    expect(clientsText(10024, locale)).toMatch(/^10,024 /);
    expect(workspacesText(1200, locale)).toMatch(/^1,200 /);
    const line = ownerPlan.line(
      { id: 'a', label: 'A', clients: null } as Parameters<
        typeof ownerPlan.line
      >[0],
      { n: 4079 },
      deckCopies[locale],
      locale,
    );
    expect(line).toContain('4,079');
  }
});
