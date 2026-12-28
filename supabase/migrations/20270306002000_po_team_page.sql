-- The platform owner's Team page: the whole team in one read, drawn portraits that stay, invitations with a record,
-- people who left out of the list but not out of the history, and one person's points across every workspace.

/* ---------------------------------------------------------------- people who left */

-- Every read asks the same question: is this person being removed, or gone already?
create function app_private.staff_is_leaving(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app_private.account_deletion_intents d
    where d.target_user_id = p_user_id and d.target_kind = 'staff')
$$;
alter function app_private.staff_is_leaving(uuid) owner to postgres;
revoke all on function app_private.staff_is_leaving(uuid) from public, anon, authenticated, service_role;

create or replace function public.po_delete_staff(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.staff_role; ws uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_user_id is null then return jsonb_build_object('status','invalid'); end if;
  perform 1 from app_private.f3_platform_owner_state where singleton for update;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:'||p_user_id::text,0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('po.staff.governance:'||p_user_id::text,0)
  );
  if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  -- Asked for twice: it is already happening, so the answer is yes.
  if app_private.staff_is_leaving(p_user_id) then return jsonb_build_object('status','ok'); end if;
  select role into r from public.staff_profiles where user_id=p_user_id;
  if r is null then return jsonb_build_object('status','not_found'); end if;
  if r='workspace_owner' then
    for ws in select workspace_id from public.workspace_memberships where user_id=p_user_id and revoked_at is null order by workspace_id loop
      perform 1 from public.workspaces where id=ws for no key update;
    end loop;
  end if;
  select role into r from public.staff_profiles where user_id=p_user_id for no key update;
  if r is null then return jsonb_build_object('status','not_found'); end if;
  if r='workspace_owner' then
    if exists(
      select 1 from public.workspace_memberships target
      where target.user_id=p_user_id and target.revoked_at is null
        and not exists(select 1 from public.workspace_memberships other join public.staff_profiles s using(user_id)
          where other.workspace_id=target.workspace_id and other.revoked_at is null and other.user_id<>p_user_id and s.role='workspace_owner'
            and not app_private.staff_is_leaving(other.user_id))
    ) then return jsonb_build_object('status','last_owner'); end if;
  end if;
  perform public.request_account_deletion(p_user_id,null,null);
  return jsonb_build_object('status','ok');
end $$;

-- As it was, without people who are leaving or gone.
create or replace function public.po_people_directory_search(
  p_q text default '', p_role public.staff_role default null, p_workspace_id uuid default null,
  p_page integer default 1, p_limit integer default 25
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
  total_count bigint;
  q text := left(btrim(coalesce(p_q, '')), 120);
  esc_q text;
  ql text;
  off integer;
  lim integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_role is not null and p_role not in ('workspace_owner', 'trainer', 'sales') then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_page is null or p_page < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lim := least(greatest(coalesce(p_limit, 25), 1), 50);
  off := (least(p_page, 10000) - 1) * lim;
  esc_q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  ql := lower(q);

  with matched as (
    select
      s.user_id,
      s.display_name,
      s.role,
      s.created_at,
      u.email,
      u.email_confirmed_at,
      u.last_sign_in_at
    from public.staff_profiles s
    join auth.users u on u.id = s.user_id
    where s.role in ('workspace_owner', 'trainer', 'sales')
      and not app_private.staff_is_leaving(s.user_id)
      and (p_role is null or s.role = p_role)
      and (
        p_workspace_id is null
        or exists (
          select 1
          from public.workspace_memberships m
          where m.user_id = s.user_id
            and m.workspace_id = p_workspace_id
            and m.revoked_at is null
        )
      )
      and (
        q = ''
        or s.display_name ilike '%' || esc_q || '%' escape '\'
        or u.email ilike '%' || esc_q || '%' escape '\'
        or s.role::text ilike '%' || esc_q || '%' escape '\'
        or replace(s.role::text, '_', ' ') ilike '%' || esc_q || '%' escape '\'
        or (s.role = 'workspace_owner' and (ql like '%owner%' or q like '%مالك%' or q like '%ملاك%' or q like '%ملّاك%'))
        or (s.role = 'trainer' and (ql like '%trainer%' or ql like '%coach%' or q like '%مدرب%'))
        or (s.role = 'sales' and (ql like '%sales%' or q like '%سيلز%' or q like '%مبيعات%'))
        or exists (
          select 1
          from public.workspace_memberships m
          join public.workspaces w on w.id = m.workspace_id
          where m.user_id = s.user_id
            and m.revoked_at is null
            and (
              w.name ilike '%' || esc_q || '%' escape '\'
              or w.slug ilike '%' || esc_q || '%' escape '\'
            )
        )
      )
  ), page_rows as (
    select m.*
    from matched m
    order by
      case when q <> '' and lower(m.display_name) like lower(esc_q) || '%' escape '\' then 0
           when q <> '' and lower(coalesce(m.email, '')) like lower(esc_q) || '%' escape '\' then 1
           else 2
      end,
      m.display_name,
      m.user_id
    offset off limit lim
  )
  select
    (select count(*) from matched),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', user_id,
            'name', display_name,
            'email', email,
            'role', role,
            'created_at', created_at,
            'email_confirmed_at', email_confirmed_at,
            'last_sign_in_at', last_sign_in_at
          )
          order by
            case when q <> '' and lower(display_name) like lower(esc_q) || '%' escape '\' then 0
                 when q <> '' and lower(coalesce(email, '')) like lower(esc_q) || '%' escape '\' then 1
                 else 2
            end,
            display_name,
            user_id
        )
        from page_rows
      ),
      '[]'::jsonb
    )
  into total_count, result;

  return jsonb_build_object(
    'status', 'ok',
    'total', total_count,
    'rows', result,
    'page', least(p_page, 10000),
    'page_size', lim
  );
end $$;

/* -------------------------------------------------------------------- invitations */

create table app_private.staff_invitation_sends (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete restrict,
  sent_by uuid references public.staff_profiles(user_id) on delete restrict,
  sent_at timestamptz not null default now(),
  failed_at timestamptz
);
create index staff_invitation_sends_target on app_private.staff_invitation_sends (target_user_id, sent_at desc);
create index staff_invitation_sends_actor on app_private.staff_invitation_sends (sent_by, sent_at desc);
alter table app_private.staff_invitation_sends owner to postgres;
alter table app_private.staff_invitation_sends enable row level security;
alter table app_private.staff_invitation_sends force row level security;
create policy staff_invitation_sends_postgres_only on app_private.staff_invitation_sends to postgres using (true) with check (true);
revoke all on app_private.staff_invitation_sends from public, anon, authenticated, service_role;
-- The first email of everybody who was invited before there was a record.
insert into app_private.staff_invitation_sends (target_user_id, sent_at)
  select distinct on (r.user_id) r.user_id, r.setup_email_sent_at from app_private.po_staff_provision_requests r
  where r.user_id is not null and r.setup_email_sent_at is not null
    and exists (select 1 from auth.users u where u.id = r.user_id)
  order by r.user_id, r.setup_email_sent_at;

-- Asked before an email goes out. The claim is written first, so two presses cannot both send.
create function public.po_claim_staff_invitation(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_role public.staff_role; v_confirmed timestamptz; v_last timestamptz; v_id uuid;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_user_id is null then return jsonb_build_object('status', 'invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('po.staff.invitation:' || p_user_id::text, 0));
  select s.role, u.email_confirmed_at into v_role, v_confirmed
    from public.staff_profiles s join auth.users u on u.id = s.user_id where s.user_id = p_user_id;
  if v_role is null or v_role not in ('workspace_owner', 'trainer', 'sales') or app_private.staff_is_leaving(p_user_id) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_confirmed is not null then return jsonb_build_object('status', 'joined'); end if;
  select max(sent_at) into v_last from app_private.staff_invitation_sends
    where target_user_id = p_user_id and failed_at is null;
  if v_last > now() - interval '60 seconds' then
    return jsonb_build_object('status', 'too_soon', 'again_at', v_last + interval '60 seconds');
  end if;
  if (select count(*) from app_private.staff_invitation_sends
        where target_user_id = p_user_id and failed_at is null and sent_at > now() - interval '1 hour') >= 5
    or (select count(*) from app_private.staff_invitation_sends
        where sent_by = auth.uid() and failed_at is null and sent_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into app_private.staff_invitation_sends (target_user_id, sent_by) values (p_user_id, auth.uid()) returning id into v_id;
  insert into public.audit_events (actor_user_id, action, target_table, target_id, details)
    values (auth.uid(), 'staff.invitation_sent', 'staff_profiles', p_user_id, jsonb_build_object('role', v_role));
  return jsonb_build_object('status', 'ok', 'send_id', v_id);
end $$;

-- The email did not go out: the claim stops counting, and the older link still stands.
create function public.po_fail_staff_invitation(p_send_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  update app_private.staff_invitation_sends set failed_at = now()
    where id = p_send_id and sent_by = auth.uid() and failed_at is null and sent_at > now() - interval '5 minutes';
  return found;
end $$;
alter function public.po_claim_staff_invitation(uuid) owner to postgres;
alter function public.po_fail_staff_invitation(uuid) owner to postgres;
revoke all on function public.po_claim_staff_invitation(uuid), public.po_fail_staff_invitation(uuid) from public, anon, service_role;
grant execute on function public.po_claim_staff_invitation(uuid), public.po_fail_staff_invitation(uuid) to authenticated;

-- Somebody taken out of their last workspace still has an account, so they can still be sent a sign-in link.
-- The record keeps the workspace they were last in.
create or replace function public.po_staff_recovery_record(p_target_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; limits record;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_target_user_id is null or p_target_user_id=auth.uid()
    or exists(select 1 from app_private.account_deletion_intents where target_user_id=p_target_user_id) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if not exists(select 1 from public.staff_profiles where user_id=p_target_user_id
    and role in ('workspace_owner','trainer','sales')) then
    return jsonb_build_object('status','not_found');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target_user_id::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
  if not app_private.is_platform_owner() then raise exception 'not_permitted' using errcode='42501'; end if;
  select m.workspace_id into ws from public.workspace_memberships m
    where m.user_id=p_target_user_id
    order by m.revoked_at desc nulls first, m.workspace_id limit 1;
  if ws is null then return jsonb_build_object('status','not_found'); end if;
  select * into limits from app_private.recovery_link_limits();
  if (select count(*) from public.recovery_link_issuances
      where issued_by=auth.uid() and issued_at>=now()-limits.per_actor_win)>=limits.per_actor
    or (select count(*) from public.recovery_link_issuances
      where target_user_id=p_target_user_id and issued_at>=now()-limits.per_target_win)>=limits.per_target then
    raise exception 'rate_limited' using errcode='P0001';
  end if;
  insert into public.recovery_link_issuances(workspace_id,target_user_id,issued_by)
    values(ws,p_target_user_id,auth.uid());
  return jsonb_build_object('status','ok','workspace_id',ws);
end $$;

/* ---------------------------------------------------------------------- portraits */

-- Which drawn parts somebody is made of. Names of parts and small numbers, nothing else fits in.
create function app_private.staff_look_is_valid(p_look jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_look) is distinct from 'object' then false else
    p_look ?& array['head', 'face', 'body', 'skin', 'hair', 'wear', 'ground']
    and not exists (select 1 from jsonb_object_keys(p_look) k
      where k not in ('head', 'face', 'body', 'beard', 'glasses', 'skin', 'hair', 'wear', 'ground'))
    and not exists (select 1 from jsonb_each(p_look) x where case
      when x.key in ('skin', 'hair', 'wear', 'ground') then jsonb_typeof(x.value) <> 'number' or x.value::text !~ '^[0-9]{1,2}$'
      else jsonb_typeof(x.value) <> 'string' or x.value #>> '{}' !~ '^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$' end)
  end
$$;
alter function app_private.staff_look_is_valid(jsonb) owner to postgres;
revoke all on function app_private.staff_look_is_valid(jsonb) from public, anon, authenticated, service_role;
grant execute on function app_private.staff_look_is_valid(jsonb) to authenticated, service_role;

alter table public.staff_profiles add column look jsonb
  constraint staff_profiles_look_valid check (look is null or app_private.staff_look_is_valid(look));
comment on column public.staff_profiles.look is 'The drawn portrait: names of Open Peeps parts and colour numbers. Null until it is first seen on the Team page.';

-- `p_only_missing`: keep what somebody was first drawn as, without ever replacing a look that was chosen.
create function public.po_save_staff_looks(p_looks jsonb, p_only_missing boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved integer;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if jsonb_typeof(p_looks) is distinct from 'object' or p_only_missing is null
    or (select count(*) from jsonb_object_keys(p_looks)) not between 1 and 500
    or exists (select 1 from jsonb_each(p_looks) x where x.key !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or not app_private.staff_look_is_valid(x.value)) then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.staff_profiles s set look = x.value
    from jsonb_each(p_looks) x
    where s.user_id = x.key::uuid and s.role in ('workspace_owner', 'trainer', 'sales')
      and s.look is distinct from x.value and (not p_only_missing or s.look is null);
  get diagnostics saved = row_count;
  return jsonb_build_object('status', 'ok', 'saved', saved);
end $$;
alter function public.po_save_staff_looks(jsonb, boolean) owner to postgres;
revoke all on function public.po_save_staff_looks(jsonb, boolean) from public, anon, service_role;
grant execute on function public.po_save_staff_looks(jsonb, boolean) to authenticated;

/* ---------------------------------------------------------------------- the team */

-- Everybody at once: the page draws the whole team. 500 is a guard, and `total` says when it was reached.
create function public.po_team_read()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with team as (
    select s.user_id, s.display_name, s.display_name_version, s.role, s.created_at, s.look,
      u.email, u.email_confirmed_at, u.last_sign_in_at, count(*) over () as total
    from public.staff_profiles s join auth.users u on u.id = s.user_id
    where s.role in ('workspace_owner', 'trainer', 'sales') and not app_private.staff_is_leaving(s.user_id)
    order by s.created_at desc, s.user_id limit 500
  ), load as (
    -- The same count the hand-over uses when an account is removed.
    select a.workspace_id, a.trainer_user_id, count(*) as clients
    from public.client_trainer_assignments a
    join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
    where a.ended_at is null and c.approval_state = 'approved' and c.deletion_state = 'active' and c.deactivated_at is null
    group by a.workspace_id, a.trainer_user_id
  ), given as (
    select a.workspace_id, a.trainer_user_id, max(a.assigned_at) as last_at
    from public.client_trainer_assignments a group by a.workspace_id, a.trainer_user_id
  ), places as (
    select m.user_id, jsonb_agg(jsonb_build_object('workspace_id', m.workspace_id, 'since', m.granted_at, 'until', m.revoked_at,
        'clients', case when m.revoked_at is null then coalesce(l.clients, 0) end,
        'last_given', case when m.revoked_at is null then g.last_at end) order by m.granted_at, m.workspace_id) as list
    from public.workspace_memberships m
    join team t on t.user_id = m.user_id
    left join load l on l.workspace_id = m.workspace_id and l.trainer_user_id = m.user_id
    left join given g on g.workspace_id = m.workspace_id and g.trainer_user_id = m.user_id
    group by m.user_id
  ), sends as (
    select i.target_user_id, max(i.sent_at) as last_at, count(*) as times
    from app_private.staff_invitation_sends i where i.failed_at is null group by i.target_user_id
  )
  select jsonb_build_object('status', 'ok', 'now', now(),
    'total', coalesce((select max(total) from team), 0),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', t.user_id, 'name', t.display_name, 'name_version', t.display_name_version, 'email', t.email, 'role', t.role,
        'created_at', t.created_at, 'joined_at', t.email_confirmed_at, 'last_sign_in_at', t.last_sign_in_at, 'look', t.look,
        -- Null and 0: nobody has a link yet, the first email never went out.
        'link_sent_at', case when t.email_confirmed_at is null then i.last_at end,
        'links_sent', case when t.email_confirmed_at is null then coalesce(i.times, 0) end,
        'places', coalesce(p.list, '[]'::jsonb),
        'pay', (select jsonb_build_object('amount_minor', r.amount_minor::text, 'currency', r.currency, 'month', r.effective_month)
          from public.p7_salary_revisions r
          where r.employee_id = t.user_id and r.effective_month <= (now() at time zone 'Africa/Cairo')::date
          order by r.effective_month desc, r.revision desc limit 1)
      ) order by t.created_at desc, t.user_id)
      from team t left join places p on p.user_id = t.user_id left join sends i on i.target_user_id = t.user_id), '[]'::jsonb),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name,
        'open', w.suspended_at is null and w.archived_at is null) order by w.name, w.id) from public.workspaces w), '[]'::jsonb),
    'gone', coalesce((select jsonb_agg(x.row order by x.at desc, x.id) from (
        select d.created_at as at, s.user_id as id, jsonb_build_object('user_id', s.user_id, 'name', s.display_name, 'role', s.role,
          'look', s.look, 'created_at', s.created_at, 'removed_at', d.created_at) as row
        from app_private.account_deletion_intents d join public.staff_profiles s on s.user_id = d.target_user_id
        where d.target_kind = 'staff' and s.role in ('workspace_owner', 'trainer', 'sales')
        order by d.created_at desc, s.user_id limit 200) x), '[]'::jsonb)
  ) into result;
  return result;
end $$;
alter function public.po_team_read() owner to postgres;
revoke all on function public.po_team_read() from public, anon, service_role;
grant execute on function public.po_team_read() to authenticated;

-- Where a removed coach's clients really went, once the removal has been carried out.
create function public.po_staff_handover(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return (select jsonb_build_object('status', 'ok', 'done', d.db_released_at is not null,
      'to', coalesce((select jsonb_agg(jsonb_build_object('workspace_id', x.workspace_id, 'user_id', x.trainer_user_id, 'clients', x.n))
        from (select a.workspace_id, a.trainer_user_id, count(*) as n from public.client_trainer_assignments a
          where a.source_deletion_intent_id = d.id group by a.workspace_id, a.trainer_user_id) x), '[]'::jsonb))
    from app_private.account_deletion_intents d where d.target_user_id = p_user_id and d.target_kind = 'staff');
end $$;
alter function public.po_staff_handover(uuid) owner to postgres;
revoke all on function public.po_staff_handover(uuid) from public, anon, service_role;
grant execute on function public.po_staff_handover(uuid) to authenticated;

/* ------------------------------------------------------------- one person's points */

-- A point can be moved once. After that, what the new owner received is what can be moved again.
create or replace function app_private.p7_guard_point_moved_once() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.operation = 'reattribute' and new.idempotency_key is not null and exists (
    select 1 from public.p7_adjustment_entries a
    where a.workspace_id = new.workspace_id and a.operation = 'reattribute' and a.idempotency_key is not null
      and a.original_entry_id = new.original_entry_id and a.original_entry_kind = new.original_entry_kind
      and a.staff_user_id = new.staff_user_id) then
    raise exception 'p7_point_already_moved' using errcode = '23505';
  end if;
  return new;
end $$;
alter function app_private.p7_guard_point_moved_once() owner to postgres;
revoke all on function app_private.p7_guard_point_moved_once() from public, anon, authenticated, service_role;
create trigger p7_adjustment_entries_moved_once before insert on public.p7_adjustment_entries
  for each row execute function app_private.p7_guard_point_moved_once();

-- Every point of one person over the last months, in every workspace, with what became of it, and what each month is worth.
create function public.po_person_points(p_person uuid, p_months integer default 6)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  this_month date := app_private.p7_month_for_trigger(statement_timestamp());
  first_month date;
  person public.staff_profiles%rowtype;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into person from public.staff_profiles s where s.user_id = p_person and s.role in ('trainer', 'sales');
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  first_month := (this_month - make_interval(months => least(greatest(coalesce(p_months, 6), 1), 24) - 1))::date;

  with lines as (
    select l.* from app_private.p7_point_lines l
    where l.staff_user_id = p_person and l.effective_month between first_month and this_month
  ), events as (
    select l.recorded_at, l.id, jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'source', l.source, 'ws', l.workspace_id, 'kind', l.kind,
      'c', (l.points * 100)::bigint, 'at', coalesce(e.trigger_at, l.recorded_at),
      'month', to_char(l.effective_month, 'YYYY-MM'),
      'original', case when l.original_month <> l.effective_month then to_char(l.original_month, 'YYYY-MM') end,
      'op', a.operation, 'reason', case when a.reversal_of_entry_id is null then a.reason end,
      'by', w.who,
      'by_name', (select s.display_name from public.staff_profiles s where s.user_id = w.who),
      'of', coalesce(a.reversal_of_entry_id, a.original_entry_id),
      -- The other side of a point that changed hands.
      'other', case when a.operation = 'reattribute' then (select o.staff_user_id from public.p7_adjustment_entries o
        where o.workspace_id = a.workspace_id and o.source_hash = a.source_hash and o.id <> a.id and o.operation = 'reattribute' limit 1) end,
      'away', case when a.operation = 'reattribute' and a.idempotency_key is not null then true end,
      'moved', case when exists (select 1 from public.p7_adjustment_entries o where o.workspace_id = l.workspace_id
        and o.operation = 'reattribute' and o.idempotency_key is not null and o.original_entry_id = l.id and o.staff_user_id = p_person) then true end,
      'dispute', case when d.id is not null then jsonb_strip_nulls(jsonb_build_object('id', d.id, 'why', d.reason_code,
        'state', coalesce(r.outcome, 'open'),
        'back', (select to_char(b.effective_month, 'YYYY-MM') from public.p7_adjustment_entries b
          where b.workspace_id = l.workspace_id and b.reversal_of_entry_id = l.id))) end,
      'assignment', case when l.kind = 'checkin_delay' then a.source_key end,
      'results', case when q.id is not null then jsonb_build_object('of', q.category, 'good', q.positive_count, 'bad', q.negative_count,
        'plus', (q.positive_weight * 100)::bigint, 'minus', (q.negative_weight * 100)::bigint, 'revision', q.revision) end
    )) as row
    from lines l
    left join public.p7_earned_points e on l.source = 'earned' and e.id = l.id
    left join public.p7_adjustment_entries a on l.source = 'adjustment' and a.id = l.id
    left join public.p7_monthly_quality_revisions q on l.source = 'quality' and q.id = l.id
    -- A half point that came back carries no name itself; whoever settled the review gave it back.
    left join lateral (select coalesce(a.actor_user_id, q.created_by, (select z.actor_user_id from app_private.workforce_checkin_dispute_resolutions z
      where z.workspace_id = l.workspace_id and z.ledger_entry_id = l.id)) as who) w on true
    left join lateral (select x.* from app_private.workforce_checkin_disputes x
      where l.kind = 'checkin_delay' and x.workspace_id = l.workspace_id and x.assignment_id = a.source_key
      order by x.opened_at desc limit 1) d on true
    left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
  ), months as (
    select g::date as month from generate_series(first_month::timestamp, this_month::timestamp, interval '1 month') g
  ), answered as (
    -- How much there was to answer, so "2 late" can be read as "2 of 96".
    select app_private.p7_month_for_trigger(s.submitted_at + interval '24 hours') as month, count(*) as n
    from public.client_trainer_assignments ct
    join public.form_assignments fa on fa.workspace_id = ct.workspace_id and fa.client_id = ct.client_id
    join app_private.form_assignment_policies p on p.workspace_id = fa.workspace_id and p.id = fa.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = fa.workspace_id and s.assignment_id = fa.id
    where ct.trainer_user_id = p_person
      and s.submitted_at >= (first_month::timestamp at time zone 'Africa/Cairo') - interval '24 hours'
      and s.submitted_at <= statement_timestamp() - interval '24 hours'
      and ct.assigned_at <= s.submitted_at + interval '24 hours'
      and (ct.ended_at is null or ct.ended_at > s.submitted_at + interval '24 hours')
    group by 1
  )
  select jsonb_build_object('status', 'ok', 'now', to_char(this_month, 'YYYY-MM'),
    'events', coalesce((select jsonb_agg(e.row order by e.recorded_at, e.id) from events e), '[]'::jsonb),
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'), 'net', (pay.net * 100)::bigint, 'waits', to_jsonb(pay.waits),
        'closed', m.month < this_month and cardinality(pay.waits) = 0 and jsonb_array_length(pay.closings) > 0,
        'closed_at', (select max(s.finalized_at) from public.p7_month_snapshots s
          where s.effective_month = m.month and s.workspace_id in (select (c ->> 'workspace_id')::uuid from jsonb_array_elements(pay.closings) c)),
        'closed_in', (select coalesce(jsonb_agg(c ->> 'workspace_id'), '[]'::jsonb) from jsonb_array_elements(pay.closings) c),
        -- Frozen once paid, live before: the same answer the salary page gives.
        'pay', (select r.state -> 'points' from app_private.p7_payroll_rows(array[p_person], (m.month + interval '1 month')::date) r),
        'checkins', coalesce(w.n, 0),
        'plans', (select count(*) from app_private.p7_point_lines l where l.staff_user_id = p_person and l.kind = 'activation' and l.original_month = m.month)
      ) order by m.month)
      from months m cross join lateral app_private.p7_points_pay(array[p_person], m.month) pay left join answered w on w.month = m.month),
    'values', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(v.effective_month, 'YYYY-MM'), 'revision', v.revision,
        'amount_minor', v.amount_minor::text, 'currency', v.currency, 'set_at', v.created_at) order by v.effective_month)
      from (select distinct on (x.effective_month) x.* from public.p7_point_values x where x.employee_id = p_person
        order by x.effective_month, x.revision desc) v), '[]'::jsonb),
    -- What one transformation or one opinion is worth for this person, where it is not the usual one point.
    'weights', coalesce((select jsonb_agg(jsonb_build_object('ws', w.workspace_id, 'of', w.category,
        'plus', (w.positive_weight * 100)::bigint, 'minus', (w.negative_weight * 100)::bigint))
      from (select distinct on (x.workspace_id, x.category) x.* from public.p7_trainer_quality_settings x where x.trainer_id = p_person
        order by x.workspace_id, x.category, x.revision desc) w), '[]'::jsonb),
    -- The first month whose value may still be set: the months before it are in a salary that is paid.
    'value_from', (select to_char(max(p.effective_month), 'YYYY-MM') from public.p7_payroll_approvals p where p.employee_id = p_person),
    'currency', (select s.currency from public.p7_salary_revisions s where s.employee_id = p_person order by s.effective_month desc, s.revision desc limit 1)
  ) into result;
  return result;
end $$;
alter function public.po_person_points(uuid, integer) owner to postgres;
revoke all on function public.po_person_points(uuid, integer) from public, anon, service_role;
grant execute on function public.po_person_points(uuid, integer) to authenticated;
