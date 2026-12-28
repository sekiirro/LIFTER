/** The feed says what is waiting and since when. The details say what is inside. Together they are the page's items. */
import type {
  PriorityDetail,
  PriorityDetails,
} from '../../../lib/platform-owner/priority-details';
import { waitingSince } from '../../../lib/platform-owner/priority-order';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { DAY, type Item, type Row } from './model';

export type Feed = { items: readonly PoPriority[]; asOf: number };
const JOB: Record<string, string> = { trainer: 'Coach', sales: 'Sales' };

const rowsOf = (d: PriorityDetail, now: number): Row[] => {
  switch (d.kind) {
    case 'registration':
      return d.rows.map((r) => ({
        id: r.clientId,
        name: r.name,
        detail: r.package,
        minor: r.amountMinor,
        currency: r.currency,
        days: Math.max(0, (now - Date.parse(r.since)) / DAY),
      }));
    case 'overdue':
      return d.rows.map((r) => ({
        id: r.obligationId,
        name: r.name,
        detail: r.package,
        minor: r.amountMinor,
        currency: r.currency,
        days: r.days,
        due: r.dueOn,
      }));
    case 'payroll':
      return d.rows.flatMap((r) => {
        if (r.blocked || r.amountMinor === null || r.currency === null)
          return [];
        const extra =
          r.baseMinor === null
            ? 0n
            : BigInt(r.amountMinor) - BigInt(r.baseMinor);
        return {
          id: r.employeeId,
          name: r.name,
          detail: JOB[r.role ?? ''] ?? r.role ?? '',
          minor: r.amountMinor,
          currency: r.currency,
          days: 0,
          ...(extra ? { extra: String(extra) } : {}),
        };
      });
    default:
      return [];
  }
};

/** The older of the two readings: everything on the page was true then. */
export const pageTime = (feed: Feed, details: PriorityDetails | null) =>
  details ? Math.min(feed.asOf, Date.parse(details.asOf)) : feed.asOf;

/** `gone` holds what was settled here after the details were read: `item key/row or kind of seat`. */
export function itemsFrom(
  feed: Feed,
  details: PriorityDetails | null,
  gone: { has(id: string): boolean },
): Item[] {
  const now = pageTime(feed, details);
  const inside = new Map(details?.items.map((d) => [d.eventKey, d]));
  /* Read after the feed and no longer there: settled in between. */
  const settled = (key: string) =>
    !!details &&
    Date.parse(details.asOf) >= feed.asOf &&
    !inside.has(key) &&
    !details.damaged.includes(key);
  return feed.items.flatMap((f): Item[] => {
    if (settled(f.eventKey)) return [];
    const d = inside.get(f.eventKey);
    const since = waitingSince(f);
    const base = {
      key: f.eventKey,
      ws: f.workspaceId,
      ...(f.workspaceId ? { name: f.workspaceName } : {}),
      since: since === null ? null : Date.parse(since),
    };
    const left = <T extends { id: string }>(rows: T[]) =>
      rows.filter((r) => !gone.has(`${f.eventKey}/${r.id}`));
    switch (f.kind) {
      case 'registration':
      case 'overdue':
      case 'payroll': {
        const all = d ? rowsOf(d, now) : [];
        const rows = left(all);
        const n = (d?.quantity ?? f.quantity) - (all.length - rows.length);
        if (n < 1) return [];
        return f.kind === 'payroll'
          ? [
              {
                ...base,
                kind: f.kind,
                month: f.eventKey.slice('payroll:'.length),
                rows,
                stuck:
                  d?.kind === 'payroll'
                    ? d.rows
                        .filter((r) => r.blocked || r.amountMinor === null)
                        .map((r) => ({
                          id: r.employeeId,
                          name: r.name,
                          set: r.amountMinor !== null,
                        }))
                    : [],
                n,
              },
            ]
          : [{ ...base, kind: f.kind, rows, n }];
      }
      case 'smaller':
        return [
          {
            ...base,
            kind: f.kind,
            people: d?.kind === 'smaller' ? d.people : [],
            n: d?.quantity ?? f.quantity,
          },
        ];
      case 'capacity': {
        const all = d?.kind === 'capacity' ? d.seats : [];
        const seats = all.filter((s) => !gone.has(`${f.eventKey}/${s.kind}`));
        return all.length && !seats.length
          ? []
          : [{ ...base, kind: f.kind, seats }];
      }
      case 'fx_pending':
        return d?.kind === 'fx_pending'
          ? [
              {
                ...base,
                kind: f.kind,
                count: d.quantity,
                currency: d.currency,
                rateDay:
                  d.rates === 1 && d.rateDay ? Date.parse(d.rateDay) : null,
                lines: d.lines,
                refunds: d.refunds,
                rates: d.rates,
                inReports: d.inReports,
              },
            ]
          : [
              {
                ...base,
                kind: f.kind,
                count: f.quantity,
                currency: f.eventKey.split(':')[2] ?? '',
                rateDay: null,
                lines: f.quantity,
                refunds: 0,
                rates: 1,
                inReports: 0,
              },
            ];
      case 'release': {
        /* The feed dates a release by the day it goes out, not by a wait. */
        const r = d?.kind === 'release' ? d : null;
        return [
          {
            ...base,
            since: null,
            kind: f.kind,
            title: r?.title.en ?? '',
            titleAr: r?.title.ar,
            at: Date.parse(r?.publishAt ?? f.createdAt),
          },
        ];
      }
    }
  });
}
