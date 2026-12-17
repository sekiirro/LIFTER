import type { Actor } from '../../../lib/auth/authorize';
import { forbidden } from 'next/navigation';
import { Package, PackageOpen } from 'lucide-react';
import { PageHeader } from '../../../components/ds/PageHeader';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../lib/owner-operations/read';
import { loadPackageOffers } from '../../../lib/packages/read';
import { tierLabel } from '../../../lib/packages/tier-label';
import { typeLabel } from '../../../lib/packages/category-label';
import {
  buildPricingModel,
  durationLabel,
  initialSelection,
} from '../../../lib/packages/pricing-model';
import {
  PricingPlans,
  type PricingCopy,
} from '../../../components/packages/PricingPlans';

/*
 * WO read-only pricing plan (S91 P12). Data loading, permission check (generate_registration_link
 * via loadPackageOffers), workspace scoping and the `?package=` query are unchanged from the
 * previous view; only the presentation is new. WO never administers the catalog.
 */

export async function OwnerPackages({
  actor,
  query,
}: {
  actor: Actor;
  query: OwnerSearch;
}) {
  const {
    workspace,
    messages: m,
    locale,
  } = await ownerContext(query.workspace, actor);
  const header = (
    <PageHeader
      className="mx-auto mb-6 w-fit max-w-[var(--readable-width)]"
      icon={<Package />}
      title={m['wo.packages']}
      subtitle={m['s91.pkg.subtitle']}
    />
  );
  const frame = (children: React.ReactNode) => (
    <main className="mx-auto flex min-h-[var(--owner-page-height,100dvh)] w-full min-w-0 max-w-[var(--content-width)] flex-col px-4 py-8 md:px-5">
      <div className="my-auto min-w-0">
        {header}
        {children}
      </div>
    </main>
  );
  const empty = (title: string, body?: string) =>
    frame(
      <div className="mx-auto flex max-w-sm flex-col items-center gap-2 py-12 text-center">
        <PackageOpen aria-hidden className="size-8 text-label-secondary" />
        <p role="status" className="m-0 text-headline text-label">
          {title}
        </p>
        {body ? (
          <p className="m-0 text-subheadline text-label-secondary">{body}</p>
        ) : null}
      </div>,
    );

  if (!workspace) return empty(m['wo.noWorkspace']);
  const data = await loadPackageOffers(actor, workspace);
  // Capability denial on a valid active workspace -> PermissionDenied (distinct from Ghost 404).
  if (data.status === 'denied') forbidden();
  // Fetch failure -> route error boundary (shell persists, working Retry); distinct from 404/denied.
  if (data.status !== 'ok') throw new Error('packages_unavailable');

  const packageParam =
    typeof query.package === 'string' ? query.package : undefined;
  const model = buildPricingModel(data);
  const selection = initialSelection(model, packageParam);
  if (!selection)
    return empty(m['s91.pkg.empty.title'], m['s91.pkg.empty.body']);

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
    // PLACEHOLDER COPY until the PO portal supplies real package content (S91-PO-5).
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
  const durationLabels: Record<string, string> = {};
  for (const entry of model.types)
    for (const option of entry.durations)
      durationLabels[option.key] = durationLabel(option, locale);

  return frame(
    <PricingPlans
      key={`${workspace}:${packageParam ?? ''}`}
      model={model}
      initial={selection}
      locale={locale}
      copy={copy}
      // Tier names stay Latin in Arabic (BIZ-03 / S85-PO-2).
      tierNames={{
        1: tierLabel(1, 'en'),
        2: tierLabel(2, 'en'),
        3: tierLabel(3, 'en'),
      }}
      typeLabels={{
        'Year-round': typeLabel('Year-round', locale),
        Promotional: typeLabel('Promotional', locale),
      }}
      durationLabels={durationLabels}
    />,
  );
}
