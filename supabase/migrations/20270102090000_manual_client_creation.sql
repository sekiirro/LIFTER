-- S88 C10: immutable manual-client terms and a workspace-scoped PO/WO writer.
-- F11 link signup remains link-backed; manual clients have no public link/token.
alter table public.clients alter column registration_link_id drop not null;
alter table public.subscriptions alter column registration_link_id drop not null;
alter table public.subscriptions drop constraint subscriptions_kind_shape_check;
alter table public.subscriptions add constraint subscriptions_kind_shape_check check ((kind='initial' and predecessor_subscription_id is null) or (kind='renewal' and registration_link_id is null and predecessor_subscription_id is not null));

create table app_private.manual_client_terms (
  workspace_id uuid not null,
  client_id uuid not null,
  package_version_id uuid not null,
  price_minor bigint not null check (price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  commission_rate_bp integer not null check (commission_rate_bp between 0 and 10000),
  duration_days integer not null check (duration_days > 0),
  duration_months integer check (duration_months > 0),
  created_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (workspace_id, client_id),
  foreign key (workspace_id, client_id) references public.clients(workspace_id, id) on delete restrict deferrable initially deferred,
  foreign key (workspace_id, package_version_id) references public.package_versions(workspace_id, id) on delete restrict,
  check (isfinite(created_at))
);
alter table app_private.manual_client_terms owner to postgres;
alter table app_private.manual_client_terms enable row level security;
alter table app_private.manual_client_terms force row level security;
revoke all on app_private.manual_client_terms from public, anon, authenticated, service_role;
create trigger manual_client_terms_immutable before update or delete on app_private.manual_client_terms
  for each row execute function app_private.audit_events_immutable();
create trigger manual_client_terms_no_truncate before truncate on app_private.manual_client_terms
  for each statement execute function app_private.forbid_delete();

create table app_private.manual_client_installments (
  workspace_id uuid not null,
  client_id uuid not null,
  seq integer not null check (seq > 0),
  amount_minor bigint not null check (amount_minor > 0),
  due_offset_days integer not null check (due_offset_days >= 0),
  primary key (workspace_id, client_id, seq),
  foreign key (workspace_id, client_id) references app_private.manual_client_terms(workspace_id, client_id) on delete restrict,
  unique (workspace_id, client_id, due_offset_days)
);
alter table app_private.manual_client_installments owner to postgres;
alter table app_private.manual_client_installments enable row level security;
alter table app_private.manual_client_installments force row level security;
revoke all on app_private.manual_client_installments from public, anon, authenticated, service_role;
create trigger manual_client_installments_immutable before update or delete on app_private.manual_client_installments
  for each row execute function app_private.audit_events_immutable();
create trigger manual_client_installments_no_truncate before truncate on app_private.manual_client_installments
  for each statement execute function app_private.forbid_delete();

create or replace function app_private.guard_client_signup_insert() returns trigger
language plpgsql security definer set search_path='' as $$
declare l public.registration_links%rowtype; u auth.users%rowtype; n record; previous app_private.account_identifier_claims%rowtype;
begin
  if new.registration_link_id is null then
    if not exists(select 1 from app_private.manual_client_terms m where m.workspace_id=new.workspace_id and m.client_id=new.id and m.package_version_id=new.package_version_id and m.created_by=auth.uid())
      or not app_private.f12_actor_allowed(new.workspace_id,'approve_registration',false)
      or app_private.current_staff_role() not in ('platform_owner','workspace_owner') then
      raise exception 'invalid_client_binding' using errcode='23514';
    end if;
  else
    select * into l from public.registration_links where id=new.registration_link_id for update;
    if not found or l.workspace_id<>new.workspace_id or l.package_version_id<>new.package_version_id
      or l.consumed_at is not null or clock_timestamp()>=l.expires_at then
      raise exception 'invalid_client_binding' using errcode='23514';
    end if;
  end if;
  select * into u from auth.users where id=new.auth_user_id for update;
  if not found then raise exception 'invalid_client_binding' using errcode='23514'; end if;
  select * into n from app_private.signup_identity_normalization(u.email,new.phone_e164);
  select * into previous from app_private.account_identifier_claims where auth_user_id=new.auth_user_id;
  perform app_private.signup_lock_identity_keys(new.auth_user_id,array['email:'||n.email_key,'phone:'||n.phone_key,'email:'||previous.email_key,'phone:'||previous.phone_key]);
  if exists(select 1 from public.staff_profiles where user_id=new.auth_user_id)
    or n.email_key is null or n.phone_key is null or new.name is null or length(btrim(new.name))=0
    or new.created_at is distinct from now() or new.approval_state is distinct from 'pending-approval'
    or (nullif(u.phone,'') is not null and not exists(select 1 from app_private.signup_identity_normalization(u.email,u.phone,true) auth_keys where auth_keys.phone_key=n.phone_key))
    or (previous.phone_key is not null and previous.phone_key is distinct from n.phone_key) then
    raise exception 'invalid_client_binding' using errcode='23514';
  end if;
  new.email_normalized:=n.email_key;
  new.phone_e164:=n.phone_key;
  insert into app_private.account_identifier_claims(auth_user_id,email_key,phone_key) values(new.auth_user_id,n.email_key,n.phone_key)
    on conflict(auth_user_id) do update set email_key=excluded.email_key,phone_key=excluded.phone_key;
  return new;
end $$;
alter function app_private.guard_client_signup_insert() owner to postgres;
revoke all on function app_private.guard_client_signup_insert() from public, anon, authenticated, service_role;

create or replace function app_private.check_client_signup_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not exists(
    select 1 from public.clients c
      join auth.users u on u.id=c.auth_user_id
      join app_private.account_identifier_claims claims on claims.auth_user_id=c.auth_user_id
    where c.id=new.id and claims.email_key=c.email_normalized and claims.phone_key=c.phone_e164
      and not exists(select 1 from public.staff_profiles s where s.user_id=c.auth_user_id)
      and ((c.registration_link_id is not null and exists(select 1 from public.registration_links l where l.workspace_id=c.workspace_id and l.id=c.registration_link_id and l.package_version_id=c.package_version_id and l.consumed_at is not null))
        or (c.registration_link_id is null and exists(select 1 from app_private.manual_client_terms m where m.workspace_id=c.workspace_id and m.client_id=c.id and m.package_version_id=c.package_version_id)))
  ) then raise exception 'invalid_client_correspondence' using errcode='23514'; end if;
  return new;
end $$;
alter function app_private.check_client_signup_integrity() owner to postgres;
revoke all on function app_private.check_client_signup_integrity() from public, anon, authenticated, service_role;

create function public.manual_client_create(request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); role public.staff_role; ws uuid; version_id uuid; client_id uuid:=gen_random_uuid(); user_id uuid:=gen_random_uuid();
  fields jsonb; schedule jsonb; canonical record; version public.package_versions%rowtype; offer public.package_offers%rowtype;
  email_key text; phone_key text; normalized_username text; username_compact text; birth_date date; password_hash text;
  item jsonb; index_value integer:=0; prior_offset integer:=-1; total numeric:=0; cost integer; sampled timestamptz:=clock_timestamp();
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
  return '{"status":"duplicate"}'::jsonb;
when others then
  return '{"status":"unavailable"}'::jsonb;
end $$;
alter function public.manual_client_create(jsonb) owner to postgres;
revoke all on function public.manual_client_create(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manual_client_create(jsonb) to authenticated;

create or replace function app_private.f12_guard_subscription() returns trigger
language plpgsql security definer set search_path='' as $$
declare ok boolean;
begin
  perform 1 from public.clients c where c.workspace_id=new.workspace_id and c.id=new.client_id for update;
  if new.created_by is distinct from auth.uid() or new.created_at is distinct from now()
    or not app_private.f12_actor_allowed(new.workspace_id,'approve_registration',false) then
    raise exception 'invalid_subscription_snapshot' using errcode='23514';
  end if;
  if new.registration_link_id is not null then
    select exists(select 1 from public.clients c join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
      where c.workspace_id=new.workspace_id and c.id=new.client_id and c.registration_link_id=new.registration_link_id and c.package_version_id=new.package_version_id
        and (l.price_minor,l.currency,l.commission_rate_bp,l.duration_days,l.duration_months) is not distinct from (new.price_minor,new.currency,new.commission_rate_bp,new.duration_days,new.duration_months)) into ok;
  else
    select exists(select 1 from public.clients c join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
      where c.workspace_id=new.workspace_id and c.id=new.client_id and c.registration_link_id is null and c.package_version_id=new.package_version_id
        and m.created_by=auth.uid() and (m.price_minor,m.currency,m.commission_rate_bp,m.duration_days,m.duration_months) is not distinct from
          (new.price_minor,new.currency,new.commission_rate_bp,new.duration_days,new.duration_months)) into ok;
  end if;
  if not coalesce(ok,false) then raise exception 'invalid_subscription_snapshot' using errcode='23514'; end if;
  return new;
end $$;
alter function app_private.f12_guard_subscription() owner to postgres;
revoke all on function app_private.f12_guard_subscription() from public, anon, authenticated, service_role;

create or replace function app_private.f12_validate_subscription(ws uuid,sid uuid) returns void
language plpgsql security definer set search_path='' as $$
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
  select count(*) into n from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid;
  if n=0 or not exists(select 1 from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid
    having min(i.seq)=1 and max(i.seq)=n and sum(i.amount_minor::numeric)=s.price_minor and bool_and(i.currency=s.currency)) then
    raise exception 'invalid_installment_total' using errcode='23514'; end if;
  if scheduled and s.registration_link_id is not null then
    if exists((select seq,amount_minor,due_offset_days from public.registration_link_installments where workspace_id=ws and link_id=l.id
      except select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid)
      union all (select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid
      except select seq,amount_minor,due_offset_days from public.registration_link_installments where workspace_id=ws and link_id=l.id))
      or exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and source_kind<>'issued_schedule') then
      raise exception 'invalid_issued_schedule' using errcode='23514'; end if;
  elsif scheduled then
    if exists((select seq,amount_minor,due_offset_days from app_private.manual_client_installments where workspace_id=ws and client_id=s.client_id
      except select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid)
      union all (select seq,amount_minor,issued_day_offset from public.subscription_installments where workspace_id=ws and subscription_id=sid
      except select seq,amount_minor,due_offset_days from app_private.manual_client_installments where workspace_id=ws and client_id=s.client_id))
      or exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and source_kind<>'issued_schedule') then
      raise exception 'invalid_issued_schedule' using errcode='23514'; end if;
  elsif n<>1 or not exists(select 1 from public.subscription_installments where workspace_id=ws and subscription_id=sid and seq=1 and amount_minor=s.price_minor and issued_day_offset=0 and source_kind='single_payment') then
    raise exception 'invalid_single_payment' using errcode='23514';
  end if;
end $$;
alter function app_private.f12_validate_subscription(uuid,uuid) owner to postgres;
revoke all on function app_private.f12_validate_subscription(uuid,uuid) from public, anon, authenticated, service_role;

create or replace function app_private.f12_u3_purchase(ws uuid,cid uuid,opid uuid,issued_link uuid,kind text,collected date,recorded timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l public.registration_links%rowtype; m app_private.manual_client_terms%rowtype; c public.clients%rowtype;
  sid uuid:=gen_random_uuid(); eid uuid:=gen_random_uuid(); aid uuid; first public.subscription_installments%rowtype;
begin
  select * into strict c from public.clients where workspace_id=ws and id=cid;
  if c.registration_link_id is not null then
    select r.* into strict l from public.registration_links r where r.workspace_id=ws and r.id=c.registration_link_id and r.package_version_id=c.package_version_id and r.id=issued_link;
  else
    select x.* into strict m from app_private.manual_client_terms x where x.workspace_id=ws and x.client_id=cid and x.package_version_id=c.package_version_id;
  end if;
  insert into app_private.registration_decisions(workspace_id,client_id,operation_id,actor_user_id,kind,from_state,to_state)
    values(ws,cid,opid,auth.uid(),kind,case when kind='reconsider' then 'rejected' else 'pending-approval' end,'approved');
  insert into public.subscriptions(id,workspace_id,client_id,registration_link_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by)
    values(sid,ws,cid,c.registration_link_id,c.package_version_id,
      case when c.registration_link_id is null then m.price_minor else l.price_minor end,
      case when c.registration_link_id is null then m.currency else l.currency end,
      case when c.registration_link_id is null then m.commission_rate_bp else l.commission_rate_bp end,
      case when c.registration_link_id is null then m.duration_days else l.duration_days end,
      case when c.registration_link_id is null then m.duration_months else l.duration_months end,auth.uid());
  if c.registration_link_id is not null and exists(select 1 from public.registration_link_installments i where i.workspace_id=ws and i.link_id=l.id) then
    insert into public.subscription_installments(workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
      select ws,sid,i.seq,i.amount_minor,l.currency,i.due_offset_days,'issued_schedule' from public.registration_link_installments i where i.workspace_id=ws and i.link_id=l.id order by i.seq;
  elsif c.registration_link_id is null and exists(select 1 from app_private.manual_client_installments i where i.workspace_id=ws and i.client_id=cid) then
    insert into public.subscription_installments(workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
      select ws,sid,i.seq,i.amount_minor,m.currency,i.due_offset_days,'issued_schedule' from app_private.manual_client_installments i where i.workspace_id=ws and i.client_id=cid order by i.seq;
  else
    insert into public.subscription_installments(workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
      values(ws,sid,1,case when c.registration_link_id is null then m.price_minor else l.price_minor end,
        case when c.registration_link_id is null then m.currency else l.currency end,0,'single_payment');
  end if;
  select * into strict first from public.subscription_installments i where i.workspace_id=ws and i.subscription_id=sid and i.seq=1;
  insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,installment_seq,revision,kind,amount_minor,currency,commission_minor,collected_on,effective_on,recorded_by,recorded_at,operation_id)
    values(eid,ws,sid,first.id,1,1,'collection',first.amount_minor,first.currency,
      app_private.f12_commission_minor(first.amount_minor,case when c.registration_link_id is null then m.commission_rate_bp else l.commission_rate_bp end),collected,collected,auth.uid(),recorded,opid);
  insert into app_private.registration_approval_events(workspace_id,client_id,subscription_id,approved_at) values(ws,cid,sid,recorded) returning id into aid;
  perform app_private.enqueue_client_trainer_distribution_job(ws,cid,aid);
  update public.clients set approval_state='approved' where workspace_id=ws and id=cid;
  return jsonb_build_object('id',opid,'operation',kind,'workspace_id',ws,'client_id',cid,'subscription_id',sid,'obligation_id',first.id,'event_id',eid,
    'installment_seq',1,'revision',1,'outcome','approved','amount_minor',first.amount_minor::text,'currency',first.currency,'collected_on',collected,'recorded_at',recorded);
end $$;
alter function app_private.f12_u3_purchase(uuid,uuid,uuid,uuid,text,date,timestamptz) owner to postgres;
revoke all on function app_private.f12_u3_purchase(uuid,uuid,uuid,uuid,text,date,timestamptz) from public,anon,authenticated,service_role;

create or replace function app_private.f12_u3_operation(kind text,request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare ws uuid; cid uuid; key uuid; canonical jsonb; binding bytea; previous app_private.registration_operations%rowtype;
  c public.clients%rowtype; l public.registration_links%rowtype; m app_private.manual_client_terms%rowtype;
  first_amount bigint; sampled timestamptz; opid uuid; receipt jsonb; result jsonb; expected text;
begin
  if auth.uid() is null then return jsonb_build_object('status','not_permitted'); end if;
  if jsonb_typeof(request) is distinct from 'object' then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
  if jsonb_typeof(request->'workspace_id') is distinct from 'string' or jsonb_typeof(request->'client_id') is distinct from 'string'
    or (request->>'workspace_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (request->>'client_id')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('status','invalid_input','fields','[]'::jsonb);
  end if;
  ws:=(request->>'workspace_id')::uuid; cid:=(request->>'client_id')::uuid;
  if not app_private.f12_u3_can_decide(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  canonical:=app_private.f12_u3_canonical(kind,request);
  if canonical is null then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
  key:=(canonical->>'request_key')::uuid;
  binding:=extensions.digest(convert_to(jsonb_build_array(1,kind,ws::text,cid::text,canonical->>'expected_state',
    null::text,null::text,null::text,canonical->'expected_installment_seq',case when kind='reject' then null::integer else 0 end,null::text,
    canonical->>'expected_amount_minor',canonical->>'currency',canonical->>'collected_on',canonical->'payment_confirmed',canonical->>'reason_code')::text,'UTF8'),'sha256');
  select * into c from public.clients where workspace_id=ws and id=cid for update;
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  perform s.id from public.subscriptions s where s.workspace_id=ws and s.client_id=cid order by s.id for update;
  perform i.id from public.subscription_installments i join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
    where s.workspace_id=ws and s.client_id=cid order by i.subscription_id,i.seq,i.id for update of i;
  perform e.id from public.payment_events e join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    where s.workspace_id=ws and s.client_id=cid order by e.subscription_id,e.obligation_id,e.revision for update of e;
  if not app_private.f12_u3_lock_authorization(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lifter.f12.operation:'||auth.uid()::text||':'||key::text,0));
  if not app_private.f12_u3_lock_authorization(ws,kind='reconsider') then return jsonb_build_object('status','not_permitted'); end if;
  select * into previous from app_private.registration_operations o where o.actor_user_id=auth.uid() and o.request_key=key;
  if found then
    if previous.canonical_version<>1 or previous.workspace_id<>ws or previous.client_id<>cid or previous.operation<>kind or previous.canonical_args_hash is distinct from binding then return jsonb_build_object('status','key_conflict'); end if;
    set constraints all immediate;
    return previous.result_receipt;
  end if;
  expected:=case when kind='reconsider' then 'rejected' else 'pending-approval' end;
  if canonical->>'expected_state'<>expected or (kind<>'reject' and (canonical->'payment_confirmed'<>'true'::jsonb or (canonical->>'expected_installment_seq')::integer<>1)) then
    return jsonb_build_object('status','invalid_input','fields','[]'::jsonb);
  end if;
  if c.approval_state<>expected then return jsonb_build_object('status','stale_state'); end if;
  sampled:=clock_timestamp(); opid:=gen_random_uuid();
  if kind<>'reject' then
    if (canonical->>'collected_on')::date>(sampled at time zone 'Africa/Cairo')::date then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    if c.registration_link_id is not null then
      select r.* into strict l from public.registration_links r where r.workspace_id=ws and r.id=c.registration_link_id and r.package_version_id=c.package_version_id;
      select i.amount_minor into first_amount from public.registration_link_installments i where i.workspace_id=ws and i.link_id=l.id and i.seq=1;
      first_amount:=coalesce(first_amount,l.price_minor);
      if (canonical->>'expected_amount_minor')::bigint<>first_amount or canonical->>'currency'<>l.currency then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    else
      select x.* into strict m from app_private.manual_client_terms x where x.workspace_id=ws and x.client_id=cid and x.package_version_id=c.package_version_id for update;
      select i.amount_minor into first_amount from app_private.manual_client_installments i where i.workspace_id=ws and i.client_id=cid and i.seq=1;
      first_amount:=coalesce(first_amount,m.price_minor);
      if (canonical->>'expected_amount_minor')::bigint<>first_amount or canonical->>'currency'<>m.currency then return jsonb_build_object('status','invalid_input','fields','[]'::jsonb); end if;
    end if;
  end if;
  set constraints all deferred;
  if kind='reject' then
    insert into app_private.registration_decisions(workspace_id,client_id,operation_id,actor_user_id,kind,from_state,to_state,rejection_reason_code)
      values(ws,cid,opid,auth.uid(),'reject','pending-approval','rejected','registration_rejected');
    update public.clients set approval_state='rejected' where workspace_id=ws and id=cid;
    receipt:=jsonb_build_object('id',opid,'operation',kind,'workspace_id',ws,'client_id',cid,'subscription_id',null,'obligation_id',null,'event_id',null,
      'installment_seq',null,'revision',null,'outcome','rejected','amount_minor',null,'currency',null,'collected_on',null,'recorded_at',sampled);
  else
    receipt:=app_private.f12_u3_purchase(ws,cid,opid,c.registration_link_id,kind,(canonical->>'collected_on')::date,sampled);
  end if;
  result:=jsonb_build_object('status','ok','receipt',receipt);
  insert into app_private.registration_operations(id,workspace_id,actor_user_id,request_key,operation,client_id,subscription_id,obligation_id,event_id,
    expected_installment_seq,expected_revision,canonical_args_hash,result_receipt,recorded_at)
    values(opid,ws,auth.uid(),key,kind,cid,(receipt->>'subscription_id')::uuid,(receipt->>'obligation_id')::uuid,(receipt->>'event_id')::uuid,
      case when kind='reject' then null else 1 end,case when kind='reject' then null else 0 end,binding,result,sampled);
  set constraints all immediate;
  return result;
exception when others then
  return jsonb_build_object('status','unavailable');
end $$;
alter function app_private.f12_u3_operation(text,jsonb) owner to postgres;
revoke all on function app_private.f12_u3_operation(text,jsonb) from public,anon,authenticated,service_role;

create or replace function public.registration_approval_queue(workspace_id uuid,cursor_id uuid default null,page_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; next_id uuid; more boolean;
begin
  if not app_private.f12_u5_authorized(workspace_id,'approve_registration') then return jsonb_build_object('status','not_permitted'); end if;
  if page_size is null or page_size<1 or page_size>100 then return jsonb_build_object('status','invalid_input'); end if;
  with candidates as (
    select c.id,c.name,c.created_at,c.approval_state,v.name_en as version_label,
      coalesce(l.price_minor,m.price_minor) as price_minor,coalesce(l.currency,m.currency) as currency
    from public.clients c left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    where c.workspace_id=registration_approval_queue.workspace_id and c.approval_state in ('pending-approval','approved','rejected')
      and (registration_approval_queue.cursor_id is null or (c.created_at,c.id)>(select x.created_at,x.id from public.clients x where x.id=registration_approval_queue.cursor_id and x.workspace_id=registration_approval_queue.workspace_id))
    order by c.created_at,c.id limit registration_approval_queue.page_size+1
  ), numbered as (select row_number() over(order by c.created_at,c.id) as rn,c.* from candidates c)
  select coalesce(jsonb_agg(jsonb_build_object('client_id',q.id,'name',q.name,'signup_time',q.created_at,'approval_state',q.approval_state,
      'offer_version_label',q.version_label,'price_minor',q.price_minor::text,'currency',q.currency) order by q.rn)
      filter(where q.rn<=registration_approval_queue.page_size),'[]'::jsonb),
    count(*)>registration_approval_queue.page_size,
    (array_agg(q.id order by q.rn) filter(where q.rn<=registration_approval_queue.page_size))[registration_approval_queue.page_size]
    into result,more,next_id from numbered q;
  return jsonb_build_object('status','ok','items',result,'next_cursor',case when more then next_id else null end);
end $$;
alter function public.registration_approval_queue(uuid,uuid,integer) owner to postgres;
revoke all on function public.registration_approval_queue(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_queue(uuid,uuid,integer) to authenticated;

create or replace function public.registration_approval_review(workspace_id uuid,client_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'approve_registration') then return jsonb_build_object('status','not_permitted'); end if;
  select jsonb_build_object('client_id',c.id,'name',c.name,'signup_time',c.created_at,'approval_state',c.approval_state,
    'offer_version_label',v.name_en,'price_minor',coalesce(l.price_minor,m.price_minor)::text,'currency',coalesce(l.currency,m.currency),
    'installments',case when c.registration_link_id is not null then coalesce((select jsonb_agg(jsonb_build_object('seq',i.seq,'amount_minor',i.amount_minor::text,'currency',l.currency,'issued_day_offset',i.due_offset_days) order by i.seq)
      from public.registration_link_installments i where i.workspace_id=registration_approval_review.workspace_id and i.link_id=l.id),jsonb_build_array(jsonb_build_object('seq',1,'amount_minor',l.price_minor::text,'currency',l.currency,'issued_day_offset',0)))
      else coalesce((select jsonb_agg(jsonb_build_object('seq',i.seq,'amount_minor',i.amount_minor::text,'currency',m.currency,'issued_day_offset',i.due_offset_days) order by i.seq)
      from app_private.manual_client_installments i where i.workspace_id=registration_approval_review.workspace_id and i.client_id=c.id),jsonb_build_array(jsonb_build_object('seq',1,'amount_minor',m.price_minor::text,'currency',m.currency,'issued_day_offset',0))) end)
  into result from public.clients c left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    where c.workspace_id=registration_approval_review.workspace_id and c.id=registration_approval_review.client_id;
  if result is null then return jsonb_build_object('status','not_permitted'); end if;
  return jsonb_build_object('status','ok','item',result);
end $$;
alter function public.registration_approval_review(uuid,uuid) owner to postgres;
revoke all on function public.registration_approval_review(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_review(uuid,uuid) to authenticated;
