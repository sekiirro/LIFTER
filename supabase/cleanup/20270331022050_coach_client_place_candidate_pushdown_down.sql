-- Safe undo for 20270331022050_coach_client_place_candidate_pushdown.sql:
-- Restores app_private.coach_client_match and app_private.coach_list_place to
-- their exact 20270331021400 definitions and drops the candidate-scoped helpers.
begin;

create or replace function app_private.coach_client_match(p_workspace_id uuid, p_tokens jsonb)
returns table(id uuid, rank integer) language sql stable security definer set search_path = '' set jit = off as $$
  with typed as materialized (
    -- What was typed, cleaned (coach_search_entries), with both kinds of Arabic digits as 0-9.
    select e.n, e.raw, e.linked, e.handle, translate(e.raw, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') as latin
    from app_private.coach_search_entries(p_tokens) e
  ), entries as materialized (
    select t.n, t.raw, t.linked, t.handle,
      app_private.normalize_search_text_v2(t.raw) as folded, d.mode, d.digits, d.kept,
      not t.linked and d.mode is null as typo
    from typed t
    left join lateral (
      -- A number: only digits and the marks of a number. '+' or '00' say it starts with the country code; one '0' says it does not.
      select case when c.compact ~ '^(\+|00)' then 'start' when c.compact ~ '^0' then 'national' else 'part' end as mode,
        regexp_replace(regexp_replace(c.compact, '^(\+|00|0)', ''), '\D', '', 'g') as digits,
        -- Digits that begin with a zero may also be a part from inside a number ('00020'), so the zeros are kept for that.
        case when c.compact ~ '^0' then regexp_replace(c.compact, '\D', '', 'g') end as kept
      from (select regexp_replace(t.latin, '[^0-9+]', '', 'g') as compact) c
      where not t.linked and t.latin ~ '^[0-9 +().-]+$' and length(regexp_replace(c.compact, '\D', '', 'g')) >= 3
        and regexp_replace(c.compact, '^(\+|00|0)', '') ~ '[0-9]'
    ) d on true
  ), people as materialized (
    select c.id, lower(normalize(c.name, NFKC)) as literal, ' ' || app_private.normalize_search_text_v2(c.name) as name,
      c.username_normalized as username, lower(ltrim(c.telegram_username, '@')) as telegram, lower(c.client_code) as code,
      substr(c.phone_e164, 2) as phone,
      -- The number without its country code: the codes of one digit, of two, and all others have three.
      substr(c.phone_e164, 2 + case when c.phone_e164 ~ '^\+[17]' then 1
        when c.phone_e164 ~ '^\+(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])' then 2 else 3 end) as national
    from public.clients c
    where c.workspace_id = p_workspace_id and c.deletion_state = 'active'
  ), words as materialized (
    select distinct w from people p cross join lateral unnest(string_to_array(btrim(p.name), ' ')) w
  ), parts as materialized (
    -- Each part of a typed name, with the words of this gym's names that are one letter away from it (4 letters or more).
    select e.n, s.part, array(
      select w.w from words w
      where e.typo and length(s.part) >= 4 and s.part ~ '[^0-9.%]' and length(w.w) between length(s.part) - 1 and length(s.part) + 1
        and (extensions.levenshtein_less_equal(s.part, w.w, 1) <= 1
          -- Two neighbours the wrong way round.
          or w.w = any(array(select substr(s.part, 1, i - 1) || substr(s.part, i + 1, 1) || substr(s.part, i, 1) || substr(s.part, i + 2)
            from generate_series(1, length(s.part) - 1) i)))) as near
    from entries e cross join lateral unnest(string_to_array(e.folded, ' ')) s(part)
  ), scored as (
    select p.id, coalesce(l.rank, case when exists (select 1 from parts x where x.n = e.n and cardinality(x.near) > 0)
        and (select bool_and(strpos(p.name, x.part) > 0 or string_to_array(btrim(p.name), ' ') && x.near) from parts x where x.n = e.n)
      then 4 end) as rank
    from people p cross join entries e
    cross join lateral (select least(
      -- A handle: the Telegram name or the username. With '@' or a link, nothing else is read.
      case when p.username = e.handle or p.telegram = e.handle then 1
        when starts_with(p.username, e.handle) or starts_with(p.telegram, e.handle) then 2
        when strpos(p.username, e.handle) > 0 or strpos(p.telegram, e.handle) > 0 then 3 end,
      case e.mode
        when 'start' then case when p.phone = e.digits then 1 when starts_with(p.phone, e.digits) then 2 end
        when 'national' then case when p.national = e.digits then 1 when starts_with(p.national, e.digits) then 2 end
        when 'part' then case when p.phone = e.digits or p.national = e.digits then 1
          when starts_with(p.phone, e.digits) or starts_with(p.national, e.digits) then 2 when strpos(p.phone, e.digits) > 0 then 3 end
      end,
      case when strpos(p.phone, e.kept) > 0 then 3 end,
      case when not e.linked then case when p.code = e.raw then 1 when starts_with(p.code, e.raw) then 2 end end,
      -- The name. An entry the folding leaves empty (%, _, an emoji, another script) is looked for as it is, never as "anybody".
      case when e.linked then null
        when e.folded = '' then case when strpos(p.literal, e.raw) > 0 then 3 end
        when btrim(p.name) = e.folded then 1
        when (select bool_and(strpos(p.name, ' ' || s) > 0) from unnest(string_to_array(e.folded, ' ')) s) then 2
        when (select bool_and(strpos(p.name, s) > 0) from unnest(string_to_array(e.folded, ' ')) s) then 3
      end) as rank) l
  )
  select s.id, max(s.rank) from scored s group by s.id having count(s.rank) = (select count(*) from entries)
$$;
alter function app_private.coach_client_match(uuid, jsonb) owner to postgres;
revoke all on function app_private.coach_client_match(uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function app_private.coach_list_place(p_query jsonb, p_client uuid, p_page integer, p_workspace_id uuid, p_actor uuid, p_ranked boolean) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare result jsonb; down boolean := p_query->'sort'->>'direction' = 'desc'; size integer := (p_query->'page'->>'limit')::integer;
begin
  with m as materialized (select * from app_private.coach_client_match(p_workspace_id, p_query->'search_tokens')
  ), l as materialized (
    select x.*, row_number() over (order by case when p_ranked then m.rank end, case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list(jsonb_set(p_query, '{search_tokens}', '[]'::jsonb)) x join m on m.id = x.id
  ), all_of as (select count(*) as total from l
  ), me as (select l.n from l where l.id = p_client
  ), opened as (
    -- The page they stand on today; else the one asked for; when the list got shorter, its last one.
    select least(coalesce((select (me.n - 1) / size from me), p_page), greatest((all_of.total - 1) / size, 0)) as page from all_of where p_page is not null
  )
  select jsonb_build_object('status', 'ok', 'total', (select total from all_of), 'position', (select n from me),
    -- Who it is, also when they are not in this list.
    'me', (select jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'life', case c.approval_state when 'pending-approval' then 'pending_approval' when 'rejected' then 'rejected'
        else coalesce((select l.lifecycle_state from l where l.id = c.id), app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other') end)
      from public.clients c where c.id = p_client and c.deletion_state = 'active' and (p_workspace_id is null or c.workspace_id = p_workspace_id)),
    'prev', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n - 1),
    'next', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n + 1),
    -- Every page's start, for somebody who asks for the place alone. With a page only its own start and the next one's: ten thousand
    -- people have 667 pages, and nobody stands on more than one.
    'cursors', case when p_page is not null then '[]'::jsonb else coalesce((select jsonb_agg(rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') order by l.n)
      from l where l.n % size = 0 and l.n < (select total from all_of) and l.n <= size * 700), '[]'::jsonb) end)
    || coalesce((select jsonb_build_object('page', o.page,
      'start', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = o.page * size),
      'after', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = (o.page + 1) * size and l.n < (select total from all_of)), 'clients', coalesce((select jsonb_agg(jsonb_build_object(
      'clientId',l.id,
      'workspaceId',l.workspace_id,
      'workspaceName',l.workspace_name,
      'platformUsername',l.username_normalized,
      'telegramUsername',l.telegram_username,
      'firstName',l.first_name,
      'lastName',l.last_name,
      'lifecycleState',l.lifecycle_state,
      'effectiveExpiry',case when l.end_exclusive is null then null else app_private.f23_cairo_date_start(l.end_exclusive) end,
      'remainingSeconds',case when l.urgency is not null and l.lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then l.expiry_seconds else null end,
      'elapsedSeconds',l.elapsed_seconds,
      'resumptionDate',l.resumption_date,
      'packageVersionId',l.version_id,
      'packageName',l.package_name,
      'packageTierRank',l.tier_rank,
      'purchasedDuration',l.purchased_duration,
      'responsibleTrainerName',l.trainer_name,
      'isAssignedToMe',coalesce(l.trainer_user_id=p_actor,false),
      'hasResponsibleTrainer',l.trainer_user_id is not null,
      'initialWorkoutDeliveredAt',l.initial_workout_delivered_at,
      'initialNutritionDeliveredAt',l.initial_nutrition_delivered_at,
      'joinedAt',l.created_at,
      'urgency',l.urgency,
      'pendingActivation',l.pending_activation,
      'urgencyKind',l.urgency_kind,
      'urgencyDueAt',l.urgency_due_at,
      'urgencyRemainingSeconds',l.urgency_remaining_seconds,
      'urgencySourceAssignmentId',l.urgency_source_assignment_id,
      'urgencySourceSubmissionId',app_private.po_submission_revision_identifier(l.workspace_id,l.urgency_source_assignment_id,l.urgency_revision)
    ) order by l.n)
      from l where l.n > o.page * size and l.n <= (o.page + 1) * size), '[]'::jsonb)) from opened o), '{}'::jsonb) into result;
  return result;
end $$;
alter function app_private.coach_list_place(jsonb, uuid, integer, uuid, uuid, boolean) owner to postgres;
revoke all on function app_private.coach_list_place(jsonb, uuid, integer, uuid, uuid, boolean) from public, anon, authenticated, service_role;

alter function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) set enable_nestloop = off;
alter function app_private.po_client_list(jsonb) reset jit;
alter function app_private.client_entitlements(uuid[], date) reset jit;

drop function if exists app_private.po_client_list_for_ids(jsonb, uuid, uuid[]);
drop function if exists app_private.client_entitlements_for_clients(uuid, uuid[], date);

delete from supabase_migrations.schema_migrations where version = '20270331022050';

notify pgrst, 'reload schema';
commit;
