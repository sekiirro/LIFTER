/*
 * DEV-ONLY synthetic Revenue scenarios (never imported in production: the page gates this behind NODE_ENV).
 * They exist to exercise states the real workspace cannot show yet: refunds, a third currency, an empty month,
 * no open balances and a failed collections reader. No data is written anywhere.
 */
import type { RevCollection, RevInstallment, RevRefund } from './overview';

type Input = {
  month: string;
  today: string;
  collections: RevCollection[] | null;
  installments: RevInstallment[] | null;
  currencies: string[];
};
type Output = {
  collections: RevCollection[] | null;
  installments: RevInstallment[] | null;
  refunds: RevRefund[];
  currencies: string[];
};

export function applyRevenueFixture(name: string, i: Input): Output | null {
  const day = (d: number) => `${i.month}-${String(d).padStart(2, '0')}`;
  const last =
    i.month === i.today.slice(0, 7) ? Number(i.today.slice(8, 10)) : 28;
  const base: Output = {
    collections: i.collections,
    installments: i.installments,
    refunds: [],
    currencies: i.currencies,
  };
  switch (name) {
    case 'refund': {
      const first = (i.collections ?? [])[0];
      base.refunds = (i.collections ?? [])
        .filter((c, k) => k % 7 === 0 || c === first)
        .slice(0, 3)
        .map((c, k) => ({
          id: `fx-r${k}`,
          day: c.day,
          amount: Math.min(c.amount, 84000),
          currency: c.currency,
          pkg: c.pkg,
          client: c.client,
        }));
      return base;
    }
    case 'sar': {
      const rows: RevCollection[] = [...(i.collections ?? [])];
      const pk = ['fx-Gulf · Offer season', 'fx-Gulf · All year'];
      for (let d = 1; d <= last; d += 2)
        rows.push({
          id: `fx-s${d}`,
          day: day(d),
          amount: (d % 3 === 0 ? 120000 : 45000) + d * 100,
          currency: 'SAR',
          pkg: pk[d % 2] as string,
          client: `Gulf client ${d}`,
          fxReady: d % 4 !== 0,
        });
      base.collections = rows;
      base.currencies = [...new Set([...i.currencies, 'SAR'])];
      return base;
    }
    case 'nocol':
      base.collections = [];
      return base;
    case 'noopen':
      base.installments = [];
      return base;
    case 'err':
      base.collections = null;
      return base;
    case 'errrail':
      base.installments = null;
      return base;
    default:
      return null;
  }
}
