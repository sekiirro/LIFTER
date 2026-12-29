-- The three readings of the owner's Home belong to a signed-in person. 20270330000000 took the right from everybody and from
-- visitors, but a new function here is also given to the service key by default, and that stayed. Nothing calls them with it.
revoke execute on function public.wo_home_turns(uuid), public.wo_home_month(uuid), public.wo_home_clients(uuid) from service_role;
