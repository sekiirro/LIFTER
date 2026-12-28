-- One read for the search engine. The web server calls it, runs the same tested engine the
-- interface uses, and sends the browser one page of results. No plan document leaves the database here.

create function public.nutrition_plan_library(p_workspace_id uuid, p_source text, p_known text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result jsonb; stamp text; aliases text := 'null';
begin
  if actor is null or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_source is null or p_source not in ('template', 'plan') then raise exception 'invalid_input' using errcode = '22023'; end if;

  -- The web server keeps the last library it read. Permission is checked on every call; the plans are sent again
  -- only when something in them changed. Sums of hashes do not depend on row order.
  select pg_catalog.md5(pg_catalog.concat_ws('|',
      (select count(*) || ':' || coalesce(max(saved_at)::text, '') from public.nutrition_plan_facts where workspace_id = p_workspace_id and source = p_source),
      case p_source
        when 'template' then pg_catalog.concat_ws('|', actor,
          (select sum(pg_catalog.hashtextextended(id::text || status || current_version || display_name, 0)) from public.nutrition_workspace_templates where workspace_id = p_workspace_id),
          (select sum(pg_catalog.hashtextextended(template_id::text || revision, 0)) from public.nutrition_template_details where workspace_id = p_workspace_id),
          (select sum(pg_catalog.hashtextextended(template_id::text, 0)) from public.nutrition_template_favourites where workspace_id = p_workspace_id and user_id = actor),
          (select max(id) from public.nutrition_template_uses where workspace_id = p_workspace_id))
        else pg_catalog.concat_ws('|',
          (select sum(pg_catalog.hashtextextended(id::text || coalesce(name, '') || approval_state || deletion_state, 0)) from public.clients where workspace_id = p_workspace_id),
          (select sum(pg_catalog.hashtextextended(client_id::text || goal_type, 0)) from public.client_goal_types where workspace_id = p_workspace_id)) end)) into stamp;
  if stamp = p_known then return pg_catalog.jsonb_build_object('stamp', stamp); end if;

  if p_source = 'template' then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'name', t.display_name, 'goal', d.goal, 'tags', coalesce(d.tags, '{}'), 'rev', coalesce(d.revision, 0),
        'favourite', v.user_id is not null, 'archived', t.status = 'retired', 'uses', coalesce(u.uses, 0), 'usedAt', u.used_at,
        'versions', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('v', f.version, 'at', f.saved_at, 'd', f.days, 'f', f.foods, 'x', f.alternatives, 'u', f.unreadable)))), '[]'::jsonb)
      into result
      from public.nutrition_workspace_templates t
      join public.nutrition_plan_facts f on f.workspace_id = t.workspace_id and f.source = 'template' and f.plan_id = t.id and f.version = t.current_version
      left join public.nutrition_template_details d on d.workspace_id = t.workspace_id and d.template_id = t.id
      left join public.nutrition_template_favourites v on v.workspace_id = t.workspace_id and v.template_id = t.id and v.user_id = actor
      left join (select template_id, count(*) as uses, max(used_at) as used_at from public.nutrition_template_uses where workspace_id = p_workspace_id group by template_id) u on u.template_id = t.id
      where t.workspace_id = p_workspace_id;
  else
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', r.id, 'name', c.name, 'clientId', c.id,
        'goal', case g.goal_type when 'fat_loss' then 'cut' when 'muscle_gain' then 'bulk' when 'maintenance' then 'maintain' end, 'versions', f.versions)), '[]'::jsonb)
      into result
      from public.plan_roots r
      join public.clients c on c.workspace_id = r.workspace_id and c.id = r.client_id
      join (select plan_id, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('v', version, 'at', saved_at, 'd', days, 'f', foods, 'x', alternatives, 'u', unreadable) order by version desc) as versions
              from public.nutrition_plan_facts where workspace_id = p_workspace_id and source = 'plan' group by plan_id) f on f.plan_id = r.id
      left join public.client_goal_types g on g.workspace_id = r.workspace_id and g.client_id = r.client_id
      where r.workspace_id = p_workspace_id and r.plan_kind = 'nutrition' and c.approval_state = 'approved' and c.deletion_state = 'active' and c.name is not null;
  end if;
  -- Other names of a food live in Nutrition Lab's catalogue table. The two features may arrive in either order.
  if pg_catalog.to_regclass('public.food_catalogue_details') is not null then
    aliases := '(select x.aliases from public.food_catalogue_details x where x.food_id = v.food_id)';
  end if;
  -- Food names once, not once per plan.
  execute pg_catalog.format($q$
    select pg_catalog.jsonb_build_object('stamp', $1, 'plans', $2, 'foods', (
      select coalesce(pg_catalog.jsonb_object_agg(v.food_id || '@' || v.version, pg_catalog.jsonb_build_object('ar', coalesce(v.name_ar, v.name_en), 'en', coalesce(v.name_en, v.name_ar), 'words', %s)), '{}'::jsonb)
        from (select distinct (y.value ->> 0)::uuid as id, (y.value ->> 1)::integer as version
                from public.nutrition_plan_facts f cross join lateral pg_catalog.jsonb_array_elements(f.foods) y
                where f.workspace_id = $3 and f.source = $4) used
        join public.food_versions v on v.food_id = used.id and v.version = used.version))
  $q$, aliases) into result using stamp, result, p_workspace_id, p_source;
  return result;
end $$;
revoke all on function public.nutrition_plan_library(uuid, text, text) from public, anon, service_role;
grant execute on function public.nutrition_plan_library(uuid, text, text) to authenticated;
