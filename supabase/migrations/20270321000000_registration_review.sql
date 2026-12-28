-- The Platform Owner reviews one registration on its own page. It needs two things nobody could read:
--   * who else in the workspace has the same name. The list compared only the rows on screen, so a filter, a search or the
--     next page hid the other person, and money could be recorded for the wrong one;
--   * who the coach is after an approval, or whether that is still being worked out.
-- Only reads. No row and no rule of an existing table changes.

-- Two spellings of one name are one name: hamza forms, taa marbuta, alef maqsura, marks, tatweel, case and spaces.
-- null: nothing is left of it, so it is nobody's name.
create function app_private.registration_name_key(value text)
returns text language sql immutable security definer set search_path to '' as $$
  select nullif(btrim(regexp_replace(translate(app_private.registration_search_text(value), 'ةى', 'هي'), '\s+', ' ', 'g')), '')
$$;

create function public.registration_review_context(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  me public.clients%rowtype;
  my_key text;
  twins jsonb;
  coach uuid;
  coach_state text;
begin
  -- The Platform Owner only: the Workspace Owner's review does not ask this.
  if not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'not_permitted');
  end if;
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

-- As it was (20270227000000), with 'twins'.
create or replace function public.registration_approval_page(p_workspace_id uuid, p_status text, p_search text default null,
  p_package text default null, p_currency text default null, p_sort text default 'oldest', p_page integer default 1,
  p_find uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  list jsonb;
  who public.clients%rowtype;
  want integer := p_page;
  tried integer;
begin
  if not app_private.f12_u5_authorized(p_workspace_id, 'approve_registration', true) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_find is not null then
    select c.* into who from public.clients c where c.workspace_id = p_workspace_id and c.id = p_find
      and c.approval_state in ('pending-approval', 'approved', 'rejected');
  end if;
  if who.id is not null then
    p_status := who.approval_state;
    p_search := null; p_package := null; p_currency := null;
    p_sort := case when p_status = 'pending-approval' then 'oldest' else 'newest' end;
    select count(*)::integer / 15 + 1 into want from public.clients c
      where c.workspace_id = p_workspace_id and c.approval_state = p_status
        and case when p_sort = 'oldest' then (c.created_at, c.id) < (who.created_at, who.id)
          else c.created_at > who.created_at or (c.created_at = who.created_at and c.id < who.id) end;
  end if;
  list := public.registration_approval_inbox(p_workspace_id, p_status, p_search, p_package, p_currency, p_sort, want);
  if list->>'status' is distinct from 'ok' then return list; end if;
  if who.id is not null and not list->'items' @> jsonb_build_array(jsonb_build_object('client_id', who.id)) then
    -- The list leaves out a client without terms, so the count above can run one page ahead.
    foreach tried in array array[want - 1, want + 1] loop
      exit when list->'items' @> jsonb_build_array(jsonb_build_object('client_id', who.id));
      if tried > 0 then
        list := public.registration_approval_inbox(p_workspace_id, p_status, null, null, null, p_sort, tried);
      end if;
    end loop;
  end if;
  return list || jsonb_build_object(
    'tab', p_status,
    -- Who on this page shares a name with someone in the workspace: whatever tab, page, search or filter that person is behind.
    'twins', coalesce((select jsonb_agg(c.id)
      from jsonb_array_elements(list->'items') i
      join public.clients c on c.workspace_id = p_workspace_id and c.id = (i.value->>'client_id')::uuid
      join (select app_private.registration_name_key(x.name) as name_key from public.clients x
        where x.workspace_id = p_workspace_id and x.name is not null and x.deletion_state = 'active'
        group by 1 having count(*) > 1) same on same.name_key = app_private.registration_name_key(c.name)), '[]'::jsonb),
    -- Only what can be found in this list: the inbox offers every package and currency of the workspace, so choosing one
    -- could lead to nobody.
    'packages', (select coalesce(jsonb_agg(distinct v.name_en order by v.name_en), '[]'::jsonb)
      from public.clients c join public.package_versions v on v.workspace_id = c.workspace_id and v.id = c.package_version_id
      where c.workspace_id = p_workspace_id and c.approval_state = p_status),
    'currencies', (select coalesce(jsonb_agg(distinct x.currency order by x.currency), '[]'::jsonb)
      from (select coalesce(l.currency, m.currency) as currency from public.clients c
        left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
        left join app_private.manual_client_terms m
          on c.registration_link_id is null and m.workspace_id = c.workspace_id and m.client_id = c.id
        where c.workspace_id = p_workspace_id and c.approval_state = p_status) x where x.currency is not null),
    -- In the order of the list itself: the currency of whoever has waited longest comes first.
    'pending_first_payments', (select coalesce(jsonb_agg(e.value order by o.since nulls last, e.value->>'currency'), '[]'::jsonb)
      from jsonb_array_elements(list->'pending_first_payments') e
      left join (select coalesce(l.currency, m.currency) as currency, min(c.created_at) as since from public.clients c
        left join public.registration_links l on l.workspace_id = c.workspace_id and l.id = c.registration_link_id
        left join app_private.manual_client_terms m
          on c.registration_link_id is null and m.workspace_id = c.workspace_id and m.client_id = c.id
        where c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval' group by 1) o
        on o.currency = e.value->>'currency'),
    'stories', coalesce((select jsonb_agg(app_private.registration_approval_story(p_workspace_id,
        (i.value->>'client_id')::uuid, p.dues) order by i.ordinality)
      from jsonb_array_elements(list->'items') with ordinality i,
        (select app_private.f12_u5_authorized(p_workspace_id, 'record_payment', true) as dues) p), '[]'::jsonb));
end $$;

do $$ declare f text; begin
  foreach f in array array['app_private.registration_name_key(text)', 'public.registration_review_context(uuid,uuid)',
    'public.registration_approval_page(uuid,text,text,text,text,text,integer,uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.registration_review_context(uuid,uuid),
  public.registration_approval_page(uuid,text,text,text,text,text,integer,uuid) to authenticated;

notify pgrst, 'reload schema';
