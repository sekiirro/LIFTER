import { cookies } from 'next/headers';
import { unstable_noStore as noStore } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { ExportedBook } from '../../../../../components/documents/ExportedBook';
import { requireActor } from '../../../../../lib/auth/actor';
import { loadClientNutritionPlan } from '../../../../../lib/client-access/portal';
import {
  isUuid,
  parseRevisionParam,
} from '../../../../../lib/client-access/portal-projection';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { documentExportContextOrNull } from '../../../../../lib/documents/metadata.server';
import { adaptNutritionProjection } from '../../../../../lib/documents/nutrition-adapter';
import { createSessionClient } from '../../../../../lib/supabase/server';

// Per-request, uncached: audited export with fresh F13 entitlement check.
export const dynamic = 'force-dynamic';

/**
 * Client Nutrition PDF export rendered through the shared LIFTER Document Engine.
 * Preserves fresh F13 entitlement, fail-closed `record_nutrition_export_audit`,
 * and Option A historical branding (latest published workspace config only).
 */
export default async function ClientNutritionPrintPage({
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
  const result = await loadClientNutritionPlan(client, planId, revision);
  if (result.status !== 'ok') {
    if (result.status === 'restricted') {
      await client
        .rpc('record_nutrition_export_audit', {
          p_workspace_id: null,
          p_plan_id: planId,
          p_revision_id: null,
          p_outcome: 'denied',
          p_reason: 'not_permitted',
        })
        .then(
          () => undefined,
          () => undefined,
        );
    }
    redirect(`/plans/${planId}?export=unavailable`);
  }

  const { projection } = result;
  const docCtx = await documentExportContextOrNull({
    client,
    workspaceId: projection.plan.workspaceId,
    kind: 'nutrition',
    requestedLocale,
  });
  /* Before the audit: a book that cannot be made is not a success. */
  if (!docCtx) redirect(`/plans/${planId}?export=unavailable`);

  // Fail closed: no document is rendered unless the success audit is written.
  const auditRes = await client
    .rpc('record_nutrition_export_audit', {
      p_workspace_id: projection.plan.workspaceId,
      p_plan_id: planId,
      p_revision_id: projection.revision.id,
      p_outcome: 'success',
      p_reason: null,
    })
    .then(
      (res) => !res.error,
      () => false,
    );
  if (!auditRes) redirect(`/plans/${planId}?export=unavailable`);

  const data = adaptNutritionProjection(projection, {
    everyDay: docCtx.edition === 2,
  });

  return (
    <ExportedBook
      edition={docCtx.edition}
      clientPreview
      locale={docCtx.locale}
      title={data.title[docCtx.locale] || data.title.en}
      revisionLabel={`v${projection.revision.revisionNumber}`}
      backHref={`/plans/${planId}`}
      templateId={docCtx.templateId}
      artwork={docCtx.artwork}
      data={data}
      brand={docCtx.brand}
      showCover={docCtx.showCover}
      idScope="client-nutrition"
    />
  );
}
