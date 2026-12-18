create table if not exists app_private.client_milestones (
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null check (kind in ('plans_ready', 'tour_v1')),
  value text not null,
  seen_at timestamptz not null default clock_timestamp(),
  primary key (client_id, kind)
);
alter table app_private.client_milestones enable row level security;
alter table app_private.client_milestones force row level security;
drop policy if exists client_milestones_own_select on app_private.client_milestones;
create policy client_milestones_own_select on app_private.client_milestones
  for select to authenticated
  using (exists (
    select 1 from public.clients c
    where c.id = client_milestones.client_id and c.auth_user_id = auth.uid()
  ));
revoke all on app_private.client_milestones from public, anon, authenticated, service_role;

create or replace function public.client_mark_milestone_seen(p_kind text, p_value text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_client_id uuid;
  saved app_private.client_milestones%rowtype;
begin
  if p_kind not in ('plans_ready', 'tour_v1') or p_value is null or btrim(p_value) = '' then
    raise exception using errcode = '22023', message = 'invalid milestone';
  end if;
  if p_kind = 'plans_ready' and p_value !~ '^[0-9a-fA-F-]{36}:[0-9a-fA-F-]{36}$' then
    raise exception using errcode = '22023', message = 'invalid milestone';
  end if;
  if p_kind = 'tour_v1' and p_value <> 'done' then
    raise exception using errcode = '22023', message = 'invalid milestone';
  end if;
  select c.client_id into v_client_id from app_private.f22_portal_client() c;
  if v_client_id is null then raise exception using errcode = '42501', message = 'not permitted'; end if;
  insert into app_private.client_milestones as m(client_id, kind, value)
    values (v_client_id, p_kind, p_value)
    on conflict (client_id, kind) do update
      set value = excluded.value, seen_at = clock_timestamp()
      where m.value is distinct from excluded.value
    returning m.* into saved;
  if not found then
    select * into strict saved from app_private.client_milestones m
      where m.client_id = v_client_id and m.kind = p_kind;
  end if;
  return jsonb_build_object('client_id', saved.client_id, 'kind', saved.kind,
    'value', saved.value, 'seen_at', saved.seen_at);
end $$;
alter function public.client_mark_milestone_seen(text,text) owner to postgres;
revoke all on function public.client_mark_milestone_seen(text,text) from public, anon, service_role;
grant execute on function public.client_mark_milestone_seen(text,text) to authenticated;

create or replace function public.client_portal_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_row record;
  summary jsonb;
  plans jsonb;
  milestones jsonb;
begin
  select c.workspace_id, c.client_id, cl.name
    into client_row
  from app_private.f22_portal_client() c
  join public.clients cl on cl.workspace_id=c.workspace_id and cl.id=c.client_id;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
      'subscription', summary - 'subscription_id');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'plan_id', x.plan_id, 'plan_kind', x.plan_kind,
      'revision_number', x.revision_number, 'published_at', x.published_at)
      order by x.plan_kind, x.published_at desc, x.plan_id), '[]'::jsonb)
    into plans
  from (
    select distinct on (d.plan_id) d.plan_id, d.plan_kind, r.revision_number, r.published_at
    from public.plan_deliveries d
    join public.plan_revisions r
      on r.workspace_id = d.workspace_id and r.plan_id = d.plan_id and r.id = d.revision_id
    where d.workspace_id = client_row.workspace_id
      and d.client_id = client_row.client_id
      and app_private.f19_resolve_subscription_id(d.workspace_id, d.subscription_id)
        = (summary->>'subscription_id')::uuid
    order by d.plan_id, r.revision_number desc
  ) x;
  select coalesce(jsonb_object_agg(m.kind, jsonb_build_object('value', m.value, 'seenAt', m.seen_at)), '{}'::jsonb)
    into milestones from app_private.client_milestones m where m.client_id = client_row.client_id;
  return jsonb_build_object('status', 'ok', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
    'subscription', summary - 'subscription_id', 'plans', plans, 'milestones', milestones);
end $$;
alter function public.client_portal_overview() owner to postgres;
notify pgrst, 'reload schema';
