-- ============================================================================
-- 20270330000100_priorities_summary_owner_counts.sql
-- Adds additive `owner_kind_counts` to public.read_priorities_summary using
-- Home v4's exact owner-waiting rule (approvals + due payments + submitted
-- check-in / undelivered initial plan / open food swap of clients without a
-- coach or coached by the caller). Existing fields stay unchanged.
-- Sum(owner_kind_counts) === wo_home_turns.you.count.
--
-- Own down script: wo-redesign/W03/integration/20270330000100_priorities_summary_owner_counts_down.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.read_priorities_summary(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  can_approve boolean;
  can_pay boolean;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');

  with feed as materialized (
    select f.vkind as kind, (f.read_at is null) as is_unread
    from app_private.wo_priorities_feed(p_workspace_id, actor, false) f
  ), active_trainers as materialized (
    select m.user_id as trainer_id
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id)
      a.client_id,
      a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), owner_work as (
    -- Same definition as wo_home_turns.you.works: submitted check-ins not followed up,
    -- initial forms awaiting plan delivery, and open food swaps of clients without a
    -- coach or coached by the caller. Unsubmitted client check-ins are excluded.
    select 'plan'::text as kind, a.client_id
    from public.form_assignments a
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla
      on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    join public.clients c on c.workspace_id = p_workspace_id and c.id = a.client_id
    left join client_coach cc on cc.client_id = a.client_id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and (cc.trainer_id is null or cc.trainer_id = actor)
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at)
      )
    group by a.client_id

    union all

    select 'review'::text as kind, a.client_id
    from app_private.form_assignment_policies policy
    join public.form_assignments a
      on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join public.clients c on c.workspace_id = p_workspace_id and c.id = a.client_id
    left join client_coach cc on cc.client_id = a.client_id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
      and (cc.trainer_id is null or cc.trainer_id = actor)
      and not exists (select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = p_workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes disp
        left join app_private.workforce_checkin_dispute_resolutions res
          on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
        where disp.workspace_id = p_workspace_id and disp.assignment_id = a.id and res.id is null)
    group by a.client_id

    union all

    select 'replacement'::text as kind, q.client_id
    from public.food_replacement_requests q
    join public.clients c on c.workspace_id = p_workspace_id and c.id = q.client_id
    left join client_coach cc on cc.client_id = q.client_id
    where q.workspace_id = p_workspace_id and q.status = 'open'
      and (cc.trainer_id is null or cc.trainer_id = actor)
    group by q.client_id
  ), owner_work_counts as (
    select
      count(*) filter (where kind = 'plan')::integer as plan_c,
      count(*) filter (where kind = 'review')::integer as review_c,
      count(*) filter (where kind = 'replacement')::integer as replacement_c
    from owner_work
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', count(*)::integer,
    'unread_count', count(*) filter (where f.is_unread)::integer,
    'kind_counts', jsonb_build_object(
      'approval', count(*) filter (where f.kind = 'approval')::integer,
      'payment', count(*) filter (where f.kind = 'payment')::integer,
      'plan', count(*) filter (where f.kind = 'plan')::integer,
      'review', count(*) filter (where f.kind = 'review')::integer,
      'replacement', count(*) filter (where f.kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where f.kind = 'exp_soon')::integer,
      'expired', count(*) filter (where f.kind = 'expired')::integer,
      'notice', count(*) filter (where f.kind in ('exp_soon', 'expired'))::integer
    ),
    'unread_kind_counts', jsonb_build_object(
      'approval', count(*) filter (where f.is_unread and f.kind = 'approval')::integer,
      'payment', count(*) filter (where f.is_unread and f.kind = 'payment')::integer,
      'plan', count(*) filter (where f.is_unread and f.kind = 'plan')::integer,
      'review', count(*) filter (where f.is_unread and f.kind = 'review')::integer,
      'replacement', count(*) filter (where f.is_unread and f.kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where f.is_unread and f.kind = 'exp_soon')::integer,
      'expired', count(*) filter (where f.is_unread and f.kind = 'expired')::integer,
      'notice', count(*) filter (where f.is_unread and f.kind in ('exp_soon', 'expired'))::integer
    ),
    'your_turn', (
      case when can_approve then count(*) filter (where f.kind = 'approval')::integer else 0 end
      + case when can_pay then count(*) filter (where f.kind = 'payment')::integer else 0 end
      + (select plan_c + review_c + replacement_c from owner_work_counts)
    ),
    'owner_kind_counts', jsonb_strip_nulls(jsonb_build_object(
      'approval', case when can_approve then nullif(count(*) filter (where f.kind = 'approval')::integer, 0) else null end,
      'payment', case when can_pay then nullif(count(*) filter (where f.kind = 'payment')::integer, 0) else null end,
      'plan', nullif((select plan_c from owner_work_counts), 0),
      'review', nullif((select review_c from owner_work_counts), 0),
      'replacement', nullif((select replacement_c from owner_work_counts), 0)
    ))
  ) into result from feed f;

  return result;
exception when others then
  if sqlstate = '42501' then return jsonb_build_object('status', 'not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$;

REVOKE ALL ON FUNCTION public.read_priorities_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_priorities_summary(uuid) TO authenticated;
