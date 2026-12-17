-- W6: identify the field behind manual-client uniqueness failures.
create or replace function public.manual_client_create(request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); role public.staff_role; ws uuid; version_id uuid; client_id uuid:=gen_random_uuid(); user_id uuid:=gen_random_uuid();
  fields jsonb; schedule jsonb; canonical record; version public.package_versions%rowtype; offer public.package_offers%rowtype;
  email_key text; phone_key text; normalized_username text; username_compact text; birth_date date; password_hash text;
  item jsonb; index_value integer:=0; prior_offset integer:=-1; total numeric:=0; cost integer; sampled timestamptz:=clock_timestamp();
  violated_constraint text; duplicate_field text;
begin
  if actor is null or not app_private.signup_auth_schema_compatible() then return '{"status":"unavailable"}'::jsonb; end if;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if jsonb_typeof(request) is distinct from 'object' or (select count(*) from jsonb_object_keys(request))<>4
    or not request ?& array['workspace_id','package_version_id','fields','installments']
    or jsonb_typeof(request->'workspace_id') is distinct from 'string'
    or jsonb_typeof(request->'package_version_id') is distinct from 'string' then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  ws:=(request->>'workspace_id')::uuid; version_id:=(request->>'package_version_id')::uuid;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  fields:=request->'fields'; schedule:=nullif(request->'installments','null'::jsonb);
  if jsonb_typeof(fields) is distinct from 'object' or (select count(*) from jsonb_object_keys(fields))<>7
    or not fields ?& array['name','date_of_birth','username','telegram_username','email','phone','password']
    or exists(select 1 from jsonb_object_keys(fields) k where jsonb_typeof(fields->k) is distinct from 'string')
    or not app_private.signup_password_acceptable(fields->>'password')
    or cardinality(array_remove(regexp_split_to_array(fields->>'name','\s+'),''))<3
    or fields->>'date_of_birth' !~ '^\d{4}-\d{2}-\d{2}$'
    or length(btrim(fields->>'username'))=0
    or (fields->>'telegram_username'<>'' and fields->>'telegram_username' !~ '^@?[A-Za-z][A-Za-z0-9_]{4,31}$') then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  begin birth_date:=(fields->>'date_of_birth')::date; exception when others then return '{"status":"invalid_input"}'::jsonb; end;
  if birth_date >= (clock_timestamp() at time zone 'Africa/Cairo')::date then return '{"status":"invalid_input"}'::jsonb; end if;
  select * into canonical from app_private.signup_identity_normalization(fields->>'email',fields->>'phone');
  email_key:=canonical.email_key; phone_key:=canonical.phone_key;
  if email_key is null or phone_key is null then return '{"status":"invalid_input"}'::jsonb; end if;
  normalized_username:=lower(normalize(fields->>'username',NFKC));
  username_compact:=regexp_replace(normalized_username,'[\s_.-]+','','g');
  if normalized_username !~ '^[a-z0-9_.]{3,20}$' or username_compact=''
    or exists(select 1 from jsonb_array_elements_text(app_private.signup_reserved_usernames()) r(value)
      where regexp_replace(lower(normalize(r.value,NFKC)),'[\s_.-]+','','g')=username_compact)
    or exists(select 1 from public.workspaces w where w.id=ws and (normalized_username in (lower(normalize(w.slug,NFKC)),lower(normalize(w.name,NFKC)))
      or username_compact in (regexp_replace(lower(normalize(w.slug,NFKC)),'[\s_.-]+','','g'),regexp_replace(lower(normalize(w.name,NFKC)),'[\s_.-]+','','g')))) then
    return '{"status":"invalid_input"}'::jsonb;
  end if;
  perform 1 from public.workspaces w where w.id=ws for share;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  select * into version from public.package_versions p where p.workspace_id=ws and p.id=version_id;
  if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  select * into offer from public.package_offers o where o.workspace_id=ws and o.id=version.offer_id for update;
  role:=app_private.current_staff_role();
  if role not in ('platform_owner','workspace_owner') then return '{"status":"not_permitted"}'::jsonb; end if;
  if not app_private.f12_actor_allowed(ws,'approve_registration',false)
    or not app_private.has_workspace_access(ws,'approve_registration') then return '{"status":"not_permitted"}'::jsonb; end if;
  if role='workspace_owner' then
    perform 1 from public.workspace_memberships m where m.workspace_id=ws and m.user_id=actor and m.revoked_at is null for share;
    if not found then return '{"status":"not_permitted"}'::jsonb; end if;
  end if;
  if offer.id is null or not offer.available or offer.current_version_id is distinct from version_id then return '{"status":"invalid_input"}'::jsonb; end if;
  if schedule is not null then
    if jsonb_typeof(schedule) is distinct from 'array' or jsonb_array_length(schedule)=0 then return '{"status":"invalid_input"}'::jsonb; end if;
    for item in select value from jsonb_array_elements(schedule) loop
      index_value:=index_value+1;
      if jsonb_typeof(item) is distinct from 'object' or (select count(*) from jsonb_object_keys(item))<>3
        or not item ?& array['seq','amount_minor','due_offset_days']
        or jsonb_typeof(item->'seq') is distinct from 'number' or (item->>'seq')::numeric<>index_value
        or jsonb_typeof(item->'amount_minor') is distinct from 'string' or item->>'amount_minor' !~ '^[0-9]+$'
        or length(ltrim(item->>'amount_minor','0'))>19 or (item->>'amount_minor')::numeric not between 1 and 9223372036854775807
        or jsonb_typeof(item->'due_offset_days') is distinct from 'number' or item->>'due_offset_days' !~ '^[0-9]+$'
        or (item->>'due_offset_days')::numeric not between 0 and 2147483647 then return '{"status":"invalid_input"}'::jsonb; end if;
      if (item->>'due_offset_days')::integer<=prior_offset then return '{"status":"invalid_input"}'::jsonb; end if;
      prior_offset:=(item->>'due_offset_days')::integer; total:=total+(item->>'amount_minor')::numeric;
    end loop;
    if total<>version.price_minor then return '{"status":"invalid_input"}'::jsonb; end if;
  end if;
  perform app_private.signup_lock_identity_keys(user_id,array['email:'||email_key,'phone:'||phone_key]);
  cost:=app_private.signup_bcrypt_cost();
  if cost is distinct from 10 then return '{"status":"unavailable"}'::jsonb; end if;
  password_hash:=extensions.crypt(fields->>'password',extensions.gen_salt('bf',cost));
  insert into app_private.manual_client_terms(workspace_id,client_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by)
    values(ws,client_id,version_id,version.price_minor,version.currency,version.commission_rate_bp,version.duration_days,version.duration_months,actor);
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,invited_at,
    confirmation_token,confirmation_sent_at,recovery_token,recovery_sent_at,email_change_token_new,email_change,email_change_sent_at,
    last_sign_in_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,phone,phone_confirmed_at,phone_change,phone_change_token,
    phone_change_sent_at,email_change_token_current,email_change_confirm_status,banned_until,reauthentication_token,
    reauthentication_sent_at,is_sso_user,deleted_at,is_anonymous)
  values('00000000-0000-0000-0000-000000000000',user_id,'authenticated','authenticated',email_key,password_hash,sampled,null,
    '',null,'',null,'','',null,null,'{"provider":"email","providers":["email"]}'::jsonb,'{"email_verified":true}'::jsonb,
    sampled,sampled,null,null,'','',null,'',0,null,'',null,false,null,false);
  insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    values(gen_random_uuid(),user_id::text,user_id,jsonb_build_object('sub',user_id::text,'email',email_key,'email_verified',false,'phone_verified',false),'email',sampled,sampled,sampled);
  insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,email_normalized,phone_e164,name,date_of_birth,username_normalized,telegram_username)
    values(client_id,ws,user_id,null,version_id,email_key,phone_key,fields->>'name',birth_date,normalized_username,nullif(fields->>'telegram_username',''));
  if schedule is not null then
    insert into app_private.manual_client_installments(workspace_id,client_id,seq,amount_minor,due_offset_days)
      select ws,client_id,(value->>'seq')::integer,(value->>'amount_minor')::bigint,(value->>'due_offset_days')::integer from jsonb_array_elements(schedule);
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'client.manual_created','clients',client_id,ws,jsonb_build_object('source','manual','timestamp',sampled,'workspace_id',ws));
  set constraints all immediate;
  return jsonb_build_object('status','ok','client_id',client_id);
exception when unique_violation then
  get stacked diagnostics violated_constraint = constraint_name;
  duplicate_field:=case violated_constraint
    when 'users_email_partial_key' then 'email'
    when 'clients_email_normalized_key' then 'email'
    when 'account_identifier_claims_email_key_key' then 'email'
    when 'users_phone_key' then 'phone'
    when 'clients_phone_e164_key' then 'phone'
    when 'account_identifier_claims_phone_key_key' then 'phone'
    when 'clients_workspace_id_username_normalized_key' then 'username'
    else null
  end;
  if duplicate_field is null then return '{"status":"duplicate"}'::jsonb; end if;
  return jsonb_build_object('status','duplicate','field',duplicate_field);
when others then
  return '{"status":"unavailable"}'::jsonb;
end $$;
alter function public.manual_client_create(jsonb) owner to postgres;
revoke all on function public.manual_client_create(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manual_client_create(jsonb) to authenticated;

