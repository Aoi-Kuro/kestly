-- Course requirements and registration priorities (prerequisites,
-- corequisites, antirequisites, 1st-4th priority) from the registrar's PDFs,
-- one per academic level. The sync function reads one level at a time and
-- publishes all of them together as reqs-<term>.json.

create table if not exists public.term_requisites (
    term_id     text not null references public.terms (id) on delete cascade,
    level       text not null,          -- registrar academiclevel: 1 UG, 2 Master, 3 PhD
    data        jsonb,                  -- {"CHEM431": [{pre, co, anti, prio}]}
    data_hash   text,
    courses     int,
    checked_at  timestamptz,            -- last download started
    changed_at  timestamptz,            -- last time the parsed rows changed
    last_error  text,
    primary key (term_id, level)
);

alter table public.term_requisites enable row level security;

-- Atomically takes one level of one term for a download: only if nobody
-- checked it within p_gap.
create or replace function public.claim_requisites(p_term text, p_level text, p_gap interval)
returns boolean
language sql
as $$
    with claimed as (
        update public.term_requisites
           set checked_at = now()
         where term_id = p_term and level = p_level
           and (checked_at is null or checked_at < now() - p_gap)
        returning 1
    )
    select exists (select 1 from claimed);
$$;
revoke execute on function public.claim_requisites(text, text, interval) from public, anon, authenticated;
