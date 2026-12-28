-- Nutrition templates (owner approval 2026-12-24). Facts of every immutable nutrition plan version, worked out once when it is saved.
-- A version never changes and points at exact food versions, so a row here never goes stale.

create table public.nutrition_plan_facts (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  source text not null check (source in ('template', 'plan')),
  -- nutrition_workspace_templates.id or plan_roots.id
  plan_id uuid not null,
  -- template version, or plan revision number
  version bigint not null check (version > 0),
  saved_at timestamptz not null,
  -- [{i, n:{ar,en}|null, m:meals, a:[kcal,p,c,f], r:[kcal,p,c,f,meals]|null, p:[[mealId, {ar,en}, training, [kcal,p,c,f], [foodId, ...]]]}]
  days jsonb not null check (jsonb_typeof(days) = 'array'),
  -- [[foodId, foodVersion, onlyAlternative]]
  foods jsonb not null check (jsonb_typeof(foods) = 'array'),
  alternatives boolean not null,
  -- Foods whose exact version cannot be read. Totals are then unknown, never zero.
  unreadable integer not null check (unreadable >= 0),
  primary key (workspace_id, source, plan_id, version)
);
comment on table public.nutrition_plan_facts is 'Derived, read-only facts of immutable nutrition plan versions for search.';

alter table public.nutrition_plan_facts enable row level security;
alter table public.nutrition_plan_facts force row level security;
create policy nutrition_plan_facts_scope_read on public.nutrition_plan_facts
  for select to authenticated using ((select app_private.has_workspace_access(workspace_id, 'coaching_work')));
revoke all on public.nutrition_plan_facts from public, anon, authenticated, service_role;
grant select on public.nutrition_plan_facts to authenticated;

create function app_private.nutrition_document_facts(p_document jsonb)
returns table (days jsonb, foods jsonb, alternatives boolean, unreadable integer)
language sql stable set search_path = '' as $$
  with day as (
    select (d.value ->> 'dayIndex')::integer as i, d.value -> 'meals' as meals, d.value ->> 'dayTypeId' as type_id
      from pg_catalog.jsonb_array_elements(case when p_document ->> 'structure' = 'single_day' then '[]'::jsonb else p_document -> 'days' end) d
    union all
    select 0, p_document -> 'meals', p_document ->> 'implicitDayTypeId' where p_document ->> 'structure' = 'single_day'
  ), named as (
    select day.i, day.meals, t.value -> 'name' as name
      from day left join lateral (
        select value from pg_catalog.jsonb_array_elements(p_document -> 'dayTypes') where value ->> 'id' = day.type_id limit 1
      ) t on true
  ), meal as (
    select day.i, m.place, m.value ->> 'id' as id, m.value -> 'name' as name, coalesce((m.value ->> 'trainingOnly')::boolean, false) as training, m.value -> 'items' as items
      from day cross join lateral pg_catalog.jsonb_array_elements(day.meals) with ordinality m(value, place)
  ), item as (
    select meal.i, meal.place, meal.training, x.value as item, x.line
      from meal cross join lateral pg_catalog.jsonb_array_elements(meal.items) with ordinality x(value, line)
  ), worth as (
    select item.i, item.place, item.training, v.food_id is null or (item.item #>> '{quantity,unit,kind}' = 'serving' and u.basis_qty is null) as lost,
        v.kcal * q.amount as kcal, v.protein_g * q.amount as p, v.carbohydrate_g * q.amount as c, v.fat_g * q.amount as f
      from item
      left join public.food_versions v on v.food_id = (item.item ->> 'foodId')::uuid and v.version = (item.item ->> 'foodVersion')::integer
      left join public.food_serving_units u on u.food_id = v.food_id and u.food_version = v.version and u.unit_key = item.item #>> '{quantity,unit,unitKey}'
      cross join lateral (select (item.item #>> '{quantity,value}')::numeric
        * case when item.item #>> '{quantity,unit,kind}' = 'basis' then 1 else coalesce(u.basis_qty, 0) end / 100 as amount) q
  ), sums as (
    select i, count(*) filter (where lost) as lost,
        pg_catalog.jsonb_build_array(trim_scale(round(coalesce(sum(kcal), 0), 3)), trim_scale(round(coalesce(sum(p), 0), 3)), trim_scale(round(coalesce(sum(c), 0), 3)), trim_scale(round(coalesce(sum(f), 0), 3))) as whole,
        pg_catalog.jsonb_build_array(trim_scale(round(coalesce(sum(kcal) filter (where not training), 0), 3)), trim_scale(round(coalesce(sum(p) filter (where not training), 0), 3)),
          trim_scale(round(coalesce(sum(c) filter (where not training), 0), 3)), trim_scale(round(coalesce(sum(f) filter (where not training), 0), 3))) as rest
      from worth group by i
  ), plate as (
    select i, place, pg_catalog.jsonb_build_array(trim_scale(round(coalesce(sum(kcal), 0), 3)), trim_scale(round(coalesce(sum(p), 0), 3)), trim_scale(round(coalesce(sum(c), 0), 3)), trim_scale(round(coalesce(sum(f), 0), 3))) as whole
      from worth group by i, place
  ), eaten as (
    select i, place, pg_catalog.jsonb_agg(food order by line) as foods
      from (select i, place, item ->> 'foodId' as food, min(line) as line from item group by 1, 2, 3) once group by i, place
  ), plates as (
    select m.i, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(m.id, m.name, m.training, coalesce(w.whole, '[0,0,0,0]'::jsonb), coalesce(e.foods, '[]'::jsonb)) order by m.place) as list
      from meal m left join plate w using (i, place) left join eaten e using (i, place) group by m.i
  ), counts as (
    select i, count(*) as meals, count(*) filter (where training) as training from meal group by i
  ), used as (
    select item ->> 'foodId' as id, (item ->> 'foodVersion')::integer as version, false as alternative from item
    union all
    select a.value ->> 'foodId', (a.value ->> 'foodVersion')::integer, true
      from item cross join lateral pg_catalog.jsonb_array_elements(coalesce(item.item -> 'alternatives', '[]'::jsonb)) a
  )
  select
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('i', n.i, 'n', n.name, 'm', coalesce(k.meals, 0),
        'a', coalesce(s.whole, '[0,0,0,0]'::jsonb),
        'r', case when k.training > 0 then coalesce(s.rest, '[0,0,0,0]'::jsonb) || pg_catalog.to_jsonb(k.meals - k.training) end,
        'p', coalesce(l.list, '[]'::jsonb)) order by n.i), '[]'::jsonb)
      from named n left join sums s using (i) left join counts k using (i) left join plates l using (i)),
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(id, version, only_alternative) order by only_alternative, id), '[]'::jsonb)
      from (select id, max(version) as version, bool_and(alternative) as only_alternative from used group by id) f),
    exists (select 1 from used where alternative),
    coalesce((select sum(lost) from sums), 0)::integer
$$;
revoke all on function app_private.nutrition_document_facts(jsonb) from public, anon, authenticated, service_role;

-- Search must never stop a coach from saving. If a document cannot be read, the plan is kept with unknown totals.
create function app_private.nutrition_plan_facts_write(p_workspace uuid, p_source text, p_plan uuid, p_version bigint, p_at timestamptz, p_document jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into public.nutrition_plan_facts
      select p_workspace, p_source, p_plan, p_version, p_at, f.days, f.foods, f.alternatives, f.unreadable
        from app_private.nutrition_document_facts(p_document) f
      on conflict do nothing;
  exception when others then
    insert into public.nutrition_plan_facts values (p_workspace, p_source, p_plan, p_version, p_at, '[]', '[]', false, 1)
      on conflict do nothing;
  end;
end $$;
revoke all on function app_private.nutrition_plan_facts_write(uuid, text, uuid, bigint, timestamptz, jsonb) from public, anon, authenticated, service_role;

create function app_private.nutrition_plan_facts_on_save() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'nutrition_workspace_template_versions' then
    perform app_private.nutrition_plan_facts_write(new.workspace_id, 'template', new.template_id, new.version, new.created_at, new.document);
  else
    perform app_private.nutrition_plan_facts_write(new.workspace_id, 'plan', new.plan_id, r.revision_number, r.published_at, new.document)
      from public.plan_revisions r where r.workspace_id = new.workspace_id and r.id = new.revision_id;
  end if;
  return null;
end $$;
revoke all on function app_private.nutrition_plan_facts_on_save() from public, anon, authenticated, service_role;

create trigger nutrition_workspace_template_versions_facts after insert on public.nutrition_workspace_template_versions
  for each row execute function app_private.nutrition_plan_facts_on_save();
create trigger nutrition_plan_version_contents_facts after insert on public.nutrition_plan_version_contents
  for each row execute function app_private.nutrition_plan_facts_on_save();

-- Plans saved before today.
do $$ begin
  perform app_private.nutrition_plan_facts_write(workspace_id, 'template', template_id, version, created_at, document)
    from public.nutrition_workspace_template_versions;
  perform app_private.nutrition_plan_facts_write(c.workspace_id, 'plan', c.plan_id, r.revision_number, r.published_at, c.document)
    from public.nutrition_plan_version_contents c join public.plan_revisions r on r.workspace_id = c.workspace_id and r.id = c.revision_id;
end $$;
