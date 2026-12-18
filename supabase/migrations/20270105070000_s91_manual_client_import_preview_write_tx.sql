-- S91 BE-01 F11 FR-033: retain authorization row locks while serving the
-- logically read-only preview through PostgREST's read-write RPC transaction.
alter function public.preview_manual_client_import(uuid,jsonb) volatile;
notify pgrst, 'reload schema';
