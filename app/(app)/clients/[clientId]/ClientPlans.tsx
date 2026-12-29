import { notFound } from 'next/navigation';
import { Alert } from '../../../../components/ui/Alert';
import { readClientNutritionProfile } from '../../../../lib/nutrition-lab/server';
import { isUuid } from '../../../../lib/client-notes/validation';
import { getMessages } from '../../../../lib/i18n';
import { createSessionClient } from '../../../../lib/supabase/server';
import { getActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { readNutritionLabFoods } from '../../../../components/plans/nutrition/nutrition-lab-reader';
import { unitContextFromEntries } from '../../../../components/plans/nutrition/model';
import { blankNutritionDocument } from '../../../../lib/plans/nutrition/blank';
import { validateNutritionDocument } from '../../../../lib/plans/nutrition/schema';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/types';
import { WorkoutLab } from '../../../../components/workout-lab/WorkoutLab';
import { readWorkoutLab } from '../../../../components/workout-lab/server/load';
import { readCheckinQuestions } from '../../../../lib/client-record/checkin-compare';
import { NutritionLabNext } from '../../../../components/plans/nutrition/nx/Lab';
import { readNutritionTemplateFoods } from '../../../../components/plans/nutrition/nutrition-lab-reader';

export async function ClientPlans({
  target,
  kind,
  selected,
  request,
  locale,
  clientName = '',
  ended = false,
  carry = '',
}: {
  target: { workspaceId: string; clientId: string };
  kind: 'workout' | 'nutrition';
  selected?: string;
  /** A client's request to change a food. Without a chosen plan it opens the plan it was asked on. */
  request?: string;
  locale: 'en' | 'ar';
  clientName?: string;
  /** The subscription has run out: the Workout Lab says so before the review. */
  ended?: boolean;
  /** What an owner's address keeps while they are in a Lab: their list, or that they came from Priorities. Begins with &. */
  carry?: string;
}) {
  const m = getMessages(locale);
  const base = `/clients/${target.clientId}?tab=${kind}&workspace=${encodeURIComponent(target.workspaceId)}${carry}`;
  const session = await createSessionClient();
  const [planList, asked] = await Promise.all([
    session
      ?.from('plan_roots')
      .select('id,created_at')
      .eq('workspace_id', target.workspaceId)
      .eq('client_id', target.clientId)
      .eq('plan_kind', kind)
      .order('created_at', { ascending: false })
      .order('id')
      .limit(50),
    kind === 'nutrition' && !selected && request && isUuid(request)
      ? session
          ?.from('food_replacement_requests')
          .select('plan_id')
          .eq('id', request)
          .eq('workspace_id', target.workspaceId)
          .eq('client_id', target.clientId)
          .maybeSingle()
      : null,
  ]);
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
      readWorkoutLab(session, target),
    ]);
    if (!actor || !data) return retry;
    return (
      <WorkoutLab
        /* One lab for one client. Changing plans inside it does not come back here. */
        key={`${target.clientId}:${locale}`}
        locale={locale}
        home={`/clients/${target.clientId}?tab=overview&workspace=${encodeURIComponent(target.workspaceId)}${carry}`}
        init={{
          workspaceId: target.workspaceId,
          clientId: target.clientId,
          clientName,
          userId: actor.userId,
          selected,
          ended,
          data,
        }}
      />
    );
  }
  /**
   * A new plan for this client from what was picked in the plan picker. The browser cleaned it, and it is checked here
   * again by the same rules as any draft. No existing plan is touched and nothing is published.
   */
  async function createFromPicked(input: {
    document: NutritionDocumentV1;
    operationKey: string;
  }) {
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
    const failed = { status: 'failed' as const };
    if (!input || !isUuid(input.operationKey)) return failed;
    try {
      const foods = await readNutritionLabFoods(input.document);
      if (!foods) return failed;
      const made = await client.rpc('create_plan_draft', {
        p_workspace_id: target.workspaceId,
        p_client_id: target.clientId,
        p_plan_kind: 'nutrition',
        p_content: validateNutritionDocument(
          input.document,
          unitContextFromEntries(foods),
        ),
        p_operation_key: input.operationKey,
      });
      return !made.error && isUuid(made.data)
        ? { status: 'ok' as const, plan: made.data as string }
        : failed;
    } catch {
      return failed;
    }
  }
  /* Read together with the plan, so the client's column arrives with the others. Each read is recorded, so it is done
     once, when the lab is opened; changing plans inside it uses what is already on the page. */
  const profile = !selected
    ? readClientNutritionProfile(target.workspaceId, target.clientId).catch(
        () => null,
      )
    : null;
  const planIds = planList.data.map((plan) => plan.id);
  const planId =
    selected ??
    planIds.find((id) => id === asked?.data?.plan_id) ??
    planList.data[0]?.id;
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
            'plan_id,draft_version,updated_at,title:content->title,days:content->days',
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
  const nutrition = draft?.data?.content as NutritionDocumentV1 | undefined;
  // The lab only needs the exact foods this plan points at; the catalogue comes from its own cache.
  const foods = nutrition
    ? await readNutritionTemplateFoods([nutrition]).catch(() => null)
    : null;
  if (planId && (draft?.error || revisions?.error || !draft?.data || !foods))
    return retry;
  const [actor, submissionRows] = await Promise.all([
    getActor(),
    session.rpc('list_client_form_submissions', {
      p_workspace_id: target.workspaceId,
      p_client_id: target.clientId,
    }),
  ]);
  const submissions = submissionRows.error
    ? null
    : ((submissionRows.data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.assignment_id),
        title: String(row.form_name),
        submittedAt: String(row.submitted_at),
        corrected: Boolean(row.corrected),
        questions: readCheckinQuestions(row.version_snapshot, locale),
      }));
  const drafts = (draftList?.data ?? []) as unknown as Array<{
    plan_id: string;
    draft_version: number;
    updated_at: string;
    title: { ar?: string; en?: string } | null;
    days: unknown[] | null;
  }>;
  const editedAt = (plan: { id: string; created_at: string }) =>
    drafts.find((row) => row.plan_id === plan.id)?.updated_at ??
    plan.created_at;
  return (
    <NutritionLabNext
      /* The plan itself, not what the address says: after a draft is discarded the same address shows another one. */
      key={`${target.clientId}:${planId ?? 'none'}`}
      init={{
        locale,
        workspaceId: target.workspaceId,
        clientId: target.clientId,
        clientName,
        userId: actor?.userId ?? 'anonymous',
        base,
        home: `/clients/${target.clientId}?workspace=${encodeURIComponent(target.workspaceId)}${carry}`,
        stamp: crypto.randomUUID(),
        profile: (await profile) ?? undefined,
        planId: planId ?? null,
        doc: nutrition ?? blankNutritionDocument(crypto.randomUUID()),
        entries: foods ?? [],
        version: Number(draft?.data?.draft_version ?? 0),
        revisions: (revisions?.data ?? []).map((rev) => ({
          id: rev.id as string,
          number: Number(rev.revision_number),
          at: String(rev.published_at),
          fromDraft: Number(rev.source_draft_version),
        })),
        plans: planList.data.map((plan) => {
          const row = drafts.find((entry) => entry.plan_id === plan.id);
          const latest = revisionList?.data?.find(
            (entry) => entry.plan_id === plan.id,
          );
          return {
            id: plan.id,
            title: row?.title ?? null,
            days: Array.isArray(row?.days) ? row.days.length : 1,
            editedAt: editedAt(plan),
            published:
              !!latest &&
              Number(latest.source_draft_version) ===
                Number(row?.draft_version),
            draft: Number(row?.draft_version ?? 0),
            versions: Number(latest?.revision_number ?? 0),
          };
        }),
      }}
      submissions={(submissions ?? []).map((entry) => ({
        id: entry.id,
        title: entry.title,
        submittedAt: entry.submittedAt,
        questions: entry.questions,
      }))}
      newPlanAction={createFromPicked}
    />
  );
}
