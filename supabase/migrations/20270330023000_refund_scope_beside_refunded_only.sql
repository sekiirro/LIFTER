-- A client who got a part of the money back and keeps the plan is not a refunded client. Since 20270329000000 the directory told
-- the scope beside a running plan too, and its readers, in this app and in the one before, refuse such a row and the whole answer with it.
-- Undo: supabase/cleanup/20270330023000_refund_scope_beside_refunded_only_down.sql.
CREATE OR REPLACE FUNCTION public.staff_client_directory(
  p_workspace_id uuid, p_search text DEFAULT NULL::text, p_approval_state text DEFAULT NULL::text,
  p_subscription_status text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0,
  p_assignment text DEFAULT NULL::text
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit = off
AS $function$
declare
  needle text;
  rows jsonb;
  more boolean;
  actor uuid := auth.uid();
  can_assign boolean;
  code_needle text;
  username_needle text;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  can_assign := actor is not null and (
    app_private.is_platform_owner()
    or exists (
      select 1 from public.workspace_memberships m
      join public.staff_profiles p on p.user_id = m.user_id
      where m.workspace_id = p_workspace_id and m.user_id = actor
        and m.revoked_at is null and p.role = 'workspace_owner'
    )
  );
  if p_subscription_status = 'home_expiry' and not can_assign then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  code_needle := case when can_assign then app_private.normalize_client_code(p_search) end;
  if can_assign and p_assignment is not null
    and p_assignment not in ('assigned', 'unassigned') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 10000
    or (p_search is not null and char_length(p_search) > 100)
    or (p_approval_state is not null
      and p_approval_state not in ('pending-approval', 'approved', 'rejected'))
    or (p_subscription_status is not null and p_subscription_status not in
      ('awaiting_activation', 'future', 'active', 'frozen', 'expired', 'refunded', 'expiring', 'home_expiry')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  username_needle := case when nullif(btrim(p_search), '') is not null then
    '%' || replace(replace(replace(lower(normalize(btrim(p_search), NFKC)), chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
  end;

  with stands as materialized (
    select s.client_id, s.subscription_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
  ), coached as materialized (
    select distinct a.client_id
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where can_assign and a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
  ), ended_subs as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from app_private.ending_refunds r where r.workspace_id = p_workspace_id
  ), any_refund_subs as materialized (
    select distinct app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) as root_sub_id
    from public.refund_operations r where r.workspace_id = p_workspace_id
  ), matched as (
    select c.id, c.name, c.approval_state,
      st.subscription_id, st.status as sub_status, st.end_exclusive,
      case when st.subscription_id is null then null
        when es.root_sub_id is not null then app_private.f22_refund_scope(p_workspace_id, st.subscription_id)
        when ar.root_sub_id is not null then 'partial'
        else null end as refund_scope,
      case when can_assign then app_private.format_client_code(c.client_code) end as client_code,
      case when can_assign and c.approval_state = 'approved' then
        case when ch.client_id is null then 'unassigned' else 'assigned' end
      end as assignment
    from public.clients c
    left join stands st on st.client_id = c.id
    left join coached ch on ch.client_id = c.id
    left join ended_subs es on es.root_sub_id = st.subscription_id
    left join any_refund_subs ar on ar.root_sub_id = st.subscription_id
    where c.workspace_id = p_workspace_id
      and (needle is null or c.name ilike needle or c.email_normalized ilike needle
        or c.phone_e164 like needle or c.username_normalized ilike username_needle
        or (code_needle is not null and c.client_code = code_needle))
      and (p_approval_state is null or c.approval_state = p_approval_state)
  ), bucketed as (
    select m.*,
      case
        when m.sub_status = 'expired' then 'expired'
        when m.sub_status in ('future', 'active', 'frozen')
          and m.end_exclusive is not null
          and app_private.f23_cairo_date_start(m.end_exclusive) >= sampled
          and app_private.f23_cairo_date_start(m.end_exclusive) < sampled + interval '72 hours'
          then 'expiring'
        else null
      end as expiry_bucket
    from matched m
  ), filtered as (
    select m.* from bucketed m
    where (not can_assign or p_assignment is null or m.assignment = p_assignment)
      and (p_subscription_status is null
        or (p_subscription_status = 'expiring' and m.expiry_bucket = 'expiring')
        or (p_subscription_status = 'home_expiry' and
          (m.sub_status = 'expired' or (m.sub_status = 'active' and m.expiry_bucket = 'expiring')))
        or (p_subscription_status not in ('expiring', 'home_expiry')
          and m.sub_status = p_subscription_status
          and (p_subscription_status <> 'refunded' or m.refund_scope = 'full')))
    order by m.name, m.id offset p_offset limit p_limit + 1
  ), numbered as (
    select row_number() over (order by f.name, f.id) as rn, f.* from filtered f
  ), page_ids as materialized (
    select id from numbered where rn <= p_limit
  ), plans_w as materialized (
    select p.client_id, count(*)::integer as cnt
    from public.plan_roots p
    where p.workspace_id = p_workspace_id and p.client_id in (select id from page_ids)
      and p.discarded_at is null
      and not exists (select 1 from public.plan_revisions r where r.workspace_id = p.workspace_id and r.plan_id = p.id)
    group by p.client_id
  ), repl_w as materialized (
    select q.client_id, count(*)::integer as cnt
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.client_id in (select id from page_ids) and q.status = 'open'
    group by q.client_id
  ), ci_w as materialized (
    select a.client_id, count(*)::integer as cnt
    from app_private.form_submissions s
    join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where s.workspace_id = p_workspace_id and a.client_id in (select id from page_ids)
      and s.submitted_at >= sampled - interval '7 days'
    group by a.client_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'client_id', n.id, 'name', n.name, 'approval_state', n.approval_state,
      'subscription_status', n.sub_status, 'refund_scope', case when n.sub_status = 'refunded' then n.refund_scope end,
      'expiry_bucket', n.expiry_bucket,
      'plans_waiting_for_delivery', coalesce(pw.cnt, 0),
      'pending_food_replacements', coalesce(rw.cnt, 0),
      'new_check_ins', coalesce(cw.cnt, 0))
      || case when p_subscription_status = 'home_expiry' then jsonb_build_object(
        'subscription_id', n.subscription_id,
        'effective_expiry', case when n.end_exclusive is not null then app_private.f23_cairo_date_start(n.end_exclusive) end,
        'expiry_state', case when n.sub_status = 'expired' then 'expired' else 'expiring' end)
        else '{}'::jsonb end
      || case when can_assign then jsonb_build_object('assignment', n.assignment,
        'client_code', n.client_code) else '{}'::jsonb end order by n.rn)
      filter (where n.rn <= p_limit), '[]'::jsonb), count(*) > p_limit
    into rows, more
  from numbered n
  left join plans_w pw on pw.client_id = n.id
  left join repl_w rw on rw.client_id = n.id
  left join ci_w cw on cw.client_id = n.id;

  return jsonb_build_object('status', 'ok', 'clients', rows, 'has_more', more);
end $function$;
