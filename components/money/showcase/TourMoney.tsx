'use client';

/** Money and Payments as product tours point at them: a gym's owner, invented payments, nothing that reaches a server. */
import { useMemo } from 'react';
import { BookProvider, type MoneyPort } from '../book';
import { DeskProvider } from '../draw/Desk';
import { Ledger } from '../draw/Ledger';
import { Length } from '../draw/Length';
import { GYMS, lines, openPage, planOf, sample, upgradeOf } from '../sample';

const GYM = GYMS.helio.id;
export function TourMoney({ page }: { page: 'money' | 'payments' }) {
  const money = useMemo(() => sample(GYM, undefined, []), []);
  const port = useMemo(
    (): MoneyPort => ({
      records: async (month, keep, asked) =>
        lines(GYM, month, keep, '', 6, [], asked),
      list: async (month, keep, q, size) =>
        lines(GYM, month, keep, q, size, []),
      open: async (kind, q, size) => openPage(GYM, kind, q, size, []),
      plan: async (id) => planOf(GYM, id, []),
      upgrades: async (plan) => upgradeOf(plan),
      record: async () => 'denied',
      upgrade: async () => 'denied',
    }),
    [],
  );
  return (
    <BookProvider money={money} port={port}>
      <DeskProvider>{page === 'money' ? <Length /> : <Ledger />}</DeskProvider>
    </BookProvider>
  );
}
