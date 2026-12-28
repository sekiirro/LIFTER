-- Forms Studio, the owner's decisions of 2026-12-25:
--   1. publishing moves what is sent from now on to the new version, unless the form is set not to;
--   2. a draft that was never published can be deleted for good;
--   3. another form can take the place of the weekly check-in, and nobody gets two in one day;
--   4. a follow-up is complete only when the platform owner confirms it. Nothing here moves a point.
-- Published versions, what was sent and what was answered are never touched.

-- ── 1. The rule moves with the form ──────────────────────────────────────────────────────────────────────────────
alter table app_private.form_assignment_policies add column follows_published boolean not null default true;

create function app_private.move_form_sending(
  p_workspace_id uuid, p_form_id uuid, p_version_number integer, p_definition jsonb, p_actor uuid
) returns boolean language plpgsql security definer set search_path = '' as $$
declare policy app_private.form_assignment_policies%rowtype;
begin
  update app_private.form_assignment_policies p set version_number = p_version_number, updated_at = transaction_timestamp()
  where p.workspace_id = p_workspace_id and p.form_id = p_form_id and p.follows_published
    and (p.active or p.paused_at is not null) and p.version_number < p_version_number
    -- A weekly check-in without its two commitment questions would send nothing at all, so the version before it stays.
    and (p.trigger_kind <> 'weekly_checkin' or app_private.f23_checkin_definition_valid(p_definition)
      and app_private.workspace_feature_enabled(p_workspace_id, 'check_ins'))
  returning * into policy;
  if not found then return false; end if;
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (p_actor, 'form.sending_moved', 'form_assignment_policies', policy.id, p_workspace_id,
    pg_catalog.jsonb_build_object('form_id', p_form_id, 'version_number', p_version_number, 'trigger_kind', policy.trigger_kind));
  return true;
end $$;
revoke all on function app_private.move_form_sending(uuid, uuid, integer, jsonb, uuid) from public, anon, authenticated, service_role;

-- One press: the version goes live, and what is sent moves to it or stays, in the same transaction.
create function public.publish_form_and_send(p_workspace_id uuid, p_form_id uuid, p_request_id uuid, p_move_sending boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb; before boolean; sends integer;
begin
  if auth.uid() is null or p_workspace_id is null or p_form_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms') then return null; end if;
  -- The form before its rule: the daily run takes them in this order too.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  select p.follows_published into before from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.form_id = p_form_id for update;
  if before is distinct from coalesce(p_move_sending, true) then
    update app_private.form_assignment_policies set follows_published = coalesce(p_move_sending, true)
      where workspace_id = p_workspace_id and form_id = p_form_id;
  end if;
  result := public.publish_workspace_form(p_workspace_id, p_form_id, p_request_id);
  if result ->> 'status' is distinct from 'ok' then
    -- Nothing was published, so nothing was chosen either.
    update app_private.form_assignment_policies set follows_published = before
      where workspace_id = p_workspace_id and form_id = p_form_id and before is not null;
    return result;
  end if;
  -- The same request asked again answers from memory. What it says about sending has to hold as well.
  perform app_private.move_form_sending(p_workspace_id, p_form_id, (result ->> 'revision')::integer, result -> 'definition', auth.uid());
  select p.version_number into sends from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.form_id = p_form_id and (p.active or p.paused_at is not null);
  return result || pg_catalog.jsonb_build_object('sends', sends);
end $$;
revoke all on function public.publish_form_and_send(uuid, uuid, uuid, boolean) from public, anon, service_role;
grant execute on function public.publish_form_and_send(uuid, uuid, uuid, boolean) to authenticated;

-- ── 2. A draft nobody ever received ──────────────────────────────────────────────────────────────────────────────
create function app_private.form_draft_removable(p_workspace_id uuid, p_form_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.form_versions v where v.workspace_id = p_workspace_id and v.form_id = p_form_id)
    and not exists (select 1 from public.form_versions v
      where v.workspace_id = p_workspace_id and v.form_id = p_form_id and v.status = 'published')
    and not exists (select 1 from public.workspace_default_onboarding_forms d
      where d.workspace_id = p_workspace_id and d.form_id = p_form_id)
    and not exists (select 1 from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.form_id = p_form_id)
$$;
revoke all on function app_private.form_draft_removable(uuid, uuid) from public, anon, authenticated, service_role;

create function public.delete_form_draft(p_workspace_id uuid, p_form_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result jsonb; versions integer;
begin
  if actor is null or p_workspace_id is null or p_form_id is null or p_request_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms') then return null; end if;
  -- The same order as archiving takes them, so the two can never wait for each other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-default-onboarding:' || p_workspace_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || p_form_id::text, 0));
  if not app_private.has_workspace_access(p_workspace_id, 'author_forms') then return null; end if;
  result := app_private.f15_builder_cached_result(p_workspace_id, actor, p_request_id, 'delete', p_form_id::text);
  if result is not null then return result; end if;
  perform 1 from public.forms f where f.workspace_id = p_workspace_id and f.id = p_form_id for update;
  if not found then return '{"status":"missing"}'::jsonb; end if;
  if exists (select 1 from public.form_versions v
      where v.workspace_id = p_workspace_id and v.form_id = p_form_id and v.status = 'published') then
    return '{"status":"published"}'::jsonb;
  end if;
  if not app_private.form_draft_removable(p_workspace_id, p_form_id)
    or exists (select 1 from public.form_assignments a where a.workspace_id = p_workspace_id and a.form_id = p_form_id)
    or exists (select 1 from app_private.form_assignment_selections s where s.workspace_id = p_workspace_id and s.form_id = p_form_id)
    or exists (select 1 from app_private.form_assignment_selection_history h where h.workspace_id = p_workspace_id and h.form_id = p_form_id) then
    return '{"status":"in_use"}'::jsonb;
  end if;
  delete from app_private.form_draft_sending_rules where workspace_id = p_workspace_id and form_id = p_form_id;
  delete from public.form_versions where workspace_id = p_workspace_id and form_id = p_form_id;
  get diagnostics versions = row_count;
  delete from public.forms where workspace_id = p_workspace_id and id = p_form_id;
  -- Answers kept for a repeated request hold the draft's words as well.
  delete from app_private.form_builder_requests r where r.workspace_id = p_workspace_id and r.result ->> 'formId' = p_form_id::text;
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'form.draft_deleted', 'forms', p_form_id, p_workspace_id,
    pg_catalog.jsonb_build_object('form_id', p_form_id, 'versions', versions));
  result := '{"status":"ok"}'::jsonb;
  perform app_private.f15_builder_store_result(p_workspace_id, actor, p_request_id, 'delete', p_form_id::text, result);
  return result;
exception when foreign_key_violation then return '{"status":"in_use"}'::jsonb;
end $$;
revoke all on function public.delete_form_draft(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.delete_form_draft(uuid, uuid, uuid) to authenticated;

-- ── 3. Another form as the weekly check-in ───────────────────────────────────────────────────────────────────────
-- One place, taken by the form that is on. The ones before it keep their rule, switched off: every check-in they ever
-- sent is recognised by that rule, in the clients' history, in reports and in follow-ups.
drop index app_private.form_assignment_policies_one_weekly_checkin;
create unique index form_assignment_policies_one_weekly_checkin on app_private.form_assignment_policies (workspace_id)
  where trigger_kind = 'weekly_checkin' and active;

create function app_private.keep_weekly_checkin_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.trigger_kind = 'weekly_checkin' and new.trigger_kind <> 'weekly_checkin' and exists (
    select 1 from app_private.form_assignment_occurrences o where o.workspace_id = old.workspace_id and o.policy_id = old.id) then
    raise exception 'weekly check-in history belongs to this rule' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function app_private.keep_weekly_checkin_history() from public, anon, authenticated, service_role;
create trigger form_policy_keeps_weekly_history before update on app_private.form_assignment_policies
  for each row execute function app_private.keep_weekly_checkin_history();

-- `p_instead_of` is the form the coach saw in that place, so two people changing it at once cannot undo each other unseen.
create function public.replace_weekly_checkin_form(p_workspace_id uuid, p_form_id uuid, p_version_number integer, p_instead_of uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); held_by uuid; one uuid; result jsonb;
begin
  if actor is null or p_workspace_id is null or p_form_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then return '{"status":"not_found"}'::jsonb; end if;
  -- Both forms, always in the same order.
  for one in select x from pg_catalog.unnest(array[p_form_id, p_instead_of]) x where x is not null group by x order by x loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f15-form:' || p_workspace_id::text || ':' || one::text, 0));
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('f23-checkin:' || p_workspace_id::text, 0));
  select p.form_id into held_by from app_private.form_assignment_policies p
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' and p.active;
  if held_by is distinct from p_instead_of and held_by is distinct from p_form_id then return '{"status":"conflict"}'::jsonb; end if;
  begin
    if held_by is distinct from p_form_id then
      update app_private.form_assignment_policies set active = false, updated_at = clock_timestamp()
        where workspace_id = p_workspace_id and form_id = held_by;
    end if;
    result := public.configure_weekly_checkin_form(p_workspace_id, p_form_id, p_version_number);
    if result ->> 'status' is distinct from 'configured' then raise exception 'weekly check-in refused' using errcode = 'P0001'; end if;
  exception when others then
    -- The form before it is back in its place.
    return pg_catalog.jsonb_build_object('status', coalesce(nullif(result ->> 'status', 'configured'), 'invalid'));
  end;
  if held_by is not null and held_by <> p_form_id then
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'progress.checkin_form_replaced', 'forms', p_form_id, p_workspace_id,
      pg_catalog.jsonb_build_object('form_id', p_form_id, 'instead_of', held_by));
  end if;
  return result || pg_catalog.jsonb_build_object('before', held_by);
end $$;
revoke all on function public.replace_weekly_checkin_form(uuid, uuid, integer, uuid) from public, anon, service_role;
grant execute on function public.replace_weekly_checkin_form(uuid, uuid, integer, uuid) to authenticated;

-- ── The functions that have to know ──────────────────────────────────────────────────────────────────────────────
-- Changed by text, so nothing else in them can drift, and the migration stops when a function is not the reviewed one.
do $$
declare part text[]; body text;
begin
  foreach part slice 1 in array array[
    -- Every way of publishing moves the rule, not only the studio's.
    ['app_private.publish_workspace_form(uuid,uuid,uuid,uuid)',
     '        ''trigger_kind'', draft_rule.trigger_kind
      )
    );
  end if;',
     '        ''trigger_kind'', draft_rule.trigger_kind
      )
    );
  else
    perform app_private.move_form_sending(p_workspace_id, p_form_id, next_revision, current_version.definition, p_actor_user_id);
  end if;'],
    -- An archived draft leaves a closed copy behind. It may go when no version was ever published.
    ['app_private.guard_f15_form_version()',
     '    if old.status <> ''draft'' then',
     '    if old.status = ''published'' or old.status <> ''draft'' and exists (select 1 from public.form_versions v
      where v.workspace_id = old.workspace_id and v.form_id = old.form_id and v.status = ''published'') then'],
    ['public.configure_weekly_checkin_form(uuid,uuid,integer)',
     'p.trigger_kind = ''weekly_checkin'' and p.form_id <> p_form_id)',
     'p.trigger_kind = ''weekly_checkin'' and p.form_id <> p_form_id and p.active)'],
    -- Replaced while this run was waiting for the form.
    ['app_private.f23_weekly_checkin_run(date)',
     '      select v.status into latest_status from public.form_versions v',
     '      continue when not exists (select 1 from app_private.form_assignment_policies p where p.id = policy.id and p.active);
      select v.status into latest_status from public.form_versions v'],
    -- Whoever got the form before it today is done for this week.
    ['app_private.f23_weekly_checkin_run(date)',
     'and app_private.f23_checkin_due_index(c.workspace_id, c.id, today) is not null;',
     'and app_private.f23_checkin_due_index(c.workspace_id, c.id, today) is not null
        and not exists (select 1 from public.form_assignments a
          where a.workspace_id = c.workspace_id and a.client_id = c.id and a.occurrence_key = checkin_key);'],
    ['public.weekly_checkin_configuration(uuid)',
     'where p.workspace_id = p_workspace_id and p.trigger_kind = ''weekly_checkin'';',
     'where p.workspace_id = p_workspace_id and p.trigger_kind = ''weekly_checkin''
  order by p.active desc, p.updated_at desc limit 1;'],
    ['public.client_self_progress()',
     'where p.workspace_id = client_row.workspace_id and p.trigger_kind = ''weekly_checkin'';',
     'where p.workspace_id = client_row.workspace_id and p.trigger_kind = ''weekly_checkin''
    order by p.active desc, p.updated_at desc limit 1;'],
    ['public.read_forms_studio(uuid)',
     '''since'', (p.configured_at at time zone ''Africa/Cairo'')::date) end,',
     '''since'', (p.configured_at at time zone ''Africa/Cairo'')::date, ''follows'', p.follows_published) end,
      ''before'', case when p.id is not null and not p.active and p.paused_at is null then p.trigger_kind end,
      ''removable'', case when app_private.form_draft_removable(f.workspace_id, f.id) then true end,'],
    ['public.read_forms_studio(uuid)',
     '    -- The weekly place stays taken by the form that had it once, also after it was removed. Today''s rule, told as it is.
    ''checkinHeldBy'', (select p.form_id from app_private.form_assignment_policies p where p.workspace_id = p_workspace_id and p.trigger_kind = ''weekly_checkin''),',
     '    ''checkinHeldBy'', (select p.form_id from app_private.form_assignment_policies p
      where p.workspace_id = p_workspace_id and p.trigger_kind = ''weekly_checkin'' and p.active),
    ''automaticWeekly'', exists (select 1 from cron.job j where j.jobname = ''lifter-f23-weekly-checkins'' and j.active),']
  ] loop
    body := pg_catalog.pg_get_functiondef(part[1]::regprocedure);
    if pg_catalog.array_length(pg_catalog.string_to_array(body, part[2]), 1) is distinct from 2 then
      raise exception '% is not the reviewed version', part[1];
    end if;
    execute replace(body, part[2], part[3]);
  end loop;
end $$;

-- ── 4. A follow-up is complete when the platform owner says so ───────────────────────────────────────────────────
-- 'Followed Up' stays what a trainer or a workspace owner recorded. This is the yes to it, given by hand. Reading a
-- check-in writes neither. How points take it into account is not decided here.
create table app_private.checkin_followup_confirmations (
  workspace_id uuid not null,
  assignment_id uuid not null,
  confirmed_by uuid not null references auth.users (id) on delete restrict,
  confirmed_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, assignment_id),
  foreign key (workspace_id, assignment_id) references app_private.form_submissions (workspace_id, assignment_id) on delete cascade
);
create index checkin_followup_confirmations_by_idx on app_private.checkin_followup_confirmations (confirmed_by);
-- From when a confirmation is asked for. What was followed up before stays as it was.
create table app_private.checkin_confirmation_rule (
  only_one boolean primary key default true check (only_one),
  starts_at timestamptz not null
);
insert into app_private.checkin_confirmation_rule (starts_at) values (now());
alter table app_private.checkin_followup_confirmations enable row level security;
alter table app_private.checkin_followup_confirmations force row level security;
alter table app_private.checkin_confirmation_rule enable row level security;
alter table app_private.checkin_confirmation_rule force row level security;
revoke all on app_private.checkin_followup_confirmations, app_private.checkin_confirmation_rule
  from public, anon, authenticated, service_role;

create function app_private.guard_checkin_confirmation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and (app_private.retention_purge_context_allows(tg_relid, 'DELETE') or not exists (
    select 1 from app_private.form_submissions s where s.workspace_id = old.workspace_id and s.assignment_id = old.assignment_id)) then
    return old;
  end if;
  raise exception 'check-in confirmations are append-only' using errcode = '23514';
end $$;
revoke all on function app_private.guard_checkin_confirmation() from public, anon, authenticated, service_role;
create trigger checkin_followup_confirmations_append_only before update or delete on app_private.checkin_followup_confirmations
  for each row execute function app_private.guard_checkin_confirmation();
create trigger checkin_followup_confirmations_no_truncate before truncate on app_private.checkin_followup_confirmations
  for each statement execute function app_private.guard_checkin_confirmation();

-- The one place that says how far a follow-up is: nobody, somebody said so, or confirmed.
create function app_private.checkin_followup_state(p_workspace_id uuid, p_assignment_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'state', case when c.confirmed_at is not null or t.occurred_at < r.starts_at then 'confirmed'
      when t.occurred_at is not null then 'reported' else 'none' end,
    'reportedAt', t.occurred_at, 'confirmedAt', c.confirmed_at)
  from app_private.checkin_confirmation_rule r
  left join lateral (select x.occurred_at from app_private.workforce_checkin_transitions x
    where x.workspace_id = p_workspace_id and x.assignment_id = p_assignment_id and x.status = 'Followed Up') t on true
  left join app_private.checkin_followup_confirmations c on c.workspace_id = p_workspace_id and c.assignment_id = p_assignment_id
$$;
revoke all on function app_private.checkin_followup_state(uuid, uuid) from public, anon, authenticated, service_role;

create function public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); one uuid; confirmed integer := 0;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_ids is null or cardinality(p_assignment_ids) not between 1 and 200 then return '{"status":"invalid_input"}'::jsonb; end if;
  for one in select distinct x from pg_catalog.unnest(p_assignment_ids) x where x is not null order by x loop
    -- Records the follow-up when nobody did, and refuses anything that is not an answered weekly check-in of this workspace.
    perform public.confirm_trainer_checkin_followup(p_workspace_id, one);
    insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by)
      values (p_workspace_id, one, actor) on conflict do nothing;
    if found then
      confirmed := confirmed + 1;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'audit.opaque_reference', 'opaque_reference', one, p_workspace_id, pg_catalog.jsonb_build_object('reference_id', one));
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'confirmed', confirmed);
end $$;
revoke all on function public.confirm_checkin_followups(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.confirm_checkin_followups(uuid, uuid[]) to authenticated;

-- Which of these still wait for the platform owner. Asking changes nothing.
create function public.checkins_waiting_for_confirmation(p_workspace_id uuid, p_assignment_ids uuid[])
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return coalesce((select pg_catalog.array_agg(x order by x) from (select distinct u as x from pg_catalog.unnest(p_assignment_ids[1:1000]) u) ids
    where app_private.checkin_followup_state(p_workspace_id, x) ->> 'state' = 'reported'), '{}'::uuid[]);
end $$;
revoke all on function public.checkins_waiting_for_confirmation(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.checkins_waiting_for_confirmation(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';
