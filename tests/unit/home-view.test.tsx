import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({ children, ...props }: React.ComponentProps<'a'>) =>
      React.createElement('a', { ...props }, children),
  };
});

import { HomeView, type HomeViewProps } from '../../components/home/HomeView';
import { HomeSkeleton } from '../../components/home/HomeSkeleton';
import { s91HomeAr } from '../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../lib/i18n/messages/s91-home.en';

const months = (value: string) =>
  Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, '0')}`,
    amountMinor: i === 11 ? value : '0',
  }));

const base = (over: Partial<HomeViewProps> = {}): HomeViewProps => ({
  firstName: 'Mona',
  today: '2026-12-05',
  attention: { approvalCount: 3, events: [], partial: false },
  locale: 'en',
  workspace: 'ws-1',
  period: 'month',
  activeClients: 4,
  monthly: { amountMinor: '562500', pendingCount: 0, hasCollections: true },
  revenueYears: [{ year: 2026, pendingCount: 0, months: months('562500') }],
  donut: {
    available: true,
    totalMinor: '562500',
    pendingCount: 0,
    segments: [
      {
        id: 'p1',
        value: 3,
        label: 'Egypt Promotional',
        labelAr: 'Egypt Promotional',
      },
    ],
  },
  team: [
    {
      id: 't1',
      name: 'Coach One',
      assignedClients: 4,
      completedPlans: 2,
      completedFollowUps: 1,
      latePlans: 0,
      lateFollowUps: 0,
    },
  ],
  expiring: [
    {
      subscriptionId: 's1',
      clientId: 'c1',
      name: 'Client One',
      expiresAt: '2026-12-06T10:00:00.000Z',
      state: 'expiring',
    },
  ],
  paymentItems: [],
  ...over,
});

describe('P03 Home view', () => {
  it('renders greeting, metrics, chart table, team, renewals and payments in EN', () => {
    const html = renderToStaticMarkup(<HomeView {...base()} />);
    expect(html).toContain('Hi, ');
    expect(html).toContain('Mona');
    expect(html).toContain('EGP');
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain('Monthly collections table');
    expect(html).toContain('By Package');
    expect(html).toContain('Approve All');
    expect(html).toContain('Team workload');
    expect(html).toContain('href="/team?workspace=ws-1"');
    expect(html).not.toContain('Open team');
    expect(html).toContain('SkiperSquiCircleFilterLayout');
    expect(html).toContain('Client One');
    expect(html).toContain('/clients/c1?workspace=ws-1');
    expect(html).toContain('/priority?workspace=ws-1&amp;filter=approvals');
  });

  it('renders AR copy with Western digits and no diagonal-arrow link', () => {
    const html = renderToStaticMarkup(<HomeView {...base({ locale: 'ar' })} />);
    expect(html).toContain('أهلاً يا');
    expect(html).toContain(s91HomeAr.teamTitle);
    expect(html).not.toMatch(/[٠-٩]/);
    expect(html).not.toContain('lucide-arrow-up-right');
  });

  it('keeps honest states when data is unavailable or empty', () => {
    const html = renderToStaticMarkup(
      <HomeView
        {...base({
          activeClients: null,
          monthly: null,
          revenueYears: null,
          team: null,
          expiring: null,
          paymentItems: null,
          attention: { approvalCount: null, events: [], partial: true },
        })}
      />,
    );
    expect(html).toContain('Revenue is unavailable.');
    expect(html).toContain('Team workload is unavailable.');
    expect(html).toContain('Expiry details are unavailable.');
    expect(html).toContain('Payments are unavailable.');
  });

  it('does not invent history: a workspace with no collections shows the empty chart note', () => {
    const html = renderToStaticMarkup(
      <HomeView
        {...base({
          monthly: { amountMinor: '0', pendingCount: 0, hasCollections: false },
          revenueYears: [],
          team: [],
          expiring: [],
        })}
      />,
    );
    expect(html).toContain('No collections yet.');
    expect(html).toContain('No coaches yet.');
    expect(html).toContain('Nothing expiring soon or expired.');
  });

  it('skeleton announces itself and keeps parity of EN/AR copy keys', () => {
    expect(
      renderToStaticMarkup(<HomeSkeleton label="Loading home" />),
    ).toContain('aria-busy="true"');
    expect(Object.keys(s91HomeAr).sort()).toEqual(
      Object.keys(s91HomeEn).sort(),
    );
  });
});
