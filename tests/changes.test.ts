import { describe, expect, it } from 'vitest';

import { diffCourse, roomName, stateOf } from '../src/lib/changes';
import type { Course } from '../src/lib/data';

const course = (over: Partial<Course['sections'][number]> = {}, extra: Course['sections'] = []): Course => ({
    abbr: 'CSCI 151', title: 'Programming', school: 'SEDS', level: 'UG', ects: 8, us: 4,
    sections: [
        { st: '1L', type: 'L', faculty: 'Ann Lee, Bob Ray', room: '7.105 - cap:75', cap: 60, enr: 10, meetings: [{ days: 'MW', start: 540, end: 615 }], online: false, ...over },
        ...extra,
    ],
});

describe('change notices', () => {
    it('ignores enrolment, room size and the order of teachers', () => {
        const a = stateOf(course());
        const b = stateOf(course({ enr: 55, room: '7.105 - cap:80', faculty: 'Bob Ray,  Ann Lee' }));
        expect(diffCourse(a, b)).toEqual([]);
    });

    it('ignores how names are written', () => {
        const a = stateOf(course({ faculty: 'Myrzabekova, Raushan' }));
        const b = stateOf(course({ faculty: 'Raushan Myrzabekova' }));
        expect(diffCourse(a, b)).toEqual([]);
        expect(diffCourse(a, stateOf(course({ faculty: 'Bakyt Akbuzauova' }))).map((c) => c.kind)).toEqual(['faculty']);
    });

    it('reports teacher, time, room and capacity', () => {
        const a = stateOf(course());
        const b = stateOf(course({ faculty: 'Cat Kim', room: '8.302 - cap:57', cap: 70, meetings: [{ days: 'TR', start: 600, end: 675 }] }));
        expect(diffCourse(a, b).map((c) => c.kind)).toEqual(['faculty', 'time', 'room', 'cap']);
    });

    it('takes capacity from the live numbers', () => {
        const a = stateOf(course(), { 'CSCI 151|1L': [10, 60] });
        const b = stateOf(course(), { 'CSCI 151|1L': [12, 65] });
        expect(diffCourse(a, b)).toEqual([{ kind: 'cap', st: '1L', from: '60', to: '65' }]);
    });

    it('reports new and removed sections, and a course that left the schedule', () => {
        const lab = { st: '2Lb', type: 'Lb', faculty: '', room: '', cap: 20, enr: 0, meetings: [{ days: 'F', start: 600, end: 650 }], online: false };
        const a = stateOf(course());
        const b = stateOf(course({}, [lab]));
        expect(diffCourse(a, b)).toEqual([{ kind: 'added', st: '2Lb', to: 'F 10:00–10:50' }]);
        expect(diffCourse(b, a)).toEqual([{ kind: 'removed', st: '2Lb' }]);
        expect(diffCourse(a, stateOf(undefined))).toEqual([{ kind: 'gone' }]);
    });

    it('strips room capacity', () => {
        expect(roomName('2.527 - cap:24 / 2.407 - cap:85')).toBe('2.527 / 2.407');
    });
});
