// The user's plan: chosen courses and sections per term, kept in localStorage. Sections are remembered by name ("1L").
import React from 'react';

import type { Course, Meeting, Places, Section } from './data';

export interface PlannedCourse {
    abbr: string;
    /** Section type -> section name, e.g. { L: "1L", R: "3R" }. */
    picks: Record<string, string>;
    color: number;
}

export interface PlanState {
    v: 1;
    terms: Record<string, PlannedCourse[]>;
    updatedAt: number;
}

const KEY = 'kestly.plan';
export const COLORS = 8;

const empty = (): PlanState => ({ v: 1, terms: {}, updatedAt: 0 });

const read = (): PlanState => {
    try {
        const s = JSON.parse(localStorage.getItem(KEY) ?? '');
        return s?.v === 1 && s.terms ? s : empty();
    } catch {
        return empty();
    }
};

export const usePlan = () => {
    const [state, setState] = React.useState<PlanState>(read);

    React.useEffect(() => {
        localStorage.setItem(KEY, JSON.stringify(state));
    }, [state]);

    // Another tab changed it.
    React.useEffect(() => {
        const onStorage = (e: StorageEvent) => { if (e.key === KEY) setState(read()); };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    const update = React.useCallback((fn: (s: PlanState) => PlanState) => {
        setState((s) => ({ ...fn(s), updatedAt: Date.now() }));
    }, []);

    return { state, update, replace: setState };
};

export const nextColor = (list: PlannedCourse[]) => {
    const used = new Set(list.map((c) => c.color));
    for (let i = 0; i < COLORS; i++) if (!used.has(i)) return i;
    return list.length % COLORS;
};

/** Section types of a course, lecture first. */
export const typesOf = (course: Course) => {
    const order = ['L', 'S', 'R', 'Lb', 'PLb', 'CLb', 'ChLb', 'T'];
    const types = [...new Set(course.sections.map((s) => s.type))].filter(Boolean);
    return types.sort((a, b) => {
        const ia = order.indexOf(a); const ib = order.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
};

export const TYPE_NAMES: Record<string, string> = {
    L: 'Lecture', S: 'Seminar', R: 'Recitation', Lb: 'Lab', PLb: 'Physics lab', CLb: 'Computer lab',
    ChLb: 'Chemistry lab', T: 'Tutorial', Int: 'Internship', P: 'Practice', IS: 'Independent study',
    Wsh: 'Workshop', CP: 'Clinical practice', ClinPract: 'Clinical practice', Th: 'Thesis', ThDef: 'Thesis defense',
};

export const typeName = (t: string) => TYPE_NAMES[t] ?? t;

/** Live numbers win over the ones in the term file. */
export const withPlaces = (abbr: string, s: Section, places?: Places): Section => {
    const p = places?.[`${abbr}|${s.st}`];
    return p ? { ...s, enr: p[0], cap: p[1] } : s;
};

// ---- time helpers ----

export const fmtTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export const fmtMeeting = (m: Meeting) => `${m.days} ${fmtTime(m.start)}–${fmtTime(m.end)}`;

export const sectionWhen = (s: Section) =>
    s.meetings.length ? s.meetings.map(fmtMeeting).join(', ') : s.online ? 'Online' : 'No time set';

export const overlaps = (a: Meeting, b: Meeting) =>
    [...a.days].some((d) => b.days.includes(d)) && a.start < b.end && b.start < a.end;
