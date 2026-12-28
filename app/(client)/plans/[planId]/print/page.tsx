import { cookies } from 'next/headers';
import { unstable_noStore as noStore } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { ExportedBook } from '../../../../../components/documents/ExportedBook';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  isUuid,
  parseRevisionParam,
} from '../../../../../lib/client-access/portal-projection';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { documentExportContextOrNull } from '../../../../../lib/documents/metadata.server';
import { adaptWorkoutPayload } from '../../../../../lib/documents/workout-adapter';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { exportClientWorkoutPlan } from '../../../../../lib/workout-planner/client-export';

// Per-request, uncached: the page is an audited export and entitlement is re-read every time.
export const dynamic = 'force-dynamic';

/**
 * F22 US4: the F17 workout PDF rendered through the shared LIFTER Document Engine.
 * Rendering this page is the audited export call (`exportClientWorkoutPlan`,
 * fail-closed audit); every denial, a foreign or unknown plan included, answers 404.
 * Option A historical branding: always uses the latest published workspace document config.
 */
export default async function ClientWorkoutPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ revision?: string | string[] }>;
}) {
  noStore();
  const [{ planId }, query] = await Promise.all([params, searchParams]);
  const revision = parseRevisionParam(query.revision);
  if (!isUuid(planId) || revision === 'invalid') notFound();
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const client = await createSessionClient();
  if (!client) notFound();
  const requestedLocale = parseLocale(
    (await cookies()).get(LOCALE_COOKIE)?.value,
  );
  const result = await exportClientWorkoutPlan(client, {
    planId,
    revisionNumber: revision,
    format: 'pdf',
    locale: requestedLocale,
  });
  if (result.status !== 'ok' || result.format !== 'pdf') notFound();

  const docCtx = await documentExportContextOrNull({
    client,
    workspaceId: result.workspaceId,
    kind: 'workout',
    requestedLocale,
  });
  if (!docCtx) redirect(`/plans/${planId}?export=unavailable`);

  const data = adaptWorkoutPayload(result.payload, {
    edition: docCtx.edition,
    /* The second artwork writes the date itself, as it was in Cairo. */
    issuedDate: result.publishedAt
      ? docCtx.edition === 2
        ? result.publishedAt
        : result.publishedAt.slice(0, 10)
      : null,
    revisionNumber: result.revisionNumber,
  });

  return (
    <ExportedBook
      edition={docCtx.edition}
      clientPreview
      locale={docCtx.locale}
      title={data.title[docCtx.locale] || data.title.en}
      revisionLabel={`v${result.revisionNumber}`}
      backHref={`/plans/${planId}`}
      templateId={docCtx.templateId}
      artwork={docCtx.artwork}
      data={data}
      brand={docCtx.brand}
      showCover={docCtx.showCover}
      idScope="client-workout"
    />
  );
}
