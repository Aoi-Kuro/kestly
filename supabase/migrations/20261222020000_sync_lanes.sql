-- Cron calls go round 12 copies of the sync function (sync-lane-01..12), one
-- per 15-second slot, so each lane is called every 3 minutes: longer than an
-- Edge Function worker lives (150 s from its boot). Every call therefore starts
-- a fresh worker with its whole time for a slow download. Calling one function
-- reused warm workers late in their life: on 2026-12-22 downloads started there
-- were cut off while the registrar (106-117 s a file) was still answering.
-- Lane = floor(epoch / 15) mod 12 + 1, as laneAt in _shared/cadence.ts.

create or replace function public.sync_lane_url()
returns text
language sql
stable
as $$
    select 'https://gtvunjvhkiikfkhgblrj.supabase.co/functions/v1/sync-lane-'
        || lpad(((floor(extract(epoch from clock_timestamp()) / 15))::bigint % 12 + 1)::text, 2, '0');
$$;
revoke execute on function public.sync_lane_url() from public, anon, authenticated;

select cron.schedule(
    'kestly-sync',
    '* * * * *',
    $$
    select net.http_post(
        url := public.sync_lane_url(),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-kestly-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'kestly_sync_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 150000
    );
    $$
);

select cron.schedule(
    'kestly-burst',
    '15 seconds',
    $$
    select net.http_post(
        url := public.sync_lane_url(),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-kestly-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'kestly_sync_secret')
        ),
        body := '{"burst": true}'::jsonb,
        timeout_milliseconds := 150000
    )
    where exists (
        select 1 from public.registration_windows
         where now() >= opens_at + interval '10 seconds'
           and now() <  opens_at + interval '5 minutes'
    );
    $$
);
