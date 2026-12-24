-- When a term's registration closes (the add deadline) and when withdrawal
-- ends. The sync function stops downloading the term's schedule after the
-- first, except one last download right after each (closedCheck in
-- supabase/functions/_shared/cadence.ts). Without dates (null) it never stops.
-- The site has the same dates in src/lib/keydates.ts (addDeadline,
-- withdrawEnd): add a term's in both places, like registration_windows.
alter table public.terms
    add column if not exists registration_closes timestamptz,
    add column if not exists withdrawal_ends     timestamptz;

-- Spring 2027
update public.terms
   set registration_closes = '2027-01-22 17:30+05', withdrawal_ends = '2027-03-10 17:30+05'
 where id = '826';
