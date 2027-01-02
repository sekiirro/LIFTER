import { describe, expect, it } from 'vitest';
import {
  overdueFormsFrom,
  rankingFrom,
  salaryFrom,
} from '../../../lib/trainer-portal/coach-reads';

const form = {
  assignment: 'a',
  client: { id: 'c', name: 'N', telegram: null, drawing: null },
  title: { en: 'T' },
  required: true,
  deadline_at: '2026-12-01T00:00:00Z',
};
const forms = { status: 'ok', ws: 'w', total: 3, matched: 3, next: null };

describe('the coach’s reads', () => {
  it('never turns an answer that is not whole into nothing there', () => {
    expect(overdueFormsFrom({ ...forms, rows: [form] })?.rows).toHaveLength(1);
    expect(overdueFormsFrom({ ...forms, rows: [form, {}] })).toBeNull();
    expect(overdueFormsFrom({ ...forms })).toBeNull();
    expect(overdueFormsFrom({ ...forms, total: null, rows: [] })).toBeNull();
    expect(
      salaryFrom({ status: 'ok', months: [{ month: '2026-12' }] }),
    ).toBeNull();
    expect(
      salaryFrom({
        status: 'ok',
        months: [{ month: '2026-12', status: 'failed' }],
      }),
    ).toEqual([{ month: '2026-12', status: 'failed' }]);
  });

  it('keeps off, empty and no month apart, and takes nothing about hidden people', () => {
    expect(rankingFrom({ status: 'off' })).toEqual({ status: 'off' });
    expect(rankingFrom({ status: 'empty' })).toEqual({ status: 'empty' });
    expect(rankingFrom({ status: 'no_month', months: ['2026-10'] })).toEqual({
      status: 'no_month',
      months: ['2026-10'],
    });
    const got = rankingFrom({
      status: 'ok',
      month: '2026-10',
      months: ['2026-10'],
      current: true,
      named: 1,
      next: null,
      total: 9,
      places: [{ n: 1, name: 'x', rule: 'score' }],
    });
    expect(got).not.toHaveProperty('total');
    expect(got?.status === 'ok' && got.places[0]).toEqual({
      n: 1,
      name: 'x',
      drawing: null,
    });
  });
});
