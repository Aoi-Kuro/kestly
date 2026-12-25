// The numbers of the /stats page: one registration, counted from Tide's history.
// Nothing here is about a particular term; everything is computed at run time.
//
// How it counts: a student in a course is in one section of each of its types
// (lecture, lab, recitation), so a course's enrolment is that of its fullest
// type, and its places are those of its smallest one. A course is full when no
// place is left by that count. A section the registrar closed (no seats, but
// students in it) has as many places as students: they didn't leave.

import type { Course, Term } from '../lib/data';
import { dayKey } from '../lib/keydates';
import { isClosed, isFull as isSectionFull } from '../lib/seats';
import { openingTiny } from '../tide/sample';
import type { Opening } from '../tide/sample';
import { almaty, hourOf } from '../tide/scale';
import { stateAt } from '../tide/series';
import type { CourseSeries } from '../tide/series';
import type { Source } from './history';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export type Level = 'all' | 'ug' | 'gr';
/** Foundation-year groups are assigned, not registered for: they are in no level. */
export const inLevel = (c: { level: string }, l: Level) =>
    (l === 'ug' ? c.level === 'UG' : l === 'gr' ? /^(GrM|PhD)/.test(c.level) : !/NUFYP/.test(c.level));

// ── One course over time ──
export interface Step { t: number, enr: number, places: number }

/** The course's enrolment and places at every change of any of its sections. */
export const courseSteps = (s: CourseSeries, end = Infinity): Step[] => {
    const times = [...new Set(s.sections.flatMap((x) => x.changes.map((c) => c.t)))].filter((t) => t <= end).sort((a, b) => a - b);
    const out: Step[] = [];
    for (const t of times) {
        const by = new Map<string, [number, number]>();
        for (const x of s.sections) {
            const v = stateAt(x, t);
            if (!v) continue;
            const sum = by.get(x.type) ?? [0, 0];
            by.set(x.type, [sum[0] + v.enr, sum[1] + (isClosed(v) ? v.enr : v.cap)]);
        }
        const types = [...by.values()].filter(([, cap]) => cap > 0);
        const step = { t, enr: Math.max(0, ...types.map((x) => x[0])), places: types.length ? Math.min(...types.map((x) => x[1])) : 0 };
        const last = out[out.length - 1];
        if (!last || last.enr !== step.enr || last.places !== step.places) out.push(step);
    }
    return out;
};

const isFull = (s: Step) => s.places > 0 && s.enr >= s.places;

// ── Totals over time ──
export interface Totals {
    /** Enrolments, places, full courses and courses with places at t (the last reading). */
    at: (t: number) => { enr: number, places: number, full: number, courses: number };
    /** Enrolments at t, spread evenly between the readings around it. */
    enrAt: (t: number) => number;
    /** Places taken and given up, reading by reading. */
    moves: { t: number, up: number, down: number }[];
}

const before = (ts: number[], t: number) => {
    let lo = 0, hi = ts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m + 1; else hi = m; }
    return lo - 1;
};

/** openings: nothing is spread to before the opening it came after. */
export const totals = (steps: Step[][], snaps: number[], start: number, openings: number[]): Totals => {
    const d = new Map<number, [number, number, number, number, number, number]>();
    const add = (t: number, v: number[]) => { const x = d.get(t) ?? [0, 0, 0, 0, 0, 0]; v.forEach((n, i) => { x[i] += n; }); d.set(t, x); };
    for (const list of steps) {
        let p: Step = { t: 0, enr: 0, places: 0 };
        for (const s of list) {
            const e = s.enr - p.enr, moved = s.t > start;
            add(Math.max(s.t, start), [e, s.places - p.places, +isFull(s) - +isFull(p), +(s.places > 0) - +(p.places > 0), moved ? Math.max(0, e) : 0, moved ? Math.max(0, -e) : 0]);
            p = s;
        }
    }
    const ts = [...d.keys()].sort((a, b) => a - b);
    const cum: number[][] = [];
    let run = [0, 0, 0, 0];
    for (const t of ts) { const x = d.get(t)!; run = run.map((n, i) => n + x[i]); cum.push(run); }
    const at: Totals['at'] = (t) => { const [enr, places, full, courses] = cum[before(ts, t)] ?? [0, 0, 0, 0]; return { enr, places, full, courses }; };
    const marks = [...new Set([...snaps, ...openings])].sort((a, b) => a - b);
    return {
        at,
        enrAt: (t) => {
            const i = before(marks, t);
            if (i < 0 || i === marks.length - 1) return at(t).enr;
            const a = at(marks[i]).enr, b = at(marks[i + 1]).enr;
            return a + (b - a) * ((t - marks[i]) / (marks[i + 1] - marks[i]));
        },
        moves: ts.filter((t) => t > start).map((t) => ({ t, up: d.get(t)![4], down: d.get(t)![5] })),
    };
};

// ── The page ──
/** The rounds' days at full width, nights and the later days squeezed. */
export const statScale = (days: string[], roundDays: Set<string>, end: number) => {
    const pts: [number, number][] = [[almaty(`${days[0]} 08:00`), 0]];
    let u = 0;
    for (const d of days) {
        const from = pts[pts.length - 1][0], a = almaty(`${d} 08:00`), b = almaty(`${d} 22:00`);
        const w = roundDays.has(d) ? 1 : .14;
        if (a > from) pts.push([a, u += .07 * (w === 1 ? 1 : .3)]);
        if (end <= a) break;
        // The last day shows as much of itself as has passed.
        const to = Math.min(b, end);
        pts.push([to, u += w * ((to - a) / (b - a))]);
        if (end <= b) break;
    }
    const map = (from: 0 | 1, v: number) => {
        const to = from ? 0 : 1;
        const p = pts.map((x) => [x[0], x[1] / (u || 1)]);
        if (v <= p[0][from]) return p[0][to];
        for (let i = 1; i < p.length; i++) {
            if (v <= p[i][from]) return p[i - 1][to] + ((v - p[i - 1][from]) / (p[i][from] - p[i - 1][from] || 1)) * (p[i][to] - p[i - 1][to]);
        }
        return p[p.length - 1][to];
    };
    return { x: (t: number) => map(0, t), t: (x: number) => map(1, x) };
};
export type StatScale = ReturnType<typeof statScale>;

export interface CourseNow { c: Course, enr: number, places: number, fill: number, full: boolean, down: number, filledIn: number | null }
/** Who an opening is for, as its colour: a year of study, graduates, or everyone. */
export type Who = 'y4' | 'y3' | 'y2' | 'y1' | 'gr' | 'all';
export const whoOf = (o: Opening): Who => (openingTiny(o) === 'ALL' ? 'all' : o.groups[0] === 'gse' ? 'gr' : o.groups[0]);

export interface Part { key: string, label: string, title: string, n: number, share: number }
export interface Wave { o: Opening, label: string, points: [number, number][], half: number, most: number, n: number }

const GROUP_NAME: Record<string, string> = { y4: 'Year 4+', y3: 'Year 3', y2: 'Year 2', y1: 'Year 1', gr: "Master's & PhD", gse: 'GSE Year 1' };
export const openingName = (o: Opening) => {
    const tiny = openingTiny(o);
    return tiny === 'ALL' ? 'Everyone' : o.groups.map((g) => GROUP_NAME[g]).join(', ');
};

const share = (a: number, b: number) => (b > 0 ? a / b : 0);
export const WINDOW = 20;

export const computeStats = (src: Source, term: Term, level: Level) => {
    const { tl } = src;
    const now = Math.min(src.now, tl.end);
    const courses = term.courses.filter((c) => inLevel(c, level));
    const opens = tl.opens.filter((o) => o.t <= now);
    const openTimes = opens.map((o) => o.t);
    const steps = courses.map((c) => courseSteps(src.get(c), now));
    const tot = totals(steps, src.snaps, tl.start, openTimes);
    const end = tot.at(now), first = tot.at(tl.start);
    const gained = end.enr - first.enr;

    // Every course now.
    const list: CourseNow[] = [];
    courses.forEach((c, i) => {
        const s = steps[i];
        const last = s[s.length - 1];
        if (!last || last.places <= 0) return;
        let down = 0, began: number | null = null, filled: number | null = null;
        for (let k = 1; k < s.length; k++) {
            if (s[k].t <= tl.start) continue;
            down += Math.max(0, s[k - 1].enr - s[k].enr);
            if (began === null && s[k].enr > 0) began = openTimes[before(openTimes, s[k].t)] ?? null;
            if (filled === null && isFull(s[k])) filled = s[k].t;
        }
        list.push({ c, enr: last.enr, places: last.places, fill: last.enr / last.places, full: isFull(last), down, filledIn: began !== null && filled !== null ? filled - began : null });
    });
    list.sort((a, b) => b.fill - a.fill || b.places - a.places || a.c.abbr.localeCompare(b.c.abbr));

    // Rounds: from a round's first opening to the next's; the last to the end of its day.
    const lastRound = tl.rounds[tl.rounds.length - 1];
    const roundEnd = almaty(`${lastRound.day} 00:00`) + DAY;
    const starts = tl.rounds.map((r) => ({ n: r.n, t: Math.min(...tl.opens.filter((o) => o.round === r.n).map((o) => o.t)) })).filter((r) => r.t <= now);
    const net = (a: number, b: number) => tot.at(b).enr - tot.at(a).enr;
    const rounds: (Part & { waves: (Part & { who: Who })[] })[] = starts.map((r, i) => {
        const to = Math.min(now, starts[i + 1] ? starts[i + 1].t - 1 : roundEnd);
        const from = i ? r.t - 1 : tl.start;
        const inside = opens.filter((o) => o.round === r.n);
        const n = net(from, to);
        return {
            key: `r${r.n}`, label: `Round ${r.n}`, title: `Round ${r.n}`, n, share: share(n, gained),
            waves: inside.map((o, k) => {
                const m = net(k ? o.t - 1 : from, Math.min(to, inside[k + 1] ? inside[k + 1].t - 1 : to));
                return { key: `r${r.n}-${o.t}`, label: openingTiny(o) === 'ALL' ? 'All' : openingTiny(o), title: `From the opening for ${openingName(o)}`, n: m, share: share(m, n), who: whoOf(o) };
            }),
        };
    });
    if (now > roundEnd) {
        const n = net(roundEnd, now);
        rounds.push({ key: 'after', label: 'Add & drop', title: 'After the rounds', n, share: share(n, gained), waves: [] });
    }

    // How fast: share of the first hour's enrolments, minute by minute, after each opening of the first round.
    const waves: Wave[] = opens.filter((o) => o.round === tl.rounds[0].n && (level === 'all' || o.groups.some((g) => (g === 'gr' || g === 'gse') === (level === 'gr')))).flatMap((o) => {
        const base = tot.at(o.t - 1).enr, hour = tot.at(Math.min(now, o.t + HOUR - 1)).enr - base;
        if (hour <= 0) return [];
        const y = (t: number) => (tot.enrAt(t) - base) / hour;
        const reach = (v: number) => { for (let s = 0; s <= 3600; s += 5) if (y(o.t + s * 1000) >= v) return s / 60; return 60; };
        const points: [number, number][] = [[0, 0], ...[...new Set(src.snaps)].filter((t) => t > o.t && t <= o.t + WINDOW * MIN).map((t): [number, number] => [(t - o.t) / MIN, (tot.at(t).enr - base) / hour])];
        return [{ o, label: openingName(o), points, half: reach(.5), most: reach(.9), n: hour }];
    });
    const soon = opens.reduce((n, o) => n + tot.enrAt(Math.min(now, o.t + 5 * MIN)) - tot.at(o.t - 1).enr, 0);

    // Taken and given up, by day and hour.
    const up = tot.moves.reduce((n, m) => n + m.up, 0), down = tot.moves.reduce((n, m) => n + m.down, 0);
    const night = tot.moves.filter((m) => { const h = hourOf(m.t); return h >= 22 || h < 8; }).reduce((n, m) => n + m.up + m.down, 0);
    const days = tl.days.filter((d) => almaty(`${d} 00:00`) <= now);
    const activity = days.map((day) => ({ day, hours: new Array<number>(24).fill(0) }));
    for (const m of tot.moves) {
        const row = activity.find((a) => a.day === dayKey(m.t));
        if (row) row.hours[Math.floor(hourOf(m.t))] += m.up + m.down;
    }

    // Schools.
    const by = new Map<string, CourseNow[]>();
    for (const x of list) by.set(x.c.school, [...(by.get(x.c.school) ?? []), x]);
    const sum = (l: CourseNow[], f: (x: CourseNow) => number) => l.reduce((n, x) => n + f(x), 0);
    const schools = [...by].map(([school, l]) => ({ school, courses: l.length, enr: sum(l, (x) => x.enr), places: sum(l, (x) => x.places), full: share(l.filter((x) => x.full).length, l.length) }))
        .filter((x) => x.places >= 100).map((x) => ({ ...x, fill: x.enr / x.places })).sort((a, b) => b.fill - a.fill);

    let sections = 0, fullSections = 0;
    for (const c of courses) {
        for (const x of src.get(c).sections) {
            const v = stateAt(x, now);
            if (!v || (v.cap <= 0 && !isClosed(v))) continue;
            sections++;
            if (isSectionFull(v)) fullSections++;
        }
    }

    const band = (lo: number, hi: number) => share(list.filter((x) => !x.full && x.fill >= lo && x.fill < hi).length, list.length);
    return {
        level, now, opens, tot, history: src.history,
        taken: share(end.enr, end.places), enr: end.enr, places: end.places,
        fullShare: share(end.full, end.courses),
        courses: list, sections, fullSections: share(fullSections, sections),
        credits: list.reduce((n, x) => n + x.enr * x.c.ects, 0),
        soon: share(soon, gained), givenUp: share(down, up), night: share(night, up + down),
        bands: { full: share(list.filter((x) => x.full).length, list.length), high: band(.9, Infinity), mid: band(.5, .9), low: band(1e-9, .5), none: band(-1, 1e-9) },
        rounds, waves, activity, schools,
        most: [...list].sort((a, b) => b.enr - a.enr).slice(0, 6),
        fastest: list.filter((x) => x.filledIn !== null && x.places >= 20).sort((a, b) => a.filledIn! - b.filledIn! || b.places - a.places).slice(0, 6),
        dropped: list.filter((x) => x.down > 0).sort((a, b) => b.down - a.down).slice(0, 6),
        scale: statScale(days, new Set(tl.rounds.map((r) => r.day)), now),
        rounds0: tl.rounds,
    };
};
export type StatsData = ReturnType<typeof computeStats>;
