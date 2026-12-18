-- PO-BG-03/05/06: workspace-scoped theme tokens, portal assets, and login projection.
create table if not exists app_private.po_theme_drafts (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  revision bigint not null default 0 check (revision >= 0),
  preset_id text not null default 'lifter',
  color text not null default '#0071E3',
  corner_style text not null default 'standard' check (corner_style in ('tight','standard','soft')),
  background_tone text not null default 'neutral' check (background_tone in ('neutral','warm','cool')),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default statement_timestamp()
);
create table if not exists app_private.po_theme_publications (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  sequence bigint not null default 1,
  preset_id text not null,
  color text not null,
  corner_style text not null check (corner_style in ('tight','standard','soft')),
  background_tone text not null check (background_tone in ('neutral','warm','cool')),
  published_by uuid references auth.users(id),
  published_at timestamptz not null default statement_timestamp()
);
create table if not exists app_private.po_theme_asset_drafts (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  slot text not null check (slot in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach')),
  bucket text not null default 'branding-validated' check (bucket = 'branding-validated'),
  object_name text not null,
  content_type text not null check (content_type in ('image/png','image/webp')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 2097152),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  revision bigint not null default 1,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default statement_timestamp(),
  primary key(workspace_id,slot)
);
create table if not exists app_private.po_theme_asset_publications (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  slot text not null,
  bucket text not null check (bucket = 'branding-validated'),
  object_name text not null,
  content_type text not null check (content_type in ('image/png','image/webp')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 2097152),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  primary key(workspace_id,slot),
  check (slot in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach'))
);
create table if not exists app_private.po_theme_asset_validation_receipts (
  upload_id uuid primary key references app_private.branding_uploads(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  slot text not null check (slot in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach')),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz not null default statement_timestamp()
);
create table if not exists app_private.po_login_entries (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  entry_token text not null unique,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default statement_timestamp()
);
create table if not exists app_private.po_login_drafts (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  style text not null default 'smoke' check (style in ('smoke','coach')),
  revision bigint not null default 0 check (revision >= 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default statement_timestamp()
);
create table if not exists app_private.po_login_publications (
  workspace_id uuid primary key references public.workspaces(id) on delete restrict,
  style text not null check (style in ('smoke','coach')),
  published_at timestamptz not null default statement_timestamp()
);

alter table app_private.po_theme_drafts enable row level security;
alter table app_private.po_theme_drafts force row level security;
alter table app_private.po_theme_publications enable row level security;
alter table app_private.po_theme_publications force row level security;
alter table app_private.po_theme_asset_drafts enable row level security;
alter table app_private.po_theme_asset_drafts force row level security;
alter table app_private.po_theme_asset_publications enable row level security;
alter table app_private.po_theme_asset_publications force row level security;
alter table app_private.po_theme_asset_validation_receipts enable row level security;
alter table app_private.po_theme_asset_validation_receipts force row level security;
alter table app_private.po_login_entries enable row level security;
alter table app_private.po_login_entries force row level security;
alter table app_private.po_login_drafts enable row level security;
alter table app_private.po_login_drafts force row level security;
alter table app_private.po_login_publications enable row level security;
alter table app_private.po_login_publications force row level security;
revoke all on app_private.po_theme_drafts,app_private.po_theme_publications,
  app_private.po_theme_asset_drafts,app_private.po_theme_asset_publications,app_private.po_theme_asset_validation_receipts,
  app_private.po_login_entries,app_private.po_login_drafts,app_private.po_login_publications
  from public,anon,authenticated,service_role;

create or replace function app_private.po_theme_preset_valid(value text) returns boolean
language sql immutable set search_path='' as $$
  select value in ('lifter','indigo','violet','coral','ocean','sky','electric','nile','ember','graphite','custom')
$$;

create or replace function public.po_theme_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype; p app_private.po_theme_publications%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_theme_drafts(workspace_id) values(po_theme_draft_read.workspace_id) on conflict do nothing;
  select * into d from app_private.po_theme_drafts where workspace_id=po_theme_draft_read.workspace_id;
  select * into p from app_private.po_theme_publications where workspace_id=po_theme_draft_read.workspace_id;
  return jsonb_build_object('revision',d.revision,'presetId',case when d.revision=0 and p.workspace_id is null and exists(
      select 1 from app_private.branding_current_publications c join app_private.branding_published_versions v
        on v.workspace_id=c.workspace_id and v.id=c.version_id where c.workspace_id=d.workspace_id
          and v.fields->>'color' is distinct from d.color) then 'custom' else d.preset_id end,
    'color',case when d.revision=0 and p.workspace_id is null then coalesce((select v.fields->>'color'
      from app_private.branding_current_publications c join app_private.branding_published_versions v
        on v.workspace_id=c.workspace_id and v.id=c.version_id where c.workspace_id=d.workspace_id),d.color) else d.color end,
    'cornerStyle',d.corner_style,'backgroundTone',d.background_tone,
    'published',case when p.workspace_id is null then null else jsonb_build_object('sequence',p.sequence,
      'presetId',p.preset_id,'color',p.color,'cornerStyle',p.corner_style,'backgroundTone',p.background_tone) end);
end $$;

create or replace function public.po_theme_draft_save(workspace_id uuid,expected_revision bigint,preset_id text,color text,corner_style text,background_tone text) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if not app_private.po_theme_preset_valid(preset_id) or color !~ '^#[0-9A-Fa-f]{6}$'
    or corner_style not in ('tight','standard','soft') or background_tone not in ('neutral','warm','cool') then
    raise exception using errcode='22023',message='invalid_theme'; end if;
  insert into app_private.po_theme_drafts(workspace_id) values(po_theme_draft_save.workspace_id) on conflict do nothing;
  select * into d from app_private.po_theme_drafts where workspace_id=po_theme_draft_save.workspace_id for update;
  if d.revision<>expected_revision then raise exception using errcode='40001',message='stale_theme'; end if;
  update app_private.po_theme_drafts set preset_id=po_theme_draft_save.preset_id,color=upper(po_theme_draft_save.color),
    corner_style=po_theme_draft_save.corner_style,background_tone=po_theme_draft_save.background_tone,
    revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where workspace_id=d.workspace_id;
  return d.revision+1;
end $$;

create or replace function public.po_theme_publish(workspace_id uuid,expected_revision bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype; next_sequence bigint;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_theme_drafts where workspace_id=po_theme_publish.workspace_id for update;
  if not found or d.revision<>expected_revision then raise exception using errcode='40001',message='stale_theme'; end if;
  select coalesce(max(sequence),0)+1 into next_sequence from app_private.po_theme_publications where workspace_id=d.workspace_id;
  insert into app_private.po_theme_publications(workspace_id,sequence,preset_id,color,corner_style,background_tone,published_by)
    values(d.workspace_id,next_sequence,d.preset_id,d.color,d.corner_style,d.background_tone,auth.uid())
    on conflict(workspace_id) do update set sequence=excluded.sequence,preset_id=excluded.preset_id,color=excluded.color,
      corner_style=excluded.corner_style,background_tone=excluded.background_tone,published_by=excluded.published_by,published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_theme.published','po_theme_publications',d.workspace_id,d.workspace_id,
      jsonb_build_object('sequence',next_sequence,'preset_id',d.preset_id,'corner_style',d.corner_style,'background_tone',d.background_tone));
  return next_sequence;
end $$;

create or replace function public.po_theme_reset(workspace_id uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_theme_drafts(workspace_id) values(po_theme_reset.workspace_id) on conflict do nothing;
  select * into d from app_private.po_theme_drafts where workspace_id=po_theme_reset.workspace_id for update;
  update app_private.po_theme_drafts set preset_id='lifter',color='#0071E3',corner_style='standard',background_tone='neutral',
    revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where workspace_id=d.workspace_id;
  insert into app_private.po_theme_publications(workspace_id,sequence,preset_id,color,corner_style,background_tone,published_by)
    values(d.workspace_id,1,'lifter','#0071E3','standard','neutral',auth.uid())
    on conflict(workspace_id) do update set sequence=app_private.po_theme_publications.sequence+1,
      preset_id='lifter',color='#0071E3',corner_style='standard',background_tone='neutral',
      published_by=auth.uid(),published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_theme.reset','po_theme_drafts',d.workspace_id,d.workspace_id,jsonb_build_object('revision',d.revision+1));
  return d.revision+1;
end $$;

create or replace function public.workspace_theme_current_read(workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p app_private.po_theme_publications%rowtype;
begin
  if auth.uid() is null or not exists(select 1 from public.workspace_memberships m where m.workspace_id=workspace_theme_current_read.workspace_id and m.user_id=auth.uid() and m.revoked_at is null) then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral'); end if;
  select * into p from app_private.po_theme_publications where workspace_id=workspace_theme_current_read.workspace_id;
  if not found or not app_private.po_theme_preset_valid(p.preset_id) or p.color !~ '^#[0-9A-Fa-f]{6}$'
    or p.corner_style not in ('tight','standard','soft') or p.background_tone not in ('neutral','warm','cool') then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral'); end if;
  return jsonb_build_object('published',true,'presetId',p.preset_id,'color',p.color,'cornerStyle',p.corner_style,'backgroundTone',p.background_tone);
end $$;

create or replace function public.po_theme_asset_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  return coalesce((select jsonb_object_agg(slot,jsonb_build_object('bucket',bucket,'object',object_name,'contentType',content_type,'byteSize',byte_size,'width',width,'height',height,'revision',revision)) from app_private.po_theme_asset_drafts where workspace_id=po_theme_asset_draft_read.workspace_id),'{}'::jsonb);
end $$;

create or replace function public.po_theme_asset_validation_mark(upload_id uuid,slot text,width integer,height integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare u app_private.branding_uploads%rowtype;
begin
  if current_setting('role',true) is distinct from 'branding_validator' or not app_private.branding_credential_allowed('branding_validator') then
    raise exception using errcode='42501',message='not_permitted'; end if;
  if slot not in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach') then
    raise exception using errcode='22023',message='invalid_asset_slot'; end if;
  if slot in ('mascot','login-coach') then
    if width<640 or height<794 then raise exception using errcode='22023',message='invalid_asset_dimensions'; end if;
  elsif width<960 or height<1077 then raise exception using errcode='22023',message='invalid_asset_dimensions'; end if;
  select * into u from app_private.branding_uploads where id=po_theme_asset_validation_mark.upload_id for update;
  if not found or u.role<>'banner' or u.status<>'validated' or not exists(
      select 1 from app_private.branding_validation_receipts r where r.upload_id=u.id
        and r.workspace_id=u.workspace_id and r.validated_object=u.validated_object) then
    raise exception using errcode='42501',message='unvalidated_asset'; end if;
  insert into app_private.po_theme_asset_validation_receipts(upload_id,workspace_id,slot,width,height)
    values(u.id,u.workspace_id,slot,width,height)
    on conflict(upload_id) do update set slot=excluded.slot,width=excluded.width,height=excluded.height,created_at=statement_timestamp();
  return true;
end $$;

create or replace function public.po_theme_asset_attach(upload_id uuid,workspace_id uuid,slot text,bucket text,object_name text,content_type text,byte_size bigint,width integer,height integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare min_w integer; min_h integer; receipt boolean; validated app_private.po_theme_asset_validation_receipts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if slot not in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach')
    or bucket<>'branding-validated' or content_type not in ('image/png','image/webp') or byte_size not between 1 and 2097152
    or object_name !~ ('^'||workspace_id::text||'/validated/banner/[0-9a-f]{64}-[0-9a-f-]{36}[.](png|webp)$') then
    raise exception using errcode='22023',message='invalid_asset'; end if;
  if slot='mascot' then min_w:=640;min_h:=794; elsif slot='login-coach' then min_w:=640;min_h:=794; else min_w:=960;min_h:=1077; end if;
  if width<min_w or height<min_h then raise exception using errcode='22023',message='invalid_asset_dimensions'; end if;
  select * into validated from app_private.po_theme_asset_validation_receipts where upload_id=po_theme_asset_attach.upload_id for update;
  if not found or validated.workspace_id<>po_theme_asset_attach.workspace_id or validated.slot<>po_theme_asset_attach.slot
    or validated.width<>po_theme_asset_attach.width or validated.height<>po_theme_asset_attach.height then
    raise exception using errcode='42501',message='unvalidated_asset'; end if;
  select exists(select 1 from app_private.branding_validation_receipts r where r.workspace_id=po_theme_asset_attach.workspace_id
    and r.upload_id=po_theme_asset_attach.upload_id and r.validated_bucket=bucket and r.validated_object=object_name and r.content_type=po_theme_asset_attach.content_type
    and r.output_size=byte_size) into receipt;
  if not receipt then raise exception using errcode='42501',message='unvalidated_asset'; end if;
  insert into app_private.po_theme_asset_drafts(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height,updated_by)
    values(po_theme_asset_attach.workspace_id,po_theme_asset_attach.slot,bucket,object_name,content_type,byte_size,width,height,auth.uid())
    on conflict(workspace_id,slot) do update set bucket=excluded.bucket,object_name=excluded.object_name,content_type=excluded.content_type,
      byte_size=excluded.byte_size,width=excluded.width,height=excluded.height,revision=app_private.po_theme_asset_drafts.revision+1,
      updated_by=auth.uid(),updated_at=statement_timestamp();
  update app_private.branding_uploads u set status='cleaned',validated_bucket=null,validated_object=null,
    validated_sha256=null,validated_size=null,validator_credential_hash=null,updated_at=statement_timestamp()
    from app_private.branding_validation_receipts r where r.workspace_id=po_theme_asset_attach.workspace_id
      and r.validated_bucket=bucket and r.validated_object=object_name and u.id=r.upload_id;
  delete from app_private.po_theme_asset_validation_receipts where upload_id=po_theme_asset_attach.upload_id;
  return true;
end $$;

create or replace function public.po_theme_assets_publish(workspace_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  delete from app_private.po_theme_asset_publications where workspace_id=po_theme_assets_publish.workspace_id;
  insert into app_private.po_theme_asset_publications(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height)
    select workspace_id,slot,bucket,object_name,content_type,byte_size,width,height from app_private.po_theme_asset_drafts where workspace_id=po_theme_assets_publish.workspace_id;
  get diagnostics n=row_count;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_assets.published','po_theme_asset_publications',workspace_id,workspace_id,jsonb_build_object('count',n));
  return n;
end $$;

create or replace function public.po_theme_assets_reset(workspace_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  delete from app_private.po_theme_asset_drafts where workspace_id=po_theme_assets_reset.workspace_id;
  get diagnostics n=row_count;
  delete from app_private.po_theme_asset_publications where workspace_id=po_theme_assets_reset.workspace_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_assets.reset','po_theme_asset_drafts',workspace_id,workspace_id,jsonb_build_object('removed',n));
  return n;
end $$;

create or replace function public.workspace_theme_assets_read(workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.workspace_memberships m where m.workspace_id=workspace_theme_assets_read.workspace_id and m.user_id=auth.uid() and m.revoked_at is null) then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(slot,jsonb_build_object('bucket',bucket,'object',object_name,'contentType',content_type)) from app_private.po_theme_asset_publications where workspace_id=workspace_theme_assets_read.workspace_id),'{}'::jsonb);
end $$;

create or replace function public.po_login_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype; token text;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_login_drafts(workspace_id) values(po_login_draft_read.workspace_id) on conflict do nothing;
  select * into d from app_private.po_login_drafts where workspace_id=po_login_draft_read.workspace_id;
  insert into app_private.po_login_entries(workspace_id,entry_token,token_hash)
    select d.workspace_id,t,encode(extensions.digest(t,'sha256'),'hex')
    from (select rtrim(translate(encode(extensions.gen_random_bytes(32),'base64'),'+/','-_'),'=') as t) generated
    on conflict(workspace_id) do nothing;
  return jsonb_build_object('style',d.style,'revision',d.revision,
    'entryToken',(select entry_token from app_private.po_login_entries where workspace_id=d.workspace_id));
end $$;

create or replace function public.po_login_draft_save(workspace_id uuid,expected_revision bigint,style text) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if style not in ('smoke','coach') then raise exception using errcode='22023',message='invalid_login_style'; end if;
  insert into app_private.po_login_drafts(workspace_id) values(po_login_draft_save.workspace_id) on conflict do nothing;
  select * into d from app_private.po_login_drafts where workspace_id=po_login_draft_save.workspace_id for update;
  if d.revision<>expected_revision then raise exception using errcode='40001',message='stale_login'; end if;
  update app_private.po_login_drafts set style=po_login_draft_save.style,revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where workspace_id=d.workspace_id;
  return d.revision+1;
end $$;

create or replace function public.po_login_publish(workspace_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_login_drafts where workspace_id=po_login_publish.workspace_id;
  if not found then raise exception using errcode='22023',message='missing_login_draft'; end if;
  if d.style='coach' and not exists(select 1 from app_private.po_theme_asset_publications a
      where a.workspace_id=d.workspace_id and a.slot='login-coach') then
    raise exception using errcode='22023',message='login_coach_asset_required'; end if;
  insert into app_private.po_login_publications(workspace_id,style) values(d.workspace_id,d.style)
    on conflict(workspace_id) do update set style=excluded.style,published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_login.published','po_login_publications',d.workspace_id,d.workspace_id,jsonb_build_object('style',d.style));
  return true;
end $$;

create or replace function public.po_login_reset(workspace_id uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_login_drafts(workspace_id,style) values(po_login_reset.workspace_id,'smoke') on conflict do nothing;
  select * into d from app_private.po_login_drafts where workspace_id=po_login_reset.workspace_id for update;
  update app_private.po_login_drafts set style='smoke',revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where workspace_id=d.workspace_id;
  insert into app_private.po_login_publications(workspace_id,style) values(d.workspace_id,'smoke')
    on conflict(workspace_id) do update set style='smoke',published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_login.reset','po_login_drafts',d.workspace_id,d.workspace_id,jsonb_build_object('revision',d.revision+1));
  return d.revision+1;
end $$;

create or replace function public.po_login_entry_read(token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; valid_entry boolean;
begin
  -- Same single indexed lookup and response shape for valid, malformed, and unknown tokens.
  select jsonb_build_object('workspaceName',w.name,'color',coalesce(t.color,b.fields->>'color','#0071E3'),
    'art',case when l.style='coach' and a.object_name is not null then jsonb_build_object(
      'object',a.object_name,'contentType',a.content_type,'byteSize',a.byte_size) else null end),
    (l.workspace_id is not null)
    into result,valid_entry
    from (select encode(extensions.digest(coalesce(token,''),'sha256'),'hex') as token_hash) q
    left join app_private.po_login_entries e on e.token_hash=q.token_hash
    left join app_private.po_login_publications l on l.workspace_id=e.workspace_id
    left join public.workspaces w on w.id=e.workspace_id
    left join app_private.po_theme_publications t on t.workspace_id=e.workspace_id
    left join app_private.branding_current_publications bp on bp.workspace_id=e.workspace_id
    left join app_private.branding_published_versions b on b.workspace_id=bp.workspace_id and b.id=bp.version_id
    left join app_private.po_theme_asset_publications a on a.workspace_id=e.workspace_id and a.slot='login-coach';
  if result is null or not coalesce(valid_entry,false) then
    return jsonb_build_object('workspaceName',null,'color','#0071E3','art',null);
  end if;
  return jsonb_build_object('workspaceName',result->'workspaceName','color',coalesce(result->'color','"#0071E3"'::jsonb),'art',result->'art');
end $$;

create or replace function app_private.po_theme_asset_storage_read_allowed(p_bucket_id text,p_object_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select p_bucket_id='branding-validated' and auth.uid() is not null and current_setting('role',true)='authenticated'
    and exists(select 1 from app_private.po_theme_asset_publications a
      join public.workspace_memberships m on m.workspace_id=a.workspace_id and m.user_id=auth.uid() and m.revoked_at is null
      where a.bucket=p_bucket_id and a.object_name=p_object_name)
    or p_bucket_id='branding-validated' and auth.uid() is not null and current_setting('role',true)='authenticated'
    and app_private.is_platform_owner() and exists(select 1 from app_private.po_theme_asset_drafts a
      where a.bucket=p_bucket_id and a.object_name=p_object_name)
$$;

create or replace function app_private.po_login_asset_proxy_read_allowed(bucket_id text,object_name text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare h jsonb; token_value text;
begin
  if bucket_id<>'branding-validated' or current_setting('role',true) is distinct from 'branding_proxy'
    or not app_private.branding_credential_allowed('branding_proxy') then return false; end if;
  h:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  token_value:=h->>'x-lifter-po-login-token';
  if token_value is null or length(token_value)<32 or length(token_value)>128 then return false; end if;
  return exists(select 1 from app_private.po_login_entries e
    join app_private.po_login_publications l on l.workspace_id=e.workspace_id and l.style='coach'
    join app_private.po_theme_asset_publications a on a.workspace_id=e.workspace_id and a.slot='login-coach'
    where e.token_hash=encode(extensions.digest(token_value,'sha256'),'hex')
      and a.bucket=bucket_id and a.object_name=po_login_asset_proxy_read_allowed.object_name);
exception when others then return false;
end $$;

revoke all on function app_private.po_theme_preset_valid(text),app_private.po_theme_asset_storage_read_allowed(text,text),
  app_private.po_login_asset_proxy_read_allowed(text,text) from public,anon,authenticated,service_role,branding_proxy,branding_validator;
grant execute on function app_private.po_theme_asset_storage_read_allowed(text,text) to authenticated;
grant execute on function app_private.po_login_asset_proxy_read_allowed(text,text) to branding_proxy;
revoke all on function public.po_theme_asset_validation_mark(uuid,text,integer,integer) from public,anon,authenticated,service_role,branding_proxy,branding_validator;
grant execute on function public.po_theme_asset_validation_mark(uuid,text,integer,integer) to branding_validator;
create policy po_theme_asset_published_read on storage.objects for select to authenticated
  using (app_private.po_theme_asset_storage_read_allowed(bucket_id,name));
create policy po_login_asset_proxy_read on storage.objects for select to branding_proxy
  using (app_private.po_login_asset_proxy_read_allowed(bucket_id,name));

do $$ declare fn text; sig text; begin
  foreach sig in array array[
    'public.po_theme_draft_read(uuid)','public.po_theme_draft_save(uuid,bigint,text,text,text,text)',
    'public.po_theme_publish(uuid,bigint)','public.po_theme_reset(uuid)','public.workspace_theme_current_read(uuid)',
    'public.po_theme_asset_draft_read(uuid)','public.po_theme_asset_validation_mark(uuid,text,integer,integer)',
    'public.po_theme_asset_attach(uuid,uuid,text,text,text,text,bigint,integer,integer)',
    'public.po_theme_assets_publish(uuid)','public.po_theme_assets_reset(uuid)','public.workspace_theme_assets_read(uuid)',
    'public.po_login_draft_read(uuid)','public.po_login_draft_save(uuid,bigint,text)','public.po_login_publish(uuid)','public.po_login_reset(uuid)','public.po_login_entry_read(text)'
  ] loop
    execute format('revoke all on function %s from public,anon,service_role',sig);
  end loop;
end $$;
grant execute on function public.po_theme_draft_read(uuid),public.po_theme_draft_save(uuid,bigint,text,text,text,text),
  public.po_theme_publish(uuid,bigint),public.po_theme_reset(uuid),public.po_theme_asset_draft_read(uuid),
  public.po_theme_asset_attach(uuid,uuid,text,text,text,text,bigint,integer,integer),public.po_theme_assets_publish(uuid),
  public.po_theme_assets_reset(uuid),public.po_login_draft_read(uuid),public.po_login_draft_save(uuid,bigint,text),public.po_login_publish(uuid),public.po_login_reset(uuid)
  to authenticated;
grant execute on function public.workspace_theme_current_read(uuid),public.workspace_theme_assets_read(uuid) to authenticated;
grant execute on function public.po_login_entry_read(text) to anon,authenticated;
