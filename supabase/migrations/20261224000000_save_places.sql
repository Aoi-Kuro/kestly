-- Saving a download's numbers and recording what changed is one step.
--
-- accept_places saved the numbers, and the sync function inserted the
-- place_changes rows later, after uploading files. On 2026-12-24 two uploads
-- failed in between (HTTP 522, at 09:22 and 09:30 UTC): the next download was
-- compared with numbers already saved, saw no difference, and those changes
-- were never recorded. Here either both are stored or neither is.
--
-- Unless newer numbers are already saved, saves these and adds one
-- place_changes row per section that differs from the numbers they replace:
-- enrolled or capacity changed, a new section (its first numbers), a section
-- no longer in the schedule (null numbers). Returns how many rows it added, or
-- null when the file is older and nothing was saved. Without a registrar time
-- (p_generated null) it is saved. p_at: when the download finished.
create or replace function public.save_places(p_id text, p_generated timestamptz, p_places jsonb, p_at timestamptz)
returns int
language plpgsql
as $$
declare
    v_old jsonb;
    v_at timestamptz;
    v_changed int;
begin
    -- The lock makes downloads that finish together take turns.
    select places, places_generated_at into v_old, v_at from public.terms where id = p_id for update;
    if p_generated is not null and v_at is not null and p_generated <= v_at then
        return null;
    end if;

    insert into public.place_changes (term_id, section, enr, cap, at, generated_at)
    select p_id, coalesce(n.key, o.key), (n.value ->> 0)::int, (n.value ->> 1)::int, p_at, p_generated
      from jsonb_each(p_places) n
      full join jsonb_each(coalesce(v_old, '{}'::jsonb)) o on o.key = n.key
     where n.value is distinct from o.value;
    get diagnostics v_changed = row_count;

    update public.terms
       set places = p_places,
           places_generated_at = coalesce(p_generated, places_generated_at),
           last_changed = case when v_changed > 0 then p_at else last_changed end
     where id = p_id;
    return v_changed;
end;
$$;
revoke execute on function public.save_places(text, timestamptz, jsonb, timestamptz) from public, anon, authenticated;

-- accept_places stays for now: the functions deployed before this one still
-- call it. Drop it in a later migration, once every lane runs the new code.
