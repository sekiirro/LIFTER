import { Suspense, type ReactNode } from 'react';
import {
  FinanceFrame,
  LiveFinance,
} from '../../../../components/po/finance/LiveFinance';
import { shiftMonth } from '../../../../components/po/finance/model';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { cairoDay } from '../../../../lib/platform-owner/finance';
import {
  financeOwner,
  readFinance,
} from '../../../../lib/platform-owner/finance.server';

/**
 * Money, Payments and Salaries are one drawing for the platform owner, so it lives here and not in the pages: it stays while
 * somebody walks from one to the next. Everybody else gets the pages below, and so does the platform owner on the page of one payment.
 */
export default async function FinanceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'platform_owner') return children;
  const today = cairoDay();
  return (
    <FinanceFrame
      drawing={
        <Suspense
          fallback={
            <LiveFinance start={undefined} today={today} user={actor.userId} />
          }
        >
          <Read today={today} user={actor.userId} />
        </Suspense>
      }
    >
      {children}
    </FinanceFrame>
  );
}

async function Read({ today, user }: { today: string; user: string }) {
  const client = await financeOwner();
  const month = today.slice(0, 7);
  const start = client
    ? await readFinance(client, [month, shiftMonth(month, -1)], true)
    : null;
  return <LiveFinance start={start} today={today} user={user} />;
}
