'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useClock } from '../../../lib/trainer-portal/hooks';
import type { MeData } from '../../../lib/trainer-portal/me-load';
import { TodaySkeleton } from '../today/TodayStates';
import { MeView } from '../me/MeView';

const WS = '00000000-0000-4000-8000-0000000000a1';

/** Synthetic My work: scenario=busy (approved history) | new (nothing yet). */
export function TrainerShowcaseMe() {
  const scenario = useSearchParams().get('scenario') ?? 'busy';
  const now = useClock(0);
  const data = useMemo<MeData | null>(() => {
    if (!now) return null;
    const month = `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(now)}-01`;
    const shift = (d: number) => {
      const [y, m] = month.split('-').map(Number);
      return new Date(Date.UTC(y!, m! - 1 - d, 1)).toISOString().slice(0, 10);
    };
    const fresh = scenario === 'new';
    const totals = [
      '0',
      '15350.00',
      '14900.00',
      '16200.00',
      '15000.00',
      '14800.00',
    ];
    return {
      now,
      month,
      currentMonth: month,
      mine: fresh
        ? {
            clients: {
              active: 0,
              frozen: 0,
              expiring: 0,
              waiting: 0,
              expired: 0,
              total: 0,
            },
            open: { plan: 0, followup: 0, food: 0, overdue: 0 },
          }
        : {
            clients: {
              active: 21,
              frozen: 2,
              expiring: 3,
              waiting: 1,
              expired: 2,
              total: 29,
            },
            open: { plan: 2, followup: 5, food: 1, overdue: 2 },
          },
      followups: fresh
        ? { status: 'ok', submitted: 0, done: 0, onTime: 0, weeks: [] }
        : {
            status: 'ok',
            submitted: 31,
            done: 26,
            onTime: 23,
            weeks: [9, 8, 7, 2, 0].map((done, i) => ({
              start: new Date(
                Date.parse(`${month}T00:00:00Z`) + i * 7 * 86_400_000,
              ).toISOString(),
              done,
              onTime: Math.max(0, done - (i === 1 ? 2 : i === 2 ? 1 : 0)),
            })),
          },
      pay: Array.from({ length: 6 }, (_, i) => ({
        month: shift(i),
        status: 'ok' as const,
        basic: fresh && i > 0 ? null : '12000.00',
        currency: 'EGP',
        approved: !fresh && i > 0,
        approvedTotal: !fresh && i > 0 ? totals[i]! : null,
      })),
      points: {
        status: 'ok' as const,
        data: {
          month: shift(0),
          closed: false,
          categories: {
            earned: fresh ? '1.00' : '6.00',
            transformationFeedback: fresh ? '0.00' : '2.00',
            planDelay: fresh ? '0.00' : '-1.00',
            checkinDelay: fresh ? '0.00' : '-0.50',
            refundReversal: '0.00',
            poAdjustment: '0.00',
          },
          total: fresh ? '1.00' : '6.50',
        },
      },
      extras: {
        status: 'ok' as const,
        currency: 'EGP',
        incentives: fresh ? null : '1500.00',
        deductions: fresh ? null : '250.00',
        points: null,
      },
      reasons: fresh
        ? []
        : [
            {
              amountMinor: '150000',
              currency: 'EGP',
              reason: 'Covered Hana’s clients for ten days',
              on: '2026-12-12',
            },
            {
              amountMinor: '-25000',
              currency: 'EGP',
              reason: 'Missed two calls',
              on: '2026-12-18',
            },
          ],
    };
  }, [now, scenario]);
  if (!data) return <TodaySkeleton />;
  return <MeView data={data} workspaceId={WS} />;
}
