-- Keep the canonical P7 projection RPC as the sole monthly-total endpoint.
drop function public.get_sales_monthly_total(uuid, date, uuid);
