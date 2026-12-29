-- A gym owner reviews a registration on the same page as the Platform Owner. Two things on it nobody but the Platform Owner
-- could read: who else in this workspace has the same name, and which coach the client got.
-- The facts have one source. Each role has its own way in, and nothing here looks past one workspace.
-- Only reads. No table, row or rule changes.

-- As it was inside registration_review_context (20270321000000). It asks for no rights: only the two functions below call it.
create function app_private.registration_review_facts(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me public.clients%rowtype;
  my_key text;
  twins jsonb;
  coach uuid;
  coach_state text;
begin
  select c.* into me from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  my_key := app_private.registration_name_key(me.name);
  if my_key is not null then
    -- Whoever is also waiting comes first: that is who the money could belong to.
    -- The names are read once; joined directly, they were read again for every package.
    with same as materialized (
      select x.* from public.clients x
      where x.workspace_id = p_workspace_id and x.id <> p_client_id and x.deletion_state = 'active'
        and app_private.registration_name_key(x.name) = my_key)
    select jsonb_agg(jsonb_build_object('client_id', t.id, 'name', t.name, 'signup_time', t.created_at,
        'approval_state', t.approval_state, 'package_name', t.package_name, 'first_amount_minor', t.amount::text,
        'currency', t.currency) order by t.approval_state <> 'pending-approval', t.created_at desc, t.id) into twins
      from (select c.id, c.name, c.created_at, c.approval_state, v.name_en as package_name,
          coalesce(l.currency, m.currency)::text as currency,
          coalesce(li.amount_minor, mi.amount_minor, l.price_minor, m.price_minor) as amount
        from same c
        join public.package_versions v on v.workspace_id = c.workspace_id and v.id = c.package_version_id
        left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
        left join public.registration_link_installments li on li.workspace_id = c.workspace_id and li.link_id = l.id and li.seq = 1
        left join app_private.manual_client_terms m
          on c.registration_link_id is null and m.workspace_id = c.workspace_id and m.client_id = c.id
        left join app_private.manual_client_installments mi
          on c.registration_link_id is null and mi.workspace_id = c.workspace_id and mi.client_id = c.id and mi.seq = 1
        where coalesce(li.amount_minor, mi.amount_minor, l.price_minor, m.price_minor) is not null
          and coalesce(l.currency, m.currency) is not null
        order by c.approval_state <> 'pending-approval', c.created_at desc, c.id limit 200) t;
  end if;

  if me.approval_state = 'approved' then
    coach := app_private.current_assigned_trainer(p_workspace_id, p_client_id);
    coach_state := case when coach is not null then 'assigned'
      -- The approval leaves the choice to a job. Until it has finished nobody can say there is no coach.
      when exists (select 1 from public.jobs j where j.workspace_id = p_workspace_id and j.kind = 'client.distribution'
        and j.payload->>'client_id' = p_client_id::text and j.outcome is null
        and j.status in ('pending', 'running')) then 'waiting'
      else 'none' end;
  end if;

  return jsonb_build_object('status', 'ok', 'twins', coalesce(twins, '[]'::jsonb), 'coach_state', coach_state,
    'coach_name', (select s.display_name from public.staff_profiles s where s.user_id = coach));
end $$;

-- As it was for the Platform Owner, and still for nobody else.
create or replace function public.registration_review_context(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  return app_private.registration_review_facts(p_workspace_id, p_client_id);
end $$;

-- For whoever owns this gym: a membership that stands now, in this workspace. Another gym, a trainer and Sales get the same
-- answer as for a workspace that does not exist.
create function public.wo_registration_review(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if app_private.is_platform_owner() or not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  return app_private.registration_review_facts(p_workspace_id, p_client_id);
end $$;

do $$ declare f text; begin
  foreach f in array array['app_private.registration_review_facts(uuid,uuid)', 'public.registration_review_context(uuid,uuid)',
    'public.wo_registration_review(uuid,uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.registration_review_context(uuid,uuid), public.wo_registration_review(uuid,uuid) to authenticated;

notify pgrst, 'reload schema';
