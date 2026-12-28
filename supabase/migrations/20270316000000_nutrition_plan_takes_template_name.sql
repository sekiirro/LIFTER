-- A client's new plan is called what the template is called now, so it has a name in Nutrition Lab and on the PDF cover.
-- Until now it took the title inside the template's food, which is empty for most templates and never follows a rename.
-- Global templates have no name of their own and keep that title.
create function app_private.nutrition_named_after_template(p_document jsonb, p_workspace_id uuid, p_template_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((
    select p_document || pg_catalog.jsonb_build_object('title', pg_catalog.jsonb_build_object(
      'ar', pg_catalog.btrim(t.display_name), 'en', pg_catalog.btrim(t.display_name)))
    from public.nutrition_workspace_templates t where t.workspace_id = p_workspace_id and t.id = p_template_id), p_document)
$$;
revoke all on function app_private.nutrition_named_after_template(jsonb, uuid, uuid) from public, anon, authenticated, service_role;

-- One clause in each of the two functions that make a plan from a template, added by text: nothing else can drift.
do $$
declare body text; anchor text;
begin
  body := pg_catalog.pg_get_functiondef('public.load_nutrition_template_version(uuid,text,uuid,integer,uuid)'::regprocedure);
  anchor := '  update public.plan_drafts set draft_version=draft.draft_version+1,content=copied_document,';
  if pg_catalog.array_length(pg_catalog.string_to_array(body, anchor), 1) <> 2 then
    raise exception 'load_nutrition_template_version is not the reviewed version';
  end if;
  execute replace(body, anchor, $add$  if p_template_kind='workspace' then
    copied_document := app_private.nutrition_named_after_template(copied_document, root.workspace_id, p_template_id);
  end if;
$add$ || anchor);

  body := pg_catalog.pg_get_functiondef('public.copy_plan_to_draft(uuid,uuid,text,uuid,uuid,integer)'::regprocedure);
  anchor := '  v_copied_content := app_private.f19_sanitize_copied_content(v_source_content);';
  if pg_catalog.array_length(pg_catalog.string_to_array(body, anchor), 1) <> 2 then
    raise exception 'copy_plan_to_draft is not the reviewed version';
  end if;
  execute replace(body, anchor, anchor || $add$

  if p_create_mode = 'template' and v_plan_kind = 'nutrition' then
    v_copied_content := app_private.nutrition_named_after_template(v_copied_content, p_workspace_id, p_source_id);
  end if;$add$);
end $$;
