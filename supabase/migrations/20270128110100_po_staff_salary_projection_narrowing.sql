create or replace function public.po_audit_staff_salary(p_user_id uuid,p_idempotency_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare revision_id uuid; amount_minor bigint; currency text; market text; effective_month date;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select r.id,r.amount_minor,r.currency,r.market,r.effective_month
    into revision_id,amount_minor,currency,market,effective_month
  from public.p7_salary_revisions r
  where r.employee_id=p_user_id and r.idempotency_key=p_idempotency_key;
  if not found then return false; end if;
  if not exists(select 1 from public.audit_events where action='staff.salary_set'
    and target_id=p_user_id and details->>'idempotency_key'=p_idempotency_key::text) then
    insert into public.audit_events(actor_user_id,action,target_table,target_id,details)
      values(auth.uid(),'staff.salary_set','staff_profiles',p_user_id,
        jsonb_build_object('revision_id',revision_id,'amount_minor',amount_minor::text,
          'currency',currency,'market',market,'effective_month',effective_month,
          'idempotency_key',p_idempotency_key));
  end if;
  return true;
end $$;
alter function public.po_audit_staff_salary(uuid,uuid) owner to postgres;
revoke all on function public.po_audit_staff_salary(uuid,uuid) from public,anon,service_role;
grant execute on function public.po_audit_staff_salary(uuid,uuid) to authenticated;

create or replace function public.po_person_account(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select jsonb_build_object('email',u.email,'email_confirmed_at',u.email_confirmed_at,
    'last_sign_in_at',u.last_sign_in_at,'salary',case when r.amount_minor is null then null else jsonb_build_object(
      'amount_minor',r.amount_minor::text,'currency',r.currency,'market',r.market,'effective_month',r.effective_month) end)
    into result
  from public.staff_profiles s join auth.users u on u.id=s.user_id
  left join lateral (select x.amount_minor,x.currency,x.market,x.effective_month from public.p7_salary_revisions x
    where x.employee_id=s.user_id and x.effective_month <= (now() at time zone 'Africa/Cairo')::date
    order by x.effective_month desc,x.revision desc limit 1) r on true
  where s.user_id=p_user_id and s.role in ('workspace_owner','trainer','sales');
  return result;
end $$;
alter function public.po_person_account(uuid) owner to postgres;
revoke all on function public.po_person_account(uuid) from public,anon,service_role;
grant execute on function public.po_person_account(uuid) to authenticated;
