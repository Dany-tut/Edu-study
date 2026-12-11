-- Refresh only active personal Telegram widgets. Keep the safe-update policy
-- and the existing ownership, trigger routing and grants in place.
do $migration$
declare
  dirty_function regprocedure := to_regprocedure('iskra_private.tg_deeds_dirty()');
  definition text;
  original_statement constant text := 'update tg_deeds_widgets set version=version+1,due_at=now();';
  scoped_statement constant text := 'update tg_deeds_widgets set version=version+1,due_at=now() where not stopped;';
  occurrences integer;
begin
  -- The widget migration may be absent in environments without the pilot.
  if dirty_function is null then
    return;
  end if;

  definition := pg_get_functiondef(dirty_function);
  if strpos(definition, scoped_statement) > 0 and strpos(definition, original_statement) = 0 then
    return;
  end if;
  occurrences := (length(definition) - length(replace(definition, original_statement, ''))) / length(original_statement);
  if occurrences <> 1 then
    raise exception 'Unexpected tg_deeds_dirty definition';
  end if;
  execute replace(definition, original_statement, scoped_statement);
end;
$migration$;
