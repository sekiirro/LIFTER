'use client';

/**
 * What lies over the Money pages: one client's plan with recording and upgrade, and the report of the month. It is one sheet at
 * the page's end side, and what is open in it is in the address, so Back closes it and a link opens it again.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { recall } from '../../home/day/memory';
import type { Settling } from '../../home/light/Settle';
import { PopoverHost } from '../../ds/Overlays';
import { DeckDialog } from '../../po/deck/shared';
import { useBook } from '../book';
import { useWords } from '../words';
import { Client } from './Client';
import { Report } from './Report';
import { useAddress } from './bits';
import '../css';

type Opened = { who?: string; report?: true };
type Desk = {
  show: (x: Opened) => void;
  close: () => void;
  /** Days chosen, and what was sent without an answer: they outlive the sheet. */
  hand: Omit<Settling, 'finish' | 'renew' | 'port'>;
};
const Ctx = createContext<Desk | null>(null);
export const useDesk = () => useContext(Ctx)!;

export function DeskProvider({ children }: { children: ReactNode }) {
  const w = useWords();
  const { money } = useBook();
  const [params, put] = useAddress();
  const { who: user = '', gym, today } = money;
  const kept = useMemo(() => recall(`money:${user}`, gym), [user, gym]);
  const [days, setDays] = useState<Readonly<Record<string, string>>>({});
  const [sending, setSending] = useState<string | null>(null);
  /** Opened from here: closing goes back, so the browser's own Back never opens it twice. */
  const pushed = useRef(false);
  const show = useCallback(
    (x: Opened) => {
      put(
        { who: x.who ?? null, report: x.report ? '1' : null, up: null },
        pushed.current ? 'replace' : 'push',
      );
      pushed.current = true;
    },
    [put],
  );
  const [host, setHost] = useState<HTMLElement | null>(null);
  const out = useRef(sending);
  const close = useCallback(() => {
    if (out.current) return;
    if (pushed.current) window.history.back();
    else put({ who: null, report: null, up: null }, 'replace');
    pushed.current = false;
  }, [put]);
  const hand = useMemo(
    () => ({
      day: { today, gym: { id: gym } },
      kept,
      days,
      choose: (id: string, on: string) => setDays((d) => ({ ...d, [id]: on })),
      sending,
      setSending: (id: string | null) => {
        out.current = id;
        setSending(id);
      },
    }),
    [today, gym, kept, days, sending],
  ) as Desk['hand'];
  const who = params.get('who');
  const report = params.get('report');
  const open = !!(who || report);
  useEffect(() => {
    if (!open) pushed.current = false;
  }, [open]);
  /* What was pressed may be gone by now: the next client, the upgrade, a payment that isn't owed any more. */
  const at = `${who}|${report}|${params.get('up')}`;
  const been = useRef(false);
  useEffect(() => {
    if (!open && !been.current) return;
    been.current = open;
    const wait = setTimeout(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now.tagName !== 'DIALOG') return;
      document
        .querySelector<HTMLElement>(
          open ? 'dialog[open].mn-side h2' : '.ow-one > button, .mn h1',
        )
        ?.focus({ preventScroll: true });
    }, 260);
    return () => clearTimeout(wait);
  }, [open, at]);
  const desk = useMemo(() => ({ show, close, hand }), [show, close, hand]);
  return (
    <Ctx.Provider value={desk}>
      {children}
      <DeckDialog
        open={open}
        onClose={() => open && close()}
        label={report ? w.t.reportOf(w.monthName(money.month.month)) : w.t.plan}
        className={`dk-sheet mn-side ${report ? 'mn-side-wide' : ''}`}
      >
        <PopoverHost value={host}>
          <div className="mn mn-in-side" lang={w.locale} ref={setHost}>
            {report ? (
              <Report w={w} money={money} />
            ) : who ? (
              <Client key={who} w={w} id={who} up={params.get('up') === '1'} />
            ) : null}
          </div>
        </PopoverHost>
      </DeckDialog>
    </Ctx.Provider>
  );
}
