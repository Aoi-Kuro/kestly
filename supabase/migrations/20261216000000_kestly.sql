-- Kestly: registrar sync state, place history, and users' synced plans.

-- Terms seen on registrar.nu.edu.kz/course-schedules. Only the sync function
-- (service role) touches this; the site reads the JSON files in Storage.
create table if not exists public.terms (
    id            text primary key,              -- registrar termid, e.g. '826'
    name          text not null,                 -- 'Spring 2027'
    active        boolean not null default false, -- fetched by the cron job
    data_hash     text,                          -- hash of courses/sections (without enrolment)
    places        jsonb,                         -- last {"ABBR|ST": [enr, cap]}
    sections      int,
    generated_at  text,                          -- registrar's own timestamp in the file
    last_fetched  timestamptz,
    last_changed  timestamptz                    -- last time any place number changed
);

-- One row per change of a section's enrolled/capacity numbers.
create table if not exists public.place_changes (
    id       bigint generated always as identity primary key,
    term_id  text not null references public.terms (id) on delete cascade,
    section  text not null,                      -- 'ABBR|ST'
    enr      int not null,
    cap      int not null,
    at       timestamptz not null default now()
);
create index if not exists place_changes_term_section_at on public.place_changes (term_id, section, at desc);

create table if not exists public.sync_state (
    id             int primary key default 1 check (id = 1),
    discovered_at  timestamptz
);

-- A signed-in user's saved schedules (the whole local state as JSON).
create table if not exists public.plans (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    data        jsonb not null,
    updated_at  timestamptz not null default now()
);

alter table public.terms enable row level security;
alter table public.place_changes enable row level security;
alter table public.sync_state enable row level security;
alter table public.plans enable row level security;

-- Place history is public data (it is what the registrar publishes).
drop policy if exists "place history is public" on public.place_changes;
create policy "place history is public" on public.place_changes
    for select to anon, authenticated using (true);

drop policy if exists "own plan: read" on public.plans;
create policy "own plan: read" on public.plans
    for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "own plan: insert" on public.plans;
create policy "own plan: insert" on public.plans
    for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "own plan: update" on public.plans;
create policy "own plan: update" on public.plans
    for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "own plan: delete" on public.plans;
create policy "own plan: delete" on public.plans
    for delete to authenticated using ((select auth.uid()) = user_id);

-- Public bucket for terms.json, term-<id>.json and places-<id>.json.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kestly', 'kestly', true, 5242880, array['application/json'])
on conflict (id) do update set public = true;

-- Run the sync function every minute. The function itself decides whether
-- to fetch (at most once a minute while numbers change, every 10 minutes when quiet).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'kestly-sync';
select cron.schedule(
    'kestly-sync',
    '* * * * *',
    $$
    select net.http_post(
        url := 'https://gtvunjvhkiikfkhgblrj.supabase.co/functions/v1/sync',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    );
    $$
);
