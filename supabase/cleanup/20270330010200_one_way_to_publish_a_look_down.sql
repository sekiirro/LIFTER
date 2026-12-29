-- Undo of 20270330010200: the older way to publish, exactly as it was. Nothing else changed.
begin;
grant create on schema app_private to branding_definer;
grant branding_definer to postgres;
set role branding_definer;
CREATE OR REPLACE FUNCTION app_private.branding_publish_mine(p_workspace_id uuid, p_expected_revision bigint, p_over text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d app_private.branding_drafts%rowtype; actor uuid := app_private.branding_actor_id(); live jsonb; mine jsonb; was jsonb; clash jsonb; changes jsonb;
begin
  if current_setting('role', true) is distinct from 'authenticated' or actor is null
    or not app_private.has_workspace_access(p_workspace_id, 'manage_branding') then
    raise exception using errcode = '42501', message = 'not_permitted';
  end if;
  perform app_private.look_lock(p_workspace_id);
  select * into d from app_private.branding_drafts x where x.workspace_id = p_workspace_id and x.author = actor for update;
  if not found or d.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_branding_revision'; end if;
  live := app_private.look_branding_published(p_workspace_id);
  mine := app_private.look_branding_parts(d.fields);
  was := app_private.look_branding_parts(live);
  if mine->>'nameEn' = '' and mine->>'nameAr' = '' then raise exception using errcode = '22023', message = 'branding_name_required'; end if;
  select jsonb_agg(jsonb_build_object('part', p.part, 'by', p.published_by, 'at', p.published_at) order by p.part) into clash
    from app_private.workspace_look_parts p join jsonb_each_text(d.touched) t on t.key = p.part
    where p.workspace_id = p_workspace_id and p.version > t.value::bigint and p.published_by is distinct from actor
      and mine->>p.part is distinct from was->>p.part and not p.part = any(coalesce(p_over, '{}'));
  if clash is not null then return jsonb_build_object('status', 'clash', 'parts', clash); end if;
  select coalesce(jsonb_object_agg(k, case when k like 'img:%' then coalesce(d.fields->substr(k, 5), 'null'::jsonb) else mine->k end), '{}'::jsonb) into changes
    from jsonb_object_keys(d.touched) k where live is null or mine->>k is distinct from was->>k;
  perform app_private.look_write(p_workspace_id, actor, changes);
  update app_private.branding_drafts x set touched = '{}'::jsonb, base = app_private.look_versions(p_workspace_id)
    where x.workspace_id = p_workspace_id and x.author = actor;
  return jsonb_build_object('status', 'ok', 'version', (select c.version_id from app_private.branding_current_publications c where c.workspace_id = p_workspace_id));
end $function$;
CREATE OR REPLACE FUNCTION app_private.branding_publish(workspace_id uuid, expected_revision bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare answer jsonb := app_private.branding_publish_mine(branding_publish.workspace_id, branding_publish.expected_revision, '{}');
begin
  if answer->>'status' <> 'ok' then raise exception using errcode = '40001', message = 'branding_changed_elsewhere'; end if;
  return (answer->>'version')::uuid;
end $function$;
CREATE OR REPLACE FUNCTION app_private.branding_draft_take(p_workspace_id uuid, p_expected_revision bigint, p_parts text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := app_private.branding_actor_id(); n integer;
begin
  if current_setting('role', true) is distinct from 'authenticated' or actor is null or p_parts is null
    or not app_private.has_workspace_access(p_workspace_id, 'manage_branding') then
    raise exception using errcode = '42501', message = 'not_permitted'; end if;
  update app_private.branding_drafts x set touched = x.touched - p_parts, revision = x.revision + 1
    where x.workspace_id = p_workspace_id and x.author = actor and x.revision = p_expected_revision;
  get diagnostics n = row_count;
  if n = 0 then raise exception using errcode = '40001', message = 'stale_branding_revision'; end if;
  return app_private.branding_draft_open(p_workspace_id);
end $function$;
revoke all on function app_private.branding_publish_mine(uuid,bigint,text[]), app_private.branding_publish(uuid,bigint), app_private.branding_draft_take(uuid,bigint,text[]) from public, anon, authenticated, service_role;
grant execute on function app_private.branding_publish_mine(uuid,bigint,text[]), app_private.branding_draft_take(uuid,bigint,text[]) to authenticated, postgres;
grant execute on function app_private.branding_publish(uuid,bigint) to authenticated;
reset role;
revoke branding_definer from postgres;
revoke create on schema app_private from branding_definer;
CREATE OR REPLACE FUNCTION public.branding_publish(workspace_id uuid, expected_revision bigint)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select app_private.branding_publish(workspace_id,expected_revision)
$function$;
CREATE OR REPLACE FUNCTION public.branding_draft_publish(p_workspace_id uuid, p_expected_revision bigint, p_over text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select app_private.branding_publish_mine(p_workspace_id, p_expected_revision, p_over) $function$;
CREATE OR REPLACE FUNCTION public.branding_draft_take(p_workspace_id uuid, p_expected_revision bigint, p_parts text[])
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select app_private.branding_draft_take(p_workspace_id, p_expected_revision, p_parts) $function$;
revoke all on function public.branding_publish(uuid,bigint), public.branding_draft_publish(uuid,bigint,text[]), public.branding_draft_take(uuid,bigint,text[]) from public, anon, authenticated, service_role;
grant execute on function public.branding_publish(uuid,bigint), public.branding_draft_publish(uuid,bigint,text[]), public.branding_draft_take(uuid,bigint,text[]) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20270330010200';
notify pgrst, 'reload schema';
commit;
