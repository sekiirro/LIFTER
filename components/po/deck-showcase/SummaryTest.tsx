'use client';

/**
 * TEST OF THE FRAME'S NUMBERS ONLY (T02-C-frame, Lab 5 patch, COORDINATION 23): a page hands the frame T02-B's summary
 * through `takeSummary`, as Today will. Invented numbers; showcase only. Card, menu, phone bar and bell change together.
 */
import { useEffect, useRef, useState } from 'react';
import { useDeckContext, useDeckPage } from '../deck/context';
import { HELIO } from './ownerCases';

type Gym = {
  checkin: number | null;
  plan: number;
  food: number;
};
const START: Record<string, Gym> = {
  [HELIO]: { checkin: 11, plan: 2, food: 3 },
};
const OTHER: Gym = { checkin: 4, plan: 1, food: 2 };

/* Unread comes from the frame's own count of the invented notices, so the bell and its panel agree, as they do on real
   data where both follow the same server rule. */
function r1(
  at: number,
  gyms: Record<string, Gym>,
  unread: (ws: string) => number,
) {
  return {
    status: 'ok',
    as_of: new Date(at).toISOString(),
    at_least: Object.values(gyms).some((g) => g.checkin === null),
    gyms: Object.entries(gyms).map(([ws, g]) => ({
      ws,
      unread: unread(ws),
      open: g.checkin === null ? null : g.checkin + g.plan + g.food,
      late: g.checkin === null ? null : 1,
      checkin: g.checkin,
      plan: g.plan,
      food: g.food,
      sources: {
        checkin: g.checkin === null ? 'failed' : 'ok',
        plan: 'ok',
        food: 'ok',
      },
    })),
  };
}

export function SummaryTest() {
  const page = useDeckPage();
  const ar = page.locale === 'ar';
  const ids = page.workspaces.filter((w) => !w.status).map((w) => w.id);
  const [gyms, setGyms] = useState<Record<string, Gym>>(() =>
    Object.fromEntries(ids.map((id) => [id, START[id] ?? OTHER])),
  );
  const said = useRef(false);
  const take = page.takeSummary;
  const tally = useDeckContext()?.tally;
  const unread = (id: string) => tally?.[id]?.unread ?? 0;
  const ws = page.ws?.id;
  const counted = !!(ws && tally?.[ws]);
  /* The first answer, as Today's first read hands it over, once the frame has its own count to agree with. */
  useEffect(() => {
    if (said.current || !take || !counted) return;
    said.current = true;
    take(r1(Date.now(), gyms, (id) => tally?.[id]?.unread ?? 0));
  }, [take, gyms, counted, tally]);
  const hand = (next: Record<string, Gym>, at = Date.now()) => {
    setGyms(next);
    take?.(r1(at, next, unread));
  };
  const mine = ws ? gyms[ws] : undefined;
  if (!take)
    return (
      <main className="osp">
        <p className="osp-note">No takeSummary in this frame.</p>
      </main>
    );
  return (
    <main className="osp" data-summary-test>
      <p className="osp-note">
        {ar
          ? 'اختبار أرقام الإطار بس: الصفحة بتدي الإطار ملخص T02-B'
          : "Test of the frame's numbers only: the page hands the frame T02-B's summary"}
      </p>
      <p>
        {ws && mine
          ? `check-ins ${mine.checkin ?? '—'} · plans ${mine.plan} · food ${mine.food} · unread ${unread(ws)}`
          : ''}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          disabled={!ws || !mine?.checkin}
          onClick={() =>
            ws &&
            mine &&
            hand({
              ...gyms,
              [ws]: { ...mine, checkin: (mine.checkin ?? 1) - 1 },
            })
          }
        >
          Finish one check-in
        </button>
        <button
          type="button"
          onClick={() =>
            take(
              r1(
                Date.now() - 60_000,
                Object.fromEntries(
                  ids.map((id) => [id, { checkin: 99, plan: 99, food: 99 }]),
                ),
                () => 99,
              ),
            )
          }
        >
          An older answer (changes nothing)
        </button>
        <button
          type="button"
          disabled={!ws || !mine}
          onClick={() =>
            ws && mine && hand({ ...gyms, [ws]: { ...mine, checkin: null } })
          }
        >
          Check-ins could not be read
        </button>
        <button type="button" onClick={() => take(null)}>
          summary: null (keeps what it shows)
        </button>
        <button
          type="button"
          onClick={() =>
            page.visit({
              key: 'home',
              ws,
              href: `/?workspace=${ws}&view=notices`,
            })
          }
        >
          Arrive at Today with view=notices
        </button>
      </div>
    </main>
  );
}
