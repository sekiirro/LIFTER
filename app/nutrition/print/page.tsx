import { notFound } from 'next/navigation';
import { PrintFrame } from '../../../components/print/PrintFrame';
import { NutritionPrintView } from '../../../components/plans/nutrition/NutritionPrintView';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { readNutritionExport } from '../../../lib/plans/nutrition/export';
import { getMessages } from '../../../lib/i18n';
import { createSessionClient } from '../../../lib/supabase/server';

export default async function NutritionPrintPage({
  searchParams,
}: {
  searchParams: Promise<{
    plan?: string | string[];
    revision?: string | string[];
    locale?: string;
  }>;
}) {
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
  const [exported, branding, workspace] = await Promise.all([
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
    client.rpc('branding_current_read', { workspace_id: workspaceId }),
    client
      .from('workspaces')
      .select('name')
      .eq('id', workspaceId)
      .maybeSingle(),
  ]);
  if (
    !exported?.success ||
    exported.projection.plan.workspaceId !== workspaceId ||
    !workspace.data?.name
  )
    notFound();
  const printLocale = locale === 'ar' ? 'ar' : 'en';
  const m = getMessages(printLocale);
  return (
    <PrintFrame
      locale={printLocale}
      kind="nutrition"
      revisionLabel={m['s92.lab.revision'].replace(
        '{n}',
        String(exported.projection.revision.revisionNumber),
      )}
    >
      <NutritionPrintView
        projection={exported.projection}
        locale={printLocale}
        brand={{
          name:
            typeof branding.data?.name === 'string' && branding.data.name.trim()
              ? branding.data.name
              : workspace.data.name,
          color:
            typeof branding.data?.color === 'string'
              ? branding.data.color
              : undefined,
        }}
      />
    </PrintFrame>
  );
}
