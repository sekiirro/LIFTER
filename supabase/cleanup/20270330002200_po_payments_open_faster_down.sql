-- Undo of 20270330002200: both functions as they were on the Lab.
CREATE OR REPLACE FUNCTION public.po_finance_open_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  with latest_ev as materialized (
    select distinct on (e.workspace_id, e.obligation_id)
      e.workspace_id, e.obligation_id, e.kind
    from public.payment_events e
    order by e.workspace_id, e.obligation_id, e.revision desc
  ), owing as materialized (
    select distinct i.subscription_id
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      and c.deletion_state = 'active' and c.approval_state = 'approved'
    left join latest_ev t on t.workspace_id = i.workspace_id and t.obligation_id = i.id
    where t.kind is distinct from 'collection'
  ), steps as materialized (
    select x.id, x.workspace_id, x.due_on, x.currency, x.commission_minor
    from app_private.po_plan_steps(coalesce((select array_agg(o.subscription_id) from owing o), '{}'::uuid[])) x
    where not x.paid
  ), late_cur as (
    select workspace_id as ws, currency as cur,
      coalesce(sum(commission_minor), 0)::bigint as share_minor
    from steps
    where due_on is not null and due_on < today
    group by workspace_id, currency
  ), late_ws as (
    select s.workspace_id as ws,
      count(*)::integer as count,
      (array_agg(s.id::text order by s.due_on asc, s.id asc))[1] as oldest_id,
      coalesce((
        select jsonb_agg(jsonb_build_object('cur', lc.cur, 'share_minor', lc.share_minor)
          order by case when lc.cur = 'EGP' then 0 else 1 end, lc.cur)
        from late_cur lc where lc.ws = s.workspace_id
      ), '[]'::jsonb) as by_currency
    from steps s
    where s.due_on is not null and s.due_on < today
    group by s.workspace_id
  ), by_day as (
    select workspace_id as ws, due_on as day, count(*)::integer as count
    from steps
    where due_on is not null
    group by workspace_id, due_on
  )
  select jsonb_build_object(
    'status', 'ok',
    'today', today,
    'total_dues', (select count(*)::integer from steps),
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'name', w.name, 'rate', app_private.workspace_rate(w.id),
        'open', w.archived_at is null and w.suspended_at is null
      ) order by w.name, w.id)
      from public.workspaces w
    ), '[]'::jsonb),
    'late_by_workspace', coalesce((select jsonb_agg(to_jsonb(l) order by l.ws) from late_ws l), '[]'::jsonb),
    'due_by_day', coalesce((select jsonb_agg(to_jsonb(d) order by d.day, d.ws) from by_day d), '[]'::jsonb)
  ) into result;

  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.po_finance_open_dues(p_workspace_id uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  needle text;
  subs uuid[];
  list jsonb;
  total_matched integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_page is null or p_page < 1 or p_page > 10000
    or p_page_size is null or p_page_size not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with latest_ev as materialized (
    select distinct on (e.workspace_id, e.obligation_id)
      e.workspace_id, e.obligation_id, e.kind
    from public.payment_events e
    where p_workspace_id is null or e.workspace_id = p_workspace_id
    order by e.workspace_id, e.obligation_id, e.revision desc
  ), owing as materialized (
    select distinct i.subscription_id
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      and c.deletion_state = 'active' and c.approval_state = 'approved'
    join public.workspaces w on w.id = s.workspace_id
    left join latest_ev t on t.workspace_id = i.workspace_id and t.obligation_id = i.id
    where (p_workspace_id is null or i.workspace_id = p_workspace_id)
      and t.kind is distinct from 'collection'
      and (needle is null or c.name ilike needle or c.client_code ilike needle or w.name ilike needle)
  ), steps as materialized (
    select x.*
    from app_private.po_plan_steps(coalesce((select array_agg(o.subscription_id) from owing o), '{}'::uuid[])) x
    where not x.paid
  ), page_rows as materialized (
    select x.*, row_number() over (order by x.due_on nulls last, x.id) as rn
    from steps x
    order by x.due_on nulls last, x.id
    offset (p_page - 1) * p_page_size
    limit p_page_size
  ), ended as materialized (
    select distinct o.workspace_id, o.subscription_id
    from app_private.ending_refunds o
    where o.subscription_id in (select distinct subscription_id from page_rows)
  )
  select
    (select count(*)::integer from steps),
    (select array_agg(distinct p.subscription_id) from page_rows p),
    coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'ws', p.workspace_id, 'client', p.client_id, 'sub', p.subscription_id,
        'plan', p.plan, 'raw', p.seq, 'seq', p.place, 'of', p.many, 'why', p.why, 'pack', p.pack,
        'minor', p.amount_minor, 'share', p.commission_minor, 'cur', p.currency,
        'on', p.due_on, 'rev', p.revision, 'tail', p.tail_id,
        'can', case when p.payable then true end,
        'back', case when e.subscription_id is not null then true end
      )) order by p.rn)
      from page_rows p
      left join ended e on e.workspace_id = p.workspace_id and e.subscription_id = p.subscription_id
    ), '[]'::jsonb)
  into total_matched, subs, list;

  return jsonb_build_object(
    'status', 'ok',
    'today', today,
    'page', p_page,
    'page_size', p_page_size,
    'total_matched', total_matched,
    'total_pages', greatest(1, ceil(total_matched::numeric / p_page_size)::integer),
    'dues', list
  ) || app_private.po_money_names(coalesce(subs, '{}'));
end $function$;
notify pgrst, 'reload schema';
delete from supabase_migrations.schema_migrations where version = '20270330002200';
