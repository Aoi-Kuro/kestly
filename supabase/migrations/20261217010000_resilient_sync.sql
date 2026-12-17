-- The registrar can be slow or return errors for minutes during registration.
-- A download may take up to 2 minutes; while one runs, other calls skip the
-- term (a lease), so a struggling registrar never gets piled-up requests.

alter table public.terms
    add column if not exists busy_until  timestamptz, -- a download is running until then
    add column if not exists last_error  text,        -- last failure, cleared on success
    add column if not exists error_since timestamptz; -- start of the current failure streak

-- Atomically takes the term for one download: only if no download is running
-- and the last one started more than p_gap ago.
create or replace function public.claim_term(p_id text, p_gap interval, p_lease interval)
returns boolean
language sql
as $$
    with claimed as (
        update public.terms
           set last_fetched = now(), busy_until = now() + p_lease
         where id = p_id
           and (busy_until is null or busy_until < now())
           and (last_fetched is null or last_fetched < now() - p_gap)
        returning 1
    )
    select exists (select 1 from claimed);
$$;
revoke execute on function public.claim_term(text, interval, interval) from public, anon, authenticated;

-- Let the call wait as long as the function may run (150 s on the free plan).
select cron.unschedule(jobid) from cron.job where jobname = 'kestly-sync';
select cron.schedule(
    'kestly-sync',
    '* * * * *',
    $$
    select net.http_post(
        url := 'https://gtvunjvhkiikfkhgblrj.supabase.co/functions/v1/sync',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := '{}'::jsonb,
        timeout_milliseconds := 150000
    );
    $$
);
