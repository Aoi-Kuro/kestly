// The sync function itself (supabase/functions/sync), run on a test database
// against a made-up registrar: a run that dies midway must lose no change.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

import type { Places } from '../supabase/functions/_shared/schedule.ts';
import { openDatabase } from './helpers/database';
import { fakeSupabase } from './helpers/supabase';

const world = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('npm:@supabase/supabase-js@2', () => ({ createClient: () => world.client }));
vi.mock('npm:unpdf@3.1.0', () => ({ getDocumentProxy: null, getResolvedPDFJS: null }));

const HEADER = ['School', 'Level', 'Course Abbr', 'S/T', 'Course Title', 'Cr(US)', 'Cr(ECTS)', 'Start date', 'End date', 'Days', 'Time', 'Enr', 'Cap', 'Faculty', 'Room'];
/** The registrar's file with these numbers, made this many minutes ago (Almaty time). */
const xls = (places: Places, minutesAgo: number) => {
    const made = new Date(Date.now() + 5 * 3600_000 - minutesAgo * 60_000).toISOString().slice(0, 19).replace('T', ' ');
    const rows = Object.entries(places).map(([key, [enr, cap]]) => {
        const [abbr, st] = key.split('|');
        return ['SSH', 'UG', abbr, st, abbr, 3, 6, '', '', 'M', '09:00 AM-09:50 AM', enr, cap, 'Staff', '7.105'];
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Spring 2027'], [made], HEADER, ...rows]));
    return XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
};

let db: PGlite;
let handler: (req: Request) => Promise<Response>;
let file: ArrayBuffer;
let refuse: string | null = null;
const files = new Map<string, unknown>();

beforeAll(async () => {
    db = await openDatabase();
    world.client = fakeSupabase(db, files, (path) => (path === refuse ? 'HTTP 522 error' : null));
    vi.stubGlobal('Deno', {
        env: { get: (name: string) => (name === 'SYNC_SECRET' ? 'secret' : 'http://test') },
        serve: (h: typeof handler) => { handler = h; },
    });
    vi.stubGlobal('fetch', async (url: string) => (url.includes('termid=826')
        ? new Response(file)
        : new Response('Course schedule for Spring 2027 (<a href="?termid=826">pdf</a>)')));
    const path = '../supabase/functions/sync/index.ts';
    await import(/* @vite-ignore */ path);
}, 60_000);
afterAll(async () => { vi.unstubAllGlobals(); await db.close(); });
beforeEach(async () => {
    refuse = null;
    files.clear();
    await db.exec('delete from terms');
});

/** One manual run with this file; returns what it did with the term. */
const run = async (places: Places, minutesAgo: number) => {
    file = xls(places, minutesAgo);
    const res = await handler(new Request('http://test/sync?force=1', { method: 'POST', headers: { 'x-kestly-sync-secret': 'secret' }, body: '{}' }));
    return (await res.json() as { results: Record<string, unknown>[] }).results[0];
};
const recorded = async (section: string) =>
    (await db.query<{ enr: number }>('select enr from place_changes where section = $1 order by generated_at', [section])).rows.map((r) => r.enr);
const published = () => (files.get('places-826.json') as { places: Places }).places;

describe('sync', () => {
    it('records changes, publishes the numbers and logs the checks', async () => {
        expect(await run({ 'MATH 682|1L': [10, 20], 'ANT 110|1L': [3, 30] }, 3)).toMatchObject({ placesChanged: 2 });
        expect(await run({ 'MATH 682|1L': [11, 20], 'ANT 110|1L': [3, 30] }, 2)).toMatchObject({ placesChanged: 1 });
        expect(await recorded('MATH 682|1L')).toEqual([10, 11]);
        expect(await recorded('ANT 110|1L')).toEqual([3]);
        expect(published()['MATH 682|1L']).toEqual([11, 20]);
        const { rows } = await db.query('select ok, changed from place_checks order by id');
        expect(rows).toEqual([{ ok: true, changed: 2 }, { ok: true, changed: 1 }]);
    });

    // 2026-12-24, 09:22 and 09:30 UTC: "upload places-826.json: HTTP 522 error".
    it.each(['places-826.json', 'term-826.json'])('keeps the changes of a run that dies uploading %s', async (path) => {
        await run({ 'MATH 682|1L': [10, 20] }, 4);
        refuse = path;
        // A new capacity: the schedule file is uploaded too.
        expect(await run({ 'MATH 682|1L': [11, 21] }, 3)).toEqual({ term: '826', error: `upload ${path}: HTTP 522 error` });
        refuse = null;
        await run({ 'MATH 682|1L': [11, 21] }, 2);
        expect(await recorded('MATH 682|1L')).toEqual([10, 11]);
        expect(published()['MATH 682|1L']).toEqual([11, 21]);
    });

    it('leaves an older file out of the record and of what is published', async () => {
        await run({ 'MATH 682|1L': [11, 20] }, 2);
        expect(await run({ 'MATH 682|1L': [10, 20] }, 3)).toMatchObject({ stale: true, placesChanged: 0 });
        expect(await recorded('MATH 682|1L')).toEqual([11]);
        expect(published()['MATH 682|1L']).toEqual([11, 20]);
    });
});
