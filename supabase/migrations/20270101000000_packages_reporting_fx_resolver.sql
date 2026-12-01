create or replace function public.list_pending_package_reporting_fx_snapshots(
  p_limit integer
) returns table (
  workspace_id uuid,
  payment_event_id uuid,
  source_currency text,
  transaction_at timestamptz,
  provider_key text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    return;
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 100 then
    return;
  end if;

  return query
    select s.workspace_id,
      s.payment_event_id,
      s.source_currency,
      s.transaction_at,
      s.provider_key
    from app_private.package_reporting_fx_snapshots s
    where s.status = 'pending'
    order by s.transaction_at asc, s.workspace_id asc, s.payment_event_id asc
    limit p_limit;
end;
$$;

alter function public.list_pending_package_reporting_fx_snapshots(integer)
  owner to postgres;
revoke all on function public.list_pending_package_reporting_fx_snapshots(integer)
  from public, anon, authenticated;
grant execute on function public.list_pending_package_reporting_fx_snapshots(integer)
  to service_role;
