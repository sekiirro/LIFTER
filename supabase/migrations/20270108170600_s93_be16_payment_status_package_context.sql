-- Detail package context follows the purchased subscription revision (including renewals), not the client's latest package.
create or replace function public.subscription_payment_status(workspace_id uuid,client_id uuid,subscription_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; client_name text; package_name text;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  select c.name,v.name_en into client_name,package_name from public.clients c
    join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    join public.package_versions v on v.workspace_id=s.workspace_id and v.id=s.package_version_id
    where c.workspace_id=subscription_payment_status.workspace_id and c.id=subscription_payment_status.client_id
      and s.id=subscription_payment_status.subscription_id;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select jsonb_agg(jsonb_build_object(
      'obligation_id',i.id,'seq',i.seq,'amount_minor',i.amount_minor::text,'currency',i.currency,
      'revision',coalesce(t.revision,0),'tail_event_id',t.id,'kind',t.kind,
      'paid',coalesce(t.kind='collection',false),'refunded_minor',coalesce(r.principal_minor,0)::text,
      'refund_state',case when coalesce(r.principal_minor,0)=0 then 'none' when coalesce(r.principal_minor,0)>=coalesce(t.amount_minor,0) then 'refunded' else 'partial' end,
      'cancelled',exists(select 1 from public.subscription_obligation_cancellations c where c.workspace_id=i.workspace_id and c.obligation_id=i.id),
      'cancelled_on',(select c.effective_on from public.subscription_obligation_cancellations c where c.workspace_id=i.workspace_id and c.obligation_id=i.id),
      'due_on',case when i.renewal_id is not null or s.kind='renewal' then i.due_on when i.seq=1 or a.activated_at is null then null else (a.activated_at at time zone 'Africa/Cairo')::date+i.issued_day_offset end,
      'activation_eligible',i.seq>1 and a.activated_at is not null and not exists(select 1 from public.subscription_installments prior
        left join lateral (select e.kind from public.payment_events e where e.workspace_id=prior.workspace_id and e.obligation_id=prior.id order by e.revision desc limit 1) prior_tail on true
        where prior.workspace_id=i.workspace_id and prior.subscription_id=i.subscription_id and prior.seq<i.seq and coalesce(prior_tail.kind,'')<>'collection'),
      'collected_on',t.collected_on,'effective_on',t.effective_on,'recorded_by',t.recorded_by
    ) order by i.seq) into result
  from public.subscriptions s join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
  left join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  left join lateral (select e.* from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) t on true
  left join lateral (select sum(-x.amount_minor) principal_minor from public.refund_allocation_events x where x.workspace_id=i.workspace_id and x.subscription_id=i.subscription_id and x.obligation_id=i.id) r on true
  where s.workspace_id=subscription_payment_status.workspace_id and s.id=subscription_payment_status.subscription_id;
  return jsonb_build_object('status','ok','client_name',client_name,'package_name',package_name,'obligations',coalesce(result,'[]'::jsonb));
end $$;
alter function public.subscription_payment_status(uuid,uuid,uuid) owner to postgres;
revoke all on function public.subscription_payment_status(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.subscription_payment_status(uuid,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
