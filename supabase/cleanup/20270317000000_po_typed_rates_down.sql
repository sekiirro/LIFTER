-- Takes 20270317000000_po_typed_rates out again. It refuses when a rate was already typed: that is a record of money.
begin;
do $$ begin if exists (select 1 from app_private.package_reporting_fx_snapshots where provider_key = 'TYPED') then
  raise exception 'typed_rates_exist'; end if; end $$;
drop function if exists public.po_finance_rate(text, date, text);
create or replace function public.po_finance_month(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(distinct l.subscription_id) from lines l)) x
  )
  select (select array_agg(distinct l.subscription_id) from lines l),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', x.why,
      'pack', coalesce(x.pack, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id and v.id = s.package_version_id)),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not after a refund.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from public.refund_operations o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list)
    || app_private.po_money_names(coalesce(subs, '{}'));
end $$;
drop function if exists app_private.po_rate_may_be_typed(text, date);
alter table app_private.package_reporting_fx_snapshots drop constraint package_reporting_fx_snapshots_check;
alter table app_private.package_reporting_fx_snapshots drop column typed_by, drop column typed_at;
alter table app_private.package_reporting_fx_snapshots add constraint package_reporting_fx_snapshots_check check (
  (status = 'pending' and source_currency <> 'EGP' and provider_key is not null and rate is null and publication_date is null and exact_egp_minor is null)
  or (status = 'ready' and rate is not null and rate > 0 and exact_egp_minor is not null and (
    (source_currency = 'EGP' and provider_key is null and rate = 1 and publication_date is null)
    or (source_currency = 'USD' and provider_key = 'CBE' and publication_date is not null)
    or (source_currency = 'SAR' and provider_key = 'SAMA' and publication_date is not null))));
delete from supabase_migrations.schema_migrations where version = '20270317000000';
notify pgrst, 'reload schema';
commit;
