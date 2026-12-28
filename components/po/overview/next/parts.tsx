'use client';

import {
  Building2,
  CalendarClock,
  ChevronRight,
  Coins,
  RotateCw,
  UserPlus,
  Wallet,
  X,
  PackageMinus,
} from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type {
  NextCopy,
  PartName,
} from '../../../../lib/platform-owner/command-center-next.copy';
import {
  dayKey,
  daysBetween,
  type Decision,
  type DecisionKind,
  type DueItem,
  type OverviewModel,
  type OverviewScope,
} from '../../../../lib/platform-owner/command-center-overview';
import type {
  History,
  RosterRow,
} from '../../../../lib/platform-owner/command-center-next';
import { initials, monthName, useOverview } from '../command/shared';
import { percent } from '../format';

/** What a focused view can show. A workspace is opened by id. */
export type Focus =
  | { on: 'clients' | 'joined' | 'money' | 'coaches' | 'decisions' }
  /** `day` opens the days ahead at that date. */
  | { on: 'due'; day?: string }
  | { on: 'spaces'; sort?: SortKey }
  | { on: 'space'; id: string };
export type SortKey = 'largest' | 'behind' | 'ending' | 'seats';

export type Next = {
  n: NextCopy;
  model: OverviewModel;
  scope: OverviewScope;
  /** null when the list of workspaces did not load. */
  rows: RosterRow[] | null;
  names: Map<string, RosterRow>;
  month: string;
  before: string;
  /** The month on screen is still going on. */
  running: boolean;
  /** True while the workspaces are on their way; `rows` is null then too. */
  rowsPending: boolean;
  open: (focus: Focus) => void;
};
export const NextContext = createContext<Next | null>(null);
/** What the host reads only when it is asked for. The preview has everything already and leaves these out. */
export type Reads = {
  /** Joined by month for one workspace, or null when it did not load. */
  history?: (workspaceId: string) => Promise<History | null>;
  /** Every payment due on one day, or null when it did not load. */
  day?: (date: string) => Promise<DueItem[] | null>;
};
export const ReadsContext = createContext<Reads>({});
/** Reads once when it is first needed; `again` asks a second time after a failure. */
export function useLate<T>(ask: (() => Promise<T | null>) | null): {
  data: T | null;
  failed: boolean;
  again: () => void;
} {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({
    data: null,
    failed: false,
  });
  const [round, setRound] = useState(0);
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  const wanted = ask !== null;
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    latest.current!().then(
      (data) => on && setState({ data, failed: data === null }),
      () => on && setState({ data: null, failed: true }),
    );
    return () => {
      on = false;
    };
  }, [wanted, round]);
  return {
    ...state,
    again: () => {
      setState({ data: null, failed: false });
      setRound(round + 1);
    },
  };
}
export function useNext(): Next {
  const value = useContext(NextContext);
  if (!value) throw new Error('useNext needs a NextContext');
  return value;
}

export const pct = (value: number, locale: 'en' | 'ar', digits = 0) =>
  percent(value, locale, digits);
/** Reports for the month on screen, where what waits for a rate is listed. */
export const reportsOf = (month: string | null, workspaceId?: string) => {
  const query = new URLSearchParams({
    ...(workspaceId ? { workspace: workspaceId } : {}),
    ...(month ? { month } : {}),
  }).toString();
  return `/reports${query ? `?${query}` : ''}`;
};
export const css = (vars: Record<`--${string}`, string | number>) =>
  vars as CSSProperties;

/** Always written in full: a size smaller, then two, where two amounts share a phone's width. */
export const longness = (text: string) =>
  text.length > 15 ? 'very' : text.length > 12 ? 'yes' : undefined;

export const useMonths = (
  model: OverviewModel | null,
  locale: 'en' | 'ar',
) => ({
  month: model?.month ? monthName(model.month, model.asOf, locale) : '',
  before: model?.previousMonth
    ? monthName(model.previousMonth, model.asOf, locale)
    : '',
});

export function Badge({
  row,
  size,
}: {
  row: Pick<RosterRow, 'name' | 'finish'>;
  size?: 'lg';
}) {
  return (
    <span
      className="ccn-badge"
      data-finish={row.finish % 8}
      data-size={size}
      aria-hidden
    >
      {initials(row.name)}
    </span>
  );
}

const KIND_ICON: Record<DecisionKind, typeof UserPlus> = {
  approvals: UserPlus,
  fx: Coins,
  capacity: Building2,
  payroll: Wallet,
  overdue: CalendarClock,
  smaller: PackageMinus,
};
export const KindIcon = ({ kind }: { kind: DecisionKind }) => {
  const Icon = KIND_ICON[kind];
  return <Icon size={18} aria-hidden />;
};

const hoursOf = (asOf: string, since: string) =>
  Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(since)) / 3_600_000));

export function useDecisionText() {
  const { t } = useOverview();
  const { n, model, names } = useNext();
  return (item: Decision) => ({
    what: item.full
      ? t.seatsFull(item.full)
      : t.decision[item.kind](item.count),
    where: item.workspaceId
      ? (names.get(item.workspaceId)?.name ??
        model.workspaces.find((ws) => ws.id === item.workspaceId)?.name ??
        item.name ??
        null)
      : null,
    whole: t.wholePlatform,
    lasted: item.since ? n.lasted(hoursOf(model.asOf, item.since)) : null,
    wait: !item.since
      ? null
      : item.kind === 'overdue'
        ? n.oldestLate(daysBetween(item.since, dayKey(model.asOf)))
        : t.waiting(hoursOf(model.asOf, item.since)),
    verb: t.verb[item.kind],
    effect:
      item.full?.length && item.full.every((seat) => seat.kind !== 'clients')
        ? n.effectStaff
        : n.effect[item.kind],
  });
}

/** `why` adds what it holds back. `named` is for a list whose heading already says what it is. */
export function DecisionRow({
  item,
  why,
  named,
}: {
  item: Decision;
  why?: boolean;
  named?: boolean;
}) {
  const { href } = useOverview();
  const text = useDecisionText()(item);
  return (
    <Link
      href={href(item.href)}
      className="ccn-todo"
      data-tour={`po-attention-${item.kind}`}
    >
      <span className="ccn-todo-icon">
        <KindIcon kind={item.kind} />
      </span>
      <span>
        <strong>
          {named ? <bdi>{text.where ?? text.whole}</bdi> : text.what}
        </strong>
        <small>
          {named ? (
            <span>{text.what}</span>
          ) : (
            <bdi>{text.where ?? text.whole}</bdi>
          )}
          {text.wait ? <span>{text.wait}</span> : null}
        </small>
        {why ? <small>{text.effect}</small> : null}
      </span>
      <Chevron />
    </Link>
  );
}

/** Points the way reading goes, and moves a step along it when its row or card is pointed at. */
export const Chevron = () => (
  <ChevronRight size={16} className="ccn-chev" aria-hidden />
);

/** Names what is missing, once, with one way back. */
export function Recovery({ parts }: { parts: readonly PartName[] }) {
  const { t, retry, pending } = useOverview();
  const { n } = useNext();
  if (parts.length === 0) return null;
  return (
    <div className="ccn-lost" role="status">
      <span aria-hidden />
      <p>
        <strong>{n.lost(parts.map((part) => n.part[part]))}</strong>{' '}
        {n.lostRest}
      </p>
      <button
        type="button"
        className="ccn-btn"
        onClick={() => {
          if (!pending) retry();
        }}
        // Kept focusable: a button that turns off under the finger drops the keyboard's place.
        aria-disabled={pending}
      >
        <RotateCw size={16} aria-hidden />
        {t.retry}
      </button>
    </div>
  );
}

/**
 * A card's heading. When the card has a focused view, the title is its button and the whole surface is
 * the target, so there is no separate icon to aim at. Anything else that works on the card stays above it.
 */
export function Head({
  title,
  focus,
  children,
}: {
  title: string;
  focus?: Focus;
  children?: ReactNode;
}) {
  const { open } = useNext();
  return (
    <header className="ccn-card-head">
      <h2>
        {focus ? (
          <button
            type="button"
            className="ccn-open"
            aria-haspopup="dialog"
            onClick={() => open(focus)}
          >
            {title}
            <Chevron />
          </button>
        ) : (
          title
        )}
      </h2>
      {children}
    </header>
  );
}

/**
 * A focused view over the page: a panel from the side on wide screens, a sheet from the bottom on a
 * phone. Two sheets of LIFTER's colour lead it in and end up behind it. The browser's own dialog keeps
 * focus inside, closes on Escape and gives focus back; it can be closed at any moment of the entrance.
 */
export function Sheet({
  open,
  title,
  sub,
  lead,
  foot,
  finish,
  onClose,
  children,
}: {
  open: boolean;
  title: ReactNode;
  sub?: ReactNode;
  lead?: ReactNode;
  foot?: ReactNode;
  /** A workspace's panel wears the finish its card has in the shell. */
  finish?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const { n } = useNext();
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pull = useRef<{ y: number; at: number } | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.removeAttribute('data-pull');
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const drop = (event: PointerEvent) => {
    const from = pull.current;
    pull.current = null;
    if (!from || !ref.current || !panel.current) return;
    const by = event.clientY - from.y;
    const speed = by / Math.max(1, event.timeStamp - from.at);
    // Let go: the panel carries on from where the finger left it, either home or away.
    // Pulled away, the two sheets behind it stay out of sight.
    panel.current.style.removeProperty('translate');
    if (by > 120 || (by > 24 && speed > 0.5)) onClose();
    else ref.current.removeAttribute('data-pull');
  };

  return (
    <dialog
      ref={ref}
      className="ccn-sheet"
      aria-labelledby="ccn-sheet-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <i className="ccn-sheet-layer" aria-hidden />
      <i className="ccn-sheet-layer" aria-hidden />
      <div className="ccn-sheet-in" ref={panel}>
        <header
          data-finish={finish === undefined ? undefined : finish % 8}
          onPointerDown={(event) => {
            if (event.pointerType === 'mouse') return;
            if ((event.target as Element).closest('button')) return;
            pull.current = { y: event.clientY, at: event.timeStamp };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!pull.current || !ref.current || !panel.current) return;
            const by = event.clientY - pull.current.y;
            ref.current.dataset.pull = '';
            // Pulling up resists instead of stopping dead.
            panel.current.style.translate = `0 ${by > 0 ? by : by / 6}px`;
          }}
          onPointerUp={drop}
          onPointerCancel={drop}
        >
          {lead}
          <div className="ccn-sheet-title">
            <h2 id="ccn-sheet-title" tabIndex={-1}>
              {title}
            </h2>
            {sub ? <p>{sub}</p> : null}
          </div>
          <button
            type="button"
            className="ccn-more"
            data-close=""
            onClick={onClose}
            aria-label={n.close}
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        <div className="ccn-sheet-body">{children}</div>
        {foot ? <footer>{foot}</footer> : null}
      </div>
    </dialog>
  );
}
