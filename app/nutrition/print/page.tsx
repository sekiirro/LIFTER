import { unstable_noStore as noStore } from 'next/cache';
import { notFound } from 'next/navigation';
import { DocumentBookRenderer } from '../../../components/documents/DocumentBookRenderer';
import { DocumentExportShell } from '../../../components/documents/core/DocumentExportShell';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import {
  readAuthorizedClientName,
  resolveDocumentExportContext,
} from '../../../lib/documents/metadata.server';
import { adaptNutritionProjection } from '../../../lib/documents/nutrition-adapter';
import { readNutritionExport } from '../../../lib/plans/nutrition/export';
import { getMessages } from '../../../lib/i18n';
import { createSessionClient } from '../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function NutritionPrintPage({
  searchParams,
}: {
  searchParams: Promise<{
    plan?: string | string[];
    revision?: string | string[];
    locale?: string;
  }>;
}) {
  noStore();
  const [{ plan, revision, locale }, actor, client] = await Promise.all([
    searchParams,
    getActor(),
    createSessionClient(),
  ]);
  if (!isUuid(plan) || !isUuid(revision) || !actor || !client) notFound();
  const role =
    actor.role === 'platform_owner'
      ? 'PO'
      : actor.role === 'workspace_owner'
        ? 'WO'
        : actor.role === 'trainer'
          ? 'Trainer'
          : null;
  if (!role) notFound();
  const root = await client
    .from('plan_roots')
    .select('workspace_id')
    .eq('id', plan)
    .eq('plan_kind', 'nutrition')
    .maybeSingle();
  const workspaceId = root?.data?.workspace_id;
  if (!isUuid(workspaceId) || !authorize(actor, 'coaching_work', workspaceId))
    notFound();

  const requestedLocale = locale === 'ar' ? 'ar' : 'en';
  const [exported, docCtx] = await Promise.all([
    readNutritionExport({
      planId: plan,
      revisionId: revision,
      client,
      actor: {
        userId: actor.userId,
        role,
        workspaceRelation: 'own',
        coachingWork: true,
        membershipRevoked: false,
      },
    }).catch(() => null),
    resolveDocumentExportContext({
      client,
      workspaceId,
      kind: 'nutrition',
      requestedLocale,
    }),
  ]);
  if (
    !exported?.success ||
    exported.projection.plan.workspaceId !== workspaceId
  )
    notFound();

  const clientName = await readAuthorizedClientName(
    client,
    exported.projection.plan.clientId,
    workspaceId,
  );
  const data = adaptNutritionProjection(exported.projection, {
    clientName,
  });
  const m = getMessages(docCtx.locale);

  return (
    <DocumentExportShell
      locale={docCtx.locale}
      title={data.title[docCtx.locale] || data.title.en}
      revisionLabel={m['s92.lab.revision'].replace(
        '{n}',
        String(exported.projection.revision.revisionNumber),
      )}
    >
      <DocumentBookRenderer
        templateId={docCtx.templateId}
        data={data}
        brand={docCtx.brand}
        locale={docCtx.locale}
        showCover={docCtx.showCover}
        idScope="staff-nutrition"
      />
    </DocumentExportShell>
  );
}
