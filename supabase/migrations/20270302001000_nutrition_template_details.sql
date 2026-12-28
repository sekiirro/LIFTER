-- What a coach says about a template: goal, tags, favourite, use, a new name, and bringing it back.

create table public.nutrition_template_details (
  workspace_id uuid not null,
  template_id uuid not null,
  goal text check (goal in ('cut', 'bulk', 'maintain', 'recomp')),
  tags text[] not null default '{}' check (pg_catalog.cardinality(tags) <= 12),
  revision integer not null default 1 check (revision > 0),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (workspace_id, template_id),
  foreign key (workspace_id, template_id) references public.nutrition_workspace_templates(workspace_id, id) on delete restrict
);
create table public.nutrition_template_favourites (
  workspace_id uuid not null,
  template_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (workspace_id, template_id, user_id),
  foreign key (workspace_id, template_id) references public.nutrition_workspace_templates(workspace_id, id) on delete restrict
);
-- One row per use. No client is recorded: "used 14 times" is all the library needs.
create table public.nutrition_template_uses (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  template_id uuid not null,
  used_by uuid not null references auth.users(id) on delete restrict,
  used_at timestamptz not null default pg_catalog.clock_timestamp(),
  -- One confirmed press is one use, however many times it is sent.
  operation_key uuid not null unique,
  foreign key (workspace_id, template_id) references public.nutrition_workspace_templates(workspace_id, id) on delete restrict
);
create index nutrition_template_uses_template_idx on public.nutrition_template_uses(workspace_id, template_id, used_at desc);

do $$ declare t text; begin
  foreach t in array array['nutrition_template_details', 'nutrition_template_favourites', 'nutrition_template_uses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy nutrition_template_details_scope_read on public.nutrition_template_details
  for select to authenticated using ((select app_private.has_workspace_access(workspace_id, 'coaching_work')));
create policy nutrition_template_uses_scope_read on public.nutrition_template_uses
  for select to authenticated using ((select app_private.has_workspace_access(workspace_id, 'coaching_work')));
create policy nutrition_template_favourites_own_read on public.nutrition_template_favourites
  for select to authenticated using (user_id = (select auth.uid()) and (select app_private.has_workspace_access(workspace_id, 'coaching_work')));

-- The identity guard refuses any change that is not a new version or a retirement. Two more are now allowed,
-- each on its own: a new name with the same version, and a retired template made active again.
create or replace function app_private.nutrition_template_guard_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'nutrition_template_restricted' using errcode = '23503';
  end if;
  if tg_table_name = 'nutrition_global_templates' then
    if (new.id, new.created_by, new.created_at) is distinct from (old.id, old.created_by, old.created_at) then
      raise exception 'nutrition_template_identity_immutable' using errcode = '23514';
    end if;
  else
    if (new.workspace_id, new.id, new.created_by, new.created_at, new.origin_global_template_id, new.origin_global_template_version)
      is distinct from (old.workspace_id, old.id, old.created_by, old.created_at, old.origin_global_template_id, old.origin_global_template_version) then
      raise exception 'nutrition_template_identity_immutable' using errcode = '23514';
    end if;
    if length(pg_catalog.btrim(new.display_name)) = 0 then
      raise exception 'invalid_nutrition_template' using errcode = '22023';
    end if;
    -- NEW: a name alone.
    if new.display_name is distinct from old.display_name and old.status = 'active'
      and (new.status, new.current_version, new.retired_at) is not distinct from (old.status, old.current_version, old.retired_at) then
      return new;
    end if;
    -- NEW: back from the archive, exactly as it was.
    if old.status = 'retired' and new.status = 'active' and new.retired_at is null
      and (new.current_version, new.display_name) is not distinct from (old.current_version, old.display_name) then
      return new;
    end if;
  end if;

  if new.status = old.status and new.retired_at is not distinct from old.retired_at then
    if old.status <> 'active' or new.current_version <> old.current_version + 1 then
      raise exception 'nutrition_template_version_conflict' using errcode = '40001';
    end if;
  elsif old.status = 'active' and new.status = 'retired' and new.retired_at is not null and new.current_version = old.current_version then
    if tg_table_name = 'nutrition_workspace_templates' then
      if new.display_name is distinct from old.display_name then
        raise exception 'nutrition_template_retire_changed_name' using errcode = '23514';
      end if;
    end if;
  else
    raise exception 'nutrition_template_state_conflict' using errcode = '40001';
  end if;
  return new;
end $$;

-- The audit list names every nutrition action it accepts. Two are added; nothing else in the function changes.
do $$
declare
  body text := pg_catalog.pg_get_functiondef('app_private.f18_audit_allowlist_guard()'::regprocedure);
  keys constant text := $a$    when 'template.nutrition_workspace_retired' then array['version']$a$;
  places constant text := $a$'template.nutrition_workspace_retired')$a$;
begin
  if pg_catalog.array_length(pg_catalog.string_to_array(body, keys), 1) <> 2 or pg_catalog.array_length(pg_catalog.string_to_array(body, places), 1) <> 2 then
    raise exception 'f18_audit_allowlist_guard is not the reviewed version';
  end if;
  body := replace(body, keys, keys || $a$
    when 'template.nutrition_workspace_restored' then array['version']
    when 'template.nutrition_details_changed' then array['version']$a$);
  execute replace(body, places, $a$'template.nutrition_workspace_retired',
                        'template.nutrition_workspace_restored', 'template.nutrition_details_changed')$a$);
end $$;

create function public.set_nutrition_template_details(
  p_workspace_id uuid, p_template_id uuid, p_expected_revision integer, p_name text, p_goal text, p_tags text[]
) returns integer language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); root public.nutrition_workspace_templates%rowtype; current_revision integer; clean text[];
begin
  if actor is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct pg_catalog.btrim(t) order by pg_catalog.btrim(t)), '{}') into clean
    from unnest(coalesce(p_tags, '{}')) t where pg_catalog.btrim(t) <> '';
  if p_name is null or length(pg_catalog.btrim(p_name)) not between 1 and 200
    or (p_goal is not null and p_goal not in ('cut', 'bulk', 'maintain', 'recomp'))
    or pg_catalog.cardinality(clean) > 12 or exists (select 1 from unnest(clean) t where length(t) > 24) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select * into root from public.nutrition_workspace_templates where workspace_id = p_workspace_id and id = p_template_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if root.status <> 'active' then raise exception 'archived' using errcode = '55000'; end if;
  select revision into current_revision from public.nutrition_template_details where workspace_id = p_workspace_id and template_id = p_template_id;
  -- Two coaches editing at once: the second one is told, not overwritten.
  if coalesce(current_revision, 0) <> coalesce(p_expected_revision, 0) then raise exception 'stale_version' using errcode = '40001'; end if;
  if root.display_name <> pg_catalog.btrim(p_name) then
    update public.nutrition_workspace_templates set display_name = pg_catalog.btrim(p_name) where workspace_id = p_workspace_id and id = p_template_id;
  end if;
  insert into public.nutrition_template_details(workspace_id, template_id, goal, tags, updated_by)
    values (p_workspace_id, p_template_id, p_goal, clean, actor)
    on conflict (workspace_id, template_id) do update set goal = excluded.goal, tags = excluded.tags, updated_by = actor,
      revision = public.nutrition_template_details.revision + 1, updated_at = pg_catalog.clock_timestamp()
    returning revision into current_revision;
  perform app_private.nutrition_template_write_audit(actor, 'template.nutrition_details_changed', 'nutrition_workspace_templates', p_template_id, p_workspace_id, '{}'::jsonb);
  return current_revision;
end $$;

create function public.set_nutrition_template_favourite(p_workspace_id uuid, p_template_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work')
    or not exists (select 1 from public.nutrition_workspace_templates where workspace_id = p_workspace_id and id = p_template_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_on then
    insert into public.nutrition_template_favourites(workspace_id, template_id, user_id) values (p_workspace_id, p_template_id, actor) on conflict do nothing;
  else
    delete from public.nutrition_template_favourites where workspace_id = p_workspace_id and template_id = p_template_id and user_id = actor;
  end if;
end $$;

create function public.record_nutrition_template_use(p_workspace_id uuid, p_template_id uuid, p_operation_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work')
    or not exists (select 1 from public.nutrition_workspace_templates where workspace_id = p_workspace_id and id = p_template_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_operation_key is null then raise exception 'invalid_input' using errcode = '22023'; end if;
  insert into public.nutrition_template_uses(workspace_id, template_id, used_by, operation_key)
    values (p_workspace_id, p_template_id, actor, p_operation_key) on conflict (operation_key) do nothing;
end $$;

create function public.restore_nutrition_workspace_template(p_workspace_id uuid, p_template_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); root public.nutrition_workspace_templates%rowtype;
begin
  if actor is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into root from public.nutrition_workspace_templates where workspace_id = p_workspace_id and id = p_template_id for update;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if root.status = 'active' then return; end if;
  update public.nutrition_workspace_templates set status = 'active', retired_at = null where workspace_id = p_workspace_id and id = p_template_id;
  perform app_private.nutrition_template_write_audit(actor, 'template.nutrition_workspace_restored', 'nutrition_workspace_templates', p_template_id, p_workspace_id,
    pg_catalog.jsonb_build_object('version', root.current_version));
end $$;

do $$ declare f text; begin
  foreach f in array array['set_nutrition_template_details(uuid,uuid,integer,text,text,text[])', 'set_nutrition_template_favourite(uuid,uuid,boolean)',
    'record_nutrition_template_use(uuid,uuid,uuid)', 'restore_nutrition_workspace_template(uuid,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, service_role';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
