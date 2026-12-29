'use client';

/**
 * Moving one client to a bigger package, as a window over any page of the gym's owner or the platform owner. It reads the plan
 * and the offers itself, compares the price on the screen on the server, and asks again exactly what it sent when an answer got
 * lost, also after it was closed or the page reloaded. CONTRACT.md of W02-D-money says what the page around it does.
 */
import { CircleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  readPlanAction,
  readUpgradesAction,
  upgradeMoneyAction,
} from '../../app/(app)/wo-money';
import { PopoverHost } from '../ds/Overlays';
import { DeckDialog } from '../po/deck/shared';
import { deriveGymLight, gymPageCss } from '../../lib/design/gym-light';
import { BookProvider, useRead, type MoneyPort } from './book';
import { DeskAlone } from './draw/desk-context';
import { Close } from './draw/plan';
import { UpgradeView } from './draw/UpgradeView';
import type { Money, Plan } from './model';
import { useWords, type Words } from './words';

/** The button shows its end first (Settle's seal). */
const SEAL = 900;
/** No month is on this page, so nothing is said about one. */
const NONE = { list: [], count: 0, minor: 0, others: [] };
/** A gym's frame brings its colour family. The platform owner's has none: here it is LIFTER's blue, for this window only. */
const BLUE = () =>
  gymPageCss(deriveGymLight(null)).replace(
    /html:root([^{,]*)\{/g,
    'html:root$1 .mn-alone{',
  );
const ALONE = (
  who: string,
  gym: string,
  today: string,
  platform: boolean,
): Money => ({
  who,
  ...(platform ? { platform: true as const } : {}),
  gym,
  today,
  month: {
    month: '',
    upTo: 0,
    length: 0,
    packs: [],
    cells: [],
    backs: [],
    unrated: [],
    scale: 0,
    before: null,
  },
  months: [],
  totals: null,
  open: {
    late: { ...NONE, today: 0 },
    coming: { ...NONE, days: [] },
    undated: NONE,
  },
});

export function UpgradeWindow({
  who,
  ws,
  sub,
  today,
  platform = false,
  open,
  onClose,
  onDone,
}: {
  /** The signed-in person: the server refuses a page that was opened by somebody else. */
  who: string;
  ws: string;
  /** The subscription to move. */
  sub: string;
  /** The day in Cairo, 2026-12-29. */
  today: string;
  /** The platform owner is on the page. */
  platform?: boolean;
  open: boolean;
  /** `changed`: something was recorded, or may have been and nobody knows yet. Then the client is read again. */
  onClose: (changed: boolean) => void;
  /** The upgrade is recorded, now or by an earlier press whose answer got lost: read the client again. */
  onDone: () => void;
}) {
  const w = useWords();
  const done = useRef(onDone),
    left = useRef(onClose),
    changed = useRef(false);
  useEffect(() => {
    done.current = onDone;
    left.current = onClose;
  });
  const close = useCallback(() => {
    const was = changed.current;
    changed.current = false;
    left.current(was);
  }, []);
  const money = useMemo(
    () => ALONE(who, ws, today, platform),
    [who, ws, today, platform],
  );
  const blue = useMemo(() => (platform ? BLUE() : ''), [platform]);
  /* Opened again, it asks again: the plan may have changed since. */
  const [turn, setTurn] = useState(0);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setTurn((n) => n + 1);
  }
  const port = useMemo(
    () =>
      ({
        turn,
        plan: (id: string) => readPlanAction(who, ws, id),
        upgrades: (plan: Plan) => readUpgradesAction(who, ws, plan.sub),
        upgrade: async (plan, offer, rev, key) => {
          changed.current = true;
          const a = await upgradeMoneyAction(
            who,
            ws,
            { sub: plan.sub, clientId: plan.clientId, cur: plan.cur },
            { id: offer.id, add: offer.add },
            rev,
            key,
          );
          if (a === 'changed' || a === 'denied') changed.current = false;
          if (a === 'done' || a === 'already')
            setTimeout(() => done.current(), SEAL);
          return a;
        },
      }) as Partial<MoneyPort> as MoneyPort,
    [who, ws, turn],
  );
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <BookProvider money={money} port={port}>
      <DeskAlone close={close}>
        <DeckDialog
          open={open}
          onClose={close}
          label={w.t.upgrade}
          className={`dk-sheet mn-side ${platform ? 'mn-alone' : ''}`}
        >
          {blue ? <style>{blue}</style> : null}
          <PopoverHost value={host}>
            <div className="mn mn-in-side" lang={w.locale} ref={setHost}>
              {open ? <Inside key={sub} w={w} sub={sub} /> : null}
            </div>
          </PopoverHost>
        </DeckDialog>
      </DeskAlone>
    </BookProvider>
  );
}

function Inside({ w, sub }: { w: Words; sub: string }) {
  const [plan, again] = useRead(`plan|${sub}`, (p) => p.plan(sub));
  if (plan)
    return (
      <UpgradeView w={w} plan={plan} pack={plan.packName} back={undefined} />
    );
  return (
    <div className="cl">
      <header className="cl-head">
        <div>
          <h2 tabIndex={-1}>{w.t.upgrade}</h2>
        </div>
        <Close w={w} />
      </header>
      {plan === null ? (
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{w.t.noPlan}</b>
            <span>{w.t.noPlanSay}</span>
          </p>
          <button type="button" className="mn-do" onClick={again}>
            {w.t.retry}
          </button>
        </div>
      ) : (
        <>
          <span className="cl-wait" data-k="row" />
          <span className="cl-wait" data-k="row" />
        </>
      )}
    </div>
  );
}
