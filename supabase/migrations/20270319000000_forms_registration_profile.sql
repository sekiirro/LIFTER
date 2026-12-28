-- Name and age in a form come from the client's registration: clients.name and clients.date_of_birth, and nowhere else.
-- A question is linked by its type and field (profileText/fullName, computedAge/dateOfBirth), never by its words or place.
--   1. a client whose registration has no birth date gives it once, from a form that asks for their age. It goes where
--      registration keeps it. A date that is already there is never replaced;
--   2. whoever reads a reply can be told the age that belongs to it.

-- Everything here leans on these. If one of them is not the version this was written against, nothing goes in.
do $$
declare wrong text;
begin
  select pg_catalog.string_agg(f.name, ', ') into wrong
  from (values
    ('app_private.f12_guard_client_transition()', 'cb29398975b0f7a2b576497206e1a47f'),
    ('public.read_form_replies(uuid,uuid)', '4441800d5cd53ddc9f0e02f8cfae4932')
  ) f(name, reviewed)
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(f.name)
  where p.oid is null or pg_catalog.md5(p.prosrc) <> f.reviewed;
  if wrong is not null then raise exception 'not the reviewed version: %', wrong; end if;
end $$;

-- ── The one change a client's row allows here ────────────────────────────────────────────────────────────────────
-- Empty to a date, by the client, with nothing else in the row changing. Every other rule of the guard stays.
do $$
declare
  body text := pg_catalog.pg_get_functiondef('app_private.f12_guard_client_transition()'::pg_catalog.regprocedure);
  spot constant text := E'\n  if old.deactivated_at is not null then\n';
begin
  if (pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, spot, ''))) <> pg_catalog.length(spot) then
    raise exception 'the client guard does not have the expected place';
  end if;
  execute pg_catalog.replace(body, spot, $guard$
  if old.deletion_state = 'active'
    and new.deletion_state = 'active'
    and old.approval_state = 'approved'
    and old.deactivated_at is null
    and old.date_of_birth is null
    and new.date_of_birth is not null
    and old.auth_user_id = auth.uid()
    and (to_jsonb(new) - 'date_of_birth') = (to_jsonb(old) - 'date_of_birth') then
    return new;
  end if;
$guard$ || spot);
end $$;

create function public.complete_client_birth_date(p_assignment_id uuid, p_date_of_birth text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.clients%rowtype;
  given date;
begin
  if auth.uid() is null or p_assignment_id is null then return '{"status":"not_found"}'::jsonb; end if;
  -- Their own form, one that asks for their age, in a portal that is open to them.
  select c.* into me
  from public.clients c
  join app_private.f22_portal_client() self on self.workspace_id = c.workspace_id and self.client_id = c.id
  join public.form_assignments a on a.workspace_id = c.workspace_id and a.client_id = c.id
  where a.id = p_assignment_id
    and a.version_snapshot @> '{"questions":[{"type":"computedAge","dateOfBirthField":"dateOfBirth"}]}'::jsonb
  for update of c;
  if not found then return '{"status":"not_found"}'::jsonb; end if;
  -- Registration, or another tab, was first. What is there counts.
  if me.date_of_birth is not null then
    return pg_catalog.jsonb_build_object('status', 'kept', 'dateOfBirth', me.date_of_birth);
  end if;
  -- The rules of registration.
  if p_date_of_birth is null or p_date_of_birth !~ '^\d{4}-\d{2}-\d{2}$' then return '{"status":"invalid"}'::jsonb; end if;
  begin
    given := p_date_of_birth::date;
  exception when others then
    return '{"status":"invalid"}'::jsonb;
  end;
  if given >= (clock_timestamp() at time zone 'Africa/Cairo')::date then return '{"status":"invalid"}'::jsonb; end if;
  update public.clients c set date_of_birth = given where c.workspace_id = me.workspace_id and c.id = me.id;
  -- That it happened, not the date.
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (auth.uid(), 'client.birth_date_completed', 'clients', me.id, me.workspace_id,
    pg_catalog.jsonb_build_object('assignment_id', p_assignment_id));
  return pg_catalog.jsonb_build_object('status', 'saved', 'dateOfBirth', given);
end $$;
alter function public.complete_client_birth_date(uuid, text) owner to postgres;
revoke all on function public.complete_client_birth_date(uuid, text) from public, anon, service_role;
grant execute on function public.complete_client_birth_date(uuid, text) to authenticated;
comment on function public.complete_client_birth_date(uuid, text) is
  'A client gives the birth date their registration does not have, once. Never replaces one.';

-- ── The age that belongs to a reply ──────────────────────────────────────────────────────────────────────────────
-- Only for a reply to a version that asks for the age: whole years, in Cairo, on the day they answered. The date itself
-- is told to nobody.
do $$
declare
  body text := pg_catalog.pg_get_functiondef('public.read_form_replies(uuid,uuid)'::pg_catalog.regprocedure);
  sent_from constant text := 'select a.id, a.form_id, a.client_id, a.version_number, a.created_at, a.client_deadline_at, s.submitted_at,';
  told_from constant text := $q$'answeredOn', (l.submitted_at at time zone 'Africa/Cairo')::date)) ||$q$;
begin
  if (pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, sent_from, ''))) <> pg_catalog.length(sent_from)
    or (pg_catalog.length(body) - pg_catalog.length(pg_catalog.replace(body, told_from, ''))) <> pg_catalog.length(told_from) then
    raise exception 'the replies do not have the expected places';
  end if;
  body := pg_catalog.replace(body, sent_from,
    'select a.id, a.form_id, a.client_id, c.date_of_birth, a.version_number, a.created_at, a.client_deadline_at, s.submitted_at,');
  body := pg_catalog.replace(body, told_from, $q$'answeredOn', (l.submitted_at at time zone 'Africa/Cairo')::date,
      'age', case when l.submitted_at is not null and exists (select 1 from public.form_versions v
        where v.workspace_id = p_workspace_id and v.form_id = l.form_id and v.version_number = l.version_number
          and v.definition @> '{"questions":[{"type":"computedAge","dateOfBirthField":"dateOfBirth"}]}'::jsonb)
        and l.date_of_birth <= (l.submitted_at at time zone 'Africa/Cairo')::date
        then extract(year from pg_catalog.age((l.submitted_at at time zone 'Africa/Cairo')::date::timestamp, l.date_of_birth::timestamp))::integer end)) ||$q$);
  execute body;
end $$;
