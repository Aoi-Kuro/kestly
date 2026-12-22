-- Seats over time, finely around registration openings.
--
-- registration_windows: when priority rounds open. The sync function downloads
-- the live term every 15 s for 5 minutes after each opening, then every minute
-- until an hour after it (see supabase/functions/_shared/cadence.ts).
-- The site shows the same dates from src/lib/keydates.ts: add a term's
-- openings in both places.

create table if not exists public.registration_windows (
    term_id   text not null references public.terms (id) on delete cascade,
    opens_at  timestamptz not null,
    primary key (term_id, opens_at)
);
create index if not exists registration_windows_opens_at on public.registration_windows (opens_at);

alter table public.registration_windows enable row level security;
drop policy if exists "registration windows are public" on public.registration_windows;
create policy "registration windows are public" on public.registration_windows
    for select to anon, authenticated using (true);

-- Spring 2027 (term 826), every round and group opening, Almaty time (UTC+5).
insert into public.registration_windows (term_id, opens_at)
select '826', t::timestamptz
  from unnest(array[
      '2026-12-22 09:00+05', '2026-12-22 11:00+05', '2026-12-22 13:00+05', '2026-12-22 14:00+05', '2026-12-22 15:00+05',
      '2026-12-23 09:00+05', '2026-12-23 11:00+05', '2026-12-23 13:00+05', '2026-12-23 14:00+05', '2026-12-23 15:00+05',
      '2026-12-24 09:00+05', '2026-12-24 14:00+05'
  ]) as t
 where exists (select 1 from public.terms where id = '826')
on conflict do nothing;

-- When the registrar generated the file a change was seen in (its own clock,
-- to the second). `at` stays the time the download finished; a download can
-- take minutes during registration.
alter table public.place_changes add column if not exists generated_at timestamptz;

-- Every download of the live term, also those with no change and those that
-- failed: tells "nothing changed" apart from "no data then".
create table if not exists public.place_checks (
    id            bigint generated always as identity primary key,
    term_id       text not null references public.terms (id) on delete cascade,
    started_at    timestamptz not null,   -- request sent
    finished_at   timestamptz not null,   -- answer parsed, or the failure
    generated_at  timestamptz,            -- the registrar's own time in the file
    ok            boolean not null,
    changed       int,                    -- sections whose numbers changed
    error         text
);
create index if not exists place_checks_term_started on public.place_checks (term_id, started_at desc);

alter table public.place_checks enable row level security;
drop policy if exists "place checks are public" on public.place_checks;
create policy "place checks are public" on public.place_checks
    for select to anon, authenticated using (true);

-- Every 15 seconds, but it only calls the function from 10 s to 5 min after an
-- opening; at other times the job does nothing. (The minute job's own check
-- at XX:00:10 covers the first seconds.) Its body says burst, so the function
-- never takes these calls for that on-the-hour check.
select cron.unschedule(jobid) from cron.job where jobname = 'kestly-burst';
select cron.schedule(
    'kestly-burst',
    '15 seconds',
    $$
    select net.http_post(
        url := 'https://gtvunjvhkiikfkhgblrj.supabase.co/functions/v1/sync',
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
