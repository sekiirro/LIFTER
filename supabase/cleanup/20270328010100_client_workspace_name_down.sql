-- Takes 20270328010100 out: the client's app says LIFTER at the top again.
drop function public.client_workspace_name_read();
notify pgrst, 'reload schema';
