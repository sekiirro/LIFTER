-- TP-PO-1 (Decision B + #2), Trainer Portal gaps TP-BG-04 / TP-BG-03.
-- 1. Trainers lose registration-link creation at the SQL wall.
-- 2. New narrow capability confirm_renewal_payment (platform owner, workspace owner,
--    trainer). It grants nothing but record_renewal: no payment queue, ledger,
--    commission, refund, approval or installment configuration.
create or replace function app_private.role_has_capability(
  r public.staff_role,
  cap text
) returns boolean
language sql immutable security definer set search_path = '' as $$
  select coalesce(case
    when cap in (
      'set_package_pricing',
      'record_refund',
      'delete_client',
      'export_client_dataset',
      'manage_workspaces',
      'manage_staff_access'
    ) then r = 'platform_owner'::public.staff_role
    when cap = 'generate_registration_link'
      then r in ('platform_owner', 'workspace_owner', 'sales')
    when cap = 'configure_installment_schedule'
      then r in ('platform_owner', 'workspace_owner', 'sales')
    when cap = 'record_payment'
      then r in ('platform_owner', 'workspace_owner', 'sales')
    when cap = 'confirm_renewal_payment'
      then r in ('platform_owner', 'workspace_owner', 'trainer')
    when cap = 'manage_freeze'
      then r in ('platform_owner', 'workspace_owner', 'sales', 'trainer')
    when cap = 'generate_recovery_link'
      then r in ('platform_owner', 'workspace_owner', 'trainer')
    when cap in ('approve_registration', 'manage_branding')
      then r in ('platform_owner', 'workspace_owner')
    when cap in ('author_forms', 'assign_intake_form', 'read_form_answers')
      then r in ('platform_owner', 'workspace_owner', 'trainer')
    when cap = 'coaching_work'
      then r in ('platform_owner', 'workspace_owner', 'trainer')
    else false
  end, false);
$$;
alter function app_private.role_has_capability(public.staff_role,text) owner to postgres;
revoke all on function app_private.role_has_capability(public.staff_role,text) from public,anon,authenticated,service_role;
grant execute on function app_private.role_has_capability(public.staff_role,text) to authenticated;

-- The package catalog was readable through generate_registration_link. Trainers keep
-- that read (directory package filter, tier names): the audience is unchanged.
alter policy package_versions_select_scoped on public.package_versions using (
  app_private.has_workspace_access(workspace_id, 'generate_registration_link')
  or app_private.has_workspace_access(workspace_id, 'coaching_work'));
alter policy package_offers_select_scoped on public.package_offers using (
  app_private.has_workspace_access(workspace_id, 'generate_registration_link')
  or app_private.has_workspace_access(workspace_id, 'coaching_work'));
alter policy packages_select_scoped on public.packages using (
  app_private.is_platform_owner() or exists (
    select 1 from public.package_offers o
    where o.package_id = packages.id and (
      app_private.has_workspace_access(o.workspace_id, 'generate_registration_link')
      or app_private.has_workspace_access(o.workspace_id, 'coaching_work'))));

create or replace function public.get_package_tier_names(workspace_id uuid)
returns table(tier_rank smallint, locale text, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or workspace_id is null
    or not (app_private.has_workspace_access(workspace_id, 'generate_registration_link')
      or app_private.has_workspace_access(workspace_id, 'coaching_work'))
    or not exists (select 1 from public.workspaces w where w.id = get_package_tier_names.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return query
    select r.tier_rank, r.locale, coalesce(o.name, g.name) as name
    from (values (1::smallint,'ar'::text),(2::smallint,'ar'::text),(3::smallint,'ar'::text),
                 (1::smallint,'en'::text),(2::smallint,'en'::text),(3::smallint,'en'::text)) as r(tier_rank, locale)
    left join public.package_tier_name_overrides o
      on o.workspace_id = get_package_tier_names.workspace_id
      and o.tier_rank = r.tier_rank and o.locale = r.locale
    left join public.package_tier_names g
      on g.tier_rank = r.tier_rank and g.locale = r.locale
    order by r.tier_rank, r.locale;
end;
$$;
