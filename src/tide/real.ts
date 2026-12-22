// Tide's real data: what the recorder stored in place_changes (one row per
// change of a section's numbers), on top of the seat numbers before
// registration (public/data/tide-base-<term>.json, the places file of the night
// before). The first load comes in two batches: the courses at the top of the
// list, then the rest; after that, update reads only the rows added since.

import type { Course, Places, Term } from '../lib/data';
import { SUPABASE_URL } from '../lib/data';
import { timelineOf } from './sample';
import type { Timeline } from './sample';
import type { Change, CourseSeries, SectionSeries } from './series';

const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
const PAGE = 1000;

interface Row { id: number, section: string, enr: number | null, cap: number | null, at: string, generated_at: string | null }
interface PlacesFile { checkedAt: string, generatedAt?: string, places: Places }

/** The registrar's "2026-12-22 09:00:15" (Almaty) as a time. */
const almatyTime = (s: string) => Date.parse(`${s.replace(' ', 'T')}+05:00`);
/** When a change happened: the registrar's time when stored, else when it was read. */
const rowTime = (r: Row) => (r.generated_at ? Date.parse(r.generated_at) : Date.parse(r.at));

/** Pages of one query fetched at the same time. */
const AT_ONCE = 6;

const rest = async <T,>(path: string, range: [number, number], count = false): Promise<{ rows: T, total: number | null }> => {
    if (!SUPABASE_URL || !KEY) throw new Error('Supabase is not configured');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        headers: { apikey: KEY, Range: `${range[0]}-${range[1]}`, ...(count ? { Prefer: 'count=exact' } : {}) },
        cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Could not load the seat history (${res.status})`);
    // "0-999/12323": how many rows the query has in all.
    const total = Number(res.headers.get('content-range')?.split('/')[1]);
    return { rows: await res.json() as T, total: Number.isFinite(total) ? total : null };
};

/**
 * Every row of a table for the term after the given id (and matching where), in
 * order of id. The first page tells how many there are; the others come together.
 */
const rowsAfter = async <T,>(table: string, termId: string, afterId: number, select: string, where = '') => {
    const path = `${table}?term_id=eq.${termId}&id=gt.${afterId}${where}&select=${select}&order=id.asc`;
    const first = await rest<T[]>(path, [0, PAGE - 1], true);
    const out = [...first.rows];
    if (first.rows.length < PAGE) return out;
    let from = PAGE;
    const pages = first.total ? Math.ceil((first.total - PAGE) / PAGE) : 0;
    for (let i = 0; i < pages; i += AT_ONCE) {
        const batch = await Promise.all(Array.from({ length: Math.min(AT_ONCE, pages - i) }, (_, k) => {
            const a = from + k * PAGE;
            return rest<T[]>(path, [a, a + PAGE - 1]).then((r) => r.rows);
        }));
        for (const rows of batch) out.push(...rows);
        from += batch.length * PAGE;
        if (batch[batch.length - 1].length < PAGE) return out;
    }
    // Rows added while the pages came: on, a page at a time.
    for (;;) {
        const page = (await rest<T[]>(path, [from, from + PAGE - 1])).rows;
        out.push(...page);
        if (page.length < PAGE) return out;
        from += PAGE;
    }
};

/** The rows of these courses' sections (sections are "ABBR|ST"), or of every other course. */
const ofCourses = (abbrs: string[], not = false) => {
    if (!abbrs.length) return '';
    const like = abbrs.map((a) => `section.${not ? 'not.' : ''}like.${encodeURIComponent(`"${a}|*"`)}`).join(',');
    return `&${not ? 'and' : 'or'}=(${like})`;
};

/** One download of the schedule (place_checks): when the registrar made the file. */
interface Check { id: number, started_at: string, generated_at: string | null }

const getJson = async <T,>(url: string): Promise<T> => {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Could not load ${url}`);
    return res.json() as Promise<T>;
};

export interface RealSource {
    tl: Timeline;
    courses: Course[];
    get: (c: Course) => CourseSeries;
    /** The registrar's time of the latest download: lines end here. */
    now: number;
    /** The registrar's time of every download, sorted: where the numbers were measured. */
    snaps: number[];
}

/** Reads and keeps the term's history; update() adds what was recorded since. */
export const realHistory = (term: Term) => {
    const tl = timelineOf(term.id);
    if (!tl) return null;
    let base: PlacesFile | null = null;
    let lastId = 0, lastCheck = 0;
    const snaps: number[] = [];
    const bySection = new Map<string, Row[]>();
    const seen = new Set<number>();
    const take = (rows: Row[]) => {
        for (const r of rows) {
            if (seen.has(r.id)) continue;
            seen.add(r.id);
            const list = bySection.get(r.section) ?? [];
            list.push(r);
            bySection.set(r.section, list);
        }
        return rows.reduce((m, r) => Math.max(m, r.id), 0);
    };
    const takeChecks = (checks: Check[]) => {
        for (const c of checks) {
            snaps.push(c.generated_at ? Date.parse(c.generated_at) : Date.parse(c.started_at));
            lastCheck = Math.max(lastCheck, c.id);
        }
        snaps.sort((a, b) => a - b);
    };
    const latestFile = () => (SUPABASE_URL
        ? getJson<PlacesFile>(`${SUPABASE_URL}/storage/v1/object/public/kestly/places-${term.id}.json?t=${Date.now()}`)
        : Promise.resolve(null));
    const baseFile = () => (base ? Promise.resolve() : getJson<PlacesFile>(`/data/tide-base-${term.id}.json`).then((b) => { base = b; }));
    const nowOf = (latest: PlacesFile | null) => (latest?.generatedAt ? almatyTime(latest.generatedAt) : latest ? Date.parse(latest.checkedAt) : Date.now());
    const SELECT = 'id,section,enr,cap,at,generated_at';

    /** only: just these courses (the first batch), the rest not loaded yet. */
    const build = (now: number, only?: Set<string>): RealSource => {
        const baseAt = Date.parse(base!.checkedAt);
        const memo = new Map<string, CourseSeries>();
        const series = (c: Course, st: string, type: string): SectionSeries | null => {
            const key = `${c.abbr}|${st}`;
            const before = base!.places[key];
            const rows = (bySection.get(key) ?? []).filter((r) => Date.parse(r.at) > baseAt);
            const changes: Change[] = before ? [{ t: Math.min(baseAt, tl.start), enr: before[0], cap: before[1] }] : [];
            for (const r of rows) {
                const last = changes[changes.length - 1];
                if (!last || last.enr !== r.enr || last.cap !== r.cap) changes.push({ t: rowTime(r), enr: r.enr, cap: r.cap });
            }
            if (!changes.length) return null;
            changes.sort((a, b) => a.t - b.t);
            const first = changes.find((x) => x.cap !== null);
            const atStart = changes.filter((x) => x.t <= tl.start).at(-1);
            const end = changes[changes.length - 1];
            return {
                key, st, type,
                cap0: (atStart?.cap ?? first?.cap) || 1,
                changes,
                addedAt: before ? undefined : changes[0].t,
                removedAt: end.enr === null ? end.t : undefined,
            };
        };
        return {
            tl, now, snaps: [...snaps],
            courses: term.courses.filter((c) => c.sections.some((s) => s.cap > 0) && (!only || only.has(c.abbr))),
            get: (c: Course) => {
                let s = memo.get(c.abbr);
                if (!s) {
                    // Sections in the schedule now, plus ones that left it.
                    const sts = new Map(c.sections.map((x) => [x.st, x.type]));
                    for (const key of bySection.keys()) {
                        const [abbr, st] = key.split('|');
                        if (abbr === c.abbr && !sts.has(st)) sts.set(st, st.replace(/^\d+/, ''));
                    }
                    const sections = [...sts].map(([st, type]) => series(c, st, type)).filter((x): x is SectionSeries => !!x);
                    s = { abbr: c.abbr, title: c.title, sections, cap0: sections.filter((x) => !x.addedAt).reduce((n, x) => n + x.cap0, 0) };
                    memo.set(c.abbr, s);
                }
                return s;
            },
        };
    };

    return {
        tl,
        /**
         * The first load: these courses' history first (handed to early, so their
         * cards can show), then every other course's. Returns the whole history.
         */
        start: async (first: string[], early: (src: RealSource) => void): Promise<RealSource> => {
            const [latest, rows, checks] = await Promise.all([
                latestFile(),
                rowsAfter<Row>('place_changes', term.id, 0, SELECT, ofCourses(first)),
                rowsAfter<Check>('place_checks', term.id, 0, 'id,started_at,generated_at').catch(() => [] as Check[]),
                baseFile(),
            ]);
            const firstMax = take(rows);
            takeChecks(checks);
            const now = nowOf(latest);
            if (first.length) early(build(now, new Set(first)));
            // The rest, and what the first courses gained meanwhile.
            const [rest, more] = await Promise.all([
                first.length ? rowsAfter<Row>('place_changes', term.id, 0, SELECT, ofCourses(first, true)) : Promise.resolve([] as Row[]),
                first.length ? rowsAfter<Row>('place_changes', term.id, firstMax, SELECT, ofCourses(first)) : Promise.resolve([] as Row[]),
            ]);
            lastId = Math.max(firstMax, take(rest), take(more));
            return build(now);
        },
        /** Loads what is new since the last call and returns the whole history. */
        update: async (): Promise<RealSource> => {
            const [latest, rows, checks] = await Promise.all([
                latestFile(),
                rowsAfter<Row>('place_changes', term.id, lastId, SELECT),
                rowsAfter<Check>('place_checks', term.id, lastCheck, 'id,started_at,generated_at').catch(() => [] as Check[]),
                baseFile(),
            ]);
            lastId = Math.max(lastId, take(rows));
            takeChecks(checks);
            return build(nowOf(latest));
        },
    };
};
