-- Rename the PL/pgSQL local that collided with the ON CONFLICT column name;
-- restore sanitized error handling after the local diagnostic probes.
do $migration$
declare
  definition text := pg_get_functiondef('public.mark_all_priorities_read(uuid)'::regprocedure);
begin
  if position('  event_key text;' in definition) = 0
    or position('event_key := item->>''event_key'';' in definition) = 0 then
    raise exception 'unexpected mark_all_priorities_read definition';
  end if;
  definition := replace(definition,'  event_key text;','  v_event_key text;');
  definition := replace(definition,'event_key := item->>''event_key'';','v_event_key := item->>''event_key'';');
  definition := replace(definition,'values(actor,p_workspace_id,event_key,clock_timestamp(),clock_timestamp())',
    'values(actor,p_workspace_id,v_event_key,clock_timestamp(),clock_timestamp())');
  definition := replace(definition,', detail=sqlstate||'':''||left(error_context,1000)','');
  definition := replace(definition,'  error_context text;','');
  definition := replace(definition,'  get stacked diagnostics error_context = pg_exception_context;','');
  execute definition;
end
$migration$;
