-- After the app: the app before this one still calls what goes here. Apply only when the new app runs everywhere.
-- The owner of a workspace publishes with workspace_look_change since 20270330010000, like the platform with its own. The
-- older way had no user left: the Settings page it served is gone. Drafts, uploads and what is published stay as they are.
drop function public.branding_draft_publish(uuid, bigint, text[]), public.branding_publish(uuid, bigint), public.branding_draft_take(uuid, bigint, text[]);
grant branding_definer to postgres;
set role branding_definer;
drop function app_private.branding_publish(uuid, bigint);
drop function app_private.branding_publish_mine(uuid, bigint, text[]);
drop function app_private.branding_draft_take(uuid, bigint, text[]);
reset role;
revoke branding_definer from postgres;
notify pgrst, 'reload schema';
