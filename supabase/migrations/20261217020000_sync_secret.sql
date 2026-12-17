-- The sync function now rejects calls without the shared secret header
-- x-kestly-sync-secret. The cron job reads the secret from Supabase Vault at
-- every call, so it is never stored in the job text or in this repository.
--
-- Before applying: create the Vault secret 'kestly_sync_secret' and set the
-- same value as the function secret SYNC_SECRET (supabase secrets set).

do $$
begin
    if not exists (select 1 from vault.secrets where name = 'kestly_sync_secret') then
        raise exception 'Vault secret kestly_sync_secret is missing: create it before this migration';
    end if;
end
$$;

select cron.unschedule(jobid) from cron.job where jobname = 'kestly-sync';
select cron.schedule(
    'kestly-sync',
    '* * * * *',
    $$
    select net.http_post(
        url := 'https://gtvunjvhkiikfkhgblrj.supabase.co/functions/v1/sync',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-kestly-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'kestly_sync_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 150000
    );
    $$
);
