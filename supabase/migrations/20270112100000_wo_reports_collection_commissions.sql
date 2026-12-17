-- Financial Reports (owner portal): per-collection commission for the detail panel.
-- Additive: a new read function; package_monthly_collections keeps its contract.
-- Same wall and FX rule as package_commission_report (PO + WO with workspace access).
create function public.package_collection_commissions(workspace_id uuid,month_start date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; local_start timestamptz; local_end timestamptz;
begin
  if auth.uid() is null or app_private.current_staff_role() is null then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if app_private.current_staff_role() not in ('platform_owner','workspace_owner')
    or not app_private.has_workspace_access(workspace_id,null) or month_start is null
    or extract(day from month_start)<>1 then return jsonb_build_object('status','not_permitted'); end if;
  local_start:=month_start::timestamp at time zone 'Africa/Cairo';
  local_end:=(month_start+interval '1 month')::timestamp at time zone 'Africa/Cairo';
  select jsonb_build_object('status','ok','commissions',coalesce(jsonb_agg(jsonb_build_object(
    'event_id',e.id,
    'commission_minor',e.commission_minor::text,
    'converted_egp_exact',(case when e.currency='EGP' then e.commission_minor::numeric
      when fx.status='ready' then e.commission_minor::numeric*fx.rate else null end)::text
  ) order by e.recorded_at,e.id),'[]'::jsonb)) into result
  from public.payment_events e
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id and fx.status='ready'
  where e.workspace_id=package_collection_commissions.workspace_id
    and e.recorded_at>=local_start and e.recorded_at<local_end
    and e.kind='collection';
  return result;
end $$;
alter function public.package_collection_commissions(uuid,date) owner to postgres;
revoke all on function public.package_collection_commissions(uuid,date) from public,anon,service_role;
grant execute on function public.package_collection_commissions(uuid,date) to authenticated;
