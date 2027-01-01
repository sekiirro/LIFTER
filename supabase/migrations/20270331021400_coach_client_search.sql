-- T02-B: the coach's client search (turn 36). Only the coach's door changes: client_list_place, po_client_list and every
-- owners' door stay as they are. With words, the door builds the list without them and keeps who coach_client_match finds, so
-- page, position, previous and next, page starts and total all come from one list. p_ranked false: the coach chose a sort.
-- What was typed, one row for each entry that says something: without the invisible marks that set the direction of text,
-- and with the handle a link or an '@' points at. An entry with nothing left ('@', 't.me/', marks alone) has no row, so it
-- is passed over and never means "anybody".
create function app_private.coach_search_entries(p_tokens jsonb)
returns table(n bigint, typed text, raw text, linked boolean, handle text) language sql immutable security definer set search_path = '' as $$
  select e.n, e.v, r.raw, h.linked, h.handle
  from jsonb_array_elements_text(p_tokens) with ordinality e(v, n)
  cross join lateral (select lower(btrim(regexp_replace(normalize(e.v, NFKC), '[\u200b\u200e\u200f\u061c\u202a-\u202e\u2060\u2066-\u2069\ufeff]', '', 'g'))) as raw) r
  cross join lateral (select l.linked, case when l.linked then rtrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(r.raw,
      '^(https?://)?(www\.)?(t\.me|telegram\.me)/', ''), '^https?://', ''), '^@', ''), '[?#].*$', ''), '/') else r.raw end as handle
    from (select r.raw ~ '^@' or r.raw ~ '^(https?://)?(www\.)?(t\.me|telegram\.me)/' as linked) l) h
  where h.handle <> ''
$$;
alter function app_private.coach_search_entries(jsonb) owner to postgres;
revoke all on function app_private.coach_search_entries(jsonb) from public, anon, authenticated, service_role;

-- The one search rule of the coach's list. Who among the gym's clients every entry finds, and how well:
-- 1 exactly, 2 the beginning of a word, 3 a part of it, 4 one letter off (names only). It reads five columns of the clients
-- themselves: name, username, Telegram, phone and client code. No email, and nothing of any colleague.
create function app_private.coach_client_match(p_workspace_id uuid, p_tokens jsonb)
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

-- client_list_place with the match joined in and the best match first.
create function app_private.coach_list_place(p_query jsonb, p_client uuid, p_page integer, p_workspace_id uuid, p_actor uuid, p_ranked boolean) returns jsonb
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

-- One more parameter with a default: a caller that leaves it out (the app of turn 35) is answered as before. One version only.
drop function public.coach_client_place(uuid, jsonb, uuid, integer);
create function public.coach_client_place(p_workspace_id uuid, p_query jsonb, p_client uuid default null, p_page integer default null, p_ranked boolean default true)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare actor uuid := auth.uid(); asked jsonb; answer jsonb; mine_only jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  mine_only := p_query->'filters'->'trainerIds';
  -- The gym is the one the door was opened for, and the only coach a question may name is the one who asks.
  if not app_private.po_client_question(p_query) or p_page not between 0 and 100000 or p_query->'filters' ? 'workspaceIds'
    or coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false)
    or (mine_only is not null and mine_only not in ('[]'::jsonb, jsonb_build_array(actor))) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  asked := jsonb_set(p_query, '{filters,workspaceIds}', jsonb_build_array(p_workspace_id));
  -- An entry with nothing in it is not asked about; with none left this is the list without words.
  asked := jsonb_set(asked, '{search_tokens}', (select coalesce(jsonb_agg(e.typed order by e.n), '[]'::jsonb)
    from app_private.coach_search_entries(asked->'search_tokens') e));
  -- Without words this is the list everybody has; with words, the coach's own search, best match first unless they chose a sort.
  answer := case when jsonb_array_length(asked->'search_tokens') = 0 then app_private.client_list_place(asked, p_client, p_page, p_workspace_id, actor)
    else app_private.coach_list_place(asked, p_client, p_page, p_workspace_id, actor, coalesce(p_ranked, true)) end;
  if answer->>'status' is distinct from 'ok' then return jsonb_build_object('status', answer->'status'); end if;
  return app_private.only_keys(answer, array['status', 'total', 'position', 'prev', 'next', 'cursors', 'page', 'start', 'after'])
    || jsonb_build_object('ws', p_workspace_id, 'as_of', statement_timestamp(), 'me', case when jsonb_typeof(answer->'me') = 'object' then
      app_private.only_keys(answer->'me', array['name', 'life']) || jsonb_build_object('code',
        (select c.client_code from public.clients c where c.id = p_client and c.workspace_id = p_workspace_id)) end)
    || case when answer ? 'clients' then jsonb_build_object('clients', (
      select coalesce(jsonb_agg(app_private.only_keys(r.v, array['clientId', 'workspaceId', 'workspaceName', 'platformUsername',
          'telegramUsername', 'firstName', 'lastName', 'lifecycleState', 'effectiveExpiry', 'remainingSeconds', 'elapsedSeconds',
          'resumptionDate', 'packageVersionId', 'packageName', 'packageTierRank', 'purchasedDuration', 'isAssignedToMe',
          'hasResponsibleTrainer', 'initialWorkoutDeliveredAt', 'initialNutritionDeliveredAt', 'joinedAt', 'urgency',
          'pendingActivation', 'urgencyKind', 'urgencyDueAt', 'urgencyRemainingSeconds', 'urgencySourceAssignmentId',
          'urgencySourceSubmissionId']) || jsonb_build_object('phone', c.phone_e164) order by r.n), '[]'::jsonb)
      from jsonb_array_elements(answer->'clients') with ordinality r(v, n)
      join public.clients c on c.workspace_id = p_workspace_id and c.id = (r.v->>'clientId')::uuid),
      'months', (select coalesce(jsonb_object_agg(r.v->>'clientId', v.duration_months), '{}'::jsonb)
        from jsonb_array_elements(answer->'clients') r(v)
        join public.package_versions v on v.workspace_id = p_workspace_id and v.id = (r.v->>'packageVersionId')::uuid
        where v.duration_months is not null)) else '{}'::jsonb end;
end $$;
alter function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) owner to postgres;
revoke all on function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) from public, anon, authenticated, service_role;
grant execute on function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) to authenticated;
alter function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) set enable_nestloop = off;
notify pgrst, 'reload schema';
