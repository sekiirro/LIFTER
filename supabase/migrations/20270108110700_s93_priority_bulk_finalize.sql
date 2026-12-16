-- Finish the local-variable rename and restore generic client-safe errors.
do $migration$
declare
  definition text := pg_get_functiondef('public.mark_all_priorities_read(uuid)'::regprocedure);
begin
  if position('v_event_key := item->>''event_key'';' in definition) = 0 then
    raise exception 'unexpected mark_all_priorities_read definition';
  end if;
  definition := replace(definition,'prefix := split_part(event_key,'':'',1);','prefix := split_part(v_event_key,'':'',1);');
  definition := replace(definition,'source_id := split_part(event_key,'':'',2)::uuid;','source_id := split_part(v_event_key,'':'',2)::uuid;');
  definition := replace(definition,'  diagnostic text;','');
  definition := replace(definition,'  error_context text;','');
  definition := replace(definition,'raise exception ''priority_state_unavailable'' using errcode=''P0001'', detail=sqlstate||'':''||sqlerrm;',
    'raise exception ''priority_state_unavailable'' using errcode=''P0001'';');
  execute definition;
end
$migration$;
