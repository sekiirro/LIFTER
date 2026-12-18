-- S91 BE-01 F11 FR-033: read-only authoritative validation for CSV preview.
create or replace function public.preview_manual_client_import(p_workspace_id uuid,p_rows jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role public.staff_role;
  row_value jsonb;
  row_number integer;
  email_key text;
  phone_key text;
  username_key text;
  telegram_key text;
  version_id uuid;
  package_price bigint;
  schedule_value jsonb;
  installment jsonb;
  installment_count integer;
  previous_offset integer;
  schedule_total numeric;
  row_errors text[];
  result_rows jsonb := '[]'::jsonb;
begin
  actor_role := app_private.current_staff_role();
  if actor is null or actor_role not in ('platform_owner','workspace_owner')
    or p_workspace_id is null
    or not app_private.f12_actor_allowed(p_workspace_id,'approve_registration',false)
    or not app_private.has_workspace_access(p_workspace_id,'approve_registration') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array'
    or jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>500 then
    return jsonb_build_object('status','invalid_input');
  end if;
  for row_value in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(row_value) is distinct from 'object'
      or (select count(*) from jsonb_object_keys(row_value))<>7
      or not row_value ?& array['row_number','package_version_id','email','phone','username','telegram_username','installments']
      or exists(select 1 from jsonb_object_keys(row_value) key
        where key not in ('row_number','installments') and jsonb_typeof(row_value->key) is distinct from 'string')
      or jsonb_typeof(row_value->'installments') not in ('null','array')
      or jsonb_typeof(row_value->'row_number') is distinct from 'number'
      or row_value->>'row_number' !~ '^[2-9][0-9]{0,3}$' then
      return jsonb_build_object('status','invalid_input');
    end if;
    row_number := (row_value->>'row_number')::integer;
    row_errors := '{}';
    if row_value->>'package_version_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      row_errors := array_append(row_errors,'packageVersionId:invalid');
      version_id := null;
      package_price := null;
    else
      version_id := (row_value->>'package_version_id')::uuid;
      package_price := null;
      select version.price_minor into package_price
        from public.package_versions version
        join public.package_offers offer on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
        where version.workspace_id=p_workspace_id and version.id=version_id
          and offer.available and offer.current_version_id=version.id;
      if not found then
        row_errors := array_append(row_errors,'packageVersionId:unavailable');
      end if;
    end if;

    if nullif(row_value->>'email','') is not null
      and row_value->>'email' !~ '[[:space:]]'
      and octet_length(row_value->>'email')<=255
      and position('@' in row_value->>'email')>0
      and row_value->>'phone' ~ '^\+[1-9][0-9]{1,14}$' then
      select identity.email_key,identity.phone_key into email_key,phone_key
        from app_private.signup_identity_normalization(row_value->>'email',row_value->>'phone') identity;
    else
      email_key:=null;
      phone_key:=null;
    end if;
    username_key := lower(normalize(row_value->>'username',NFKC));
    telegram_key := lower(normalize(nullif(row_value->>'telegram_username',''),NFKC));
    if email_key is null then row_errors := array_append(row_errors,'email:invalid'); end if;
    if phone_key is null then row_errors := array_append(row_errors,'phone:invalid'); end if;

    schedule_value := row_value->'installments';
    if schedule_value is not null and jsonb_typeof(schedule_value)<>'null' then
      installment_count := 0;
      previous_offset := -1;
      schedule_total := 0;
      if jsonb_typeof(schedule_value) is distinct from 'array' or jsonb_array_length(schedule_value)=0 then
        row_errors := array_append(row_errors,'installments:invalid');
      else
        for installment in select value from jsonb_array_elements(schedule_value) loop
          installment_count := installment_count+1;
          if jsonb_typeof(installment) is distinct from 'object'
            or (select count(*) from jsonb_object_keys(installment))<>3
            or not installment ?& array['seq','amountMinor','dueOffsetDays']
            or jsonb_typeof(installment->'seq') is distinct from 'number'
            or (case when (installment->>'seq') ~ '^[0-9]+$' and length(installment->>'seq')<=3
                then (installment->>'seq')::numeric<>installment_count else true end
            )
            or jsonb_typeof(installment->'amountMinor') is distinct from 'string'
            or installment->>'amountMinor' !~ '^[0-9]+$'
            or length(installment->>'amountMinor')>19
            or jsonb_typeof(installment->'dueOffsetDays') is distinct from 'number'
            or (case when installment->>'dueOffsetDays' ~ '^[0-9]+$' and length(installment->>'dueOffsetDays')<=10
                then false else true end) then
            row_errors := array_append(row_errors,'installments:invalid');
            exit;
          end if;
          if (case when installment->>'dueOffsetDays' ~ '^[0-9]+$' and length(installment->>'dueOffsetDays')<=10
              and installment->>'amountMinor' ~ '^[0-9]+$' and length(installment->>'amountMinor')<=19 then
              (installment->>'dueOffsetDays')::numeric>2147483647
              or (installment->>'dueOffsetDays')::numeric<=previous_offset
              or (installment->>'amountMinor')::numeric not between 1 and 9223372036854775807
            else true end) then
            row_errors := array_append(row_errors,'installments:invalid');
            exit;
          end if;
          previous_offset := (installment->>'dueOffsetDays')::integer;
          schedule_total := schedule_total+(installment->>'amountMinor')::numeric;
        end loop;
        if not ('installments:invalid'=any(row_errors)) and schedule_total is distinct from package_price then
          row_errors := array_append(row_errors,'installments:invalid');
        end if;
      end if;
    end if;

    if email_key is not null and exists(select 1 from public.clients c where c.email_normalized=email_key) then
      row_errors := array_append(row_errors,'email:duplicate');
    end if;
    if phone_key is not null and exists(select 1 from public.clients c where c.phone_e164=phone_key) then
      row_errors := array_append(row_errors,'phone:duplicate');
    end if;
    if username_key is not null and exists(select 1 from public.clients c
      where c.workspace_id=p_workspace_id and c.username_normalized=username_key) then
      row_errors := array_append(row_errors,'username:duplicate');
    end if;
    if telegram_key is not null and exists(select 1 from public.clients c
      where c.workspace_id=p_workspace_id and lower(normalize(c.telegram_username,NFKC))=telegram_key) then
      row_errors := array_append(row_errors,'telegramUsername:duplicate');
    end if;
    if exists(select 1 from jsonb_array_elements(p_rows) other(value)
      where (other.value->>'row_number') is distinct from row_value->>'row_number'
        and lower(normalize(other.value->>'email',NFKC))=lower(normalize(row_value->>'email',NFKC))) then
      row_errors := array_append(row_errors,'email:duplicate_in_file');
    end if;
    if exists(select 1 from jsonb_array_elements(p_rows) other(value)
      where (other.value->>'row_number') is distinct from row_value->>'row_number'
        and other.value->>'phone'=row_value->>'phone') then
      row_errors := array_append(row_errors,'phone:duplicate_in_file');
    end if;
    if exists(select 1 from jsonb_array_elements(p_rows) other(value)
      where (other.value->>'row_number') is distinct from row_value->>'row_number'
        and lower(normalize(other.value->>'username',NFKC))=username_key) then
      row_errors := array_append(row_errors,'username:duplicate_in_file');
    end if;
    if telegram_key is not null and exists(select 1 from jsonb_array_elements(p_rows) other(value)
      where (other.value->>'row_number') is distinct from row_value->>'row_number'
        and lower(normalize(nullif(other.value->>'telegram_username',''),NFKC))=telegram_key) then
      row_errors := array_append(row_errors,'telegramUsername:duplicate_in_file');
    end if;
    result_rows := result_rows || jsonb_build_array(jsonb_build_object(
      'row_number',row_number,'errors',to_jsonb(row_errors)));
  end loop;
  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id,'approve_registration') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','rows',result_rows);
end;
$$;
alter function public.preview_manual_client_import(uuid,jsonb) owner to postgres;
revoke all on function public.preview_manual_client_import(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.preview_manual_client_import(uuid,jsonb) to authenticated;
comment on function public.preview_manual_client_import(uuid,jsonb) is
  'S91 F11 read-only manual-client CSV validation. Checks catalog package, uniqueness, and scope without creating Auth/client rows.';
