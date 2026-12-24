// Kestly's database for tests: Postgres in this process (PGlite) with every
// file of supabase/migrations applied. What Supabase adds around Postgres
// (roles, cron, vault, storage, auth) is only stubbed as far as they need it.
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = import.meta.glob<string>('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const SUPABASE = `
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create schema vault;
    create table vault.secrets (name text);
    insert into vault.secrets values ('kestly_sync_secret');
    create schema cron;
    create table cron.job (jobid bigint generated always as identity, jobname text);
    create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
    create function cron.unschedule(bigint) returns boolean language sql as 'select true';
`;

export const openDatabase = async () => {
    const db = await PGlite.create();
    await db.exec(SUPABASE);
    for (const file of Object.keys(MIGRATIONS).sort()) {
        try {
            await db.exec(MIGRATIONS[file].replace(/^create extension .*$/gm, ''));
        } catch (e) {
            throw new Error(`${file}: ${(e as Error).message}`);
        }
    }
    return db;
};
