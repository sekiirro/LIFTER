import { notFound, redirect } from 'next/navigation';
import { Alert } from '../../../../components/ui/Alert';
import { isUuid } from '../../../../lib/client-notes/validation';
import { getMessages } from '../../../../lib/i18n';
import { createSessionClient } from '../../../../lib/supabase/server';
import { getActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { readNutritionLabFoods } from '../../../../components/plans/nutrition/nutrition-lab-reader';
import { blankNutritionDocument } from '../../../../lib/plans/nutrition/blank';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/types';
import { ExerciseLab } from '../../../../components/workout-planner/exercise-lab/ExerciseLab';
import { readExerciseLab } from '../../../../components/workout-planner/exercise-lab/data';
import { readCheckinQuestions } from '../../../../lib/client-record/checkin-compare';
import { NutritionLabWorkspace } from '../../../../components/plans/nutrition/lab/NutritionLabWorkspace';

function namedNutritionDocument(input: FormDataEntryValue | null | undefined) {
  const document = blankNutritionDocument(crypto.randomUUID());
  const name = typeof input === 'string' ? input.trim().slice(0, 72) : '';
  return name ? { ...document, title: { ar: name, en: name } } : document;
}

export async function ClientPlans({
  target,
  kind,
  selected,
  locale,
  clientName = '',
}: {
  target: { workspaceId: string; clientId: string };
  kind: 'workout' | 'nutrition';
  selected?: string;
  locale: 'en' | 'ar';
  clientName?: string;
}) {
  const m = getMessages(locale);
  const base = `/clients/${target.clientId}?tab=${kind}&workspace=${encodeURIComponent(target.workspaceId)}`;
  const session = await createSessionClient();
  const planList = await session
    ?.from('plan_roots')
    .select('id,created_at')
    .eq('workspace_id', target.workspaceId)
    .eq('client_id', target.clientId)
    .eq('plan_kind', kind)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(50);
  const retry = (
    <Alert tone="error" title={m['states.error.title']}>
      <a href={base}>{m['states.retry']}</a>
    </Alert>
  );
  if (!session || !planList || planList.error || !planList.data) return retry;
  if (
    selected &&
    (!isUuid(selected) || !planList.data.some((plan) => plan.id === selected))
  )
    notFound();
  if (kind === 'workout') {
    const [actor, data] = await Promise.all([
      getActor(),
      readExerciseLab(session, { ...target, clientName }, locale),
    ]);
    if (!data) return retry;
    return (
      <ExerciseLab
        locale={locale}
        workspaceId={target.workspaceId}
        clientId={target.clientId}
        userId={actor?.userId ?? 'anonymous'}
        selectedPlanId={selected}
        data={data}
      />
    );
  }
  async function create(formData?: FormData) {
    'use server';
    const [actor, client] = await Promise.all([
      getActor(),
      createSessionClient(),
    ]);
    if (
      !actor ||
      !client ||
      !authorize(actor, 'coaching_work', target.workspaceId)
    )
      notFound();
    const response = await client.rpc('create_plan_draft', {
      p_workspace_id: target.workspaceId,
      p_client_id: target.clientId,
      p_plan_kind: kind,
      p_content:
        kind === 'nutrition'
          ? namedNutritionDocument(formData?.get('name'))
          : { schema_version: 1, days: [] },
      p_operation_key: crypto.randomUUID(),
    });
    if (!response.error && isUuid(response.data))
      redirect(`${base}&plan=${response.data}`);
    throw new Error('Plan draft unavailable');
  }
  /**
   * New client plan from a template version. The plan starts with an empty draft; the existing
   * load_nutrition_template_version RPC refuses any non-empty draft, so a client's plan is never overwritten,
   * and it copies the version (the source template is untouched). Nothing is published.
   */
  async function createFromTemplate(formData: FormData) {
    'use server';
    const templateKind = formData.get('kind');
    const templateId = formData.get('id');
    const templateVersion = Number(formData.get('version'));
    const [actor, client] = await Promise.all([
      getActor(),
      createSessionClient(),
    ]);
    if (
      !actor ||
      !client ||
      !authorize(actor, 'coaching_work', target.workspaceId)
    )
      notFound();
    if (
      (templateKind !== 'workspace' && templateKind !== 'global') ||
      typeof templateId !== 'string' ||
      !isUuid(templateId) ||
      !Number.isSafeInteger(templateVersion) ||
      templateVersion < 1
    )
      return { status: 'invalid' as const };
    const created = await client.rpc('create_plan_draft', {
      p_workspace_id: target.workspaceId,
      p_client_id: target.clientId,
      p_plan_kind: 'nutrition',
      p_content: {},
      p_operation_key: crypto.randomUUID(),
    });
    if (created.error || !isUuid(created.data))
      return { status: 'unavailable' as const };
    const loaded = await client.rpc('load_nutrition_template_version', {
      p_plan_id: created.data,
      p_template_kind: templateKind,
      p_template_id: templateId,
      p_version: templateVersion,
      p_operation_key: crypto.randomUUID(),
    });
    if (loaded.error || loaded.data?.loaded !== true)
      return { status: 'unavailable' as const };
    redirect(`${base}&plan=${created.data}`);
  }
  const planIds = planList.data.map((plan) => plan.id);
  const planId = selected ?? planList.data[0]?.id;
  const [draft, revisions, draftList, revisionList] = planId
    ? await Promise.all([
        session
          .from('plan_drafts')
          .select('content,draft_version')
          .eq('workspace_id', target.workspaceId)
          .eq('plan_id', planId)
          .maybeSingle(),
        session
          .from('plan_revisions')
          .select('id,revision_number,published_at,source_draft_version')
          .eq('workspace_id', target.workspaceId)
          .eq('plan_id', planId)
          .order('revision_number', { ascending: false })
          .limit(20),
        session
          .from('plan_drafts')
          .select(
            kind === 'nutrition'
              ? 'plan_id,draft_version,updated_at,title:content->title,days:content->days'
              : 'plan_id,draft_version',
          )
          .eq('workspace_id', target.workspaceId)
          .in('plan_id', planIds),
        session
          .from('plan_revisions')
          .select('plan_id,revision_number,source_draft_version')
          .eq('workspace_id', target.workspaceId)
          .in('plan_id', planIds)
          .order('revision_number', { ascending: false }),
      ])
    : [null, null, null, null];
  const nutrition =
    kind === 'nutrition'
      ? (draft?.data?.content as NutritionDocumentV1 | undefined)
      : undefined;
  const foods = nutrition
    ? await readNutritionLabFoods(nutrition).catch(() => null)
    : null;
  if (kind === 'nutrition') {
    if (planId && (draft?.error || revisions?.error || !draft?.data || !foods))
      return retry;
    const actor = await getActor();
    const day = new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
      { timeZone: 'Africa/Cairo', dateStyle: 'medium' },
    );
    const submissionRows = await session?.rpc('list_client_form_submissions', {
      p_workspace_id: target.workspaceId,
      p_client_id: target.clientId,
    });
    const submissions = submissionRows?.error
      ? null
      : ((submissionRows?.data ?? []) as Record<string, unknown>[]).map(
          (row) => ({
            id: String(row.assignment_id),
            title: String(row.form_name),
            submittedAt: String(row.submitted_at),
            corrected: Boolean(row.corrected),
            questions: readCheckinQuestions(row.version_snapshot, locale),
          }),
        );
    const drafts = (draftList?.data ?? []) as unknown as Array<{
      plan_id: string;
      draft_version: number;
      updated_at: string;
      title: { ar?: string; en?: string } | null;
      days: unknown[] | null;
    }>;
    return (
      <NutritionLabWorkspace
        locale={locale}
        workspaceId={target.workspaceId}
        userId={actor?.userId ?? 'anonymous'}
        base={base}
        plans={planList.data.map((plan) => {
          const draftRow = drafts.find((row) => row.plan_id === plan.id);
          const latest = revisionList?.data?.find(
            (row) => row.plan_id === plan.id,
          );
          return {
            id: plan.id,
            title: draftRow?.title ?? null,
            cycles: Array.isArray(draftRow?.days) ? draftRow.days.length : 1,
            editedLabel: day.format(
              new Date(draftRow?.updated_at ?? plan.created_at),
            ),
            published:
              !!latest &&
              Number(latest.source_draft_version) ===
                Number(draftRow?.draft_version),
          };
        })}
        selectedPlanId={planId}
        submissions={submissions}
        clientName={clientName}
        revisions={(revisions?.data ?? []).map((rev) => ({
          id: rev.id,
          number: Number(rev.revision_number),
          publishedLabel: day.format(new Date(rev.published_at)),
          printHref: `/nutrition/print?plan=${planId}&revision=${rev.id}&locale=${locale}`,
        }))}
        createAction={create}
        templateAction={createFromTemplate}
        nutrition={
          planId && nutrition && draft?.data && foods
            ? {
                initial: nutrition,
                foods,
                version: Number(draft.data.draft_version),
                published: revisions?.data?.[0]?.revision_number ?? 0,
                publishedDraftVersion: Number(
                  revisions?.data?.[0]?.source_draft_version ?? 0,
                ),
              }
            : undefined
        }
      />
    );
  }
}
