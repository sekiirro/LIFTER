import { notFound } from 'next/navigation';
import { PrintFrame } from '../../../components/print/PrintFrame';
import { WorkoutPrintView } from '../../../components/workout-planner/WorkoutPrintView';
import { getMessages } from '../../../lib/i18n';
import { loadAuthorizedWorkoutExportPayload } from '../../../lib/workout-planner/export-reader';

export default async function WorkoutPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ revision?: string; locale?: string }>;
}) {
  const params = await searchParams;
  const revision = params.revision;
  const locale = params.locale === 'ar' ? 'ar' : 'en';
  if (!revision) notFound();

  const result = await loadAuthorizedWorkoutExportPayload({
    revisionId: revision,
    locale,
    format: 'pdf',
  });
  if (!result.ok) notFound();

  const m = getMessages(locale);
  return (
    <PrintFrame
      locale={locale}
      kind="workout"
      revisionLabel={m['s92.lab.revision'].replace(
        '{n}',
        String(result.revision.revision_number),
      )}
    >
      <WorkoutPrintView payload={result.payload} locale={locale} />
    </PrintFrame>
  );
}
