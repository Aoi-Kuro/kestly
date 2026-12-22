// Change notices: what moved in the courses of your plan since you last looked.
//
// The page keeps, per term, a snapshot of every section of every planned course
// (teacher, time, room, capacity). When fresh data differs from it, the
// difference has to survive a second reading at least a minute later before it
// is shown, so a half-written registrar file or a one-minute glitch never pops
// up. A course added to the plan is snapshotted on the spot: no alarm for it.
//
// Requirements (prerequisites, corequisites, antirequisites, the four
// registration priorities) are kept the same way, in a snapshot of their own.
import React from 'react';

import { requisitesOf } from './data';
import type { Course, Places, ReqMap, Requisites } from './data';
import { sectionWhen, withPlaces } from './plan';

export interface SecState { type: string, faculty: string, room: string, when: string, cap: number }
/** Section name -> state; null when the course is missing from the schedule. */
export type CourseState = Record<string, SecState> | null;
export type Seen = Record<string, CourseState>;

export const REQ_FIELDS = ['pre', 'co', 'anti', 'p1', 'p2', 'p3', 'p4'] as const;
export type ReqField = typeof REQ_FIELDS[number];
/** Field -> text as printed ('' when none). */
export type ReqState = Record<ReqField, string>;
/** null: the course is not in the registrar's requirements list. */
export type ReqSeen = Record<string, ReqState | null>;

export type Change =
    | { kind: 'faculty' | 'time' | 'room' | 'cap', st: string, from: string, to: string }
    | { kind: 'req', field: ReqField, from: string, to: string }
    | { kind: 'added', st: string, to: string }
    | { kind: 'removed', st: string }
    | { kind: 'gone' }
    | { kind: 'back' };

export interface CourseChanges { abbr: string, changes: Change[] }

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
/** "7.105 - cap:75" -> "7.105": the room's own size is not news. */
export const roomName = (room: string) => clean(room.replace(/\s*-\s*cap:\s*\d+/gi, ''));
/** Compares the words of the names only, so neither the order of people nor how
 * a name is written ("Myrzabekova, Raushan" or "Raushan Myrzabekova") counts as a change. */
const people = (f: string) => clean(f).toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(Boolean).sort().join(' ');

export const stateOf = (course: Course | undefined, places?: Places): CourseState => {
    if (!course) return null;
    const out: Record<string, SecState> = {};
    for (const raw of course.sections) {
        const s = withPlaces(course.abbr, raw, places);
        const meetings = [...s.meetings].sort((a, b) => a.start - b.start || a.days.localeCompare(b.days));
        out[s.st] = { type: s.type, faculty: clean(s.faculty), room: roomName(s.room), when: sectionWhen({ ...s, meetings }), cap: s.cap };
    }
    return out;
};

/** A course's requirements as one comparable record (all its rows, if listed twice). */
export const reqStateOf = (map: ReqMap, abbr: string): ReqState | null => {
    const rows = requisitesOf(map, abbr);
    if (!rows?.length) return null;
    const join = (f: (r: Requisites) => string) => [...new Set(rows.map(f).map(clean).filter(Boolean))].join(' | ');
    return {
        pre: join((r) => r.pre), co: join((r) => r.co), anti: join((r) => r.anti),
        p1: join((r) => r.prio[0]), p2: join((r) => r.prio[1]), p3: join((r) => r.prio[2]), p4: join((r) => r.prio[3]),
    };
};

/** Only a listed course compared with a listed course: a course dropping out of
 * (or into) the list says more about the PDF than about the course. */
export const diffReq = (prev: ReqState | null | undefined, next: ReqState | null | undefined): Change[] => {
    if (!prev || !next) return [];
    return REQ_FIELDS.filter((f) => clean(prev[f] ?? '') !== clean(next[f] ?? ''))
        .map((field) => ({ kind: 'req' as const, field, from: prev[field] ?? '', to: next[field] ?? '' }));
};

const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

export const diffCourse = (prev: CourseState, next: CourseState): Change[] => {
    if (prev && !next) return [{ kind: 'gone' }];
    if (!prev && next) return [{ kind: 'back' }];
    if (!prev || !next) return [];
    const out: Change[] = [];
    for (const st of Object.keys({ ...prev, ...next }).sort(byName)) {
        const a = prev[st], b = next[st];
        if (!a && b) { out.push({ kind: 'added', st, to: b.when }); continue; }
        if (a && !b) { out.push({ kind: 'removed', st }); continue; }
        if (people(a.faculty) !== people(b.faculty)) out.push({ kind: 'faculty', st, from: a.faculty, to: b.faculty });
        if (a.when !== b.when) out.push({ kind: 'time', st, from: a.when, to: b.when });
        if (a.room !== b.room) out.push({ kind: 'room', st, from: a.room, to: b.room });
        if (a.cap !== b.cap) out.push({ kind: 'cap', st, from: String(a.cap), to: String(b.cap) });
    }
    return out;
};

const KEY = (termId: string) => `kestly.seen.${termId}`;
export const readSeen = (termId: string): Seen | null => {
    try { const v = JSON.parse(localStorage.getItem(KEY(termId)) ?? 'null'); return v?.v === 1 ? v.courses as Seen : null; } catch { return null; }
};
const writeSeen = (termId: string, courses: Seen) => {
    try { localStorage.setItem(KEY(termId), JSON.stringify({ v: 1, courses })); } catch { /* private mode */ }
};
const REQ_KEY = (termId: string) => `kestly.seen.reqs.${termId}`;
export const readReqSeen = (termId: string): ReqSeen | null => {
    try { const v = JSON.parse(localStorage.getItem(REQ_KEY(termId)) ?? 'null'); return v?.v === 1 ? v.courses as ReqSeen : null; } catch { return null; }
};
const writeReqSeen = (termId: string, courses: ReqSeen) => {
    try { localStorage.setItem(REQ_KEY(termId), JSON.stringify({ v: 1, courses })); } catch { /* private mode */ }
};

/** A difference must still be there this long after it was first seen. */
const CONFIRM_MS = 60_000;
/** When to read the data again to confirm (the server reads the registrar every minute). */
const RECHECK_MS = 70_000;

interface Input {
    termId?: string;
    courses: Map<string, Course>;
    places?: Places;
    /** Both files came from Supabase (not the copy shipped with the site) and belong to termId. */
    ready: boolean;
    planned: string[];
    /** Requirements of termId from Supabase; undefined while unknown (then they are not compared). */
    reqs?: ReqMap;
    /** Read the term and the seat numbers again. */
    recheck: () => void;
}

export const useChanges = ({ termId, courses, places, ready, planned, reqs, recheck }: Input) => {
    const [shown, setShown] = React.useState<{ termId: string, report: CourseChanges[], states: Seen, reqStates: ReqSeen } | null>(null);
    const pending = React.useRef<{ sig: string, since: number } | null>(null);
    const timer = React.useRef(0);
    const recheckRef = React.useRef(recheck);
    recheckRef.current = recheck;
    // Another tab acknowledged: look again.
    const [storageTick, setStorageTick] = React.useState(0);
    React.useEffect(() => {
        const on = (e: StorageEvent) => { if (e.key?.startsWith('kestly.seen.')) setStorageTick((n) => n + 1); };
        window.addEventListener('storage', on);
        return () => window.removeEventListener('storage', on);
    }, []);

    const plannedKey = planned.join('\n');
    React.useEffect(() => {
        if (!termId || !ready) return;
        const list = plannedKey ? plannedKey.split('\n') : [];
        const now: Seen = {};
        for (const abbr of list) now[abbr] = stateOf(courses.get(abbr), places);

        // Keep the snapshot in step with the plan: new courses start from what
        // they are now, removed ones are forgotten. Neither is news.
        const seen = readSeen(termId) ?? {};
        const base: Seen = {};
        for (const abbr of list) base[abbr] = abbr in seen ? seen[abbr] : now[abbr];
        if (JSON.stringify(base) !== JSON.stringify(seen)) writeSeen(termId, base);

        // Requirements: same idea. A course not (or no longer) listed keeps
        // whatever was last seen listed.
        const reqNow: ReqSeen = {};
        const reqSeen = readReqSeen(termId) ?? {};
        const reqBase: ReqSeen = {};
        if (reqs) {
            for (const abbr of list) {
                reqNow[abbr] = reqStateOf(reqs, abbr);
                reqBase[abbr] = reqSeen[abbr] ?? reqNow[abbr];
            }
            if (JSON.stringify(reqBase) !== JSON.stringify(reqSeen)) writeReqSeen(termId, reqBase);
        }

        const report = list.flatMap((abbr) => {
            const changes = [...diffCourse(base[abbr], now[abbr]), ...diffReq(reqBase[abbr], reqNow[abbr])];
            return changes.length ? [{ abbr, changes }] : [];
        });

        if (!report.length) {
            pending.current = null;
            window.clearTimeout(timer.current);
            // Acknowledged elsewhere (another tab): close here too.
            setShown((s) => (s && s.termId === termId && s.report.every((c) => JSON.stringify(base[c.abbr]) === JSON.stringify(s.states[c.abbr])
                && (!reqs || !(c.abbr in s.reqStates) || JSON.stringify(reqBase[c.abbr]) === JSON.stringify(s.reqStates[c.abbr]))) ? null : s));
            return;
        }
        const sig = JSON.stringify(report);
        const t = Date.now();
        if (pending.current?.sig !== sig) {
            pending.current = { sig, since: t };
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => recheckRef.current(), RECHECK_MS);
            return;
        }
        if (t - pending.current.since < CONFIRM_MS) return;
        // Confirmed. An open notice is not replaced under the reader's eyes;
        // anything newer comes after it is closed.
        const states: Seen = {};
        const reqStates: ReqSeen = {};
        for (const c of report) {
            states[c.abbr] = now[c.abbr];
            if (c.abbr in reqNow && reqNow[c.abbr]) reqStates[c.abbr] = reqNow[c.abbr];
        }
        setShown((s) => s ?? { termId, report, states, reqStates });
    }, [termId, ready, courses, places, plannedKey, reqs, storageTick]);

    React.useEffect(() => () => window.clearTimeout(timer.current), []);
    React.useEffect(() => { pending.current = null; setShown(null); }, [termId]);

    /** Closing the notice marks what it showed as seen. */
    const dismiss = React.useCallback(() => {
        setShown((s) => {
            if (s) {
                const seen = readSeen(s.termId) ?? {};
                for (const abbr of Object.keys(s.states)) if (abbr in seen) seen[abbr] = s.states[abbr];
                writeSeen(s.termId, seen);
                const reqSeen = readReqSeen(s.termId) ?? {};
                for (const abbr of Object.keys(s.reqStates)) if (abbr in reqSeen) reqSeen[abbr] = s.reqStates[abbr];
                writeReqSeen(s.termId, reqSeen);
            }
            pending.current = null;
            return null;
        });
    }, []);

    return { report: shown?.report ?? null, dismiss };
};
