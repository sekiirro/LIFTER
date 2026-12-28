import { unstable_noStore as noStore } from 'next/cache';
import { notFound } from 'next/navigation';
import { ExportedBook } from '../../../components/documents/ExportedBook';
import { BookUnavailable } from '../../../components/documents/BookUnavailable';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import {
  documentExportContextOrNull,
  readAuthorizedClientName,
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
    documentExportContextOrNull({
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
  if (!docCtx) return <BookUnavailable locale={requestedLocale} />;

  const clientName = await readAuthorizedClientName(
    client,
    exported.projection.plan.clientId,
    workspaceId,
  );
  const data = adaptNutritionProjection(exported.projection, {
    clientName,
    everyDay: docCtx.edition === 2,
  });
  const m = getMessages(docCtx.locale);

  return (
    <ExportedBook
      edition={docCtx.edition}
      locale={docCtx.locale}
      title={data.title[docCtx.locale] || data.title.en}
      revisionLabel={m['s92.lab.revision'].replace(
        '{n}',
        String(exported.projection.revision.revisionNumber),
      )}
      templateId={docCtx.templateId}
      artwork={docCtx.artwork}
      data={data}
      brand={docCtx.brand}
      showCover={docCtx.showCover}
      idScope="staff-nutrition"
    />
  );
}
