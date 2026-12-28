-- Takes 20270328002000 out again. Copies that were sent stay, as every copy does; where they came from is kept by the older tables.
drop function public.po_share_template(uuid, uuid, integer, uuid[], uuid);
drop function public.po_shared_templates();
drop function public.po_template_sharing(uuid, uuid);
drop function app_private.nutrition_template_places(uuid, uuid, jsonb);
drop table app_private.nutrition_template_masters;
notify pgrst, 'reload schema';
