-- TP-PO-1 R9: session-only RPCs from 20270111100000 kept the default service_role EXECUTE.
-- Every caller uses the signed-in staff session; the service role must not reach their
-- app_private paths (branding-function-privileges guard: approved worker wrappers only).
revoke execute on function public.list_client_form_submissions(uuid, uuid) from service_role;
revoke execute on function public.set_workout_plan_label(uuid, uuid, text, integer, boolean, boolean)
  from service_role;
