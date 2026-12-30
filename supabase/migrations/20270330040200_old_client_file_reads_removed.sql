-- After the app: the app before this one still calls what goes here. Apply only when the new app runs everywhere.
-- One client file for both owners (20270330011000) is on the page. The Platform Owner's own readers have no caller left.
drop function public.po_client_file(uuid, uuid);
drop function public.po_client_answers(uuid, uuid, uuid[]);
