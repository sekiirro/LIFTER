import { describe, expect, it } from 'vitest';
import { salariesFrom } from '../../../lib/platform-owner/finance';

describe('points another salary already took', () => {
  it('are no part of this salary, so its parts add up to its total', () => {
    const read = salariesFrom(
      '2027-01',
      {
        rows: [
          {
            user_id: 'a',
            salary: { amount_minor: '1000000', currency: 'EGP', revision: 1 },
            inputs: [],
            total_minor: '1000000',
            points: { status: 'elsewhere', points_month: '2026-12-01' },
          },
        ],
      },
      {
        rows: [
          {
            user_id: 'a',
            status: 'paid',
            net: '50.00',
            own: '50.00',
            value_minor: '1000',
            incentive_minor: '50000',
            currency: 'EGP',
          },
        ],
      },
      { people: [{ id: 'a', role: 'sales', joined: '2026-01' }], points: [] },
    );
    expect(read.points.a).toBeUndefined();
    expect(read.pay.a).toMatchObject({ base: 1000000, total: 1000000 });
  });
});
