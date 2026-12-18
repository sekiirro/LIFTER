-- Workspace Owner payments page: one read-only snapshot of the complete workspace ledger,
-- so totals, counts, search, filters, sorting and paging all derive from the same rows.
-- payment_status matches workspace_payment_queue; due_on and payable match
-- subscription_payment_status / installment_collect. No write path is added.
create function public.workspace_payments_ledger(workspace_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  with obligations as (
    select i.subscription_id,i.id,i.seq,i.amount_minor,i.currency,
      t.id tail_event_id,coalesce(t.revision,0) revision,coalesce(t.kind='collection',false) paid,
      case when t.kind='collection' then t.collected_on end collected_on,
      coalesce(r.principal_minor,0)::bigint refunded_minor,
      exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id) cancelled,
      case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end due_on,
      (i.seq=1 or (a.activated_at is not null and not exists(select 1 from public.subscription_installments prior
        left join lateral (select e.kind from public.payment_events e where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id order by e.revision desc limit 1) prior_tail on true
        where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'))) ready
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    left join lateral (select e.id,e.revision,e.kind,e.collected_on from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
    left join lateral (select sum(-x.amount_minor) principal_minor from public.refund_allocation_events x where x.workspace_id=i.workspace_id and x.subscription_id=i.subscription_id and x.obligation_id=i.id) r on true
    where i.workspace_id=workspace_payments_ledger.workspace_id
  ), rows as (
    select c.id client_id,s.id subscription_id,c.name,c.approval_state,c.created_at registered_at,
      (select v.name_en from public.package_versions v where v.workspace_id=c.workspace_id and v.id=coalesce(s.package_version_id,c.package_version_id)) package_name,
      coalesce(s.price_minor,l.price_minor,m.price_minor,0)::bigint price_minor,
      coalesce(s.currency,l.currency,m.currency,'EGP') currency
    from public.clients c
    left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    where c.workspace_id=workspace_payments_ledger.workspace_id
  )
  select jsonb_build_object('status','ok',
    'today',(clock_timestamp() at time zone 'Africa/Cairo')::date,
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'client_id',w.client_id,'subscription_id',w.subscription_id,'name',w.name,'approval_state',w.approval_state,
      'registered_at',w.registered_at,'package_name',w.package_name,'price_minor',w.price_minor::text,'currency',w.currency,
      'obligations',coalesce((select jsonb_agg(jsonb_build_object(
          'obligation_id',o.id,'seq',o.seq,'amount_minor',o.amount_minor::text,'currency',o.currency,'due_on',o.due_on,
          'paid',o.paid,'collected_on',o.collected_on,'revision',o.revision,'tail_event_id',o.tail_event_id,
          'refunded_minor',o.refunded_minor::text,'cancelled',o.cancelled,
          'payable',w.approval_state='approved' and not o.paid and not o.cancelled and o.ready) order by o.seq,o.id)
        from obligations o where o.subscription_id=w.subscription_id),'[]'::jsonb),
      'events',coalesce((select jsonb_agg(jsonb_build_object(
          'seq',e.installment_seq,'kind',e.kind,'amount_minor',e.amount_minor::text,'currency',e.currency,
          'effective_on',e.effective_on,'recorded_at',e.recorded_at) order by e.recorded_at,e.revision)
        from public.payment_events e where e.workspace_id=workspace_payments_ledger.workspace_id and e.subscription_id=w.subscription_id),'[]'::jsonb)
    ) order by w.registered_at desc,w.client_id,w.subscription_id),'[]'::jsonb))
  into result from rows w;
  return result;
end $$;
alter function public.workspace_payments_ledger(uuid) owner to postgres;
revoke all on function public.workspace_payments_ledger(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_payments_ledger(uuid) to authenticated;
notify pgrst,'reload schema';
