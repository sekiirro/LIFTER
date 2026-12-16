import { cookies } from 'next/headers';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { FormsDirectory } from '../../../../../components/cp/forms/FormsDirectory';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { formsDirectory } from '../../../../../lib/client-portal/forms';
import type { ClientNotice } from '../../../../../lib/client-access/notices-projection';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic notices run through the real directory model. */
const NOW = new Date('2026-12-13T09:00:00Z');
const notice = (
  kind: ClientNotice['kind'],
  createdAt: string,
): ClientNotice => ({
  noticeId: `n-${kind}`,
  kind,
  createdAt,
  readAt: null,
  expiryDate: null,
  dismissedAt: null,
});
const STATES = ['both', 'intake', 'checkin', 'empty', 'assignments'] as const;
const ASSIGNMENTS = [
  {
    assignmentId: '3b0f6d1e-5c2a-4f8e-9a1b-7d6c5e4f3a21',
    title: { en: 'Weekly check-in', ar: 'متابعة أسبوعية' },
    kind: 'checkin' as const,
    state: 'open' as const,
    dueAt: '2026-12-12T08:00:00Z',
    submittedAt: null,
  },
  {
    assignmentId: '4c1a7e2f-6d3b-4a9f-8b2c-8e7d6f5a4b32',
    title: { en: 'Starting form', ar: 'استمارة البداية' },
    kind: 'intake' as const,
    state: 'submitted' as const,
    dueAt: null,
    submittedAt: '2026-12-05T09:00:00Z',
  },
];

export default async function FormsShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const t = cpCopy(locale);
  const active = (STATES as readonly string[]).includes(state ?? '')
    ? state!
    : 'both';
  const items = formsDirectory({
    intakeAssignmentId:
      active === 'both' || active === 'intake'
        ? '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a'
        : null,
    notices:
      active === 'both' || active === 'checkin'
        ? [
            notice('checkin_reminder_day_of', '2026-12-12T08:00:00Z'),
            notice('checkin_reminder_followup', '2026-12-13T08:00:00Z'),
          ]
        : [],
    now: NOW,
    assignments: active === 'assignments' ? ASSIGNMENTS : null,
  });
  return (
    <PreviewFrame
      title="My forms"
      banner={t('preview.banner')}
      basePath="/showcase/client/forms"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active={null}
        unread={2}
        workspaceName="Iron Temple Gym"
      >
        <FormsDirectory
          locale={locale}
          messages={getMessages(locale)}
          items={items}
        />
      </ClientShell>
    </PreviewFrame>
  );
}
