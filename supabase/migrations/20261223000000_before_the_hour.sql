-- A check at XX:59:30 before each hour from 08:00 to 21:00 Almaty (UTC+5):
-- people drop courses right before an opening. The 15-second job also calls the
-- function once or twice from XX:59:12 to XX:59:30; the function waits for
-- XX:59:30, and a second call finds the download already taken. (The check at
-- XX:59:00 is the minute job's own call. See fixedCheckAt in _shared/cadence.ts.)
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
    )
    or (
        now() >= date_trunc('hour', now()) + interval '59 minutes 12 seconds'
        and now() < date_trunc('hour', now()) + interval '59 minutes 30 seconds'
        and extract(hour from (now() + interval '1 hour') at time zone 'UTC' + interval '5 hours') between 8 and 21
    );
    $$
);
