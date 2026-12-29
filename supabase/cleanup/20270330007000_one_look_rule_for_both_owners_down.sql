-- Undo of 20270330007000: both platform functions exactly as they were (20270322000000), everything new taken away. Drafts stay.
begin;
drop policy branding_owner_published_asset_read on storage.objects;
drop function public.workspace_look_keep(uuid, jsonb, jsonb), public.workspace_look_change(uuid, jsonb, jsonb), public.workspace_look_open(uuid);
drop function app_private.look_picture_read_allowed(text, text);
grant branding_definer to postgres;
set role branding_definer;
drop function app_private.look_keep(uuid, jsonb, jsonb);
reset role;
revoke branding_definer from postgres;
CREATE OR REPLACE FUNCTION public.po_workspace_look(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'names',jsonb_build_object('en',coalesce(brand#>>'{name,en}',''),'ar',coalesce(brand#>>'{name,ar}','')),
    'alt',jsonb_build_object('en',coalesce(brand#>>'{bannerAlt,en}',''),'ar',coalesce(brand#>>'{bannerAlt,ar}','')),
    'login',coalesce((select l.style from app_private.po_login_publications l where l.workspace_id=p_workspace_id),'smoke'),
    'parts',(select coalesce(jsonb_object_agg(p.part,jsonb_build_object('v',p.version,'at',p.published_at,
        'by',case when p.published_by is distinct from auth.uid() then p.published_by end)),'{}'::jsonb)
      from app_private.workspace_look_parts p where p.workspace_id=p_workspace_id),
    'images',coalesce((select jsonb_object_agg(i.slot,jsonb_build_object('stamp',left(md5(i.object_name),12),'object',i.object_name,'content_type',i.content_type,'byte_size',i.byte_size)) from (
      select a.slot,a.object_name,a.content_type,a.byte_size from app_private.po_theme_asset_publications a where a.workspace_id=p_workspace_id
      union all select b.slot,b.object_name,b.content_type,b.byte_size from app_private.branding_published_assets b
        where b.workspace_id=p_workspace_id and b.version_id=version) i),'{}'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION public.po_workspace_look_change(p_workspace_id uuid, p_changes jsonb, p_seen jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := auth.uid(); live jsonb; now jsonb; k text; v jsonb; t app_private.po_theme_publications%rowtype; style text;
  image jsonb; changes jsonb := '{}'; used text[] := '{}'; clash jsonb; kept jsonb;
begin
  if me is null or not coalesce(app_private.is_platform_owner(), false) then raise exception using errcode = '42501', message = 'not_permitted'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb or jsonb_typeof(p_seen) is distinct from 'object'
    or exists (select 1 from jsonb_each(p_seen) s where jsonb_typeof(s.value) <> 'number') then return '{"status":"invalid_input"}'::jsonb; end if;
  if not app_private.look_lock(p_workspace_id) then return '{"status":"not_found"}'::jsonb; end if;
  live := app_private.look_branding_published(p_workspace_id);
  select * into t from app_private.po_theme_publications x where x.workspace_id = p_workspace_id;
  select l.style into style from app_private.po_login_publications l where l.workspace_id = p_workspace_id;
  now := app_private.look_branding_parts(live) || jsonb_build_object('colour', upper(coalesce(live->>'color', t.color, '#0071E3')),
    'corners', coalesce(t.corner_style, 'standard'), 'tone', coalesce(t.background_tone, 'neutral'), 'signin', style); -- never published: choosing LIFTER's own page is still a choice
  for k, v in select * from jsonb_each(p_changes) loop
    if k like 'img:%' then
      if v = 'null'::jsonb then image := null;
      elsif v <> '"put"'::jsonb then return '{"status":"invalid_input"}'::jsonb;
      elsif k in ('img:logo', 'img:banner') then
        select d.fields->substr(k, 5) into image from app_private.branding_drafts d where d.workspace_id = p_workspace_id and d.author = me and d.touched ? k;
        used := used || k;
      else
        select jsonb_build_object('bucket', d.bucket, 'object', d.object_name, 'content_type', d.content_type, 'byte_size', d.byte_size, 'width', d.width, 'height', d.height)
          into image from app_private.po_theme_asset_drafts d where d.workspace_id = p_workspace_id and d.slot = substr(k, 5) and d.updated_by = me;
      end if;
      if v <> 'null'::jsonb and jsonb_typeof(image) is distinct from 'object' then return '{"status":"missing_picture"}'::jsonb; end if;
      changes := changes || jsonb_build_object(k, image);
    elsif jsonb_typeof(v) <> 'string' or char_length(v#>>'{}') > 1000 or not (case k when 'colour' then v#>>'{}' ~ '^#[0-9A-Fa-f]{6}$'
        when 'corners' then v#>>'{}' in ('tight', 'standard', 'soft') when 'tone' then v#>>'{}' in ('neutral', 'warm', 'cool')
        when 'signin' then v#>>'{}' in ('smoke', 'coach') else k in ('nameEn', 'nameAr', 'altEn', 'altAr') end) then return '{"status":"invalid_input"}'::jsonb;
    elsif (case k when 'colour' then upper(v#>>'{}') else btrim(v#>>'{}') end) is distinct from coalesce(now->>k, '') then
      changes := changes || jsonb_build_object(k, v);
    end if;
  end loop;
  select jsonb_agg(jsonb_build_object('part', p.part, 'by', p.published_by, 'at', p.published_at) order by p.part) filter (where changes ? p.part),
      jsonb_agg(jsonb_build_object('part', p.part, 'by', p.published_by, 'at', p.published_at) order by p.published_at desc, p.part) filter (where not changes ? p.part)
    into clash, kept from app_private.workspace_look_parts p
    where p.workspace_id = p_workspace_id and p.published_by is distinct from me and p.version > coalesce((p_seen->>p.part)::bigint, 0);
  if clash is not null then return jsonb_build_object('status', 'clash', 'parts', clash); end if;
  begin perform app_private.look_write(p_workspace_id, me, changes);
  exception when sqlstate '22023' then return jsonb_build_object('status', sqlerrm); end;
  -- The pictures are the workspace's now, no longer this person's draft.
  if cardinality(used) > 0 then
    update app_private.branding_drafts d set touched = d.touched - used, revision = d.revision + 1 where d.workspace_id = p_workspace_id and d.author = me; end if;
  return jsonb_build_object('status', 'ok', 'kept', coalesce(kept, '[]'::jsonb));
end $function$;
drop function app_private.look_by(uuid, uuid, uuid), app_private.look_own_parts(), app_private.look_change(uuid, uuid, jsonb, jsonb), app_private.look_read(uuid, uuid);
delete from supabase_migrations.schema_migrations where version = '20270330007000';
notify pgrst, 'reload schema';
commit;
