import { describe, expect, it } from 'vitest';
import { parseTermDate, toIcs, toText } from '../src/lib/export';
import type { Course } from '../supabase/functions/_shared/schedule';

const course: Course = {
    abbr: 'PHYS 161', title: 'Physics I', school: 'SSH', level: 'UG', ects: 8, us: 4,
    sections: [
        { st: '1L', type: 'L', faculty: 'A. Teacher', room: 'Orange Hall - cap:450', cap: 240, enr: 10, meetings: [{ days: 'MWF', start: 600, end: 650 }], online: false },
        { st: '2R', type: 'R', faculty: '', room: '', cap: 30, enr: 0, meetings: [{ days: 'R', start: 780, end: 830 }], online: false },
    ],
};
const chosen = course.sections.map((s) => ({ c: course, s }));

describe('export', () => {
    it('reads registrar dates', () => {
        expect(parseTermDate('11-JAN-27')?.toDateString()).toBe(new Date(2027, 0, 11).toDateString());
        expect(parseTermDate('nonsense')).toBeUndefined();
    });

    it('writes a readable timetable', () => {
        const txt = toText('Spring 2027', '11-JAN-27', '23-APR-27', chosen);
        expect(txt).toContain('1L     Mon Wed Fri 10:00–10:50  (A. Teacher · Orange Hall)');
        expect(txt).toContain('Thursday\n  13:00–13:50  PHYS 161 2R');
        expect(txt).not.toContain('cap:');
    });

    it('writes weekly events starting on the first class day', () => {
        const ics = toIcs('826', 'Spring 2027', '11-JAN-27', '23-APR-27', chosen, new Date(Date.UTC(2026, 11, 17)))!;
        expect(ics).toContain('DTSTART;TZID=Asia/Almaty:20270111T100000'); // Monday 11 Jan
        expect(ics).toContain('DTSTART;TZID=Asia/Almaty:20270114T130000'); // first Thursday
        expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270423T185959Z');
        expect(ics).toContain('LOCATION:Orange Hall');
        expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
        expect(toIcs('1', 'x', '', '', chosen)).toBeUndefined();
    });

    it('keeps UIDs to letters, digits and dashes', () => {
        const evil: Course = { ...course, abbr: 'PHYS 161\r\nX-EVIL:1', sections: [{ ...course.sections[0], st: '1L;@x' }] };
        const ics = toIcs('826', 'Spring 2027', '11-JAN-27', '23-APR-27', [{ c: evil, s: evil.sections[0] }], new Date(Date.UTC(2026, 11, 17)))!;
        const uids = ics.split('\r\n').filter((l) => l.startsWith('UID:'));
        expect(uids).toEqual(['UID:826-PHYS161X-EVIL1-1Lx-0@kestly.pages.dev']);
        expect(ics).not.toMatch(/^X-EVIL/m);
    });
});
