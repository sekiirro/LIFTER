/* Staff notice text + destination, shared by the bell and Priorities (client-safe). */
import {
  STAFF_NOTICE_MESSAGE,
  type StaffNotice,
} from '../progress-coaching/food-replacement/notice-projection';
import { tpClientHref, tpHref } from './navigation';

export function noticeText(
  m: Record<string, string>,
  notice: StaffNotice,
): string {
  const template = m[STAFF_NOTICE_MESSAGE[notice.kind]] ?? '';
  return template
    .replace('{clientName}', notice.clientName ?? '')
    .replace('{expiryDate}', notice.expiryDate ?? '')
    .replace('{dueAt}', () => dueText(template, notice.dueAt));
}

// The template's script picks the locale, so callers pass only the dictionary.
function dueText(template: string, dueAt: string | undefined): string {
  if (!dueAt) return '';
  return new Intl.DateTimeFormat(
    /[\u0600-\u06FF]/.test(template) ? 'ar-EG-u-nu-latn' : 'en',
    {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  ).format(new Date(dueAt));
}

export function noticeHref(notice: StaffNotice, preview: boolean): string {
  if (notice.kind === 'food_replacement_open')
    return `${tpHref('requests', notice.workspaceId, preview)}&request=${notice.requestId}`;
  if (notice.kind === 'monthly_quality_reminder')
    return tpHref('myWork', notice.workspaceId, preview);
  if (
    (notice.kind === 'plan_due_soon' || notice.kind === 'plan_overdue') &&
    notice.clientId
  )
    return tpClientHref(
      notice.clientId,
      notice.workspaceId,
      preview,
      notice.planTab,
    );
  if (notice.kind === 'checkin_due_soon' || notice.kind === 'checkin_overdue')
    return `${tpHref('checkins', notice.workspaceId, preview)}&assignment=${notice.requestId}`;
  return `${tpHref('clients', notice.workspaceId, preview)}${
    notice.clientName ? `&q=${encodeURIComponent(notice.clientName)}` : ''
  }`;
}
