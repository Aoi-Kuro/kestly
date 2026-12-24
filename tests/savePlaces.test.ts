// save_places (supabase/migrations): saving a download's numbers and recording
// what changed in place_changes, as one step.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Places } from '../supabase/functions/_shared/schedule.ts';
import { openDatabase } from './helpers/database';

let db: PGlite;
beforeAll(async () => { db = await openDatabase(); }, 60_000);
afterAll(() => db.close());
beforeEach(() => db.exec(`delete from terms; insert into terms (id, name, active) values ('826', 'Spring 2027', true);`));

/** A minute of 2026-12-24, 09:00 UTC on. */
const at = (minute: number, second = 0) => new Date(Date.UTC(2026, 11, 24, 9, minute, second)).toISOString();
const save = async (places: Places, generated: string | null, finished = at(59)) =>
    (await db.query<{ n: number | null }>('select save_places($1, $2, $3, $4) as n', ['826', generated, JSON.stringify(places), finished])).rows[0].n;
const saved = async () => (await db.query<{ places: Places | null, places_generated_at: Date | null, last_changed: Date | null }>(
    `select places, places_generated_at, last_changed from terms where id = '826'`)).rows[0];
const rows = async () => (await db.query<{ section: string, enr: number | null, cap: number | null, at: Date, generated_at: Date | null }>(
    'select section, enr, cap, at, generated_at from place_changes order by id')).rows;
/** The rows added by the last save, as [section, enr, cap], sorted. */
const changesOf = async (before: Places, after: Places) => {
    await save(before, at(1));
    await db.exec('delete from place_changes');
    const n = await save(after, at(2));
    const list = (await rows()).map((r) => [r.section, r.enr, r.cap]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(n).toBe(list.length);
    return list;
};

describe('save_places: what counts as a change', () => {
    it('records enrolled and capacity changes, both ways', async () => {
        expect(await changesOf({ 'A|1L': [10, 20], 'B|1L': [5, 30], 'C|1L': [1, 9] }, { 'A|1L': [11, 20], 'B|1L': [5, 25], 'C|1L': [1, 9] }))
            .toEqual([['A|1L', 11, 20], ['B|1L', 5, 25]]);
    });
    it('records nothing when nothing changed', async () => {
        expect(await changesOf({ 'A|1L': [10, 20] }, { 'A|1L': [10, 20] })).toEqual([]);
    });
    it('records a new section with its first numbers', async () => {
        expect(await changesOf({ 'A|1L': [10, 20] }, { 'A|1L': [10, 20], 'A|2L': [0, 15] })).toEqual([['A|2L', 0, 15]]);
    });
    it('records a removed section with no numbers', async () => {
        expect(await changesOf({ 'A|1L': [10, 20], 'A|2L': [3, 15] }, { 'A|1L': [10, 20] })).toEqual([['A|2L', null, null]]);
    });
    it('sees one section replaced by another', async () => {
        expect(await changesOf({ 'A|1L': [1, 20] }, { 'A|2L': [0, 20] })).toEqual([['A|1L', null, null], ['A|2L', 0, 20]]);
    });
    it('records every section of the first download', async () => {
        expect(await save({ 'A|1L': [1, 20], 'B|1L': [2, 20] }, at(1))).toBe(2);
        expect(await rows()).toHaveLength(2);
    });
});

describe('save_places: one step', () => {
    it('stores the numbers with their changes and both times', async () => {
        await save({ 'A|1L': [10, 20] }, at(1), at(1, 9));
        await save({ 'A|1L': [11, 20] }, at(2), at(2, 9));
        expect((await rows()).at(-1)).toEqual({ section: 'A|1L', enr: 11, cap: 20, at: new Date(at(2, 9)), generated_at: new Date(at(2)) });
        expect(await saved()).toEqual({ places: { 'A|1L': [11, 20] }, places_generated_at: new Date(at(2)), last_changed: new Date(at(2, 9)) });
    });

    it('saves no numbers when their changes cannot be recorded, so the next download records them', async () => {
        await save({ 'A|1L': [10, 20] }, at(1), at(1));
        await db.exec(`alter table place_changes add constraint broken check (enr <> 11) not valid`);
        try {
            await expect(save({ 'A|1L': [11, 20] }, at(2))).rejects.toThrow(/broken/);
        } finally {
            await db.exec('alter table place_changes drop constraint broken');
        }
        expect(await saved()).toEqual({ places: { 'A|1L': [10, 20] }, places_generated_at: new Date(at(1)), last_changed: new Date(at(1)) });
        expect(await save({ 'A|1L': [11, 20] }, at(3))).toBe(1);
        expect((await rows()).map((r) => r.enr)).toEqual([10, 11]);
    });

    it('ignores a file older than, or as old as, the saved one', async () => {
        await save({ 'A|1L': [10, 20] }, at(5));
        expect(await save({ 'A|1L': [9, 20] }, at(4))).toBeNull();
        expect(await save({ 'A|1L': [9, 20] }, at(5))).toBeNull();
        expect(await rows()).toHaveLength(1);
        expect((await saved()).places).toEqual({ 'A|1L': [10, 20] });
    });

    it('saves a file without a registrar time, keeping the last known one', async () => {
        await save({ 'A|1L': [10, 20] }, at(5));
        expect(await save({ 'A|1L': [12, 20] }, null)).toBe(1);
        expect((await rows()).at(-1)!.generated_at).toBeNull();
        expect((await saved()).places_generated_at).toEqual(new Date(at(5)));
    });

    it('cannot be called with the public key', async () => {
        const { rows: r } = await db.query<{ ok: boolean }>(
            `select has_function_privilege('anon', 'save_places(text, timestamptz, jsonb, timestamptz)', 'execute') as ok`);
        expect(r[0].ok).toBe(false);
    });
});
