-- One rule for publishing a look, whoever publishes it.
-- The owner of a workspace published through a function of their own, which sent every part they had ever changed. Now both
-- owners read and publish through the same two bodies, and the owner's own functions only narrow them: seven parts, their
-- own workspace, their own draft. Both bodies are moved here unchanged from 20270322000000. Nothing stored changes.

create function app_private.look_read(p_workspace_id uuid, p_me uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare brand jsonb; version uuid;
begin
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
        'by',case when p.published_by is distinct from p_me then p.published_by end)),'{}'::jsonb)
      from app_private.workspace_look_parts p where p.workspace_id=p_workspace_id),
    'images',coalesce((select jsonb_object_agg(i.slot,jsonb_build_object('stamp',left(md5(i.object_name),12),'object',i.object_name,'content_type',i.content_type,'byte_size',i.byte_size)) from (
      select a.slot,a.object_name,a.content_type,a.byte_size from app_private.po_theme_asset_publications a where a.workspace_id=p_workspace_id
      union all select b.slot,b.object_name,b.content_type,b.byte_size from app_private.branding_published_assets b
        where b.workspace_id=p_workspace_id and b.version_id=version) i),'{}'::jsonb));
end $$;

create function app_private.look_change(p_workspace_id uuid, p_me uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me uuid := p_me; live jsonb; now jsonb; k text; v jsonb; t app_private.po_theme_publications%rowtype; style text;
  image jsonb; changes jsonb := '{}'; used text[] := '{}'; clash jsonb; kept jsonb;
begin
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
end $$;
revoke all on function app_private.look_read(uuid, uuid), app_private.look_change(uuid, uuid, jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function public.po_workspace_look(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception using errcode='42501',message='not_permitted'; end if;
  return app_private.look_read(p_workspace_id, auth.uid());
end $$;
create or replace function public.po_workspace_look_change(p_workspace_id uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception using errcode = '42501', message = 'not_permitted'; end if;
  return app_private.look_change(p_workspace_id, auth.uid(), p_changes, p_seen);
end $$;

-- ------------------------------------------------- the owner of a workspace
-- What is theirs to change. Corners, background, the sign-in page and the waiting pictures are the platform's.
create function app_private.look_own_parts() returns text[]
language sql immutable set search_path to '' as $$ select array['colour','nameEn','nameAr','altEn','altAr','img:logo','img:banner'] $$;
-- Colleagues are named. Everybody else who may publish is the platform, and is only called that.
create function app_private.look_by(p_workspace_id uuid, p_me uuid, p_by uuid) returns text
language sql stable security definer set search_path to '' as $$
  select case when p_by is not distinct from p_me then null
    when exists (select 1 from public.workspace_memberships m where m.workspace_id = p_workspace_id and m.user_id = p_by) then p_by::text
    else 'platform' end
$$;

-- The published look and the caller's own draft, in one reading. Nobody else's draft is ever in it.
create function public.workspace_look_open(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); look jsonb; live jsonb; d app_private.branding_drafts%rowtype;
begin
  if me is null or not coalesce(app_private.has_workspace_access(p_workspace_id, 'manage_branding'), false) then
    raise exception using errcode = '42501', message = 'not_permitted'; end if;
  look := app_private.look_read(p_workspace_id, me);
  live := app_private.look_branding_parts(app_private.look_branding_published(p_workspace_id));
  select * into d from app_private.branding_drafts x where x.workspace_id = p_workspace_id and x.author = me;
  return look || jsonb_build_object('at', statement_timestamp(),
    'parts', (select coalesce(jsonb_object_agg(p.part, jsonb_build_object('v', p.version, 'at', p.published_at,
        'by', app_private.look_by(p_workspace_id, me, p.published_by))), '{}'::jsonb)
      from app_private.workspace_look_parts p where p.workspace_id = p_workspace_id and p.part = any(app_private.look_own_parts())),
    'draft', (select coalesce(jsonb_object_agg(t.key, jsonb_build_object('seen', t.value::bigint, 'to',
        case when t.key not like 'img:%' then app_private.look_branding_parts(d.fields)->>t.key
          when jsonb_typeof(d.fields->substr(t.key, 5)) = 'object' then left(md5(d.fields->substr(t.key, 5)->>'object'), 12) end)), '{}'::jsonb)
      from jsonb_each_text(coalesce(d.touched, '{}'::jsonb)) t
      where t.key = any(app_private.look_own_parts()) and (app_private.look_branding_parts(d.fields)->>t.key) is distinct from coalesce(live->>t.key, '')));
end $$;

-- The same publishing as the platform's, for the seven parts. What was published is no longer a draft.
create function public.workspace_look_change(p_workspace_id uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); answer jsonb;
begin
  if me is null or not coalesce(app_private.has_workspace_access(p_workspace_id, 'manage_branding'), false)
    or jsonb_typeof(p_changes) = 'object' and exists (select 1 from jsonb_object_keys(p_changes) k where not k = any(app_private.look_own_parts())) then
    raise exception using errcode = '42501', message = 'not_permitted'; end if;
  answer := app_private.look_change(p_workspace_id, me, p_changes, p_seen);
  if answer->>'status' = 'ok' then
    update app_private.branding_drafts d set touched = d.touched - (select array_agg(k) from jsonb_object_keys(p_changes) k),
        base = app_private.look_versions(p_workspace_id), revision = d.revision + 1
      where d.workspace_id = p_workspace_id and d.author = me;
  end if;
  return answer || (select coalesce(jsonb_object_agg(l.key, (select coalesce(jsonb_agg(o || jsonb_build_object('by', app_private.look_by(p_workspace_id, me, (o->>'by')::uuid))), '[]'::jsonb)
      from jsonb_array_elements(l.value) o where o->>'part' = any(app_private.look_own_parts()))), '{}'::jsonb)
    from jsonb_each(answer) l where l.key in ('kept', 'parts'));
end $$;

-- Keeps the caller's changes for later: these parts and no others, each with the version it was changed over. An empty
-- list forgets the draft. A picture is "put" when it was sent and checked before; it then already is in the draft.
grant create on schema app_private to branding_definer;
grant branding_definer to postgres;
grant execute on function app_private.look_own_parts() to branding_definer;
set role branding_definer;
create function app_private.look_keep(p_workspace_id uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me uuid := app_private.branding_actor_id(); d app_private.branding_drafts%rowtype; live jsonb; next jsonb; k text; v jsonb; marks jsonb := '{}';
  bare constant jsonb := '{"name":{"ar":"","en":""},"bannerAlt":{"ar":"","en":""},"color":"#0071E3"}';
begin
  if current_setting('role', true) is distinct from 'authenticated' or me is null
    or not coalesce(app_private.has_workspace_access(p_workspace_id, 'manage_branding'), false)
    or jsonb_typeof(p_changes) = 'object' and exists (select 1 from jsonb_object_keys(p_changes) x where not x = any(app_private.look_own_parts())) then
    raise exception using errcode = '42501', message = 'not_permitted'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or jsonb_typeof(p_seen) is distinct from 'object'
    or exists (select 1 from jsonb_each(p_seen) s where jsonb_typeof(s.value) <> 'number' or s.value::text !~ '^\d{1,15}$') then return '{"status":"invalid_input"}'::jsonb; end if;
  d := app_private.branding_draft_mine(p_workspace_id, me, true);
  if exists (select 1 from app_private.branding_gc_claims g where g.workspace_id = p_workspace_id and g.lease_until > statement_timestamp()) then
    raise exception using errcode = '40001', message = 'branding_deletion_in_progress'; end if;
  live := coalesce(app_private.look_branding_published(p_workspace_id), bare);
  next := d.fields;
  foreach k in array app_private.look_own_parts() loop
    v := p_changes->k;
    if v is null then
      next := app_private.branding_part_from(next, k, live);
      continue;
    elsif k like 'img:%' then
      if v = 'null'::jsonb then next := next - substr(k, 5);
      elsif v <> '"put"'::jsonb then return '{"status":"invalid_input"}'::jsonb;
      elsif not d.touched ? k or jsonb_typeof(d.fields->substr(k, 5)) is distinct from 'object' then return '{"status":"missing_picture"}'::jsonb;
      end if;
    elsif jsonb_typeof(v) <> 'string' or char_length(v#>>'{}') > 1000 or k = 'colour' and v#>>'{}' !~ '^#[0-9A-Fa-f]{6}$' then
      return '{"status":"invalid_input"}'::jsonb;
    else
      next := jsonb_set(next, case k when 'colour' then '{color}' when 'nameEn' then '{name,en}' when 'nameAr' then '{name,ar}'
        when 'altEn' then '{bannerAlt,en}' else '{bannerAlt,ar}' end::text[], v);
    end if;
    marks := marks || jsonb_build_object(k, coalesce((p_seen->>k)::bigint, 0));
  end loop;
  update app_private.branding_drafts x set fields = next, touched = marks, revision = x.revision + 1, updated_by = me, updated_at = statement_timestamp()
    where x.workspace_id = p_workspace_id and x.author = me;
  return '{"status":"ok"}'::jsonb;
end $$;
revoke all on function app_private.look_keep(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function app_private.look_keep(uuid, jsonb, jsonb) to authenticated, postgres;
reset role;
revoke branding_definer from postgres;
revoke create on schema app_private from branding_definer;
create function public.workspace_look_keep(p_workspace_id uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language sql set search_path to '' as $$ select app_private.look_keep(p_workspace_id, p_changes, p_seen) $$;

-- The published logo and banner of an own workspace, for who may change them. Only what is published now: no list, no
-- earlier picture, nobody's draft.
create function app_private.look_picture_read_allowed(p_bucket_id text, p_object_name text) returns boolean
language sql stable security definer set search_path to '' as $$
  select p_bucket_id = 'branding-validated' and current_setting('role', true) = 'authenticated' and exists (
    select 1 from app_private.branding_published_assets a
      join app_private.branding_current_publications c on c.workspace_id = a.workspace_id and c.version_id = a.version_id
      where a.bucket_id = p_bucket_id and a.object_name = p_object_name and app_private.has_workspace_access(a.workspace_id, 'manage_branding'))
$$;
create policy branding_owner_published_asset_read on storage.objects for select to authenticated
  using (bucket_id = 'branding-validated' and app_private.look_picture_read_allowed(bucket_id, name));

revoke all on function app_private.look_own_parts(), app_private.look_by(uuid, uuid, uuid), app_private.look_picture_read_allowed(text, text),
  public.workspace_look_open(uuid), public.workspace_look_change(uuid, jsonb, jsonb), public.workspace_look_keep(uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function app_private.look_own_parts() to branding_definer;
grant execute on function app_private.look_picture_read_allowed(text, text), public.workspace_look_open(uuid),
  public.workspace_look_change(uuid, jsonb, jsonb), public.workspace_look_keep(uuid, jsonb, jsonb) to authenticated;
notify pgrst, 'reload schema';
