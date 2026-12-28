-- Food Library: what the standalone library needs beyond nutrition_lab_catalogue. Additive.
--
-- 1. food_team_details      spellings, brand, kind and state a coach gives to a food of their own. The food stays with
--                           its team: nutrition_lab_catalogue offers a food to everyone only when it has a
--                           food_catalogue_details row, and only the platform owner's check creates one.
-- 2. corrected_*            a catalogue food corrected in the app. The importer reports it and leaves it alone.
-- 3. food_library_desk      the platform owner's queues, and which foods a coach may edit.
-- 4. food_library_record    one food with its evidence, history and how many plans use it (counts, never names).
-- 5. food_library_save      a new version and its details in one transaction.
-- 6. food_library_judge     checked, estimated, hidden, shown again. Platform owner only.
--
-- Rollback: supabase/cleanup/20270312001000_food_library_down.sql

create table public.food_team_details (
  food_id uuid primary key references public.foods(id) on delete restrict,
  aliases text[] not null default '{}'::text[] check (cardinality(aliases) <= 24),
  brand_ar text check (char_length(brand_ar) <= 120),
  brand_en text check (char_length(brand_en) <= 120),
  food_group text check (
    food_group is null or food_group in (
      'poultry', 'red-meat', 'processed-meat', 'fish', 'seafood', 'egg',
      'milk', 'yogurt', 'cheese', 'legume', 'protein-supplement',
      'rice-grain', 'pasta', 'bread', 'cereal', 'starchy-veg',
      'vegetable', 'fruit', 'dried-fruit', 'nut-seed', 'oil-fat',
      'snack', 'sweet', 'sauce', 'beverage', 'dish'
    )
  ),
  state text not null check (state in ('raw', 'cooked', 'dry', 'drained', 'ready')),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);
alter table public.food_team_details enable row level security;
alter table public.food_team_details force row level security;
revoke all on table public.food_team_details from public, anon, authenticated, service_role;

alter table public.food_catalogue_details
  add column corrected_version integer check (corrected_version > 0),
  add column corrected_at timestamptz,
  add column corrected_by uuid references auth.users(id) on delete restrict,
  add column shown_as text check (shown_as in ('verified', 'estimated')),
  add constraint food_catalogue_details_corrected_check check (
    (corrected_version is null) = (corrected_at is null)
    and (corrected_version is null) = (corrected_by is null)
  );
comment on column public.food_catalogue_details.corrected_version is
  'Set when the platform owner corrected this food in the app. The importer then reports the food and leaves it alone.';
comment on column public.food_catalogue_details.shown_as is
  'What a hidden food goes back to when it is shown again.';

-- Which weighing state each state belongs to. Never the other way round: a yield is never worked out.
create function app_private.food_weighing_of(p_state text)
returns text language sql immutable set search_path = '' as $$
  select case p_state
    when 'raw' then 'raw' when 'dry' then 'raw'
    when 'cooked' then 'cooked' when 'drained' then 'cooked'
    when 'ready' then 'not_applicable' end
$$;

-- May this person see this food at all? Hidden and foreign foods look exactly like missing ones.
create function app_private.food_library_may_see(p_food_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.catalog_can_read_global() and exists (
    select 1 from public.foods f
    left join public.food_catalogue_details d on d.food_id = f.id
    where f.id = p_food_id and f.lifecycle_state = 'active' and (
      app_private.is_platform_owner()
      or (d.food_id is not null and d.trust <> 'hidden')
      or (d.food_id is null and (
        f.created_by = (select auth.uid())
        or app_private.has_workspace_access(f.origin_workspace_id, 'coaching_work')
      ))
    )
  )
$$;

-- One food in the shape the Nutrition Lab reads (LabFood in lib/nutrition-lab/types.ts).
create function app_private.food_library_entry(p_food_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id, 'version', f.current_version, 'slug', d.slug,
    'names', jsonb_build_object(
      'ar', coalesce(nullif(pg_catalog.btrim(v.name_ar), ''), v.name_en, ''),
      'en', coalesce(nullif(pg_catalog.btrim(v.name_en), ''), v.name_ar, '')),
    'aliases', pg_catalog.to_jsonb(coalesce(d.aliases, t.aliases, '{}'::text[])),
    'brand', case when coalesce(d.brand_ar, d.brand_en, t.brand_ar, t.brand_en) is null then null
      else jsonb_build_object(
        'ar', coalesce(d.brand_ar, d.brand_en, t.brand_ar, t.brand_en),
        'en', coalesce(d.brand_en, d.brand_ar, t.brand_en, t.brand_ar)) end,
    'group', coalesce(d.food_group, t.food_group), 'family', d.family,
    'state', coalesce(d.state, t.state,
      case v.weighing_state when 'raw' then 'raw' when 'cooked' then 'cooked' else 'ready' end),
    'basis', v.basis,
    'per100', jsonb_build_object(
      'kcal', v.kcal::double precision, 'protein', v.protein_g::double precision,
      'carbs', v.carbohydrate_g::double precision, 'fat', v.fat_g::double precision,
      'fiber', v.fiber_g::double precision),
    'servings', coalesce((
      select pg_catalog.jsonb_agg(jsonb_build_object(
        'unitKey', u.unit_key,
        'ar', coalesce(nullif(pg_catalog.btrim(u.label_ar), ''), u.label_en, u.unit_key),
        'en', coalesce(nullif(pg_catalog.btrim(u.label_en), ''), u.label_ar, u.unit_key),
        'quantity', u.basis_qty::double precision) order by u.basis_qty, u.unit_key)
      from public.food_serving_units u
      where u.food_id = f.id and u.food_version = f.current_version), '[]'::jsonb),
    'practical', case when d.practical_step is null then null else jsonb_build_object(
      'step', d.practical_step::double precision, 'min', d.practical_min::double precision,
      'typical', d.practical_typical::double precision, 'max', d.practical_max::double precision) end,
    'contains', d.contains_flags, 'diet', d.diet_flags, 'popularity', d.popularity,
    'trust', case when d.trust = 'verified' then 'verified' else 'estimated' end,
    'note', case when d.food_id is null then jsonb_build_object(
        'ar', 'أكلة ضافها فريقك. القيم متراجعتش.',
        'en', 'Added by your team. The values were not checked.') else d.trust_note end,
    'weight', coalesce(d.search_weight, 20), 'exact', coalesce(d.exact_only, false),
    'line', d.product_line,
    'origin', case when d.source->>'kind' in ('usda', 'egypt-nni', 'manufacturer', 'label')
      then d.source->>'kind' when d.source is not null then 'database' end)
  from public.foods f
  join public.food_versions v on v.food_id = f.id and v.version = f.current_version
  left join public.food_catalogue_details d on d.food_id = f.id
  left join public.food_team_details t on t.food_id = f.id
  where f.id = p_food_id
$$;

create function public.food_library_desk()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner boolean := app_private.is_platform_owner();
begin
  if not app_private.catalog_can_read_global() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  return jsonb_build_object(
    -- Foods with no catalogue row: typed in by somebody. The owner also learns who and where from.
    'team', coalesce((
      select pg_catalog.jsonb_agg(jsonb_build_object(
        'food', app_private.food_library_entry(f.id), 'at', f.created_at,
        'mine', f.created_by = (select auth.uid()),
        'by', case when owner then (select p.display_name from public.staff_profiles p where p.user_id = f.created_by) end,
        'workspace', case when owner then (select w.name from public.workspaces w where w.id = f.origin_workspace_id) end
      ) order by f.created_at desc)
      from public.foods f
      where app_private.food_library_may_see(f.id)
        and not exists (select 1 from public.food_catalogue_details d where d.food_id = f.id)), '[]'::jsonb),
    'hidden', case when owner then coalesce((
      select pg_catalog.jsonb_agg(app_private.food_library_entry(d.food_id) order by d.slug)
      from public.food_catalogue_details d join public.foods f on f.id = d.food_id
      where d.trust = 'hidden' and f.lifecycle_state = 'active'), '[]'::jsonb) else '[]'::jsonb end,
    -- A coach's own foods stay editable by them after the owner checked them (FR-009).
    'mine', case when owner then '[]'::jsonb else coalesce((
      select pg_catalog.jsonb_agg(f.id) from public.foods f
      where f.created_by = (select auth.uid()) and app_private.food_library_may_see(f.id)), '[]'::jsonb) end
  );
end;
$$;
revoke all on function public.food_library_desk() from public, anon;
grant execute on function public.food_library_desk() to authenticated;

create function public.food_library_record(p_food_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare owner boolean := app_private.is_platform_owner(); result jsonb;
begin
  if p_food_id is null or not app_private.food_library_may_see(p_food_id) then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  select jsonb_build_object(
    'food', app_private.food_library_entry(f.id),
    'canEdit', public.catalog_can_version_food(f.id),
    'names', jsonb_build_object('ar', v.name_ar, 'en', v.name_en),
    'product', v.product_identity_norm, 'preparation', v.preparation_identity_norm,
    'revision', f.lifecycle_revision,
    'hidden', coalesce(d.trust = 'hidden', false), 'checked', d.food_id is not null,
    'variant', d.variant, 'source', d.source, 'check', d.check_meta,
    'correctedAt', d.corrected_at,
    'versions', (
      select pg_catalog.jsonb_agg(jsonb_build_object(
        'version', o.version, 'at', o.created_at,
        'by', case when owner then (select p.display_name from public.staff_profiles p where p.user_id = o.created_by) end,
        'names', jsonb_build_object('ar', o.name_ar, 'en', o.name_en), 'basis', o.basis, 'weighing', o.weighing_state,
        'per100', jsonb_build_object('kcal', o.kcal, 'protein', o.protein_g, 'carbs', o.carbohydrate_g,
          'fat', o.fat_g, 'fiber', o.fiber_g)) order by o.version desc)
      from public.food_versions o where o.food_id = f.id),
    -- Counts only, and only where this person may look: no client, plan or workspace is named.
    'usage', (
      select jsonb_build_object(
        'plans', count(distinct n.plan_id) filter (where n.source = 'plan'),
        'templates', count(distinct n.plan_id) filter (where n.source = 'template'))
      from public.nutrition_plan_facts n
      where n.foods::text like '%' || f.id::text || '%'
        and (owner or app_private.has_workspace_access(n.workspace_id, 'coaching_work')))
  ) into result
  from public.foods f
  join public.food_versions v on v.food_id = f.id and v.version = f.current_version
  left join public.food_catalogue_details d on d.food_id = f.id
  where f.id = p_food_id;
  return result;
end;
$$;
revoke all on function public.food_library_record(uuid) from public, anon;
grant execute on function public.food_library_record(uuid) to authenticated;

create function public.food_library_save(
  p_food_id uuid, p_expected_version integer, p_operation_key uuid, p_workspace_id uuid,
  p_request jsonb, p_facts jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); owner boolean := app_private.is_platform_owner();
  v_state text := p_facts ->> 'state'; v_group text := nullif(p_facts ->> 'group', '');
  v_brand_ar text := nullif(pg_catalog.btrim(p_facts ->> 'brand_ar'), '');
  v_brand_en text := nullif(pg_catalog.btrim(p_facts ->> 'brand_en'), '');
  v_aliases text[]; v_twin uuid; result jsonb; v_id uuid; v_version integer; alternatives jsonb := '[]'::jsonb;
  old_version public.food_versions%rowtype; numbers_changed boolean := false; has_details boolean := false;
begin
  -- Permission first, so nothing below can tell a stranger what exists.
  if actor is null or not app_private.catalog_can_read_global()
    or (p_food_id is null and not app_private.catalog_food_writer_authorized(actor, p_workspace_id))
    or (p_food_id is not null and not (app_private.food_library_may_see(p_food_id)
      and public.catalog_can_version_food(p_food_id))) then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  if p_facts is null or jsonb_typeof(p_facts) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_facts) k(key) where key not in ('state', 'group', 'brand_ar', 'brand_en', 'aliases'))
    or v_state is null or app_private.food_weighing_of(v_state) is null
    or app_private.food_weighing_of(v_state) is distinct from p_request ->> 'weighing_state'
    or jsonb_typeof(coalesce(p_facts -> 'aliases', '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(p_facts -> 'aliases', '[]'::jsonb)) > 24 then
    raise exception 'catalog_food_invalid' using errcode = '22023';
  end if;
  select coalesce(pg_catalog.array_agg(distinct pg_catalog.btrim(x)), '{}') into v_aliases
    from jsonb_array_elements_text(coalesce(p_facts -> 'aliases', '[]'::jsonb)) a(x)
    where pg_catalog.btrim(x) <> '' and char_length(pg_catalog.btrim(x)) <= 120
      and pg_catalog.btrim(x) is distinct from p_request ->> 'name_ar' and pg_catalog.btrim(x) is distinct from p_request ->> 'name_en';

  -- The same name, measured the same way, is the same food whatever its internal identity says. A coach is only told
  -- about foods they can see.
  select f.id into v_twin
    from public.foods f join public.food_versions v on v.food_id = f.id and v.version = f.current_version
    where f.lifecycle_state = 'active' and f.id is distinct from p_food_id
      and v.basis = p_request ->> 'basis' and v.weighing_state = p_request ->> 'weighing_state'
      and (app_private.normalize_search_text_v2(v.name_ar) = nullif(app_private.normalize_search_text_v2(p_request ->> 'name_ar'), '')
        or app_private.normalize_search_text_v2(v.name_en) = nullif(app_private.normalize_search_text_v2(p_request ->> 'name_en'), ''))
      and app_private.food_library_may_see(f.id)
    limit 1;

  -- A hidden food or another team's food may already hold this exact identity. Refusing would tell a coach it exists,
  -- and leave them no way on. Theirs becomes a food of its own; the platform owner sees both.
  if not owner and exists (
    select 1 from public.catalog_food_name_keys k
    where k.active and k.food_id is distinct from p_food_id
      and k.basis = p_request ->> 'basis' and k.weighing_state = p_request ->> 'weighing_state'
      and k.product_identity_norm = app_private.normalize_catalog_food_identity_v1(p_request ->> 'product_identity_norm')
      and k.preparation_identity_norm = app_private.normalize_catalog_food_identity_v1(p_request ->> 'preparation_identity_norm')
      and k.name_norm = app_private.normalize_catalog_food_identity_v1(p_request ->> case k.lang when 'ar' then 'name_ar' else 'name_en' end)
      and not app_private.food_library_may_see(k.food_id)
  ) then
    p_request := p_request || jsonb_build_object('product_identity_norm',
      pg_catalog.concat(p_request ->> 'product_identity_norm', ' ', coalesce(p_food_id, p_workspace_id)));
  end if;

  if p_food_id is null then
    if v_twin is not null and not exists (select 1 from app_private.operation_keys o
        where o.actor_user_id = actor and o.operation_key = p_operation_key) then
      raise exception 'catalog_food_duplicate' using errcode = '23505', detail = v_twin::text;
    end if;
    result := public.catalog_create_food(p_operation_key, p_workspace_id, p_request, '[]'::jsonb);
  else
    select * into old_version from public.food_versions v where v.food_id = p_food_id and v.version = p_expected_version;
    if v_twin is not null and app_private.normalize_search_text_v2(coalesce(p_request ->> 'name_ar', ''))
        is distinct from app_private.normalize_search_text_v2(coalesce(old_version.name_ar, '')) then
      raise exception 'catalog_food_duplicate' using errcode = '23505', detail = v_twin::text;
    end if;
    -- The food's own default alternatives travel to the new version, as the old form did.
    if p_request ->> 'basis' = old_version.basis then
      select coalesce(pg_catalog.jsonb_agg(jsonb_build_object(
          'alternative_food_id', a.alternative_food_id, 'alternative_version', a.alternative_version,
          'source_portion', a.source_portion, 'alternative_portion', a.alternative_portion) order by a.position), '[]'::jsonb)
        into alternatives from public.food_default_alternatives a
        where a.food_id = p_food_id and a.food_version = p_expected_version;
    end if;
    result := public.catalog_version_food(p_food_id, p_expected_version, p_operation_key, p_request, alternatives);
  end if;
  v_id := (result ->> 'food_id')::uuid; v_version := (result ->> 'version')::integer;
  numbers_changed := old_version.food_id is not null and (
    old_version.kcal is distinct from (p_request ->> 'kcal')::numeric(7,1)
    or old_version.protein_g is distinct from (p_request ->> 'protein_g')::numeric(7,2)
    or old_version.carbohydrate_g is distinct from (p_request ->> 'carbohydrate_g')::numeric(7,2)
    or old_version.fat_g is distinct from (p_request ->> 'fat_g')::numeric(7,2)
    or old_version.fiber_g is distinct from (p_request ->> 'fiber_g')::numeric(7,2)
    or old_version.basis is distinct from p_request ->> 'basis');

  select exists (select 1 from public.food_catalogue_details d where d.food_id = v_id) into has_details;
  if has_details then
    update public.food_catalogue_details d set
      aliases = v_aliases, brand_ar = v_brand_ar, brand_en = v_brand_en, food_group = v_group, state = v_state,
      search_text_norm = app_private.normalize_search_text_v2(pg_catalog.concat_ws(' ', p_request ->> 'name_ar',
        p_request ->> 'name_en', v_brand_ar, v_brand_en, d.variant, pg_catalog.array_to_string(v_aliases, ' '))),
      -- New numbers are no longer the old record's numbers: the old evidence stays, as what they replaced.
      source = case when numbers_changed then jsonb_build_object('kind', 'other', 'name', 'LIFTER',
        'corrected', true, 'previous', d.source) else d.source end,
      -- Changed by a coach, a checked food waits for the owner again. It keeps being offered, and says so.
      trust = case when numbers_changed and not owner and d.trust = 'verified' then 'estimated' else d.trust end,
      trust_note = case when numbers_changed and not owner and d.trust = 'verified' then jsonb_build_object(
        'ar', 'القيم اتغيرت ولسه متراجعتش.', 'en', 'The values changed and were not checked yet.') else d.trust_note end,
      corrected_version = v_version, corrected_at = pg_catalog.clock_timestamp(), corrected_by = actor,
      updated_at = pg_catalog.clock_timestamp()
    where d.food_id = v_id;
  else
    insert into public.food_team_details (food_id, aliases, brand_ar, brand_en, food_group, state, updated_by)
      values (v_id, v_aliases, v_brand_ar, v_brand_en, v_group, v_state, actor)
      on conflict (food_id) do update set aliases = excluded.aliases, brand_ar = excluded.brand_ar,
        brand_en = excluded.brand_en, food_group = excluded.food_group, state = excluded.state,
        updated_by = excluded.updated_by, updated_at = pg_catalog.clock_timestamp();
    -- What the platform owner adds is the catalogue itself.
    if owner and p_food_id is null then
      perform app_private.food_library_admit(v_id, 'verified', null);
    end if;
  end if;
  return result || jsonb_build_object('food', app_private.food_library_entry(v_id));
end;
$$;
revoke all on function public.food_library_save(uuid, integer, uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.food_library_save(uuid, integer, uuid, uuid, jsonb, jsonb) to authenticated;

-- A team's food becomes a catalogue food: everyone is offered it from now on.
create function app_private.food_library_admit(p_food_id uuid, p_trust text, p_note jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.food_catalogue_details (food_id, slug, aliases, search_text_norm, brand_ar, brand_en, food_group,
      state, trust, trust_note, source)
    select f.id, 'app-' || pg_catalog.substr(pg_catalog.replace(f.id::text, '-', ''), 1, 12), coalesce(t.aliases, '{}'),
      app_private.normalize_search_text_v2(pg_catalog.concat_ws(' ', v.name_ar, v.name_en, t.brand_ar, t.brand_en,
        pg_catalog.array_to_string(coalesce(t.aliases, '{}'), ' '))),
      t.brand_ar, t.brand_en, t.food_group,
      coalesce(t.state, case v.weighing_state when 'raw' then 'raw' when 'cooked' then 'cooked' else 'ready' end),
      p_trust, p_note, jsonb_build_object('kind', 'other', 'name', 'LIFTER', 'added', true)
    from public.foods f
    join public.food_versions v on v.food_id = f.id and v.version = f.current_version
    left join public.food_team_details t on t.food_id = f.id
    where f.id = p_food_id
  on conflict (food_id) do nothing
$$;
revoke all on function app_private.food_library_admit(uuid, text, jsonb) from public, anon, authenticated, service_role;

-- The audit list learns one action. It fails closed when the function is no longer the reviewed one.
do $$
declare before text := pg_catalog.pg_get_functiondef('app_private.catalog_write_audit(uuid,text,text,uuid,uuid,jsonb)'::regprocedure);
  after text;
begin
  after := pg_catalog.replace(before, $a$'catalog.food_merged',$a$, $a$'catalog.food_merged', 'catalog.food_judged',$a$);
  after := pg_catalog.replace(after, $a$'catalog.food_restored', 'catalog.food_merged'))$a$, $a$'catalog.food_restored', 'catalog.food_merged', 'catalog.food_judged'))$a$);
  if (length(after) - length(before)) <> 2 * length($a$ 'catalog.food_judged',$a$) then
    raise exception 'catalog_audit_contract_drifted';
  end if;
  execute after;
end;
$$;

create function public.food_library_judge(p_food_id uuid, p_verdict text, p_operation_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); request_hash text; replay jsonb; result jsonb; v_version integer; has_details boolean;
begin
  if actor is null or not app_private.is_platform_owner() then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  if p_verdict not in ('check', 'hide', 'show') or p_verdict is null then
    raise exception 'catalog_food_invalid' using errcode = '22023';
  end if;
  select f.current_version into v_version from public.foods f
    where f.id = p_food_id and f.lifecycle_state = 'active' for update;
  if not found then raise exception using errcode = '42501', message = 'not_permitted'; end if;
  request_hash := 'sha256:' || pg_catalog.encode(extensions.digest(pg_catalog.convert_to(
    jsonb_build_array(p_food_id, p_verdict)::text, 'UTF8'), 'sha256'), 'hex');
  replay := app_private.claim_catalog_operation(actor, 'catalog.food_judged', p_operation_key, request_hash);
  if replay is not null then return replay; end if;
  select exists (select 1 from public.food_catalogue_details d where d.food_id = p_food_id) into has_details;
  if not has_details then
    perform app_private.food_library_admit(p_food_id, case p_verdict when 'hide' then 'hidden' else 'verified' end, null);
  elsif p_verdict = 'check' then
    update public.food_catalogue_details set trust = 'verified', trust_note = null, shown_as = null,
      corrected_version = v_version, corrected_at = pg_catalog.clock_timestamp(), corrected_by = actor,
      updated_at = pg_catalog.clock_timestamp() where food_id = p_food_id;
  elsif p_verdict = 'hide' then
    update public.food_catalogue_details set shown_as = case when trust = 'hidden' then shown_as else trust end,
      trust = 'hidden', corrected_version = v_version, corrected_at = pg_catalog.clock_timestamp(), corrected_by = actor,
      updated_at = pg_catalog.clock_timestamp() where food_id = p_food_id;
  else
    -- A food the importer hid comes back as an estimate, with a sentence that says so, until somebody checks it.
    update public.food_catalogue_details set trust = coalesce(shown_as, 'estimated'),
      trust_note = case when shown_as is null then coalesce(trust_note, jsonb_build_object(
        'ar', 'رجعت من المخفي ولسه متراجعتش.', 'en', 'Shown again and not checked yet.')) else trust_note end,
      shown_as = null, corrected_version = v_version, corrected_at = pg_catalog.clock_timestamp(), corrected_by = actor,
      updated_at = pg_catalog.clock_timestamp() where food_id = p_food_id and trust = 'hidden';
  end if;
  result := jsonb_build_object('food_id', p_food_id, 'verdict', p_verdict, 'food', app_private.food_library_entry(p_food_id));
  perform app_private.catalog_write_audit(actor, 'catalog.food_judged', 'foods', p_food_id, null,
    jsonb_build_object('identity_id', p_food_id, 'version', v_version, 'changed_fields', jsonb_build_array('lifecycle')));
  perform app_private.set_catalog_operation_result(actor, p_operation_key, result);
  return result;
end;
$$;
revoke all on function public.food_library_judge(uuid, text, uuid) from public, anon;
grant execute on function public.food_library_judge(uuid, text, uuid) to authenticated;

-- The importer keeps its hands off what was corrected in the app, and off what the owner removed.
do $$
declare before text := pg_catalog.pg_get_functiondef('app_private.nutrition_lab_import_food(jsonb,uuid)'::regprocedure);
  anchor text := '  -- Existing food: compare versioned nutrition fields + servings and detail fields.'; after text;
begin
  after := pg_catalog.replace(before, anchor, $a$  if v_existing_lifecycle <> 'active' or exists (
    select 1 from public.food_catalogue_details d where d.food_id = v_existing_food_id and d.corrected_version is not null
  ) then
    return jsonb_build_object('action', 'kept', 'slug', v_slug, 'food_id', v_existing_food_id,
      'version', v_existing_version, 'why', case when v_existing_lifecycle <> 'active' then 'removed' else 'corrected' end);
  end if;

$a$ || anchor);
  if after = before then raise exception 'nutrition_lab_import_contract_drifted'; end if;
  execute after;
end;
$$;

revoke all on function app_private.food_weighing_of(text), app_private.food_library_may_see(uuid),
  app_private.food_library_entry(uuid) from public, anon, authenticated, service_role;
