-- Qualify columns in PL/pgSQL statements that also have workspace_id inputs.
create or replace function public.po_theme_draft_save(workspace_id uuid,expected_revision bigint,preset_id text,color text,corner_style text,background_tone text) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if not app_private.po_theme_preset_valid(po_theme_draft_save.preset_id) or po_theme_draft_save.color !~ '^#[0-9A-Fa-f]{6}$'
    or po_theme_draft_save.corner_style not in ('tight','standard','soft') or po_theme_draft_save.background_tone not in ('neutral','warm','cool') then
    raise exception using errcode='22023',message='invalid_theme'; end if;
  insert into app_private.po_theme_drafts(workspace_id) values(po_theme_draft_save.workspace_id) on conflict do nothing;
  select * into d from app_private.po_theme_drafts where po_theme_drafts.workspace_id=po_theme_draft_save.workspace_id for update;
  if d.revision<>po_theme_draft_save.expected_revision then raise exception using errcode='40001',message='stale_theme'; end if;
  update app_private.po_theme_drafts as drafts set preset_id=po_theme_draft_save.preset_id,color=upper(po_theme_draft_save.color),
    corner_style=po_theme_draft_save.corner_style,background_tone=po_theme_draft_save.background_tone,
    revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where drafts.workspace_id=d.workspace_id;
  return d.revision+1;
end $$;

create or replace function public.po_theme_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype; p app_private.po_theme_publications%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_theme_drafts(workspace_id) values(po_theme_draft_read.workspace_id) on conflict do nothing;
  select * into d from app_private.po_theme_drafts as drafts where drafts.workspace_id=po_theme_draft_read.workspace_id;
  select * into p from app_private.po_theme_publications as publications where publications.workspace_id=po_theme_draft_read.workspace_id;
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

create or replace function public.workspace_theme_current_read(workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p app_private.po_theme_publications%rowtype;
begin
  if auth.uid() is null or not exists(select 1 from public.workspace_memberships m where m.workspace_id=workspace_theme_current_read.workspace_id and m.user_id=auth.uid() and m.revoked_at is null) then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral'); end if;
  select * into p from app_private.po_theme_publications as publications where publications.workspace_id=workspace_theme_current_read.workspace_id;
  if not found or not app_private.po_theme_preset_valid(p.preset_id) or p.color !~ '^#[0-9A-Fa-f]{6}$'
    or p.corner_style not in ('tight','standard','soft') or p.background_tone not in ('neutral','warm','cool') then
    return jsonb_build_object('published',false,'presetId','lifter','color','#0071E3','cornerStyle','standard','backgroundTone','neutral'); end if;
  return jsonb_build_object('published',true,'presetId',p.preset_id,'color',p.color,'cornerStyle',p.corner_style,'backgroundTone',p.background_tone);
end $$;

create or replace function public.po_theme_asset_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  return coalesce((select jsonb_object_agg(drafts.slot,jsonb_build_object('bucket',drafts.bucket,'object',drafts.object_name,'contentType',drafts.content_type,'byteSize',drafts.byte_size,'width',drafts.width,'height',drafts.height,'revision',drafts.revision)) from app_private.po_theme_asset_drafts as drafts where drafts.workspace_id=po_theme_asset_draft_read.workspace_id),'{}'::jsonb);
end $$;

create or replace function public.workspace_theme_assets_read(workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.workspace_memberships m where m.workspace_id=workspace_theme_assets_read.workspace_id and m.user_id=auth.uid() and m.revoked_at is null) then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(assets.slot,jsonb_build_object('bucket',assets.bucket,'object',assets.object_name,'contentType',assets.content_type)) from app_private.po_theme_asset_publications as assets where assets.workspace_id=workspace_theme_assets_read.workspace_id),'{}'::jsonb);
end $$;

create or replace function public.po_login_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype; token text;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  insert into app_private.po_login_drafts(workspace_id) values(po_login_draft_read.workspace_id) on conflict do nothing;
  select * into d from app_private.po_login_drafts where po_login_drafts.workspace_id=po_login_draft_read.workspace_id;
  insert into app_private.po_login_entries(workspace_id,entry_token,token_hash)
    select d.workspace_id,t,encode(extensions.digest(t,'sha256'),'hex')
    from (select rtrim(translate(encode(extensions.gen_random_bytes(32),'base64'),'+/','-_'),'=') as t) generated
    on conflict on constraint po_login_entries_pkey do nothing;
  return jsonb_build_object('style',d.style,'revision',d.revision,
    'entryToken',(select entries.entry_token from app_private.po_login_entries as entries where entries.workspace_id=d.workspace_id));
end $$;

create or replace function public.po_theme_publish(workspace_id uuid,expected_revision bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_theme_drafts%rowtype; next_sequence bigint;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_theme_drafts where po_theme_drafts.workspace_id=po_theme_publish.workspace_id for update;
  if not found or d.revision<>po_theme_publish.expected_revision then raise exception using errcode='40001',message='stale_theme'; end if;
  select coalesce(max(publications.sequence),0)+1 into next_sequence from app_private.po_theme_publications as publications where publications.workspace_id=d.workspace_id;
  insert into app_private.po_theme_publications(workspace_id,sequence,preset_id,color,corner_style,background_tone,published_by)
    values(d.workspace_id,next_sequence,d.preset_id,d.color,d.corner_style,d.background_tone,auth.uid())
    on conflict on constraint po_theme_publications_pkey do update set sequence=excluded.sequence,preset_id=excluded.preset_id,color=excluded.color,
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
  select * into d from app_private.po_theme_drafts where po_theme_drafts.workspace_id=po_theme_reset.workspace_id for update;
  update app_private.po_theme_drafts as drafts set preset_id='lifter',color='#0071E3',corner_style='standard',background_tone='neutral',
    revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where drafts.workspace_id=d.workspace_id;
  insert into app_private.po_theme_publications(workspace_id,sequence,preset_id,color,corner_style,background_tone,published_by)
    values(d.workspace_id,1,'lifter','#0071E3','standard','neutral',auth.uid())
    on conflict on constraint po_theme_publications_pkey do update set sequence=app_private.po_theme_publications.sequence+1,
      preset_id='lifter',color='#0071E3',corner_style='standard',background_tone='neutral',
      published_by=auth.uid(),published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_theme.reset','po_theme_drafts',d.workspace_id,d.workspace_id,jsonb_build_object('revision',d.revision+1));
  return d.revision+1;
end $$;

create or replace function public.po_theme_assets_reset(workspace_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  delete from app_private.po_theme_asset_drafts as drafts where drafts.workspace_id=po_theme_assets_reset.workspace_id;
  get diagnostics n=row_count;
  delete from app_private.po_theme_asset_publications as publications where publications.workspace_id=po_theme_assets_reset.workspace_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_assets.reset','po_theme_asset_drafts',po_theme_assets_reset.workspace_id,po_theme_assets_reset.workspace_id,jsonb_build_object('removed',n));
  return n;
end $$;

create or replace function public.po_login_draft_save(workspace_id uuid,expected_revision bigint,style text) returns bigint
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if po_login_draft_save.style not in ('smoke','coach') then raise exception using errcode='22023',message='invalid_login_style'; end if;
  insert into app_private.po_login_drafts(workspace_id) values(po_login_draft_save.workspace_id) on conflict do nothing;
  select * into d from app_private.po_login_drafts where po_login_drafts.workspace_id=po_login_draft_save.workspace_id for update;
  if d.revision<>po_login_draft_save.expected_revision then raise exception using errcode='40001',message='stale_login'; end if;
  update app_private.po_login_drafts as drafts set style=po_login_draft_save.style,revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where drafts.workspace_id=d.workspace_id;
  return d.revision+1;
end $$;

create or replace function public.po_login_publish(workspace_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare d app_private.po_login_drafts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_login_drafts where po_login_drafts.workspace_id=po_login_publish.workspace_id;
  if not found then raise exception using errcode='22023',message='missing_login_draft'; end if;
  if d.style='coach' and not exists(select 1 from app_private.po_theme_asset_publications a where a.workspace_id=d.workspace_id and a.slot='login-coach') then
    raise exception using errcode='22023',message='login_coach_asset_required'; end if;
  insert into app_private.po_login_publications(workspace_id,style) values(d.workspace_id,d.style)
    on conflict on constraint po_login_publications_pkey do update set style=excluded.style,published_at=statement_timestamp();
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
  select * into d from app_private.po_login_drafts where po_login_drafts.workspace_id=po_login_reset.workspace_id for update;
  update app_private.po_login_drafts as drafts set style='smoke',revision=d.revision+1,updated_by=auth.uid(),updated_at=statement_timestamp() where drafts.workspace_id=d.workspace_id;
  insert into app_private.po_login_publications(workspace_id,style) values(d.workspace_id,'smoke')
    on conflict on constraint po_login_publications_pkey do update set style='smoke',published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_login.reset','po_login_drafts',d.workspace_id,d.workspace_id,jsonb_build_object('revision',d.revision+1));
  return d.revision+1;
end $$;

create or replace function public.po_theme_assets_publish(workspace_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  delete from app_private.po_theme_asset_publications as publications where publications.workspace_id=po_theme_assets_publish.workspace_id;
  insert into app_private.po_theme_asset_publications(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height)
    select drafts.workspace_id,drafts.slot,drafts.bucket,drafts.object_name,drafts.content_type,drafts.byte_size,drafts.width,drafts.height
      from app_private.po_theme_asset_drafts as drafts where drafts.workspace_id=po_theme_assets_publish.workspace_id;
  get diagnostics n=row_count;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_assets.published','po_theme_asset_publications',po_theme_assets_publish.workspace_id,po_theme_assets_publish.workspace_id,jsonb_build_object('count',n));
  return n;
end $$;
