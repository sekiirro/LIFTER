-- Takes 20270328005000 out. Readings and their history are not touched.
drop function public.staff_client_readings(uuid, uuid);
notify pgrst, 'reload schema';
