/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => {
  const router = { push: () => {}, replace: () => {}, refresh: () => {} };
  return {
    useRouter: () => router,
    usePathname: () => '/payments',
    useSearchParams: () => new URLSearchParams(),
  };
});

import {
  emptyBook,
  type Answer,
  type Port,
  type RefundRow,
} from '../../components/po/finance/port';
import {
  FinanceStore,
  useFin,
  type Fin,
} from '../../components/po/finance/store';

const TODAY = '2026-12-29';
afterEach(cleanup);

/** As the database does it: one key counts once, a new key needs what was given back so far and the version of the plan. */
function platform() {
  const seen = new Map<string, number>(),
    state = { back: 0, rev: 3, cut: 0, before: 0 };
  const refund = async (
    row: RefundRow,
    key: string,
  ): Promise<Answer<{ day: string }>> => {
    if (state.before-- > 0) throw new Error('never arrived');
    if (!seen.has(key)) {
      if (row.back !== state.back || row.rev !== state.rev)
        return { ok: false, why: 'changed' };
      seen.set(key, row.minor);
      state.back += row.minor;
      state.rev += 1;
    }
    if (state.cut-- > 0) throw new Error('the answer got lost');
    return { ok: true, day: TODAY };
  };
  let fin!: Fin;
  function Hand() {
    fin = useFin();
    return null;
  }
  render(
    <FinanceStore
      port={{ live: true, read: async () => null, refund } as unknown as Port}
      start={emptyBook(TODAY)}
      today={TODAY}
      memory="test"
    >
      <Hand />
    </FinanceStore>,
  );
  /** The window reads the plan first, so every press carries what is true now. */
  const press = async (minor = 50_000) => {
    let got: unknown;
    await act(async () => {
      got = await fin.act.refund(
        {
          ws: 'w',
          client: 'c',
          sub: 's',
          minor,
          cur: 'EGP',
          whole: false,
          about: 'other',
          reason: 'moved away',
          coach: null,
          points: 0,
          rev: state.rev,
          back: state.back,
        },
        { pack: 'Gold', share: 0.15 },
      );
    });
    return got;
  };
  return { state, seen, press };
}

describe('A refund of the Platform Owner', () => {
  it('counts once when no answer came back and it is pressed again after the plan was read again', async () => {
    const { state, seen, press } = platform();
    state.cut = 2;
    expect(await press()).toBe(false);
    expect(state.back).toBe(50_000);
    expect(await press()).toBe(true);
    expect(seen.size).toBe(1);
    expect(state.back).toBe(50_000);
  });
  it('goes out when it never arrived', async () => {
    const { state, press } = platform();
    state.before = 2;
    expect(await press()).toBe(false);
    expect(state.back).toBe(0);
    expect(await press()).toBe(true);
    expect(state.back).toBe(50_000);
  });
  it('counts twice when the same amount is given back twice on purpose', async () => {
    const { state, press } = platform();
    expect(await press()).toBe(true);
    expect(await press()).toBe(true);
    expect(state.back).toBe(100_000);
  });
});
