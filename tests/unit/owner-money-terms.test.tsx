/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { sumsNamed } from '../../components/money/draw/Owed';
import { Blank } from '../../components/money/draw/States';
import type { Words } from '../../components/money/words';
import { linesFrom, planFrom } from '../../lib/owner-money/shape';

afterEach(cleanup);
const ID = '11111111-1111-4111-8111-111111111111';
const w = {
  t: {
    money: 'Money',
    pays3: 'Payments',
    failTitle: 'Money didn’t open',
    failPays: 'Payments didn’t open',
  },
  to: (x: string) => x,
} as unknown as Words;

it('names the page it stands for, also when there is nothing to show', () => {
  for (const kind of ['empty', 'failed'] as const) {
    render(<Blank w={w} page="payments" kind={kind} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Payments',
    );
    cleanup();
    render(<Blank w={w} page="money" kind={kind} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Money');
    cleanup();
  }
});

it('names every currency of a sum, the pound too', () => {
  const usd = [{ cur: 'USD', minor: 336000 }];
  expect(sumsNamed(42000, usd)).toBe('420\u00a0EGP + 3,360\u00a0USD');
  expect(sumsNamed(0, usd)).toBe('3,360\u00a0USD');
  expect(sumsNamed(42000, [])).toBe('420\u00a0EGP');
  expect(sumsNamed(0, [])).toBe('0\u00a0EGP');
});

it('keeps what was paid in another currency beside the pounds', () => {
  const page = { status: 'ok', count: 2, paid_count: 2, paid_minor: '882000' };
  expect(
    linesFrom({ ...page, rows: [], paid_waiting: { USD: '1890000' } }),
  ).toMatchObject({
    minor: 882000,
    others: [{ cur: 'USD', minor: 1890000 }],
  });
  // The answer of a database without the new line.
  expect(linesFrom({ ...page, rows: [] })).toMatchObject({ others: [] });
});

it('tells what a term was sold as from what the client is on today', () => {
  const plan = {
    status: 'ok',
    today: '2026-12-30',
    sub: ID,
    client_id: ID,
    client: 'Hana',
    began: '2026-12-21',
    pack: 'Strength · 90 days',
    steps: [],
    ups: [],
  };
  const x = planFrom({ ...plan, term: 'Strength · 30 days', had: '84000' }, ID);
  expect(x).toMatchObject({ had: 84000 });
  expect(x!.termName).toMatch(/30/);
  expect(x!.packName).toMatch(/90/);
  const old = planFrom(plan, ID)!;
  expect(old).not.toHaveProperty('termName');
  expect(old).not.toHaveProperty('had');
});
