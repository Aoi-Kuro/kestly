-- When the registrar answers 429 or 503, the sync function pauses every
-- request to it until registrar_wait_until (its Retry-After, or 1, 2, 4, 8,
-- then 10 minutes for refusals in a row, counted in registrar_strikes).
alter table public.sync_state
    add column if not exists registrar_wait_until timestamptz,
    add column if not exists registrar_strikes    int not null default 0;

insert into public.sync_state (id) values (1) on conflict (id) do nothing;
