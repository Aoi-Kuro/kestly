-- In the first minute after a registration opening the registrar is slowest
-- (the 09:00 file of 2026-12-22 took 73 s), and one slow download used to hold
-- the term for all of it. Then up to 4 downloads may run at once, still started
-- at least 10 s apart (see pileAt in _shared/cadence.ts). Everywhere else one
-- download at a time, as before (claim_term and terms.busy_until).
--
-- Downloads that run at once can finish out of order: a download is saved only
-- if the registrar made its file after the one already saved (accept_places).

-- One row per download running under the first-minute rule, until its lease ends.
create table if not exists public.term_downloads (
    id           bigint generated always as identity primary key,
    term_id      text not null references public.terms (id) on delete cascade,
    lease_until  timestamptz not null
);
create index if not exists term_downloads_term on public.term_downloads (term_id, lease_until);
alter table public.term_downloads enable row level security; -- no policies: the function only

-- When the registrar made the numbers in terms.places (its "generated at").
alter table public.terms add column if not exists places_generated_at timestamptz;

-- Takes one of p_max download slots: only if the last download started more
-- than p_gap ago and fewer than p_max are running (the single-download lease
-- counts as one). Returns the slot id, or null.
create or replace function public.claim_term_slot(p_id text, p_gap interval, p_lease interval, p_max int)
returns bigint
language plpgsql
as $$
declare
    v_id bigint;
begin
    perform 1 from public.terms where id = p_id for update;
    if exists (select 1 from public.terms where id = p_id and last_fetched >= now() - p_gap) then
        return null;
    end if;
    if (select count(*) from public.term_downloads where term_id = p_id and lease_until > now())
     + (select count(*) from public.terms where id = p_id and busy_until > now()) >= p_max then
        return null;
    end if;
    delete from public.term_downloads where lease_until < now() - interval '1 hour';
    update public.terms set last_fetched = now() where id = p_id;
    insert into public.term_downloads (term_id, lease_until) values (p_id, now() + p_lease) returning id into v_id;
    return v_id;
end;
$$;
revoke execute on function public.claim_term_slot(text, interval, interval, int) from public, anon, authenticated;

-- The single download also waits while first-minute downloads still run.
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
           and not exists (select 1 from public.term_downloads d where d.term_id = p_id and d.lease_until > now())
        returning 1
    )
    select exists (select 1 from claimed);
$$;
revoke execute on function public.claim_term(text, interval, interval) from public, anon, authenticated;

-- Saves a download's numbers unless newer ones are already saved. Returns the
-- numbers it replaces (to work out what changed), or null when it is older and
-- nothing was saved. Without a registrar time (p_generated null) it is saved.
create or replace function public.accept_places(p_id text, p_generated timestamptz, p_places jsonb)
returns jsonb
language plpgsql
as $$
declare
    v_old jsonb;
    v_at timestamptz;
begin
    select places, places_generated_at into v_old, v_at from public.terms where id = p_id for update;
    if p_generated is not null and v_at is not null and p_generated <= v_at then
        return null;
    end if;
    update public.terms
       set places = p_places,
           places_generated_at = coalesce(p_generated, places_generated_at)
     where id = p_id;
    return coalesce(v_old, '{}'::jsonb);
end;
$$;
revoke execute on function public.accept_places(text, timestamptz, jsonb) from public, anon, authenticated;
