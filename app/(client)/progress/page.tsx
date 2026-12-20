import { formatCalendarDate } from '../../../components/client-portal/format';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { MeasurementAdd } from '../../../components/progress-coaching/MeasurementAdd';
import { MeasurementCorrection } from '../../../components/progress-coaching/MeasurementCorrection';
import { measurementFieldLabel } from '../../../components/progress-coaching/ProgressView';
import {
  LeaderboardCard,
  ProgressView,
} from '../../../components/cp/progress/ProgressView';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../components/cp/shell/ClientShell';
import { BrandScope } from '../../../components/ui/BrandScope';
import { ToastProvider } from '../../../components/ui/Toast';
import { getActor } from '../../../lib/auth/actor';
import { authorizeClientAccess } from '../../../lib/client-access/authorize';
import { readClientNotices } from '../../../lib/client-access/notices';
import { resolveClientBrand } from '../../../lib/client-portal/brand';
import { measurementTrends } from '../../../lib/client-portal/progress';
import { unreadCount } from '../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import {
  readClientLeaderboard,
  readClientMyRank,
} from '../../../lib/leaderboard/service';
import { readClientSelfProgress } from '../../../lib/progress-coaching/service';
import {
  recordOwnMeasurementAction,
  updateOwnMeasurementAction,
} from './actions';

/**
 * P7-5 — Progress in Plan mode: measurement trends with the existing F23
 * add/edit dialogs, the F24 Top 5 + private rank (S57-PO-12: inside
 * Progress), and the FR-029 timeline. No photos (FR-017: Telegram).
 */
export default async function ClientProgressPage() {
  const access = await authorizeClientAccess();
  if (!access.allowed) notFound();
  const [result, store, notices, brand, actor] = await Promise.all([
    readClientSelfProgress(),
    cookies(),
    readClientNotices(),
    resolveClientBrand(),
    getActor(),
  ]);
  if (result.status === 'denied' || result.status === 'not_found') notFound();
  if (result.status !== 'ok') throw new Error('Progress unavailable');
  const [board, myRank] = await Promise.all([
    readClientLeaderboard(actor),
    readClientMyRank(actor),
  ]);

  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  // Approved copy: S55-PO-10, S57-PO-12 and S57-PO-13.
  const failed = messages['states.error.description'];
  const addLabels = {
    add: messages['progress.measurement.add'],
    value: messages['progress.measurement.value'],
    date: messages['progress.measurement.date'],
    save: messages['progress.measurement.save'],
    cancel: messages['dialog.cancel'],
    saved: messages['progress.measurement.saved'],
    duplicate: messages['progress.measurement.duplicateSameDay'],
    failed,
  };
  const editLabels = {
    edit: messages['progress.measurement.edit'],
    confirm: messages['progress.measurement.save'],
    cancel: messages['dialog.cancel'],
    saved: messages['progress.measurement.saved'],
    failed,
  };
  const unread = notices.status === 'ok' ? unreadCount(notices.notices) : 0;
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell locale={locale} active="progress" unread={unread}>
          <ToastProvider dismissLabel={messages['toast.dismiss']}>
            <ProgressView
              locale={locale}
              messages={messages}
              measurementsVisible={result.measurementsVisible}
              trends={measurementTrends(result.measurements, result.entryTypes)}
              addFor={(trend) => {
                const type = trend.entryType;
                if (!type) return null;
                const typeLabel = type.label ? type.label[locale] : type.id;
                return (
                  <MeasurementAdd
                    workspaceId={result.workspaceId}
                    clientId={result.clientId}
                    measurementType={type.id}
                    typeLabel={typeLabel}
                    unit={locale === 'en' ? type.unitEn : type.unitAr}
                    today={result.today}
                    labels={addLabels}
                    record={recordOwnMeasurementAction}
                  />
                );
              }}
              // Check-in rows stay trainer-only; the client edits own manual rows.
              editFor={(m) =>
                m.sourceKind === 'manual' ? (
                  <MeasurementCorrection
                    workspaceId={result.workspaceId}
                    clientId={result.clientId}
                    measurementId={m.id}
                    value={m.value}
                    updatedAt={m.updatedAt}
                    fieldLabel={`${measurementFieldLabel(m, locale)} · ${formatCalendarDate(m.recordedOn, locale)}`}
                    labels={editLabels}
                    correct={updateOwnMeasurementAction}
                  />
                ) : null
              }
              leaderboard={
                <LeaderboardCard
                  view={board}
                  myRank={myRank}
                  locale={locale}
                  messages={messages}
                />
              }
              timeline={result.timeline}
            />
          </ToastProvider>
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
}
