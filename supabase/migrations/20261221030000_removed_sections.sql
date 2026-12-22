-- A section that disappears from the registrar's schedule is recorded as a
-- change with no numbers (enr and cap null); if it comes back, its numbers
-- are recorded again like a new section's.
alter table public.place_changes alter column enr drop not null;
alter table public.place_changes alter column cap drop not null;
alter table public.place_changes drop constraint if exists place_changes_numbers_together;
alter table public.place_changes add constraint place_changes_numbers_together
    check ((enr is null) = (cap is null));
