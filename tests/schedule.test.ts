import { describe, expect, it } from 'vitest';

import { discoverTerms, parseClock, parseScheduleRows, placeChanges, placesOf } from '../supabase/functions/_shared/schedule.ts';

const header = ['School', 'Level', 'Course Abbr', 'S/T', 'Course Title', 'Cr(US)', 'Cr(ECTS)', 'Start date', 'End date', 'Days', 'Time', 'Enr', 'Cap', 'Faculty', 'Room'];
const row = (abbr: string, st: string, day: string, time: string, enr = 0, cap = 30) =>
    ['SSH', 'UG', abbr, st, 'Title', '3.0', 6, '11-JAN-27', '23-APR-27', `${day} `, time, enr, cap, 'Prof X', 'Room 1 - cap:40'];

const rows = [
    ['Spring 2027'], ['2026-12-16 20:55:18'], header,
    row('BUS 101', '1L', 'M', '08:00 PM-08:50 PM', 5, 10),
    row('BUS 101', '1L', 'F', '11:00 AM-11:50 AM', 5, 10),
    row('ANT 110', '1L', 'T', '01:30 PM-02:45 PM'),
    row('ANT 110', '1L', 'R', '01:30 PM-02:45 PM'),
    row('ANT 110', '2R', '', 'Online/Distant'),
    ['If you have any questions...'],
];

describe('parseClock', () => {
    it('handles 12 AM/PM', () => {
        expect(parseClock('12:00 PM')).toBe(720);
        expect(parseClock('12:30 AM')).toBe(30);
        expect(parseClock('02:00 PM')).toBe(840);
        expect(Number.isNaN(parseClock('Online'))).toBe(true);
    });
});

describe('parseScheduleRows', () => {
    const term = parseScheduleRows(rows, '826');

    it('reads term name and dates', () => {
        expect(term.name).toBe('Spring 2027');
        expect(term.start).toBe('11-JAN-27');
        expect(term.courses.map((c) => c.abbr)).toEqual(['ANT 110', 'BUS 101']);
    });

    it('merges days with the same time, keeps different times apart', () => {
        const ant = term.courses[0].sections[0];
        expect(ant.meetings).toEqual([{ days: 'TR', start: 810, end: 885 }]);
        const bus = term.courses[1].sections[0];
        expect(bus.meetings).toEqual([{ days: 'M', start: 1200, end: 1250 }, { days: 'F', start: 660, end: 710 }]);
    });

    it('marks online sections and section types', () => {
        const r = term.courses[0].sections[1];
        expect(r).toMatchObject({ st: '2R', type: 'R', online: true, meetings: [] });
    });

    it('builds places', () => {
        expect(placesOf(term)['BUS 101|1L']).toEqual([5, 10]);
    });
});

describe('discoverTerms', () => {
    it('reads headings split by tags, newest first', () => {
        const html = `<p><strong>Course schedules for</strong> <strong>Spring 2027</strong>&nbsp;(<a href="x?name=a&amp;termid=826">pdf</a>)</p>
            <p>Course schedules for Fall 2026&nbsp;(<a href="x?termid=825">pdf</a>)</p>`;
        expect(discoverTerms(html)).toEqual([{ name: 'Spring 2027', id: '826' }, { name: 'Fall 2026', id: '825' }]);
    });

    it('reads the older layouts (link before the name, or right after it)', () => {
        const html = `<p>Course schedules for <a href="x?termid=743">Summer 2023</a> (<a href="x?termid=743">UG</a>)</p>
            <p>Course schedules for Spring 2016 <a href="x?termid=141">The School of Engineering</a></p>
            <p>Course schedules for <a href="x?termid=24">Spring 2014</a> <a href="x?termid=24">x</a></p>`;
        expect(discoverTerms(html)).toEqual([
            { name: 'Summer 2023', id: '743' }, { name: 'Spring 2016', id: '141' }, { name: 'Spring 2014', id: '24' },
        ]);
    });
});

describe('termOrder', () => {
    it('sorts by year and season, not by id', async () => {
        const { byNewest } = await import('../supabase/functions/_shared/schedule.ts');
        const list = [{ name: 'Fall 2023' }, { name: 'Summer 2023' }, { name: 'Spring 2024' }, { name: 'Spring 2023' }];
        expect(list.sort(byNewest).map((t) => t.name)).toEqual(['Spring 2024', 'Fall 2023', 'Summer 2023', 'Spring 2023']);
    });
});

describe('placeChanges', () => {
    it('records enrolled and capacity changes, both ways', () => {
        expect(placeChanges({ 'A|1L': [10, 20], 'B|1L': [5, 30] }, { 'A|1L': [11, 20], 'B|1L': [5, 25] }))
            .toEqual([['A|1L', 11, 20], ['B|1L', 5, 25]]);
    });
    it('records nothing when nothing changed', () => {
        expect(placeChanges({ 'A|1L': [10, 20] }, { 'A|1L': [10, 20] })).toEqual([]);
    });
    it('records a new section with its first numbers', () => {
        expect(placeChanges({ 'A|1L': [10, 20] }, { 'A|1L': [10, 20], 'A|2L': [0, 15] })).toEqual([['A|2L', 0, 15]]);
    });
    it('records a removed section with no numbers, and its return', () => {
        expect(placeChanges({ 'A|1L': [10, 20], 'A|2L': [3, 15] }, { 'A|1L': [10, 20] })).toEqual([['A|2L', null, null]]);
        expect(placeChanges({ 'A|1L': [10, 20] }, { 'A|1L': [10, 20], 'A|2L': [3, 15] })).toEqual([['A|2L', 3, 15]]);
    });
    it('sees one section replaced by another with the same count', () => {
        expect(placeChanges({ 'A|1L': [1, 20] }, { 'A|2L': [0, 20] })).toEqual([['A|2L', 0, 20], ['A|1L', null, null]]);
    });
});
