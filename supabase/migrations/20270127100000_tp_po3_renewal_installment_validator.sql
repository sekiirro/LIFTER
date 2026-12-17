CREATE OR REPLACE FUNCTION app_private.f12_validate_subscription(ws uuid, sid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.subscriptions%rowtype; c public.clients%rowtype; l public.registration_links%rowtype;
  m app_private.manual_client_terms%rowtype; n bigint; scheduled boolean;
begin
  select * into strict s from public.subscriptions where workspace_id=ws and id=sid;
  select * into strict c from public.clients where workspace_id=ws and id=s.client_id;
  if s.registration_link_id is not null then
    select l0.* into strict l from public.registration_links l0 where l0.workspace_id=ws and l0.id=s.registration_link_id and l0.package_version_id=s.package_version_id
      and c.registration_link_id=l0.id and c.package_version_id=l0.package_version_id;
    if (s.price_minor,s.currency,s.commission_rate_bp,s.duration_days,s.duration_months) is distinct from (l.price_minor,l.currency,l.commission_rate_bp,l.duration_days,l.duration_months) then
      raise exception 'invalid_subscription_snapshot' using errcode='23514'; end if;
    select exists(select 1 from public.registration_link_installments i where i.workspace_id=ws and i.link_id=l.id) into scheduled;
  else
    select * into strict m from app_private.manual_client_terms x where x.workspace_id=ws and x.client_id=s.client_id and x.package_version_id=s.package_version_id;
    if c.registration_link_id is not null or (s.price_minor,s.currency,s.commission_rate_bp,s.duration_days,s.duration_months) is distinct from (m.price_minor,m.currency,m.commission_rate_bp,m.duration_days,m.duration_months) then
      raise exception 'invalid_subscription_snapshot' using errcode='23514'; end if;
    select exists(select 1 from app_private.manual_client_installments i where i.workspace_id=ws and i.client_id=s.client_id) into scheduled;
  end if;
  if not exists(select 1 from public.clients x join app_private.registration_decisions d on d.workspace_id=x.workspace_id and d.client_id=x.id
    where x.workspace_id=ws and x.id=s.client_id and x.approval_state='approved' and d.to_state='approved' and d.transaction_id=pg_current_xact_id()) then
    raise exception 'missing_approval_decision' using errcode='23514'; end if;
  select count(*) into n from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid and i.renewal_id is null;
  if n=0 or not exists(select 1 from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid and i.renewal_id is null
    having min(i.seq)=1 and max(i.seq)=n and sum(i.amount_minor::numeric)=s.price_minor and bool_and(i.currency=s.currency)) then
    raise exception 'invalid_installment_total' using errcode='23514'; end if;
  if scheduled and s.registration_link_id is not null then
    if exists((select seq,amount_minor,due_offset_days from public.registration_link_installments where workspace_id=ws and link_id=l.id
      except select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null)
      union all (select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null
      except select seq,amount_minor,due_offset_days from public.registration_link_installments where workspace_id=ws and link_id=l.id))
      or exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null and source_kind<>'issued_schedule') then
      raise exception 'invalid_issued_schedule' using errcode='23514'; end if;
  elsif scheduled then
    if exists((select seq,amount_minor,due_offset_days from app_private.manual_client_installments where workspace_id=ws and client_id=s.client_id
      except select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null)
      union all (select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null
      except select seq,amount_minor,due_offset_days from app_private.manual_client_installments where workspace_id=ws and client_id=s.client_id))
      or exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null and source_kind<>'issued_schedule') then
      raise exception 'invalid_issued_schedule' using errcode='23514'; end if;
  elsif n<>1 or not exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and renewal_id is null and seq=1 and amount_minor=s.price_minor and issued_day_offset=0 and source_kind='single_payment') then
    raise exception 'invalid_single_payment' using errcode='23514';
  end if;
end $function$;
ALTER FUNCTION app_private.f12_validate_subscription(uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION app_private.f12_validate_subscription(uuid,uuid) FROM public, anon, authenticated, service_role;
