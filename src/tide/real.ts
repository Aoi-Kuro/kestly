// Tide's real data: what the recorder stored in place_changes (one row per
// change of a section's numbers), on top of the seat numbers before
// registration (public/data/tide-base-<term>.json, the places file of the night
// before). A first visit comes in two batches: the courses at the top of the
// list, then every one. Later visits start from the copy kept in the browser
// (lib/seatHistory.ts); after that, only the rows added since are read.

import type { Course, LoadedTerm } from '../lib/data';
import { SUPABASE_URL } from '../lib/data';
import { placesTime, seatHistory } from '../lib/seatHistory';
import type { PlacesNow, Row } from '../lib/seatHistory';
import { timelineOf } from './sample';
import type { Timeline } from './sample';
import { firstSeats, hadSeats } from './series';
import type { Change, CourseSeries, SectionSeries } from './series';

const getJson = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
    const res = await fetch(url, { cache: 'no-store', signal });
    if (!res.ok) throw new Error(`Could not load ${url}`);
    return res.json() as Promise<T>;
};

export interface RealSource {
    tl: Timeline;
    courses: Course[];
    /** Only the first courses are here, the rest still loading. */
    part?: boolean;
    get: (c: Course) => CourseSeries;
    /** The registrar's time of the latest download: lines end here. */
    now: number;
    /** The registrar's time of every download, sorted: where the numbers were measured. */
    snaps: number[];
}

/**
 * A section's numbers over time. By the registrar's time, not as stored:
 * downloads running at once in a rush can be stored the other way round.
 */
export const changesOf = (before: Change | undefined, rows: Row[]): Change[] => {
    const out = before ? [before] : [];
    for (const r of [...rows].sort((a, b) => a.t - b.t || a.id - b.id)) {
        const last = out[out.length - 1];
        if (!last || last.enr !== r.enr || last.cap !== r.cap) out.push({ t: r.t, enr: r.enr, cap: r.cap });
    }
    return out;
};

/** Reads and keeps the term's history; update() adds what was recorded since. */
export const realHistory = (term: LoadedTerm, signal?: AbortSignal) => {
    const tl = timelineOf(term.id);
    if (!tl) return null;
    const seats = seatHistory(term.id, signal);
    const latestFile = () => (SUPABASE_URL
        ? getJson<PlacesNow>(`${SUPABASE_URL}/storage/v1/object/public/kestly/places-${term.id}.json?t=${Date.now()}`, signal)
        : Promise.resolve(null));
    const nowOf = (latest: PlacesNow | null) => (latest ? placesTime(latest) : Date.now());

    /** only: just these courses (the first batch), the rest not loaded yet. */
    const build = (base: PlacesNow, all: Row[], now: number, only?: Set<string>): RealSource => {
        const baseAt = Date.parse(base.checkedAt);
        const bySection = new Map<string, Row[]>();
        for (const r of all) {
            const list = bySection.get(r.section);
            if (list) list.push(r); else bySection.set(r.section, [r]);
        }
        // Once for all courses: looking through every section for each of them took most of the opening time.
        const ofCourse = new Map<string, string[]>();
        for (const key of bySection.keys()) {
            const [abbr, st] = key.split('|');
            const list = ofCourse.get(abbr);
            if (list) list.push(st); else ofCourse.set(abbr, [st]);
        }
        const memo = new Map<string, CourseSeries>();
        const series = (c: Course, st: string, type: string): SectionSeries | null => {
            const key = `${c.abbr}|${st}`;
            const before = base.places[key];
            const rows = bySection.get(key) ?? [];
            const changes = changesOf(before && { t: Math.min(baseAt, tl.start), enr: before[0], cap: before[1] }, rows);
            if (!changes.length) return null;
            const first = changes.find((x) => !!x.cap);
            const atStart = changes.filter((x) => x.t <= tl.start).at(-1);
            const end = changes[changes.length - 1];
            return {
                key, st, type,
                cap0: atStart?.cap || first?.cap || 1,
                changes,
                addedAt: before ? undefined : changes[0].t,
                removedAt: end.enr === null ? end.t : undefined,
            };
        };
        const get = (c: Course) => {
            let s = memo.get(c.abbr);
            if (!s) {
                // Sections in the schedule now, plus ones that left it.
                const sts = new Map(c.sections.map((x) => [x.st, x.type]));
                for (const st of ofCourse.get(c.abbr) ?? []) if (!sts.has(st)) sts.set(st, st.replace(/^\d+/, ''));
                const sections = [...sts].map(([st, type]) => series(c, st, type)).filter((x): x is SectionSeries => !!x);
                s = { abbr: c.abbr, title: c.title, sections, cap0: firstSeats(sections) };
                memo.set(c.abbr, s);
            }
            return s;
        };
        return {
            tl, now, part: !!only, snaps: [...seats.snaps()], get,
            // Courses with seats, now or before: one the registrar closed keeps its card.
            courses: term.courses.filter((c) => (!only || only.has(c.abbr)) && (c.sections.some((s) => s.cap > 0) || get(c).sections.some(hadSeats))),
        };
    };

    /** What is new since the last call, and the whole history with it. */
    const update = async (): Promise<RealSource> => {
        const [latest, base] = await Promise.all([latestFile(), seats.base(), seats.sync()]);
        if (latest) void seats.keep(term, latest);
        return build(base, seats.rows(), nowOf(latest));
    };

    return {
        tl,
        /**
         * The first load. early is handed what can be shown sooner: the copy of the
         * last visit, or on a first visit these courses, while the others load.
         */
        start: async (first: string[], early: (src: RealSource) => void): Promise<RealSource> => {
            const got = await seats.restore();
            if (got) {
                early(build(got.base, got.rows, placesTime(got.places)));
                return update();
            }
            let done = false;
            const all = update().finally(() => { done = true; });
            if (first.length) {
                Promise.all([seats.ofCourses(first), seats.base(), latestFile()])
                    .then(([rows, base, latest]) => { if (!done) early(build(base, rows, nowOf(latest), new Set(first))); })
                    .catch(() => { /* the whole history tells what is wrong */ });
            }
            return all;
        },
        update,
    };
};
