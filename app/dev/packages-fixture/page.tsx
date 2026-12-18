import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { PricingPlans } from '../../../components/packages/PricingPlans';
import type { PricingCopy } from '../../../components/packages/PricingPlans';
import {
  durationLabel,
  type PricingModel,
} from '../../../lib/packages/pricing-model';
import { typeLabel } from '../../../lib/packages/category-label';
import {
  LOCALE_COOKIE,
  parseLocale,
  parseTheme,
  THEME_COOKIE,
} from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';

/*
 * Dev-only layout fixture (404 in production). Synthetic prices exist ONLY to exercise the
 * three-tier layout and the "not offered" state; they are never shown to users.
 */
const cell = (n: number, minor: string, currency: string, name: string) => ({
  offerId: `fixture-${n}`,
  amountMinor: minor,
  currency,
  name,
  commissionBp: 500,
});

export default async function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  const jar = await cookies();
  const locale = parseLocale(jar.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const m = getMessages(locale);
  const m1 = { key: 'm1', days: 30, months: 1 };
  const m3 = { key: 'm3', days: 90, months: 3 };
  const durations = [m1, m3];
  const model: PricingModel = {
    types: [
      {
        type: 'Year-round',
        ranks: [1, 2, 3],
        durations,
        markets: {
          Egypt: {
            packageId: 'f-eg',
            cells: {
              '1:m1': cell(1, '40000', 'EGP', 'Fixture Egypt'),
              '2:m1': cell(2, '70000', 'EGP', 'Fixture Egypt'),
              '2:m3': cell(3, '180000', 'EGP', 'Fixture Egypt'),
              '3:m3': cell(4, '300000', 'EGP', 'Fixture Egypt'),
            },
          },
          International: {
            packageId: 'f-in',
            cells: {
              '1:m1': cell(5, '9000', 'USD', 'Fixture Global'),
              '3:m3': cell(6, '60000', 'SAR', 'Fixture Global'),
            },
          },
        },
      },
      {
        type: 'Promotional',
        ranks: [1, 2],
        durations: [m1],
        markets: {
          Egypt: {
            packageId: 'f-eg-p',
            cells: {
              '1:m1': cell(7, '30000', 'EGP', 'Fixture Promo'),
              '2:m1': cell(8, '50000', 'EGP', 'Fixture Promo'),
            },
          },
          International: null,
        },
      },
    ],
  };
  const copy: PricingCopy = {
    type: m['s91.pkg.type'],
    duration: m['s91.pkg.duration'],
    marketEgypt: m['s91.pkg.market.egypt'],
    marketOutside: m['s91.pkg.market.outside'],
    marketSwitch: m['s91.pkg.market.switch'],
    per: m['s91.pkg.per'],
    commission: m['s91.pkg.commission'],
    notOffered: m['s91.pkg.notOffered'],
    notOfferedEgypt: m['s91.pkg.notOffered.egypt'],
    notOfferedOutside: m['s91.pkg.notOffered.outside'],
    marketEmptyEgypt: m['s91.pkg.marketEmpty.egypt'],
    marketEmptyOutside: m['s91.pkg.marketEmpty.outside'],
    features: {
      1: [
        m['s91.pkg.tier1.feature1'],
        m['s91.pkg.tier1.feature2'],
        m['s91.pkg.tier1.feature3'],
      ],
      2: [
        m['s91.pkg.tier2.feature1'],
        m['s91.pkg.tier2.feature2'],
        m['s91.pkg.tier2.feature3'],
      ],
      3: [
        m['s91.pkg.tier3.feature1'],
        m['s91.pkg.tier3.feature2'],
        m['s91.pkg.tier3.feature3'],
      ],
    },
    descriptions: {
      1: m['s91.pkg.tier1.description'],
      2: m['s91.pkg.tier2.description'],
      3: m['s91.pkg.tier3.description'],
    },
  };
  return (
    <main
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-scope-theme={theme === 'dark' ? 'dark' : 'light'}
      className="min-h-dvh bg-grouped p-4 text-label md:p-8"
    >
      <p className="mb-6 text-center text-footnote text-label-secondary">
        Dev fixture: synthetic three-tier layout check, never shown to users.
      </p>
      <PricingPlans
        model={model}
        initial={{ type: 'Year-round', market: 'Egypt' }}
        locale={locale}
        copy={copy}
        tierNames={{ 1: 'Silver', 2: 'Gold', 3: 'Platinum' }}
        typeLabels={{
          'Year-round': typeLabel('Year-round', locale),
          Promotional: typeLabel('Promotional', locale),
        }}
        durationLabels={Object.fromEntries(
          durations.map((d) => [d.key, durationLabel(d, locale)]),
        )}
      />
    </main>
  );
}
