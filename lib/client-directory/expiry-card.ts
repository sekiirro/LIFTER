import { accessEnd } from '../client-record/shape';
import type { Locale } from '../design/preferences';
import type { ClientDirectoryRow } from './directory-v2';
import {
  countUnit,
  fill,
  formatSpan,
  type ClientsTableCopy,
} from './table-copy';
import { durationUnits, type ExpiryState } from './table-model';

/**
 * What the card behind a client's expiry says. The last day and the count of days are the ones the client's own file
 * shows: whole days in Cairo, today counted while there is access.
 */
export function expiryCard(
  row: Pick<
    ClientDirectoryRow,
    'effectiveExpiry' | 'elapsedSeconds' | 'resumptionDate'
  >,
  state: ExpiryState,
  copy: ClientsTableCopy,
  locale: Locale,
  date: (value: string | null) => string,
  now: Date | string = new Date(),
): { title: string; body: string } {
  const card = copy.tooltip[state];
  const end = accessEnd(row.effectiveExpiry, now);
  const days = (n: number) => countUnit(n, copy.units.day, locale);
  const body =
    end && state === 'expired' && end.left >= 0
      ? copy.tooltipToday.ended
      : end && (state === 'active' || state === 'expiringSoon') && end.left <= 1
        ? copy.tooltipToday.ends
        : card.body;
  return {
    title: card.title,
    body: fill(body, {
      remaining_days: end ? end.left : '—',
      remaining_time: end ? days(end.left) : '—',
      elapsed_time:
        state === 'expired' && end
          ? days(-end.left)
          : formatSpan(durationUnits(row.elapsedSeconds ?? 0), copy, locale),
      expiry_date: date(end?.lastDay ?? null),
      resumption_date: date(row.resumptionDate),
    }),
  };
}
