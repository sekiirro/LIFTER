drop function if exists public.wo_money_plan(uuid, uuid);
drop function if exists public.wo_money_open_page(uuid, text, text, integer, integer);
drop function if exists public.wo_money_open(uuid);
drop function if exists app_private.wo_money_open_shown(uuid, uuid[]);
drop function if exists app_private.wo_money_open_rows(uuid, uuid[]);
drop function if exists app_private.wo_money_open_rows(uuid);
drop function if exists app_private.money_open(uuid, uuid[]);
drop function if exists public.wo_money_lines(uuid, date, integer, uuid, text, integer, integer, uuid);
drop function if exists public.wo_money_months(uuid);
drop function if exists public.wo_money_month(uuid, date);
drop function if exists app_private.wo_money_rows(uuid, date, date);
drop function if exists app_private.wo_money_needle(text);
drop function if exists app_private.wo_pack_label(text, integer);
drop function if exists app_private.wo_money_allowed(uuid);
CREATE OR REPLACE FUNCTION app_private.po_money_lines(p_from date, p_to date)
 RETURNS TABLE(id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid, day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from app_private.income_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.income_rates fx on e.currency <> 'EGP' and fx.workspace_id = e.workspace_id and fx.event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= p_from::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < p_to::timestamp at time zone 'Africa/Cairo'
  ), nothing as materialized (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where r.reverses_event_id is not null
      and date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  ), dropped as materialized (
    select a as id from nothing
    union
    select b as id from nothing
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from dropped d where d.id = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, coalesce(a.source_collection_event_id, a.source_upgrade_id),
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.income_rates fx
    on a.currency <> 'EGP' and fx.workspace_id = a.workspace_id and fx.event_id = coalesce(a.source_collection_event_id, a.source_upgrade_id)
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$function$

;
drop function if exists app_private.money_lines(uuid, date, date);
notify pgrst, 'reload schema';
delete from supabase_migrations.schema_migrations where version = '20270330002000';
