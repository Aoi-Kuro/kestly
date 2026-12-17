-- Re-read the registrar page on the next run (the term finder now sees all terms back to 2014).
update public.sync_state set discovered_at = null where id = 1;
