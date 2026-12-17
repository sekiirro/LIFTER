'use client';

import { useSearchParams } from 'next/navigation';
import { useClock } from '../../../lib/trainer-portal/hooks';
import type { TrainerRequest } from '../../../lib/trainer-portal/requests-load';
import { RequestsView } from '../requests/RequestsView';

const L = (en: string, ar: string) => ({ en, ar });

/** Synthetic food-replacement requests; decline is simulated by RequestsView in preview mode. */
function fixtures(now: number): TrainerRequest[] {
  const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const base = {
    planVersionId: 'pv-1',
    itemId: 'i-1',
    resolvedAt: null,
    draftPrepared: false,
    mine: true,
  };
  return [
    {
      ...base,
      id: 'r-1',
      clientId: 'c-1',
      clientName: 'Mariam Adel',
      planId: 'p-1',
      text: 'مش بحب السمك التونة، ممكن حاجة تانية فيها بروتين قريب؟',
      status: 'open',
      createdAt: ago(3),
      context: {
        dayLabel: L('Training day', 'يوم تمرين'),
        dayIndex: 1,
        mealName: L('Lunch', 'الغدا'),
        food: L('Canned tuna in water', 'تونة معلبة بالمية'),
        quantity: L('150 g', '150 جم'),
        alternatives: [
          {
            food: L('Chicken breast', 'صدور فراخ'),
            quantity: L('140 g', '140 جم'),
          },
        ],
      },
    },
    {
      ...base,
      id: 'r-2',
      clientId: 'c-2',
      clientName: 'Omar Hassan',
      planId: 'p-2',
      mine: false,
      text: 'The oats upset my stomach in the morning. Can I swap them?',
      status: 'open',
      createdAt: ago(27),
      context: {
        dayLabel: null,
        dayIndex: null,
        mealName: L('Breakfast', 'الفطار'),
        food: L('Rolled oats', 'شوفان'),
        quantity: L('80 g', '80 جم'),
        alternatives: [],
      },
    },
    {
      ...base,
      id: 'r-3',
      clientId: 'c-3',
      clientName: 'Nour Samir',
      planId: 'p-3',
      text: 'الزبادي اليوناني مش متوفر عندي',
      status: 'open',
      draftPrepared: true,
      createdAt: ago(50),
      context: {
        dayLabel: L('Rest day', 'يوم راحة'),
        dayIndex: 2,
        mealName: L('Snack', 'سناك'),
        food: L('Greek yogurt', 'زبادي يوناني'),
        quantity: L('2 × cup', '2 × كوباية'),
        alternatives: [
          {
            food: L('Cottage cheese', 'جبنة قريش'),
            quantity: L('200 g', '200 جم'),
          },
        ],
      },
    },
    {
      ...base,
      id: 'r-4',
      clientId: 'c-4',
      clientName: 'Youssef Kamal',
      planId: 'p-4',
      text: 'Can I have rice instead of potatoes?',
      status: 'approved',
      createdAt: ago(120),
      resolvedAt: ago(100),
      context: null,
    },
    {
      ...base,
      id: 'r-5',
      clientId: 'c-5',
      clientName: 'Salma Fathy',
      planId: 'p-5',
      text: 'عايزة شوكولاتة بدل الفاكهة',
      status: 'rejected',
      createdAt: ago(200),
      resolvedAt: ago(190),
      context: null,
    },
  ];
}

export function TrainerShowcaseRequests() {
  const scenario = useSearchParams().get('scenario') ?? 'busy';
  // Fixtures are relative to the client clock: 0 during SSR/hydration, then the real time.
  const now = useClock(0);
  if (!now) return null;
  if (scenario === 'error')
    return (
      <RequestsView
        workspaceId="00000000-0000-4000-8000-0000000000a1"
        requests={[]}
        failed
        serverNow={now}
      />
    );
  return (
    <RequestsView
      workspaceId="00000000-0000-4000-8000-0000000000a1"
      requests={scenario === 'empty' ? [] : fixtures(now)}
      serverNow={now}
    />
  );
}
