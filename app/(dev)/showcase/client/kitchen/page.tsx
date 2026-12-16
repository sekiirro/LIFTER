import { cookies } from 'next/headers';
import { JourneyHeader } from '../../../../../components/cp/core/JourneyHeader';
import { KitchenShowcase } from '../../../../../components/cp/kitchen/KitchenShowcase';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import type { KitchenStatus } from '../../../../../lib/client-portal/kitchen';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { calculateCairoD03Deadline } from '../../../../../lib/forms/cairo-deadline';

import type { SupportContact } from '../../../../../lib/client-portal/projections';

export const dynamic = 'force-dynamic';

/*
 * Synthetic submissions run through the real D-03 rule (cairo-d03-v1) — the
 * showcase never invents a deadline. Cairo is UTC+2 in December 2026.
 * 2026-12-13 is a Sunday; 12-11 and 12-18 are Fridays.
 */
const onTime = calculateCairoD03Deadline('2026-12-13T08:00:00Z'); // Sun 10:00 → days Sun..Thu
const afterCutoff = calculateCairoD03Deadline('2026-12-10T17:30:00Z'); // Thu 19:30 → starts Sat 12-12
const onFriday = calculateCairoD03Deadline('2026-12-11T09:00:00Z'); // Fri 11:00 → starts Sat 12-12
const midweek = calculateCairoD03Deadline('2026-12-09T08:00:00Z'); // Wed → Fri 12-11 is a rest day

const day = (n: number) =>
  `2026-12-${String(12 + n).padStart(2, '0')}T10:00:00Z`;

const STATES: Record<
  string,
  {
    status: KitchenStatus;
    now: string;
    intro?: boolean;
    contact?: SupportContact;
  }
> = {
  intro: {
    status: { kind: 'cooking', projection: onTime },
    now: day(1),
    intro: true,
  },
  'before-day-1': {
    status: { kind: 'cooking', projection: onFriday },
    now: '2026-12-11T13:00:00Z',
  },
  'after-cutoff': {
    status: { kind: 'cooking', projection: afterCutoff, afterCutoff: true },
    now: '2026-12-10T18:00:00Z',
  },
  friday: {
    status: { kind: 'cooking', projection: midweek },
    now: '2026-12-11T10:00:00Z',
  },
  d1: { status: { kind: 'cooking', projection: onTime }, now: day(1) },
  d2: { status: { kind: 'cooking', projection: onTime }, now: day(2) },
  d3: { status: { kind: 'cooking', projection: onTime }, now: day(3) },
  d4: { status: { kind: 'cooking', projection: onTime }, now: day(4) },
  d5: { status: { kind: 'cooking', projection: onTime }, now: day(5) },
  'no-projection': { status: { kind: 'cooking' }, now: day(2) },
  partial: {
    status: { kind: 'partial', ready: 'workout', projection: onTime },
    now: day(4),
  },
  early: { status: { kind: 'ready', early: true }, now: day(3) },
  ready: { status: { kind: 'ready' }, now: day(5) },
  late: { status: { kind: 'overdue' }, now: '2026-12-19T10:00:00Z' },
  'late-contact': {
    status: { kind: 'overdue' },
    now: '2026-12-19T10:00:00Z',
    contact: {
      trainerDisplayName: 'Omar',
      telegramUsername: 'omar_coach',
      workspaceSupportUrl: null,
    },
  },
  error: { status: { kind: 'error' }, now: day(2) },
};

export default async function KitchenShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const active = state && state in STATES ? state : 'd2';
  const entry = STATES[active]!;
  return (
    <PreviewFrame
      title="Kitchen"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/kitchen"
      states={Object.keys(STATES).map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <KitchenShowcase
        key={active}
        locale={locale}
        status={entry.status}
        now={entry.now}
        intro={entry.intro}
        contact={entry.contact}
        header={<JourneyHeader workspaceName="Iron Temple Gym" />}
      />
    </PreviewFrame>
  );
}
