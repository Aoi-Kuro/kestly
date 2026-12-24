// SAMPLE DATA for designing Tide before the recorder has a registration to
// show. Built on the real Spring 2027 courses and capacities and sampled at the
// recorder's real cadence (cadence.ts) through the priority rounds; every
// enrolment number is simulated. The page says "Sample data".

import { cadenceAt, GAPS } from '../../supabase/functions/_shared/cadence.ts';
import type { Course, Term } from '../../supabase/functions/_shared/schedule.ts';
import { dayKey, keyDatesFor, LAST_READ_MS } from '../lib/keydates';
import type { Group } from '../lib/keydates';
import type { Change, CourseSeries, SectionSeries } from './series';
import { almaty } from './scale';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export interface Opening { t: number, groups: Group[], round: number }

/** What Tide draws: priority rounds, then add/drop until the add deadline. */
export interface Timeline {
    start: number;
    end: number;
    /** Every day from the first round to the add deadline, "2026-12-22". */
    days: string[];
    rounds: { n: number, day: string }[];
    opens: Opening[];
}

const TINY: Record<string, string> = { y4: 'Y4', y3: 'Y3', y2: 'Y2', y1: 'Y1', gr: 'Gr', gse: 'GSE' };
/** "Y4", "Gr"; a whole round opening at once is "ALL". */
export const openingTiny = (o: Opening) => o.groups.filter((g) => g !== 'gr').length >= 4 ? 'ALL' : o.groups.map((g) => TINY[g]).join('+');

export const timelineOf = (termId: string): Timeline | null => {
    const k = keyDatesFor(termId);
    if (!k) return null;
    const by = new Map<number, Opening>();
    for (const r of k.rounds) {
        for (const [g, t] of Object.entries(r.opens)) {
            if (t === undefined) continue;
            const o = by.get(t) ?? { t, groups: [], round: r.n };
            o.groups.push(g as Group);
            by.set(t, o);
        }
    }
    const opens = [...by.values()].sort((a, b) => a.t - b.t);
    const first = dayKey(opens[0].t);
    const start = almaty(`${first} 08:00`);
    const days: string[] = [];
    for (let t = almaty(`${first} 12:00`); t <= k.addDeadline + DAY / 2; t += DAY) days.push(dayKey(t));
    const rounds = k.rounds.map((r) => ({ n: r.n, day: dayKey(Math.min(...Object.values(r.opens).filter((x): x is number => x !== undefined))) }));
    // The last download comes seconds after the deadline: it belongs to the picture.
    return { start, end: k.addDeadline + LAST_READ_MS, days, rounds, opens };
};

// Deterministic random numbers, so the sample is the same on every visit.
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = (seed: string) => {
    let a = hash(seed);
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/** Which years want a course, by its number (MATH 161 -> 1) and level. */
const demandBy = (c: Course): Partial<Record<Group, number>> => {
    if (c.level !== 'UG' && c.level !== 'CPS NUFYP') return { gr: 1 };
    const n = Number(/(\d)\d\d/.exec(c.abbr)?.[1] ?? 1);
    if (n <= 1) return { y1: .55, y2: .25, y3: .1, y4: .1 };
    if (n === 2) return { y2: .45, y3: .3, y4: .15, y1: .1 };
    if (n === 3) return { y3: .45, y4: .4, y2: .15 };
    return { y4: .8, y3: .2 };
};
const ROUND_SHARE = [0, .7, .2, .1];

/** A random daytime moment (09:00-19:00) between a and b. */
const daytime = (r: () => number, a: number, b: number) => {
    const d = almaty(`${dayKey(a + r() * (b - a))} 09:00`);
    return Math.min(b, Math.max(a, d + r() * 10 * HOUR));
};

export const simulateCourse = (c: Course, tl: Timeline, times: number[]): CourseSeries => {
    const want = demandBy(c);
    const roundsEnd = times[times.length - 1];
    const r0 = rng(c.abbr);
    const coursePop = .3 + r0() * .9;
    const sections = c.sections.filter((s) => s.cap > 0);

    const one = (st: string, type: string, cap0: number, from: number, boost: number, removedAt?: number): SectionSeries => {
        const r = rng(`${c.abbr}|${st}`);
        const p = Math.min(1.6, (coursePop + r() * .5 - .1) * boost);
        const tau = ((2 + r() * 30) / Math.max(.3, p)) * 60_000;
        const waves = tl.opens.flatMap((o) => o.groups.map((g) => ({ t: Math.max(o.t, from), w: (want[g] ?? 0) * ROUND_SHARE[o.round] })))
            .filter((x) => x.w > 0);
        const demand = (t: number) => p * cap0 * waves.reduce((n, x) => n + (t >= x.t ? x.w * (1 - Math.exp(-(t - x.t) / tau)) : 0), 0);
        let cap = cap0;
        const changes: Change[] = [];
        const push = (t: number, enr: number | null, cp: number | null) => {
            const last = changes[changes.length - 1];
            if (!last || last.enr !== enr || last.cap !== cp) changes.push({ t, enr, cap: cp });
        };
        const done = (): SectionSeries => {
            changes.sort((a, b) => a.t - b.t);
            return { key: `${c.abbr}|${st}`, st, type, cap0, changes, addedAt: from > tl.start ? changes[0]?.t : undefined, removedAt };
        };
        // Priority rounds, at the recorder's cadence.
        let enr = 0;
        for (const t of times) {
            if (t < from) continue;
            if (removedAt !== undefined && t >= removedAt) { push(t, null, null); return done(); }
            enr = Math.max(0, Math.min(cap, Math.round(demand(t))));
            push(t, enr, cap);
        }
        // Add/drop until the add deadline: a few adds and drops, sometimes more seats.
        const start = Math.max(roundsEnd, from);
        const events = Array.from({ length: Math.floor(r() * 9) }, () => daytime(r, start, tl.end)).sort((a, b) => a - b);
        const raiseAt = p > 1.05 && r() < .35 ? daytime(r, start, tl.end) : null;
        for (const t of events) {
            if (removedAt !== undefined && t >= removedAt) break;
            if (raiseAt !== null && t >= raiseAt && cap === cap0) {
                cap = Math.round(cap0 * (1.1 + r() * .2));
                push(raiseAt, enr, cap);
                enr = Math.min(cap, enr + Math.round((cap - enr) * (.5 + r() * .5)));
                push(raiseAt + 20 * 60_000, enr, cap);
            }
            enr = Math.max(0, Math.min(cap, enr + (r() < (p > 1 ? .6 : .4) ? 1 : -1) * (1 + Math.floor(r() * 2))));
            push(t, enr, cap);
        }
        if (removedAt !== undefined && removedAt < tl.end) push(removedAt, null, null);
        return done();
    };

    // A few sections leave the schedule, and a few busy courses get a new one.
    const removeIdx = sections.length >= 2 && r0() < .04 ? Math.floor(r0() * sections.length) : -1;
    const removedAt = removeIdx >= 0 ? daytime(r0, tl.opens[0].t + DAY, tl.end) : undefined;
    const out = sections.map((s, i) => one(s.st, s.type, s.cap, tl.start, 1, i === removeIdx ? removedAt : undefined));
    if (sections.length >= 3 && coursePop > .9 && r0() < .2) {
        const last = sections[sections.length - 1];
        const n = Math.max(...sections.map((s) => Number(/^\d+/.exec(s.st)?.[0] ?? 0))) + 1;
        out.push(one(`${n}${last.type}`, last.type, last.cap, daytime(r0, tl.opens[0].t + DAY, tl.opens[0].t + 3 * DAY), 1.4));
    }
    const cap0 = out.filter((x) => !x.addedAt).reduce((n, x) => n + x.cap0, 0);
    return { abbr: c.abbr, title: c.title, sections: out, cap0 };
};

/** Every moment the recorder downloads the schedule during the priority rounds. */
const roundTimes = (tl: Timeline) => {
    const opens = tl.opens.map((o) => o.t);
    const until = almaty(`${tl.rounds[tl.rounds.length - 1].day} 22:00`);
    const out: number[] = [];
    for (let t = tl.start; t <= until;) {
        out.push(t);
        let next = t + GAPS[cadenceAt(t, opens)];
        const o = opens.find((x) => x > t && x < next);
        if (o !== undefined) next = o + 10_000;
        t = next;
    }
    return out;
};

/** Lazily simulated courses of a term. */
export const sampleSource = (term: Term) => {
    const tl = timelineOf(term.id);
    if (!tl) return null;
    const times = roundTimes(tl);
    const memo = new Map<string, CourseSeries>();
    return {
        tl, snaps: times,
        courses: term.courses.filter((c) => c.sections.some((s) => s.cap > 0)),
        get: (c: Course) => {
            let s = memo.get(c.abbr);
            if (!s) { s = simulateCourse(c, tl, times); memo.set(c.abbr, s); }
            return s;
        },
    };
};
