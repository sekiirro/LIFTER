-- One published look per workspace, changed part by part.
-- Until now the owner's branding and the platform's theme each kept a colour, and the theme's always won. Publishing from
-- the studio or from Workspaces also published whatever the workspace owner had left in the one shared draft.
-- Now: every published part has its own version and says who published it; one function writes all of them, together or
-- not at all, into the same tables every page already reads; and a draft belongs to the person who wrote it.
-- Nothing is deleted. Published names, colours, pictures and their history stay as they are.

create table app_private.workspace_look_parts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  part text not null check (part in ('colour','corners','tone','signin','nameEn','nameAr','altEn','altAr','img:logo','img:banner',
    'img:mascot','img:chef-d1-prep','img:chef-d2-start','img:chef-d3-secret','img:chef-d4-taste','img:chef-d5-almost',
    'img:chef-ready','img:chef-burnt','img:login-coach')),
  version bigint not null default 1 check (version > 0),
  -- Not a reference: an account that is deleted later must not hold this back.
  published_by uuid,
  published_at timestamptz not null default statement_timestamp(),
  primary key (workspace_id, part)
);
create index workspace_look_parts_newest on app_private.workspace_look_parts (workspace_id, published_at desc);
alter table app_private.workspace_look_parts enable row level security;
alter table app_private.workspace_look_parts force row level security;
revoke all on app_private.workspace_look_parts from public, anon, authenticated, service_role;
grant select on app_private.workspace_look_parts to branding_definer;
create policy branding_definer_internal on app_private.workspace_look_parts for select to branding_definer using (true);

-- The parts of a branding record, as plain words that can be compared. A picture is its stored object.
create function app_private.look_branding_parts(p_fields jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select jsonb_build_object('colour', upper(coalesce(p_fields->>'color', '')),
    'nameEn', btrim(coalesce(p_fields#>>'{name,en}', '')), 'nameAr', btrim(coalesce(p_fields#>>'{name,ar}', '')),
    'altEn', btrim(coalesce(p_fields#>>'{bannerAlt,en}', '')), 'altAr', btrim(coalesce(p_fields#>>'{bannerAlt,ar}', '')),
    'img:logo', coalesce(p_fields#>>'{logo,object}', ''), 'img:banner', coalesce(p_fields#>>'{banner,object}', ''))
$$;
create function app_private.look_branding_published(p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select v.fields from app_private.branding_current_publications c
    join app_private.branding_published_versions v on v.workspace_id = c.workspace_id and v.id = c.version_id
    where c.workspace_id = p_workspace_id
$$;
create function app_private.look_versions(p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(p.part, p.version), '{}'::jsonb) from app_private.workspace_look_parts p where p.workspace_id = p_workspace_id
$$;
-- Publishing in one workspace happens one after the other.
create function app_private.look_lock(p_workspace_id uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  perform 1 from public.workspaces w where w.id = p_workspace_id for no key update;
  return found;
end $$;

-- What is published today, with one version each.
insert into app_private.workspace_look_parts (workspace_id, part, published_by, published_at)
  select c.workspace_id, x.key, v.published_by, coalesce(v.published_at, statement_timestamp())
  from app_private.branding_current_publications c
  join app_private.branding_published_versions v on v.workspace_id = c.workspace_id and v.id = c.version_id
  cross join lateral jsonb_each_text(app_private.look_branding_parts(v.fields)) x
  where x.value <> '';
insert into app_private.workspace_look_parts (workspace_id, part, published_by, published_at)
  select t.workspace_id, x.part, t.published_by, t.published_at
  from app_private.po_theme_publications t cross join (values ('colour'), ('corners'), ('tone')) x(part)
  on conflict (workspace_id, part) do update set published_by = excluded.published_by, published_at = excluded.published_at
    where excluded.published_at >= app_private.workspace_look_parts.published_at;
insert into app_private.workspace_look_parts (workspace_id, part, published_at)
  select l.workspace_id, 'signin', l.published_at from app_private.po_login_publications l;
insert into app_private.workspace_look_parts (workspace_id, part, published_at)
  select a.workspace_id, 'img:' || a.slot, coalesce(t.published_at, statement_timestamp())
  from app_private.po_theme_asset_publications a left join app_private.po_theme_publications t on t.workspace_id = a.workspace_id;

-- The only function that changes what is published. The caller has checked who is asking and holds look_lock.
-- p_changes: {part: text} for words and choices, {part: {bucket, object, content_type, byte_size, ...}} or null for pictures.
create function app_private.look_write(p_workspace_id uuid, p_actor uuid, p_changes jsonb, p_preset text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare
  v_old jsonb := app_private.look_branding_published(p_workspace_id);
  v_new jsonb; v_name text; v_id uuid; v_key text; v_alt text[]; v_changed boolean;
  t app_private.po_theme_publications%rowtype; n app_private.po_theme_publications%rowtype;
  v_was jsonb; v_style text; v_put text[]; v_drop text[];
begin
  if p_changes = '{}'::jsonb then return; end if;
  select w.name into v_name from public.workspaces w where w.id = p_workspace_id;
  select * into t from app_private.po_theme_publications x where x.workspace_id = p_workspace_id;

  if p_changes ?| array['colour','nameEn','nameAr','altEn','altAr','img:logo','img:banner'] then
    v_new := coalesce(v_old, jsonb_build_object('name', jsonb_build_object('ar', v_name, 'en', v_name),
      'color', coalesce(t.color, '#0071E3'), 'bannerAlt', jsonb_build_object('ar', '', 'en', '')));
    if jsonb_typeof(v_new->'bannerAlt') is distinct from 'object' then v_new := v_new || '{"bannerAlt":{"ar":"","en":""}}'::jsonb; end if;
    if p_changes ? 'colour' then v_new := jsonb_set(v_new, '{color}', to_jsonb(upper(p_changes->>'colour'))); end if;
    if p_changes ? 'nameEn' then v_new := jsonb_set(v_new, '{name,en}', to_jsonb(btrim(p_changes->>'nameEn'))); end if;
    if p_changes ? 'nameAr' then v_new := jsonb_set(v_new, '{name,ar}', to_jsonb(btrim(p_changes->>'nameAr'))); end if;
    if p_changes ? 'altEn' then v_new := jsonb_set(v_new, '{bannerAlt,en}', to_jsonb(btrim(p_changes->>'altEn'))); end if;
    if p_changes ? 'altAr' then v_new := jsonb_set(v_new, '{bannerAlt,ar}', to_jsonb(btrim(p_changes->>'altAr'))); end if;
    foreach v_key in array array['logo','banner'] loop
      if p_changes ? ('img:' || v_key) then
        v_new := v_new - v_key;
        if jsonb_typeof(p_changes->('img:' || v_key)) = 'object' then v_new := v_new || jsonb_build_object(v_key, p_changes->('img:' || v_key)); end if;
      end if;
    end loop;
    -- One language is enough. With neither, the workspace's own name is written.
    if btrim(v_new#>>'{name,en}') = '' and btrim(v_new#>>'{name,ar}') = '' then
      v_new := jsonb_set(v_new, '{name}', jsonb_build_object('ar', v_name, 'en', v_name)); end if;
    if jsonb_typeof(v_new->'banner') = 'object' then
      v_alt := array[nullif(btrim(v_new#>>'{bannerAlt,ar}'), ''), nullif(btrim(v_new#>>'{bannerAlt,en}'), '')];
      if v_alt[1] is null and v_alt[2] is null then raise exception using errcode = '22023', message = 'branding_banner_alt_required'; end if;
      v_new := jsonb_set(v_new, '{bannerAlt}', jsonb_build_object('ar', coalesce(v_alt[1], v_alt[2]), 'en', coalesce(v_alt[2], v_alt[1])));
    end if;
    foreach v_key in array array['logo','banner'] loop
      if jsonb_typeof(v_new->v_key) = 'object' then
        perform app_private.branding_gc_lock_object(v_new#>>array[v_key, 'bucket'], v_new#>>array[v_key, 'object']);
        if exists (select 1 from app_private.branding_gc_claims g where g.bucket_id = v_new#>>array[v_key, 'bucket']
            and g.object_name = v_new#>>array[v_key, 'object'] and g.lease_until > statement_timestamp()) then
          raise exception using errcode = '40001', message = 'branding_deletion_in_progress'; end if;
      end if;
    end loop;
    if exists (select 1 from app_private.branding_gc_claims g where g.workspace_id = p_workspace_id and g.lease_until > statement_timestamp()) then
      raise exception using errcode = '40001', message = 'branding_deletion_in_progress'; end if;
    if v_new is distinct from v_old then
      v_id := extensions.gen_random_uuid();
      insert into app_private.branding_published_versions (workspace_id, id, sequence, fields, published_by, published_at)
        select p_workspace_id, v_id, coalesce(max(v.sequence), 0) + 1, v_new, p_actor, statement_timestamp()
        from app_private.branding_published_versions v where v.workspace_id = p_workspace_id;
      insert into app_private.branding_published_assets (workspace_id, version_id, slot, bucket_id, object_name, content_type, byte_size)
        select p_workspace_id, v_id, k.slot, v_new->k.slot->>'bucket', v_new->k.slot->>'object', v_new->k.slot->>'content_type', (v_new->k.slot->>'byte_size')::bigint
        from (values ('logo'), ('banner')) k(slot) where jsonb_typeof(v_new->k.slot) = 'object';
      insert into app_private.branding_current_publications (workspace_id, version_id) values (p_workspace_id, v_id)
        on conflict (workspace_id) do update set version_id = excluded.version_id;
      -- Only the current version is kept. Its predecessors go once no picture of theirs is left for the clean-up to delete.
      delete from app_private.branding_published_assets s using app_private.branding_published_assets a
        where s.workspace_id = p_workspace_id and s.version_id <> v_id and a.workspace_id = p_workspace_id and a.version_id = v_id
          and a.bucket_id = s.bucket_id and a.object_name = s.object_name;
      delete from app_private.branding_published_versions v where v.workspace_id = p_workspace_id and v.id <> v_id
        and not exists (select 1 from app_private.branding_published_assets a where a.workspace_id = v.workspace_id and a.version_id = v.id);
      -- A draft that did not change a picture follows it at once. Otherwise it would keep a replaced file from being cleaned up.
      foreach v_key in array array['logo','banner'] loop
        update app_private.branding_drafts d set fields = (d.fields - v_key) || case when v_new ? v_key then jsonb_build_object(v_key, v_new->v_key) else '{}'::jsonb end
          where d.workspace_id = p_workspace_id and not d.touched ? ('img:' || v_key) and d.fields->v_key is distinct from v_new->v_key;
      end loop;
    end if;
  end if;

  if p_changes ?| array['colour','corners','tone'] then
    n.color := upper(coalesce(p_changes->>'colour', t.color, v_new->>'color', v_old->>'color', '#0071E3'));
    n.corner_style := coalesce(p_changes->>'corners', t.corner_style, 'standard');
    n.background_tone := coalesce(p_changes->>'tone', t.background_tone, 'neutral');
    n.preset_id := case when p_preset is not null and app_private.po_theme_preset_valid(p_preset) then p_preset
      when n.color = '#0071E3' then 'lifter' when n.color = t.color then t.preset_id else 'custom' end;
    v_changed := t.workspace_id is null or (n.color, n.corner_style, n.background_tone) is distinct from (t.color, t.corner_style, t.background_tone);
    if v_changed then
      insert into app_private.po_theme_publications as p (workspace_id, sequence, preset_id, color, corner_style, background_tone, published_by)
        values (p_workspace_id, 1, n.preset_id, n.color, n.corner_style, n.background_tone, p_actor)
        on conflict (workspace_id) do update set sequence = p.sequence + 1, preset_id = excluded.preset_id, color = excluded.color,
          corner_style = excluded.corner_style, background_tone = excluded.background_tone, published_by = excluded.published_by,
          published_at = statement_timestamp() returning sequence into n.sequence;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
        values (p_actor, 'po_theme.published', 'po_theme_publications', p_workspace_id, p_workspace_id, jsonb_build_object(
          'sequence', n.sequence, 'preset_id', n.preset_id, 'corner_style', n.corner_style, 'background_tone', n.background_tone,
          'before', jsonb_build_object('color', coalesce(t.color, v_old->>'color', '#0071E3'), 'preset_id', t.preset_id,
            'corner_style', coalesce(t.corner_style, 'standard'), 'background_tone', coalesce(t.background_tone, 'neutral')),
          'after', jsonb_build_object('color', n.color, 'preset_id', n.preset_id, 'corner_style', n.corner_style, 'background_tone', n.background_tone)));
    end if;
  end if;

  select coalesce(array_agg(substr(k.key, 5)) filter (where jsonb_typeof(k.value) = 'object'), '{}'),
      coalesce(array_agg(substr(k.key, 5)) filter (where jsonb_typeof(k.value) <> 'object'), '{}') into v_put, v_drop
    from jsonb_each(p_changes) k where k.key like 'img:%' and k.key not in ('img:logo', 'img:banner');
  if cardinality(v_put) + cardinality(v_drop) > 0 then
    select coalesce(jsonb_object_agg(a.slot, a.object_name), '{}'::jsonb) into v_was from app_private.po_theme_asset_publications a where a.workspace_id = p_workspace_id;
    delete from app_private.po_theme_asset_publications a where a.workspace_id = p_workspace_id and a.slot = any(v_put || v_drop);
    insert into app_private.po_theme_asset_publications (workspace_id, slot, bucket, object_name, content_type, byte_size, width, height)
      select p_workspace_id, s, i->>'bucket', i->>'object', i->>'content_type', (i->>'byte_size')::bigint, (i->>'width')::integer, (i->>'height')::integer
      from unnest(v_put) s cross join lateral (select p_changes->('img:' || s) as i) x;
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (p_actor, 'po_assets.published', 'po_theme_asset_publications', p_workspace_id, p_workspace_id, jsonb_build_object(
        'count', (select count(*) from app_private.po_theme_asset_publications a where a.workspace_id = p_workspace_id),
        'added', (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from unnest(v_put) x where not v_was ? x),
        'replaced', (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from unnest(v_put) x where v_was ? x),
        'removed', (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from unnest(v_drop) x where v_was ? x)));
  end if;

  if p_changes ? 'signin' then
    select l.style into v_style from app_private.po_login_publications l where l.workspace_id = p_workspace_id;
    insert into app_private.po_login_publications (workspace_id, style) values (p_workspace_id, p_changes->>'signin')
      on conflict (workspace_id) do update set style = excluded.style, published_at = statement_timestamp();
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (p_actor, 'po_login.published', 'po_login_publications', p_workspace_id, p_workspace_id,
        jsonb_build_object('style', p_changes->>'signin', 'before', coalesce(v_style, 'smoke'), 'after', p_changes->>'signin'));
  end if;
  if exists (select 1 from app_private.po_login_publications l where l.workspace_id = p_workspace_id and l.style = 'coach')
    and not exists (select 1 from app_private.po_theme_asset_publications a where a.workspace_id = p_workspace_id and a.slot = 'login-coach') then
    raise exception using errcode = '22023', message = 'login_coach_asset_required';
  end if;

  insert into app_private.workspace_look_parts as p (workspace_id, part, published_by)
    select p_workspace_id, k, p_actor from jsonb_object_keys(p_changes) k
    on conflict (workspace_id, part) do update set version = p.version + 1, published_by = excluded.published_by, published_at = statement_timestamp();
end $$;

-- Two colours for one workspace: the one that was published last is the colour, everywhere.
do $$ declare r record; begin
  for r in select t.workspace_id, case when t.published_at >= coalesce(v.published_at, '-infinity') then t.color else v.fields->>'color' end as colour,
      case when t.published_at >= coalesce(v.published_at, '-infinity') then t.published_by else v.published_by end as who
    from app_private.po_theme_publications t
    left join app_private.branding_current_publications c on c.workspace_id = t.workspace_id
    left join app_private.branding_published_versions v on v.workspace_id = c.workspace_id and v.id = c.version_id
    where upper(coalesce(v.fields->>'color', '')) <> upper(t.color)
  loop perform app_private.look_write(r.workspace_id, r.who, jsonb_build_object('colour', r.colour)); end loop;
end $$;

-- ------------------------------------------------------------------ drafts
-- A draft belongs to its author. `touched` names the parts the author changed, with the published version each was changed
-- over; everything else in the row is only what was published when the author last looked.
alter table app_private.branding_drafts add column author uuid;
update app_private.branding_drafts set author = coalesce(updated_by, '00000000-0000-0000-0000-000000000000');
alter table app_private.branding_drafts alter column author set default '00000000-0000-0000-0000-000000000000', alter column author set not null,
  add column touched jsonb not null default '{}'::jsonb, add column base jsonb not null default '{}'::jsonb;
alter table app_private.branding_drafts drop constraint branding_drafts_pkey;
alter table app_private.branding_drafts add constraint branding_drafts_pkey primary key (workspace_id, author);
update app_private.branding_drafts d set base = app_private.look_versions(d.workspace_id),
  touched = (select coalesce(jsonb_object_agg(x.key, coalesce((app_private.look_versions(d.workspace_id)->>x.key)::bigint, 0)), '{}'::jsonb)
    from jsonb_each_text(app_private.look_branding_parts(d.fields)) x
    where d.revision > 0 and x.value is distinct from coalesce(app_private.look_branding_parts(app_private.look_branding_published(d.workspace_id))->>x.key, ''));

revoke all on function app_private.look_branding_parts(jsonb), app_private.look_branding_published(uuid), app_private.look_versions(uuid),
  app_private.look_lock(uuid), app_private.look_write(uuid, uuid, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function app_private.look_branding_parts(jsonb), app_private.look_branding_published(uuid), app_private.look_versions(uuid),
  app_private.look_lock(uuid), app_private.look_write(uuid, uuid, jsonb, text) to branding_definer;

grant create on schema app_private to branding_definer;
grant branding_definer to postgres;
set role branding_definer;

-- `p_fields` with one part taken from `p_from`.
create function app_private.branding_part_from(p_fields jsonb, p_part text, p_from jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case p_part
    when 'colour' then jsonb_set(p_fields, '{color}', coalesce(p_from->'color', p_fields->'color'))
    when 'nameEn' then jsonb_set(p_fields, '{name,en}', coalesce(p_from#>'{name,en}', '""'::jsonb))
    when 'nameAr' then jsonb_set(p_fields, '{name,ar}', coalesce(p_from#>'{name,ar}', '""'::jsonb))
    when 'altEn' then jsonb_set(p_fields, '{bannerAlt,en}', coalesce(p_from#>'{bannerAlt,en}', '""'::jsonb))
    when 'altAr' then jsonb_set(p_fields, '{bannerAlt,ar}', coalesce(p_from#>'{bannerAlt,ar}', '""'::jsonb))
    else (p_fields - substr(p_part, 5)) || case when jsonb_typeof(p_from->substr(p_part, 5)) = 'object'
      then jsonb_build_object(substr(p_part, 5), p_from->substr(p_part, 5)) else '{}'::jsonb end end
$$;

-- The author's own row, locked. What the author did not change follows what is published.
create function app_private.branding_draft_mine(p_workspace_id uuid, p_actor uuid, p_follow boolean) returns app_private.branding_drafts
language plpgsql security definer set search_path to '' as $$
declare d app_private.branding_drafts%rowtype; live jsonb := app_private.look_branding_published(p_workspace_id); next jsonb; k text;
  versions jsonb := app_private.look_versions(p_workspace_id);
begin
  insert into app_private.branding_drafts (workspace_id, author, base) values (p_workspace_id, p_actor, versions) on conflict do nothing;
  if found and live is not null then
    update app_private.branding_drafts x set fields = x.fields || live where x.workspace_id = p_workspace_id and x.author = p_actor; end if;
  select * into d from app_private.branding_drafts x where x.workspace_id = p_workspace_id and x.author = p_actor for update;
  if p_follow and live is not null then
    next := d.fields;
    for k in select jsonb_object_keys(app_private.look_branding_parts(live)) loop
      if not d.touched ? k then next := app_private.branding_part_from(next, k, live); end if;
    end loop;
    if app_private.look_branding_parts(next) is distinct from app_private.look_branding_parts(d.fields) or d.base is distinct from versions then
      update app_private.branding_drafts x set fields = next, base = versions,
          -- An open page of the same person shows older values, so its next save has to look again.
          revision = x.revision + (app_private.look_branding_parts(next) is distinct from app_private.look_branding_parts(d.fields))::integer
        where x.workspace_id = p_workspace_id and x.author = p_actor returning * into d;
    end if;
  end if;
  return d;
end $$;

create or replace function app_private.branding_draft_read(workspace_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare draft_row app_private.branding_drafts%rowtype; has_draft boolean; published jsonb; shown jsonb;
begin
  if current_setting('role',true) is distinct from 'authenticated'
    or not app_private.has_workspace_access(branding_draft_read.workspace_id,'manage_branding') then
    raise exception using errcode='42501',message='not_permitted';
  end if;
  select * into draft_row from app_private.branding_drafts d
    where d.workspace_id=branding_draft_read.workspace_id and d.author=app_private.branding_actor_id();
  has_draft:=found;
  select jsonb_build_object('sequence',v.sequence,'fields',jsonb_build_object(
    'name',v.fields->'name','bannerAlt',v.fields->'bannerAlt','color',v.fields->'color')) into published
  from app_private.branding_current_publications c join app_private.branding_published_versions v
    on v.workspace_id=c.workspace_id and v.id=c.version_id where c.workspace_id=branding_draft_read.workspace_id;
  shown:=case when has_draft then draft_row.fields else '{}'::jsonb end;
  return jsonb_build_object(
    'workspace_id',branding_draft_read.workspace_id,
    'revision',case when has_draft then draft_row.revision else 0 end,
    'fields',jsonb_build_object('name',shown->'name','bannerAlt',shown->'bannerAlt','color',shown->'color','logo',shown->'logo','banner',shown->'banner'),
    'touched',case when has_draft then (select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(draft_row.touched) k) else '[]'::jsonb end,
    'current_publication',published);
end $$;

-- Opening the editor. What is published now is what the author starts from.
create function app_private.branding_draft_open(p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('role',true) is distinct from 'authenticated' or app_private.branding_actor_id() is null
    or not app_private.has_workspace_access(p_workspace_id,'manage_branding') then
    raise exception using errcode='42501',message='not_permitted'; end if;
  perform app_private.branding_draft_mine(p_workspace_id,app_private.branding_actor_id(),true);
  return app_private.branding_draft_read(p_workspace_id);
end $$;

create or replace function app_private.branding_draft_asset_read_allowed(bucket text, object_name text) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare ws_id uuid;
begin
  if current_setting('role',true) is distinct from 'authenticated' or bucket is distinct from 'branding-validated' then return false; end if;
  begin ws_id:=split_part(object_name,'/',1)::uuid; exception when others then return false; end;
  return app_private.has_workspace_access(ws_id,'manage_branding') and exists (
    select 1 from app_private.branding_drafts d cross join lateral jsonb_each(d.fields) f
    where d.workspace_id=ws_id and d.author=app_private.branding_actor_id() and f.key in ('logo','banner')
      and f.value->>'bucket'=bucket and f.value->>'object'=object_name
  );
end $$;

-- Which parts now differ from the row, each with the version it was changed over. A part put back is no longer a change.
create function app_private.branding_touch(d app_private.branding_drafts, p_next jsonb) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(n.key, coalesce(d.touched->n.key, d.base->n.key, '0'::jsonb)), '{}'::jsonb)
  from jsonb_each_text(app_private.look_branding_parts(p_next)) n
  where (d.touched ? n.key or n.value is distinct from (app_private.look_branding_parts(d.fields)->>n.key))
    and n.value is distinct from coalesce(app_private.look_branding_parts(app_private.look_branding_published(d.workspace_id))->>n.key, '')
$$;

create or replace function app_private.branding_draft_save(workspace_id uuid, expected_revision bigint, fields jsonb) returns bigint
language plpgsql security definer set search_path to '' as $$
#variable_conflict use_column
declare d app_private.branding_drafts%rowtype; next_fields jsonb; actor uuid:=app_private.branding_actor_id();
begin
  if current_setting('role',true) is distinct from 'authenticated' or actor is null
    or not app_private.has_workspace_access(workspace_id,'manage_branding') then raise exception using errcode='42501',message='not_permitted'; end if;
  d:=app_private.branding_draft_mine(branding_draft_save.workspace_id,actor,false);
  if d.revision<>expected_revision then raise exception using errcode='40001',message='stale_branding_revision'; end if;
  if exists(select 1 from app_private.branding_gc_claims g where g.workspace_id=d.workspace_id and g.lease_until>statement_timestamp()) then
    raise exception using errcode='40001',message='branding_deletion_in_progress'; end if;
  if jsonb_typeof(fields)<>'object' or fields-array['name','color','bannerAlt','logo','banner']<>'{}'::jsonb
    or jsonb_typeof(fields->'name') is distinct from 'object'
    or jsonb_typeof(fields->'name'->'ar') is distinct from 'string'
    or jsonb_typeof(fields->'name'->'en') is distinct from 'string'
    or char_length(fields->'name'->>'ar')>1000
    or char_length(fields->'name'->>'en')>1000
    or ((fields->'name'->>'ar') !~ '[^[:space:]]'
      and (fields->'name'->>'en') !~ '[^[:space:]]')
    or (fields ? 'bannerAlt' and (
      jsonb_typeof(fields->'bannerAlt') is distinct from 'object'
      or jsonb_typeof(fields->'bannerAlt'->'ar') is distinct from 'string'
      or jsonb_typeof(fields->'bannerAlt'->'en') is distinct from 'string'
      or char_length(fields->'bannerAlt'->>'ar')>1000
      or char_length(fields->'bannerAlt'->>'en')>1000
    ))
    or (fields ? 'logo' and fields->'logo'<>'null'::jsonb)
    or (fields ? 'banner' and fields->'banner'<>'null'::jsonb)
    or coalesce(fields->>'color','') !~ '^#[0-9A-Fa-f]{6}$' then raise exception using errcode='22023',message='invalid_branding_fields'; end if;
  next_fields:=d.fields||fields;
  update app_private.branding_drafts x set fields=next_fields,touched=app_private.branding_touch(d,next_fields),
      revision=x.revision+1,updated_by=actor,updated_at=statement_timestamp()
    where x.workspace_id=d.workspace_id and x.author=actor;
  return d.revision+1;
end $$;

create or replace function app_private.branding_upload_begin(workspace_id uuid, role text, expected_revision bigint) returns uuid
language plpgsql security definer set search_path to '' as $$
#variable_conflict use_column
declare d app_private.branding_drafts%rowtype; upload_id uuid:=extensions.gen_random_uuid(); object_path text; actor uuid:=app_private.branding_actor_id();
begin
  if current_setting('role',true) is distinct from 'authenticated' or actor is null or role not in ('logo','banner')
    or not app_private.has_workspace_access(workspace_id,'manage_branding') then raise exception using errcode='42501',message='not_permitted'; end if;
  d:=app_private.branding_draft_mine(branding_upload_begin.workspace_id,actor,false);
  if d.revision<>expected_revision then raise exception using errcode='40001',message='stale_branding_revision'; end if;
  if exists(select 1 from app_private.branding_gc_claims g where g.workspace_id=d.workspace_id and g.lease_until>statement_timestamp()) then
    raise exception using errcode='40001',message='branding_deletion_in_progress'; end if;
  object_path:=d.workspace_id::text||'/staging/'||upload_id::text;
  insert into app_private.branding_uploads(id,workspace_id,role,draft_revision,staging_bucket,staging_object,status,started_by)
    values(upload_id,d.workspace_id,branding_upload_begin.role,d.revision,'branding-staging',object_path,'staging',actor);
  return upload_id;
end $$;

create or replace function app_private.branding_asset_attach(upload_id uuid, expected_revision bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
#variable_conflict use_column
declare u app_private.branding_uploads%rowtype; d app_private.branding_drafts%rowtype;
  receipt app_private.branding_validation_receipts%rowtype; next_fields jsonb; actor uuid:=app_private.branding_actor_id();
begin
  if current_setting('role',true) is distinct from 'authenticated' or actor is null then
    raise exception using errcode='42501',message='not_permitted';
  end if;
  select * into u from app_private.branding_uploads where id=branding_asset_attach.upload_id for update;
  if not found or u.started_by is distinct from actor or not app_private.has_workspace_access(u.workspace_id,'manage_branding') then
    raise exception using errcode='42501',message='not_permitted';
  end if;
  select * into d from app_private.branding_drafts x where x.workspace_id=u.workspace_id and x.author=actor for update;
  if not found or d.revision<>expected_revision or u.draft_revision<>expected_revision or u.status<>'validated' then
    raise exception using errcode='40001',message='stale_branding_upload';
  end if;
  select * into receipt from app_private.branding_validation_receipts where upload_id=u.id;
  if not found or receipt.workspace_id<>u.workspace_id or receipt.staging_object<>u.staging_object
    or receipt.validated_bucket<>u.validated_bucket or receipt.validated_object<>u.validated_object
    or receipt.output_sha256<>u.validated_sha256 or receipt.output_size<>u.validated_size then
    raise exception using errcode='42501',message='not_permitted';
  end if;
  perform app_private.branding_gc_lock_object(u.validated_bucket,u.validated_object);
  if exists(select 1 from app_private.branding_gc_claims g where g.bucket_id=u.validated_bucket
      and g.object_name=u.validated_object) then
    raise exception using errcode='40001',message='branding_deletion_in_progress';
  end if;
  next_fields:=jsonb_set(d.fields,array[u.role],jsonb_build_object('bucket',u.validated_bucket,'object',u.validated_object,
    'sha256',u.validated_sha256,'byte_size',u.validated_size,'content_type',receipt.content_type),true);
  update app_private.branding_drafts x set fields=next_fields,touched=app_private.branding_touch(d,next_fields),
      revision=x.revision+1,updated_by=actor,updated_at=statement_timestamp()
    where x.workspace_id=d.workspace_id and x.author=actor;
  update app_private.branding_uploads set status='attached',updated_at=statement_timestamp() where id=u.id;
  return d.revision+1;
end $$;

create or replace function app_private.branding_asset_detach(workspace_id uuid, asset_role text, expected_revision bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare d app_private.branding_drafts%rowtype; next_fields jsonb; actor_id uuid:=app_private.branding_actor_id();
begin
  if current_setting('role',true) is distinct from 'authenticated' or actor_id is null
    or asset_role is null or asset_role not in ('logo','banner')
    or expected_revision is null
    or not app_private.has_workspace_access(workspace_id,'manage_branding') then
    raise exception using errcode='42501',message='not_permitted';
  end if;
  select * into d from app_private.branding_drafts as draft
    where draft.workspace_id=branding_asset_detach.workspace_id and draft.author=actor_id for update;
  if not found or d.revision<>expected_revision then
    raise exception using errcode='40001',message='stale_branding_revision';
  end if;
  if exists(select 1 from app_private.branding_gc_claims g where g.workspace_id=d.workspace_id and g.lease_until>statement_timestamp()) then
    raise exception using errcode='40001',message='branding_deletion_in_progress';
  end if;
  next_fields:=d.fields-asset_role;
  update app_private.branding_drafts as target
    set fields=next_fields,touched=app_private.branding_touch(d,next_fields),revision=target.revision+1,updated_by=actor_id,updated_at=statement_timestamp()
    where target.workspace_id=d.workspace_id and target.author=actor_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor_id,'branding.asset_detached','branding_drafts',d.workspace_id,d.workspace_id,
      jsonb_build_object('asset_role',asset_role,'revision',d.revision+1));
  return d.revision+1;
end $$;

-- Publishes the parts this author changed, and only those. A part somebody else published since is not written over until the
-- author has said so (p_over).
create function app_private.branding_publish_mine(p_workspace_id uuid, p_expected_revision bigint, p_over text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d app_private.branding_drafts%rowtype; actor uuid := app_private.branding_actor_id(); live jsonb; mine jsonb; was jsonb; clash jsonb; changes jsonb;
begin
  if current_setting('role', true) is distinct from 'authenticated' or actor is null
    or not app_private.has_workspace_access(p_workspace_id, 'manage_branding') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  perform app_private.look_lock(p_workspace_id);
  select * into d from app_private.branding_drafts x where x.workspace_id = p_workspace_id and x.author = actor for update;
  if not found or d.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_branding_revision'; end if;
  live := app_private.look_branding_published(p_workspace_id);
  mine := app_private.look_branding_parts(d.fields);
  was := app_private.look_branding_parts(live);
  if mine->>'nameEn' = '' and mine->>'nameAr' = '' then raise exception using errcode = '22023', message = 'branding_name_required'; end if;
  select jsonb_agg(jsonb_build_object('part', p.part, 'by', p.published_by, 'at', p.published_at) order by p.part) into clash
    from app_private.workspace_look_parts p join jsonb_each_text(d.touched) t on t.key = p.part
    where p.workspace_id = p_workspace_id and p.version > t.value::bigint and p.published_by is distinct from actor
      and mine->>p.part is distinct from was->>p.part and not p.part = any(coalesce(p_over, '{}'));
  if clash is not null then return jsonb_build_object('status', 'clash', 'parts', clash); end if;
  select coalesce(jsonb_object_agg(k, case when k like 'img:%' then coalesce(d.fields->substr(k, 5), 'null'::jsonb) else mine->k end), '{}'::jsonb) into changes
    from jsonb_object_keys(d.touched) k where live is null or mine->>k is distinct from was->>k;
  perform app_private.look_write(p_workspace_id, actor, changes);
  update app_private.branding_drafts x set touched = '{}'::jsonb, base = app_private.look_versions(p_workspace_id)
    where x.workspace_id = p_workspace_id and x.author = actor;
  return jsonb_build_object('status', 'ok', 'version', (select c.version_id from app_private.branding_current_publications c where c.workspace_id = p_workspace_id));
end $$;
create or replace function app_private.branding_publish(workspace_id uuid, expected_revision bigint) returns uuid
language plpgsql security definer set search_path to '' as $$
declare answer jsonb := app_private.branding_publish_mine(branding_publish.workspace_id, branding_publish.expected_revision, '{}');
begin
  if answer->>'status' <> 'ok' then raise exception using errcode = '40001', message = 'branding_changed_elsewhere'; end if;
  return (answer->>'version')::uuid;
end $$;
-- The author takes what is published for these parts and goes on with the rest.
create function app_private.branding_draft_take(p_workspace_id uuid, p_expected_revision bigint, p_parts text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare actor uuid := app_private.branding_actor_id(); n integer;
begin
  if current_setting('role', true) is distinct from 'authenticated' or actor is null or p_parts is null
    or not app_private.has_workspace_access(p_workspace_id, 'manage_branding') then
    raise exception using errcode = '42501', message = 'not_permitted'; end if;
  update app_private.branding_drafts x set touched = x.touched - p_parts, revision = x.revision + 1
    where x.workspace_id = p_workspace_id and x.author = actor and x.revision = p_expected_revision;
  get diagnostics n = row_count;
  if n = 0 then raise exception using errcode = '40001', message = 'stale_branding_revision'; end if;
  return app_private.branding_draft_open(p_workspace_id);
end $$;

revoke all on function app_private.branding_part_from(jsonb,text,jsonb), app_private.branding_draft_mine(uuid,uuid,boolean), app_private.branding_draft_open(uuid),
  app_private.branding_touch(app_private.branding_drafts,jsonb), app_private.branding_publish_mine(uuid,bigint,text[]),
  app_private.branding_draft_take(uuid,bigint,text[]) from public, anon, authenticated, service_role;
grant execute on function app_private.branding_draft_open(uuid), app_private.branding_publish_mine(uuid,bigint,text[]), app_private.branding_draft_take(uuid,bigint,text[]) to authenticated, postgres;
-- The one writer locks a picture against the clean-up the way the owner's publish always did.
grant execute on function app_private.branding_gc_lock_object(text,text) to postgres;
reset role;
revoke branding_definer from postgres;
revoke create on schema app_private from branding_definer;

create function public.branding_draft_open(p_workspace_id uuid) returns jsonb language sql set search_path to '' as $$ select app_private.branding_draft_open(p_workspace_id) $$;
create function public.branding_draft_publish(p_workspace_id uuid, p_expected_revision bigint, p_over text[] default '{}') returns jsonb
language sql set search_path to '' as $$ select app_private.branding_publish_mine(p_workspace_id, p_expected_revision, p_over) $$;
create function public.branding_draft_take(p_workspace_id uuid, p_expected_revision bigint, p_parts text[]) returns jsonb
language sql set search_path to '' as $$ select app_private.branding_draft_take(p_workspace_id, p_expected_revision, p_parts) $$;
revoke all on function public.branding_draft_open(uuid), public.branding_draft_publish(uuid,bigint,text[]), public.branding_draft_take(uuid,bigint,text[]) from public, anon, authenticated, service_role;
grant execute on function public.branding_draft_open(uuid), public.branding_draft_publish(uuid,bigint,text[]), public.branding_draft_take(uuid,bigint,text[]) to authenticated;

-- ------------------------------------------------------- the platform owner
create or replace function public.po_workspace_look(p_workspace_id uuid) returns jsonb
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
end $$;

-- p_changes: {part: value}. Words and choices as text; a picture is "put" (the one this person has just sent) or null.
-- p_seen: {part: version} of the page that asks. Parts somebody else published since are left alone and named in the answer;
-- if one of them is also in p_changes, nothing is written and the page asks.
create function public.po_workspace_look_change(p_workspace_id uuid, p_changes jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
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
end $$;
revoke all on function public.po_workspace_look_change(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.po_workspace_look_change(uuid, jsonb, jsonb) to authenticated;

-- The studio's earlier way of publishing, for a page that was open during the change. Same answers; it now writes only what differs.
create or replace function public.po_workspace_look_publish(p_workspace_id uuid, p_seen jsonb, p_theme jsonb, p_login text,
  p_put text[], p_drop text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare look jsonb; changes jsonb := '{}'; answer jsonb; seen jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(),false) then raise exception using errcode='42501',message='not_permitted'; end if;
  if p_seen is null or p_put is null or p_drop is null or p_put && p_drop or p_put && array['logo','banner'] or p_drop && array['logo','banner'] then
    return jsonb_build_object('status','invalid_input'); end if;
  if not app_private.look_lock(p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  look := public.po_workspace_look(p_workspace_id);
  if p_seen is distinct from jsonb_build_object('theme',look->'theme','login',look->'login','images',(
      select coalesce(jsonb_object_agg(i.key,i.value->'stamp'),'{}'::jsonb) from jsonb_each(look->'images') i where i.key not in ('logo','banner'))) then
    return jsonb_build_object('status','changed_elsewhere'); end if;
  if p_theme is not null then changes := changes || jsonb_build_object('colour',p_theme->>'color','corners',p_theme->>'corner_style','tone',p_theme->>'background_tone'); end if;
  if p_login is not null then changes := changes || jsonb_build_object('signin',p_login); end if;
  select changes || coalesce(jsonb_object_agg('img:'||x.slot, x.v),'{}'::jsonb) into changes
    from (select unnest(p_put) slot,'"put"'::jsonb v union all select unnest(p_drop),'null'::jsonb) x;
  if changes = '{}'::jsonb then return jsonb_build_object('status','ok'); end if;
  select coalesce(jsonb_object_agg(p.key, p.value->'v'),'{}'::jsonb) into seen from jsonb_each(look->'parts') p;
  answer := public.po_workspace_look_change(p_workspace_id, changes, seen);
  if answer->>'status' in ('missing_picture','login_coach_asset_required') then raise exception using errcode='22023',message=answer->>'status'; end if;
  return jsonb_build_object('status', answer->>'status');
end $$;

-- Workspaces: a new workspace, or a change from its card. It used to publish the owner's draft along with it.
create or replace function app_private.po_put_look(p_id uuid, p_name text, p_look jsonb, p_logo jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); live jsonb; t app_private.po_theme_publications%rowtype; d app_private.branding_drafts%rowtype; changes jsonb := '{}';
begin
  if p_look is not null and (coalesce(p_look->>'color', '') !~ '^#[0-9A-F]{6}$' or coalesce(p_look->>'preset', '') !~ '^[a-z0-9-]{1,40}$'
    or p_look->>'corner' is null or p_look->>'corner' not in ('tight', 'standard', 'soft') or p_look->>'tone' is null or p_look->>'tone' not in ('neutral', 'warm', 'cool'))
    then perform app_private.po_stop('invalid_input'); end if;
  if p_logo is not null and p_logo <> '"drop"'::jsonb and p_logo::text !~ '^[0-9]{1,15}$' then perform app_private.po_stop('invalid_input'); end if;
  perform app_private.look_lock(p_id);
  live := app_private.look_branding_published(p_id);
  select * into t from app_private.po_theme_publications x where x.workspace_id = p_id;
  if p_look is not null then
    if upper(coalesce(live->>'color', t.color, '')) <> p_look->>'color' then changes := changes || jsonb_build_object('colour', p_look->>'color'); end if;
    if coalesce(t.corner_style, '') <> p_look->>'corner' then changes := changes || jsonb_build_object('corners', p_look->>'corner'); end if;
    if coalesce(t.background_tone, '') <> p_look->>'tone' then changes := changes || jsonb_build_object('tone', p_look->>'tone'); end if;
  end if;
  if p_logo = '"drop"'::jsonb then
    if live ? 'logo' then changes := changes || '{"img:logo":null}'::jsonb; end if;
  elsif p_logo is not null then
    -- The number is the draft that holds the picture this person has just sent.
    select * into d from app_private.branding_drafts x where x.workspace_id = p_id and x.author = me for update;
    if not found or d.revision <> p_logo::text::bigint or jsonb_typeof(d.fields->'logo') is distinct from 'object' then
      perform app_private.po_stop('changed_elsewhere', '{"parts":["logo"]}'); end if;
    changes := changes || jsonb_build_object('img:logo', d.fields->'logo');
    update app_private.branding_drafts x set touched = x.touched - 'img:logo', revision = x.revision + 1 where x.workspace_id = p_id and x.author = me;
  end if;
  perform app_private.look_write(p_id, me, changes, case when changes ? 'colour' then p_look->>'preset' end);
end $$;

-- These wrote one half of the look, whole forms at a time. No page has used them since the studio publishes part by part.
revoke execute on function public.po_theme_draft_save(uuid, bigint, text, text, text, text), public.po_theme_publish(uuid, bigint), public.po_theme_reset(uuid),
  public.po_login_draft_save(uuid, bigint, text), public.po_login_publish(uuid), public.po_login_reset(uuid),
  public.po_theme_assets_publish(uuid), public.po_theme_assets_reset(uuid) from authenticated;

-- Settings: one page of workspaces, the ones that changed last first. No picture and no screen is read here.
create function public.po_workspace_look_list(p_query text default '', p_offset integer default 0, p_limit integer default 10, p_first uuid default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare words text[] := regexp_split_to_array(app_private.fold_name(left(coalesce(p_query, ''), 120)), '\s+'); answer jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception using errcode = '42501', message = 'not_permitted'; end if;
  if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 50 then return '{"status":"invalid_input"}'::jsonb; end if;
  with newest as (
    select distinct on (p.workspace_id) p.workspace_id, p.part, p.published_by, p.published_at from app_private.workspace_look_parts p
    order by p.workspace_id, p.published_at desc, array_position(array['colour','img:logo','img:banner','nameEn','nameAr','corners','tone','signin'], p.part) nulls last, p.part
  ), hits as materialized (
    select w.id, w.name, n.part, n.published_by, n.published_at,
      row_number() over (order by (w.id = p_first) desc nulls last, n.published_at desc nulls last, lower(w.name) collate "und-x-icu", w.id) as nth
    from public.workspaces w left join newest n on n.workspace_id = w.id
    where w.archived_at is null and not exists (select 1 from unnest(words) x where x <> '' and strpos(app_private.fold_name(w.name || ' ' || w.slug), x) = 0)
  )
  select jsonb_build_object('status', 'ok', 'total', (select count(*) from hits), 'everything', (select count(*) from public.workspaces w where w.archived_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'mark', app_private.po_workspace_mark(h.id),
        'last', case when h.part is not null then jsonb_build_object('part', h.part, 'at', h.published_at, 'mine', h.published_by = auth.uid(), 'by', h.published_by) end) order by h.nth)
      from hits h where h.nth > p_offset and h.nth <= p_offset + p_limit), '[]'::jsonb)) into answer;
  return answer;
end $$;
revoke all on function public.po_workspace_look_list(text, integer, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function public.po_workspace_look_list(text, integer, integer, uuid) to authenticated;

-- The name and the colour follow the workspace on its own sign-in page from the first day, not only once that page was changed.
create or replace function public.po_login_entry_read(token text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare result jsonb; valid_entry boolean;
begin
  -- Same single indexed lookup and response shape for valid, malformed, and unknown tokens.
  select jsonb_build_object('workspaceName',w.name,'color',coalesce(t.color,b.fields->>'color','#0071E3'),
    'art',case when l.style='coach' and a.object_name is not null then jsonb_build_object(
      'object',a.object_name,'contentType',a.content_type,'byteSize',a.byte_size) else null end),
    (e.workspace_id is not null)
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

notify pgrst, 'reload schema';
