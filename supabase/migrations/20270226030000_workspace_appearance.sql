-- Appearance: more distinct preset colours, removing one image, and a history that says what changed.
-- Corner style, background tone, colour, images and sign-in style were already saved by the workspace themes migration.
-- Published pictures now reach the people they are for: until now only staff could read them, and without the sizes the
-- page checks, so no client ever saw one.
-- Old preset ids stay valid, so every saved or published theme keeps its name and colour.

CREATE OR REPLACE FUNCTION app_private.po_theme_preset_valid(value text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select value in ('lifter','indigo','violet','coral','ocean','sky','electric','nile','ember','graphite','custom',
    'forest','brass','crimson','rose','plum')
$function$;

CREATE OR REPLACE FUNCTION public.po_theme_publish(workspace_id uuid, expected_revision bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d app_private.po_theme_drafts%rowtype; next_sequence bigint; was jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_theme_drafts where po_theme_drafts.workspace_id=po_theme_publish.workspace_id for update;
  if not found or d.revision<>po_theme_publish.expected_revision then raise exception using errcode='40001',message='stale_theme'; end if;
  select jsonb_build_object('color',p.color,'preset_id',p.preset_id,'corner_style',p.corner_style,'background_tone',p.background_tone) into was
    from app_private.po_theme_publications p where p.workspace_id=d.workspace_id;
  select coalesce(max(publications.sequence),0)+1 into next_sequence from app_private.po_theme_publications as publications where publications.workspace_id=d.workspace_id;
  insert into app_private.po_theme_publications(workspace_id,sequence,preset_id,color,corner_style,background_tone,published_by)
    values(d.workspace_id,next_sequence,d.preset_id,d.color,d.corner_style,d.background_tone,auth.uid())
    on conflict on constraint po_theme_publications_pkey do update set sequence=excluded.sequence,preset_id=excluded.preset_id,color=excluded.color,
      corner_style=excluded.corner_style,background_tone=excluded.background_tone,published_by=excluded.published_by,published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_theme.published','po_theme_publications',d.workspace_id,d.workspace_id,
      jsonb_build_object('sequence',next_sequence,'preset_id',d.preset_id,'corner_style',d.corner_style,'background_tone',d.background_tone,
        'before',was,'after',jsonb_build_object('color',d.color,'preset_id',d.preset_id,'corner_style',d.corner_style,'background_tone',d.background_tone)));
  return next_sequence;
end $function$;

CREATE OR REPLACE FUNCTION public.po_login_publish(workspace_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d app_private.po_login_drafts%rowtype; was text;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select * into d from app_private.po_login_drafts where po_login_drafts.workspace_id=po_login_publish.workspace_id;
  if not found then raise exception using errcode='22023',message='missing_login_draft'; end if;
  if d.style='coach' and not exists(select 1 from app_private.po_theme_asset_publications a where a.workspace_id=d.workspace_id and a.slot='login-coach') then
    raise exception using errcode='22023',message='login_coach_asset_required'; end if;
  select p.style into was from app_private.po_login_publications p where p.workspace_id=d.workspace_id;
  insert into app_private.po_login_publications(workspace_id,style) values(d.workspace_id,d.style)
    on conflict on constraint po_login_publications_pkey do update set style=excluded.style,published_at=statement_timestamp();
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_login.published','po_login_publications',d.workspace_id,d.workspace_id,jsonb_build_object('style',d.style,'before',coalesce(was,'smoke'),'after',d.style));
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.po_theme_assets_publish(workspace_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer; was jsonb; next jsonb;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  select coalesce(jsonb_object_agg(p.slot,p.object_name),'{}'::jsonb) into was from app_private.po_theme_asset_publications p where p.workspace_id=po_theme_assets_publish.workspace_id;
  delete from app_private.po_theme_asset_publications as publications where publications.workspace_id=po_theme_assets_publish.workspace_id;
  insert into app_private.po_theme_asset_publications(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height)
    select drafts.workspace_id,drafts.slot,drafts.bucket,drafts.object_name,drafts.content_type,drafts.byte_size,drafts.width,drafts.height
      from app_private.po_theme_asset_drafts as drafts where drafts.workspace_id=po_theme_assets_publish.workspace_id;
  get diagnostics n=row_count;
  select coalesce(jsonb_object_agg(p.slot,p.object_name),'{}'::jsonb) into next from app_private.po_theme_asset_publications p where p.workspace_id=po_theme_assets_publish.workspace_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(auth.uid(),'po_assets.published','po_theme_asset_publications',po_theme_assets_publish.workspace_id,po_theme_assets_publish.workspace_id,jsonb_build_object('count',n,
      'added',(select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(next) k where not was ? k),
      'replaced',(select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(next) k where was ? k and was->k is distinct from next->k),
      'removed',(select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(was) k where not next ? k)));
  return n;
end $function$;

-- Until now the only way to take one image away was to reset all nine. Clients see the change when images are published.
create function public.po_theme_asset_remove(workspace_id uuid, slot text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if slot='login-coach' and (exists(select 1 from app_private.po_login_publications p where p.workspace_id=po_theme_asset_remove.workspace_id and p.style='coach')
    or exists(select 1 from app_private.po_login_drafts d where d.workspace_id=po_theme_asset_remove.workspace_id and d.style='coach')) then
    raise exception using errcode='22023',message='login_coach_in_use'; end if;
  delete from app_private.po_theme_asset_drafts d where d.workspace_id=po_theme_asset_remove.workspace_id and d.slot=po_theme_asset_remove.slot;
  return found;
end $$;
revoke all on function public.po_theme_asset_remove(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.po_theme_asset_remove(uuid,text) to authenticated;

-- Who sees a workspace's published look: the platform owner, its staff, and its approved clients. The rule
-- workspace_theme_current_read already uses for the colours.
create function app_private.workspace_look_visible(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (coalesce(app_private.is_platform_owner(),false)
    or exists(select 1 from public.workspace_memberships m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.revoked_at is null)
    or exists(select 1 from public.clients c where c.workspace_id=p_workspace_id and c.auth_user_id=auth.uid()
      and c.approval_state='approved' and c.deactivated_at is null and c.deletion_state='active'))
$$;
revoke all on function app_private.workspace_look_visible(uuid) from public, anon, authenticated, service_role;

create or replace function public.workspace_theme_assets_read(workspace_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not app_private.workspace_look_visible(workspace_theme_assets_read.workspace_id) then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(assets.slot,jsonb_build_object('bucket',assets.bucket,'object',assets.object_name,'contentType',assets.content_type,
    'byteSize',assets.byte_size,'width',assets.width,'height',assets.height))
    from app_private.po_theme_asset_publications as assets where assets.workspace_id=workspace_theme_assets_read.workspace_id),'{}'::jsonb);
end $$;

create or replace function app_private.po_theme_asset_storage_read_allowed(p_bucket_id text, p_object_name text)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_bucket_id='branding-validated' and auth.uid() is not null and current_setting('role',true)='authenticated' and (
    exists(select 1 from app_private.po_theme_asset_publications a
      where a.bucket=p_bucket_id and a.object_name=p_object_name and app_private.workspace_look_visible(a.workspace_id))
    or app_private.is_platform_owner() and (
      exists(select 1 from app_private.po_theme_asset_drafts a where a.bucket=p_bucket_id and a.object_name=p_object_name)
      or exists(select 1 from app_private.branding_published_assets b where b.bucket_id=p_bucket_id and b.object_name=p_object_name)))
$$;

-- What a workspace's people see right now, in one read that writes nothing. A picture is named by a short stamp of its
-- file, so the page knows when it changed.
create function public.po_workspace_look(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare brand jsonb; version uuid;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception using errcode='42501',message='not_permitted'; end if;
  if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  select v.id,v.fields into version,brand from app_private.branding_current_publications c
    join app_private.branding_published_versions v on v.workspace_id=c.workspace_id and v.id=c.version_id where c.workspace_id=p_workspace_id;
  return jsonb_build_object('status','ok',
    'theme',(select jsonb_build_object('color',t.color,'corner_style',t.corner_style,'background_tone',t.background_tone)
      from app_private.po_theme_publications t where t.workspace_id=p_workspace_id),
    'brand_color',brand->>'color',
    'login',coalesce((select l.style from app_private.po_login_publications l where l.workspace_id=p_workspace_id),'smoke'),
    'images',coalesce((select jsonb_object_agg(i.slot,jsonb_build_object('stamp',left(md5(i.object_name),12),'object',i.object_name,'content_type',i.content_type,'byte_size',i.byte_size)) from (
      select a.slot,a.object_name,a.content_type,a.byte_size from app_private.po_theme_asset_publications a where a.workspace_id=p_workspace_id
      union all select b.slot,b.object_name,b.content_type,b.byte_size from app_private.branding_published_assets b
        where b.workspace_id=p_workspace_id and b.version_id=version) i),'{}'::jsonb));
end $$;
revoke all on function public.po_workspace_look(uuid) from public, anon, authenticated, service_role;
grant execute on function public.po_workspace_look(uuid) to authenticated;

-- Everything a workspace's people see, published together or not at all. Only what is named here changes: a draft somebody
-- left in the theme studio stays a draft. p_seen is what the page was showing; if that is no longer the published look,
-- nothing is written and the page is told.
create function public.po_workspace_look_publish(p_workspace_id uuid, p_seen jsonb, p_theme jsonb, p_login text,
  p_put text[], p_drop text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare look jsonb; revision bigint; was jsonb; style text; n integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception using errcode='42501',message='not_permitted'; end if;
  if p_seen is null or p_put is null or p_drop is null or p_put && p_drop or p_put && array['logo','banner'] or p_drop && array['logo','banner'] then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform 1 from public.workspaces w where w.id=p_workspace_id for no key update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  look := public.po_workspace_look(p_workspace_id);
  if p_seen is distinct from jsonb_build_object('theme',look->'theme','login',look->'login','images',(
      select coalesce(jsonb_object_agg(i.key,i.value->'stamp'),'{}'::jsonb) from jsonb_each(look->'images') i where i.key not in ('logo','banner'))) then
    return jsonb_build_object('status','changed_elsewhere');
  end if;
  if p_theme is not null then
    insert into app_private.po_theme_drafts(workspace_id) values(p_workspace_id) on conflict do nothing;
    select d.revision into revision from app_private.po_theme_drafts d where d.workspace_id=p_workspace_id for update;
    revision := public.po_theme_draft_save(p_workspace_id,revision,p_theme->>'preset_id',p_theme->>'color',p_theme->>'corner_style',p_theme->>'background_tone');
    perform public.po_theme_publish(p_workspace_id,revision);
  end if;
  if cardinality(p_put)+cardinality(p_drop)>0 then
    select count(*)::integer into n from app_private.po_theme_asset_drafts d where d.workspace_id=p_workspace_id and d.slot=any(p_put);
    if n<>(select count(distinct x) from unnest(p_put) x) then raise exception using errcode='22023',message='missing_picture'; end if;
    select coalesce(jsonb_object_agg(p.slot,p.object_name),'{}'::jsonb) into was from app_private.po_theme_asset_publications p where p.workspace_id=p_workspace_id;
    delete from app_private.po_theme_asset_publications p where p.workspace_id=p_workspace_id and p.slot=any(p_put||p_drop);
    delete from app_private.po_theme_asset_drafts d where d.workspace_id=p_workspace_id and d.slot=any(p_drop);
    insert into app_private.po_theme_asset_publications(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height)
      select d.workspace_id,d.slot,d.bucket,d.object_name,d.content_type,d.byte_size,d.width,d.height
      from app_private.po_theme_asset_drafts d where d.workspace_id=p_workspace_id and d.slot=any(p_put);
    insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
      values(auth.uid(),'po_assets.published','po_theme_asset_publications',p_workspace_id,p_workspace_id,jsonb_build_object(
        'count',(select count(*) from app_private.po_theme_asset_publications p where p.workspace_id=p_workspace_id),
        'added',(select coalesce(jsonb_agg(x order by x),'[]'::jsonb) from unnest(p_put) x where not was ? x),
        'replaced',(select coalesce(jsonb_agg(x order by x),'[]'::jsonb) from unnest(p_put) x where was ? x),
        'removed',(select coalesce(jsonb_agg(x order by x),'[]'::jsonb) from unnest(p_drop) x where was ? x)));
  end if;
  if p_login is not null then
    insert into app_private.po_login_drafts(workspace_id) values(p_workspace_id) on conflict do nothing;
    select d.revision into revision from app_private.po_login_drafts d where d.workspace_id=p_workspace_id for update;
    perform public.po_login_draft_save(p_workspace_id,revision,p_login);
    perform public.po_login_publish(p_workspace_id);
  end if;
  select l.style into style from app_private.po_login_publications l where l.workspace_id=p_workspace_id;
  if style='coach' and not exists(select 1 from app_private.po_theme_asset_publications p where p.workspace_id=p_workspace_id and p.slot='login-coach') then
    raise exception using errcode='22023',message='login_coach_asset_required';
  end if;
  return jsonb_build_object('status','ok');
end $$;
revoke all on function public.po_workspace_look_publish(uuid,jsonb,jsonb,text,text[],text[]) from public, anon, authenticated, service_role;
grant execute on function public.po_workspace_look_publish(uuid,jsonb,jsonb,text,text[],text[]) to authenticated;

-- Storing a studio picture, and showing the sign-in picture, both end in functions owned by postgres that check who is
-- calling. They were never allowed to ask, so both always failed.
grant branding_definer to postgres;
set role branding_definer;
grant execute on function app_private.branding_credential_allowed(text) to postgres;
reset role;
revoke branding_definer from postgres;

-- Past that check they stopped at names that could mean a column or a parameter. The same rules, with every name spelled out.
CREATE OR REPLACE FUNCTION public.po_theme_asset_validation_mark(upload_id uuid, slot text, width integer, height integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    on conflict on constraint po_theme_asset_validation_receipts_pkey do update set slot=excluded.slot,width=excluded.width,height=excluded.height,created_at=statement_timestamp();
  return true;
end $function$;
CREATE OR REPLACE FUNCTION public.po_theme_asset_attach(upload_id uuid, workspace_id uuid, slot text, bucket text, object_name text, content_type text, byte_size bigint, width integer, height integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare min_w integer; min_h integer; receipt boolean; validated app_private.po_theme_asset_validation_receipts%rowtype;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception using errcode='42501',message='not_permitted'; end if;
  if slot not in ('mascot','chef-d1-prep','chef-d2-start','chef-d3-secret','chef-d4-taste','chef-d5-almost','chef-ready','chef-burnt','login-coach')
    or bucket<>'branding-validated' or content_type not in ('image/png','image/webp') or byte_size not between 1 and 2097152
    or object_name !~ ('^'||workspace_id::text||'/validated/banner/[0-9a-f]{64}-[0-9a-f-]{36}[.](png|webp)$') then
    raise exception using errcode='22023',message='invalid_asset'; end if;
  if slot='mascot' then min_w:=640;min_h:=794; elsif slot='login-coach' then min_w:=640;min_h:=794; else min_w:=960;min_h:=1077; end if;
  if width<min_w or height<min_h then raise exception using errcode='22023',message='invalid_asset_dimensions'; end if;
  select * into validated from app_private.po_theme_asset_validation_receipts v where v.upload_id=po_theme_asset_attach.upload_id for update;
  if not found or validated.workspace_id<>po_theme_asset_attach.workspace_id or validated.slot<>po_theme_asset_attach.slot
    or validated.width<>po_theme_asset_attach.width or validated.height<>po_theme_asset_attach.height then
    raise exception using errcode='42501',message='unvalidated_asset'; end if;
  select exists(select 1 from app_private.branding_validation_receipts r where r.workspace_id=po_theme_asset_attach.workspace_id
    and r.upload_id=po_theme_asset_attach.upload_id and r.validated_bucket=bucket and r.validated_object=object_name and r.content_type=po_theme_asset_attach.content_type
    and r.output_size=byte_size) into receipt;
  if not receipt then raise exception using errcode='42501',message='unvalidated_asset'; end if;
  insert into app_private.po_theme_asset_drafts(workspace_id,slot,bucket,object_name,content_type,byte_size,width,height,updated_by)
    values(po_theme_asset_attach.workspace_id,po_theme_asset_attach.slot,bucket,object_name,content_type,byte_size,width,height,auth.uid())
    on conflict on constraint po_theme_asset_drafts_pkey do update set bucket=excluded.bucket,object_name=excluded.object_name,content_type=excluded.content_type,
      byte_size=excluded.byte_size,width=excluded.width,height=excluded.height,revision=app_private.po_theme_asset_drafts.revision+1,
      updated_by=auth.uid(),updated_at=statement_timestamp();
  update app_private.branding_uploads u set status='cleaned',validated_bucket=null,validated_object=null,
    validated_sha256=null,validated_size=null,validator_credential_hash=null,updated_at=statement_timestamp()
    from app_private.branding_validation_receipts r where r.workspace_id=po_theme_asset_attach.workspace_id
      and r.validated_bucket=bucket and r.validated_object=object_name and u.id=r.upload_id;
  delete from app_private.po_theme_asset_validation_receipts v where v.upload_id=po_theme_asset_attach.upload_id;
  return true;
end $function$;

notify pgrst, 'reload schema';
