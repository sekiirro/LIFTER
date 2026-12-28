-- A client seat is taken when a subscription starts, never at registration or approval. (Owner decision, 2026-12-24)
--
-- One definition of an occupied seat: app_private.po_client_seat_count (approved, not deactivated, not being
-- deleted, subscription active, frozen or expired). Everything below asks that one function.
--   0 It now also counts 'future': a started subscription whose start date was moved ahead, or a renewal that begins
--     later. Without it, moving a date freed the seat, someone else took it, and the date then put the workspace over
--     its limit with nobody asked. The overview already counts these people as active.
--   1 Starting a subscription refuses when no seat is free. Both ways to start (a coach publishing the plans, the
--     platform owner's override) end in one insert, so one trigger covers both, and any later one.
--   2 A workspace with no free seat cannot issue registration links.
--   3 workspace_client_room tells staff whether there is room, from the same definition.
-- Existing links, registrations and approvals are not touched, and nothing is reserved.
--
-- Needs the lock order from the seat lock migration: a start holds its client, then the limits row; nothing that
-- holds the limits row goes on to lock a client who is waiting to start.

-- Which approved clients hold a seat, and which are waiting to start. The same answer as asking
-- f22_subscription_core for every client. Someone with one subscription that was never reattached is settled by the
-- first rules of f13_project_entitlement (refunded, not started, anything else holds a seat), without working out the
-- dates: a registration page may only take three seconds, and a full workspace counts its seats for each visitor.
create function app_private.workspace_seat_states(p_workspace_id uuid)
returns table (client_id uuid, holds boolean, waiting boolean)
language sql stable security definer set search_path to '' as $$
  select c.id, state.value='held', state.value='waiting'
  from public.clients c
  cross join lateral (
    select count(*) as many, (array_agg(s.id))[1] as id, bool_or(s.kind='initial') as initial
    from public.subscriptions s where s.workspace_id=c.workspace_id and s.client_id=c.id
  ) own
  cross join lateral (
    select case
      when own.many=0 then 'none'
      when own.many=1 and not exists(select 1 from app_private.subscription_reattachments a
        where a.workspace_id=c.workspace_id and own.id in (a.successor_subscription_id,a.continuous_subscription_id)) then
        case
          when exists(select 1 from public.refund_operations r where r.workspace_id=c.workspace_id and r.subscription_id=own.id) then 'none'
          when own.initial and not exists(select 1 from public.subscription_activations v
            where v.workspace_id=c.workspace_id and v.subscription_id=own.id) then 'waiting'
          else 'held'
        end
      else (select case when core.status in ('active','expired','frozen','future') then 'held'
          when core.status='awaiting_activation' then 'waiting' else 'none' end
        from (select app_private.f22_subscription_core(c.workspace_id,c.id)->>'status' as status) core)
    end as value
  ) state
  where c.workspace_id=p_workspace_id and c.approval_state='approved' and c.deactivated_at is null
    and c.deletion_state='active'
$$;
revoke all on function app_private.workspace_seat_states(uuid) from public, anon, authenticated, service_role;

create or replace function app_private.po_client_seat_count(p_workspace_id uuid)
returns integer language sql stable security definer set search_path to '' as $$
  select count(*) filter (where s.holds)::integer from app_private.workspace_seat_states(p_workspace_id) s
$$;

create function app_private.workspace_client_room(p_workspace_id uuid)
returns table (max_clients integer, used integer, is_full boolean)
language plpgsql stable security definer set search_path to '' as $$
declare approved integer;
begin
  select l.max_clients into max_clients from public.workspace_limits l where l.workspace_id=p_workspace_id;
  is_full := false;
  if max_clients is null then return next; return; end if;
  -- Every seat belongs to an approved client, so fewer approved clients than seats settles it without reading subscriptions.
  select count(*)::integer into approved from public.clients c where c.workspace_id=p_workspace_id
    and c.approval_state='approved' and c.deactivated_at is null and c.deletion_state='active';
  if approved>=max_clients then
    used := app_private.po_client_seat_count(p_workspace_id);
    is_full := used>=max_clients;
  end if;
  return next;
end $$;
comment on function app_private.workspace_client_room(uuid) is
  'Whether a workspace has a free client seat. used is null when the answer did not need the count.';
revoke all on function app_private.workspace_client_room(uuid) from public, anon, authenticated, service_role;

create function app_private.guard_subscription_start_seat() returns trigger
language plpgsql security definer set search_path to '' as $$
declare client public.clients%rowtype; most integer;
begin
  select c.* into client from public.subscriptions s
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    where s.workspace_id=new.workspace_id and s.id=new.subscription_id;
  -- Not approved yet, deactivated or being deleted: this start takes no seat. Approval and reactivation have their own check.
  if not found or client.approval_state<>'approved' or client.deactivated_at is not null
    or client.deletion_state<>'active' then return new; end if;
  -- Already holds a seat, for example an expired client starting again.
  if app_private.f22_subscription_core(new.workspace_id,client.id)->>'status' in ('active','frozen','expired','future') then return new; end if;
  insert into public.workspace_limits(workspace_id) values(new.workspace_id) on conflict do nothing;
  -- Without a limit, starts share the row: they never wait for each other, or for links and approvals.
  select l.max_clients into most from public.workspace_limits l where l.workspace_id=new.workspace_id;
  if most is null then
    begin
      select l.max_clients into most from public.workspace_limits l where l.workspace_id=new.workspace_id for share;
      if most is null then return new; end if;
      -- A limit was set during the wait. Leaving this block gives the shared lock back before asking for the full one.
      raise exception using errcode='LF001';
    exception when sqlstate 'LF001' then null;
    end;
  end if;
  perform 1 from public.workspace_limits where workspace_id=new.workspace_id for update;
  -- Counted after the wait, so whoever took the last seat meanwhile is seen.
  if (select r.is_full from app_private.workspace_client_room(new.workspace_id) r) then
    raise exception 'capacity_reached' using errcode='P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_subscription_start_seat() from public, anon, authenticated, service_role;
-- After the source guard, so an invalid start keeps its own error.
create trigger subscription_activations_start_seat before insert on public.subscription_activations
  for each row execute function app_private.guard_subscription_start_seat();

create function app_private.guard_registration_link_room() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  -- No limit, nothing to protect: creating a link then waits for nobody.
  if not exists(select 1 from public.workspace_limits l where l.workspace_id=new.workspace_id and l.max_clients is not null) then return new; end if;
  -- Waits for a start that is taking the last seat right now.
  perform 1 from public.workspace_limits where workspace_id=new.workspace_id for share;
  if (select r.is_full from app_private.workspace_client_room(new.workspace_id) r) then
    raise exception 'workspace_full' using errcode='P0001';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_registration_link_room() from public, anon, authenticated, service_role;
-- After the insert and promotion guards: people without permission learn nothing about seats.
create trigger registration_links_room_guard before insert on public.registration_links
  for each row execute function app_private.guard_registration_link_room();

create function public.workspace_client_room(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare most integer; used integer; waiting integer; open_links integer;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'generate_registration_link') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if not exists(select 1 from public.workspaces where id=p_workspace_id) then return jsonb_build_object('status','not_found'); end if;
  select l.max_clients into most from public.workspace_limits l where l.workspace_id=p_workspace_id;
  select count(*) filter (where s.holds)::integer, count(*) filter (where s.waiting)::integer into used, waiting
    from app_private.workspace_seat_states(p_workspace_id) s;
  select count(*)::integer into open_links from public.registration_links l where l.workspace_id=p_workspace_id
    and app_private.registration_link_is_valid(l.expires_at,l.opened_at,l.consumed_at,now());
  return jsonb_build_object('status','ok','limit',most,'used',used,'free',greatest(most-used,0),
    'full',most is not null and used>=most,'waiting',waiting,'open_links',open_links);
end $$;
revoke all on function public.workspace_client_room(uuid) from public, anon, authenticated, service_role;
grant execute on function public.workspace_client_room(uuid) to authenticated;

notify pgrst, 'reload schema';
