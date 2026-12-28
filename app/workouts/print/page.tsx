import { unstable_noStore as noStore } from 'next/cache';
import { notFound } from 'next/navigation';
import { BookUnavailable } from '../../../components/documents/BookUnavailable';
import { ExportedBook } from '../../../components/documents/ExportedBook';
import {
  documentExportContextOrNull,
  readAuthorizedWorkoutMeta,
} from '../../../lib/documents/metadata.server';
import { adaptWorkoutPayload } from '../../../lib/documents/workout-adapter';
import { getMessages } from '../../../lib/i18n';
import { createSessionClient } from '../../../lib/supabase/server';
import { loadAuthorizedWorkoutExportPayload } from '../../../lib/workout-planner/export-reader';

export const dynamic = 'force-dynamic';

export default async function WorkoutPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ revision?: string; locale?: string }>;
}) {
  noStore();
  const params = await searchParams;
  const revision = params.revision;
  const requestedLocale = params.locale === 'ar' ? 'ar' : 'en';
  if (!revision) notFound();

  const result = await loadAuthorizedWorkoutExportPayload({
    revisionId: revision,
    locale: requestedLocale,
    format: 'pdf',
  });
  if (!result.ok) notFound();

  const client = await createSessionClient();
  if (!client) notFound();

  const [docCtx, meta] = await Promise.all([
    documentExportContextOrNull({
      client,
      workspaceId: result.revision.workspace_id,
      kind: 'workout',
      requestedLocale,
    }),
    readAuthorizedWorkoutMeta(
      client,
      result.revision.plan_id,
      result.revision.id,
      result.revision.workspace_id,
    ),
  ]);
  if (!docCtx) return <BookUnavailable locale={requestedLocale} />;

  const data = adaptWorkoutPayload(result.payload, {
    edition: docCtx.edition,
    clientName: meta.clientName,
    issuedDate: meta.issuedDate,
    revisionNumber: result.revision.revision_number,
  });
  const m = getMessages(docCtx.locale);

  return (
    <ExportedBook
      edition={docCtx.edition}
      locale={docCtx.locale}
      title={data.title[docCtx.locale] || data.title.en}
      revisionLabel={m['s92.lab.revision'].replace(
        '{n}',
        String(result.revision.revision_number),
      )}
      templateId={docCtx.templateId}
      artwork={docCtx.artwork}
      data={data}
      brand={docCtx.brand}
      showCover={docCtx.showCover}
      idScope="staff-workout"
    />
  );
}
