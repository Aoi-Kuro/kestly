// Every change of seat numbers since registration began, kept in the browser
// between visits and shared by Monitor and Stats: a visit shows the saved copy at
// once, then downloads only the changes since. As CSV with only the columns used:
// a third of the same rows as JSON.
//
// Kept in the Cache API, not localStorage: about 1 MB would crowd out the plans
// there, and "Save backup" copies all of it. Without it (private mode) every
// visit is a first one.

import { SUPABASE_URL } from './data';
import type { LoadedTerm, Places, TermInfo } from './data';

const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
/**
 * Semesters whose registration was recorded, newest first: the ones Monitor and
 * Stats offer. A new one needs its dates (keydates.ts) and the numbers of the
 * night before its registration (public/data/tide-base-<id>.json).
 */
export const RECORDED: TermInfo[] = [{ id: '826', name: 'Spring 2027' }];

const PAGE = 1000;
/** Pages fetched at the same time. */
const AT_ONCE = 8;
const MIN = 60_000;

/** A places file; generatedAt: the registrar's own time, "2026-12-22 09:00:15" (Almaty). */
export interface PlacesNow { checkedAt: string, generatedAt?: string, places: Places }
export const placesTime = (p: PlacesNow) => (p.generatedAt ? Date.parse(`${p.generatedAt.replace(' ', 'T')}+05:00`) : Date.parse(p.checkedAt));

/** One change of a section's numbers; t: the registrar's time of the file it was seen in. */
export interface Row { id: number, section: string, enr: number | null, cap: number | null, t: number }

/** Postgres's "2026-12-22 04:00:10+00" as a time (Safari can't read it as it is). */
const pgTime = (s: string) => Date.parse(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));

/** "id,section,enr,cap,generated_at" lines. No numbers: the section left the schedule. */
export const parseRows = (csv: string, before = 0): Row[] => {
    const out: Row[] = [];
    // A file whose own time couldn't be read has none: it came right after the one before it.
    let t = before;
    for (const line of csv.split('\n').slice(1)) {
        const m = /^(\d+),"?(.*?)"?,(\d*),(\d*),"?(.*?)"?$/.exec(line.trim());
        if (!m) continue;
        if (m[5]) t = pgTime(m[5]);
        out.push({ id: Number(m[1]), section: m[2], enr: m[3] ? Number(m[3]) : null, cap: m[4] ? Number(m[4]) : null, t });
    }
    return out;
};

/** Every row of a query as CSV pages; the first one tells how many there are. */
const pages = async (path: string, signal?: AbortSignal): Promise<string[]> => {
    if (!SUPABASE_URL || !KEY) throw new Error('Supabase is not configured');
    const page = async (i: number) => {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
            headers: { apikey: KEY, Accept: 'text/csv', Range: `${i * PAGE}-${(i + 1) * PAGE - 1}`, ...(i ? {} : { Prefer: 'count=exact' }) },
            cache: 'no-store', signal,
        });
        if (!res.ok) throw new Error(`Could not load the seat history (${res.status})`);
        return { text: await res.text(), total: Number(res.headers.get('content-range')?.split('/')[1]) || 0 };
    };
    const first = await page(0);
    const out = [first.text];
    const count = Math.ceil(first.total / PAGE);
    for (let i = 1; i < count; i += AT_ONCE) {
        const some = await Promise.all(Array.from({ length: Math.min(AT_ONCE, count - i) }, (_, k) => page(i + k)));
        out.push(...some.map((p) => p.text));
    }
    return out;
};

// ── The saved copy ──
export interface Saved { term: LoadedTerm, places: PlacesNow, base: PlacesNow, snaps: number[], rows: Row[] }
const STORE = 'kestly-history';
/** Raise the number when the format changes, or when rows already stored on the server were edited in place. */
const VERSION = '-v1';
const savedAs = (termId: string) => `/saved/history-${termId}${VERSION}`;
/** Semesters kept (about 1 MB each), the ones saved last. */
const SAVED = 4;

/** The same lines parseRows reads. */
export const packRows = (rows: Row[]) => ['id,section,enr,cap,generated_at', ...rows.map((r) => `${r.id},${r.section},${r.enr ?? ''},${r.cap ?? ''},${new Date(r.t).toISOString()}`)].join('\n');

const fromStore = async (termId: string): Promise<Saved | null> => {
    try {
        const hit = await (await caches.open(STORE)).match(savedAs(termId));
        if (!hit) return null;
        const x = await hit.json() as Omit<Saved, 'rows'> & { rows: string };
        const rows = parseRows(x.rows);
        return rows.length ? { ...x, rows } : null;
    } catch {
        return null;
    }
};
/** Read once per page, then as last saved; the last two semesters, so that going back and forth is instant. */
const copies = new Map<string, Promise<Saved | null>>();
const hold = (termId: string, copy: Promise<Saved | null>) => {
    copies.delete(termId);
    copies.set(termId, copy);
    for (const k of copies.keys()) if (copies.size > 2) copies.delete(k);
};
export const readSaved = (termId: string) => {
    let copy = copies.get(termId);
    if (!copy) copy = fromStore(termId);
    hold(termId, copy);
    return copy;
};
const save = async (termId: string, x: Saved) => {
    hold(termId, Promise.resolve(x));
    try {
        const store = await caches.open(STORE);
        const mine = savedAs(termId);
        await store.put(mine, new Response(JSON.stringify({ ...x, rows: packRows(x.rows) }), { headers: { 'Content-Type': 'application/json' } }));
        const keys = await store.keys();
        const old = keys.filter((k) => !k.url.endsWith(VERSION));
        const others = keys.filter((k) => k.url.endsWith(VERSION) && new URL(k.url).pathname !== mine);
        for (const k of [...old, ...others.slice(0, Math.max(0, others.length - SAVED + 1))]) await store.delete(k);
    } catch { /* no room, or private mode */ }
};

/** Rows this close to the newest one are read again: downloads running at once can be stored out of order. */
const AGAIN = 15 * 60_000;

/** The id up to which the saved rows are settled. */
export const settledId = (rows: Row[]) => {
    const end = rows.reduce((n, r) => Math.max(n, r.t), 0) - AGAIN;
    // Below every recent row, so that none of them is taken for settled.
    const recent = rows.reduce((n, r) => (r.t > end ? Math.min(n, r.id) : n), Infinity);
    return rows.reduce((n, r) => (r.id < recent ? Math.max(n, r.id) : n), 0);
};

/** Saved rows and newly read ones, each id once (as read last), in order of id. */
export const mergeRows = (old: Row[], fresh: Row[]) => {
    const by = new Map(old.map((r) => [r.id, r]));
    for (const r of fresh) by.set(r.id, r);
    return [...by.values()].sort((a, b) => a.id - b.id);
};

const countRows = async (path: string, signal?: AbortSignal) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: 'HEAD', headers: { apikey: KEY!, Range: '0-0', Prefer: 'count=exact' }, cache: 'no-store', signal });
    return Number(res.headers.get('content-range')?.split('/')[1]);
};

/** signal: stops its downloads (another semester was picked). */
export const seatHistory = (termId: string, signal?: AbortSignal) => {
    let rows: Row[] = [], snaps: number[] = [];
    let base: Promise<PlacesNow> | null = null;
    let savedAt = 0, checked = false, savedIs = '';
    /** Tells whether there is anything new to save. */
    const versionOf = (term: LoadedTerm, places: PlacesNow) => [term.fetchedAt ?? term.generatedAt, placesTime(places), rows.length, rows[rows.length - 1]?.id, snaps.length].join('|');
    const query = async () => `place_changes?term_id=eq.${termId}&at=gt.${encodeURIComponent((await history.base()).checkedAt)}`;
    const SELECT = '&select=id,section,enr,cap,generated_at&order=id.asc';
    const read = async (path: string) => {
        const out: Row[] = [];
        for (const text of await pages(path, signal)) for (const r of parseRows(text, out[out.length - 1]?.t ?? rows[rows.length - 1]?.t ?? 0)) out.push(r);
        return out;
    };

    const readRows = async () => {
        const all = await query();
        // Again within a visit: just the rows added since the last look.
        if (checked) { rows = mergeRows(rows, await read(`${all}&id=gt.${rows[rows.length - 1]?.id ?? 0}${SELECT}`)); return; }
        const after = settledId(rows);
        if (!after) { rows = await read(all + SELECT); return; }
        const kept = rows.filter((r) => r.id <= after);
        const [fresh, count] = await Promise.all([read(`${all}&id=gt.${after}${SELECT}`), countRows(`${all}&id=lte.${after}&select=id`, signal)]);
        // The saved copy no longer matches the server's: all of it again.
        rows = count === kept.length ? mergeRows(kept, fresh) : await read(all + SELECT);
    };
    const readSnaps = async () => {
        const from = snaps.length ? snaps[snaps.length - 1] - (checked ? 2 * MIN : AGAIN) : Date.parse((await history.base()).checkedAt);
        const list = await pages(`place_checks?term_id=eq.${termId}&ok=is.true&generated_at=gte.${new Date(from).toISOString()}&select=generated_at&order=id.asc`, signal);
        const times = list.flatMap((text) => text.split('\n').slice(1)).map((s) => pgTime(s.trim().replace(/"/g, ''))).filter((t) => !Number.isNaN(t));
        snaps = [...new Set([...snaps, ...times])].sort((a, b) => a - b);
    };

    const history = {
        /** Every change known so far, in order of id. */
        rows: () => rows,
        /** When the numbers were read (the registrar's times), sorted. */
        snaps: () => snaps,
        /** The numbers of the night before registration, saved with the site. */
        base: () => (base ??= fetch(`/data/tide-base-${termId}.json`, { signal }).then((r) => {
            if (!r.ok) throw new Error('Could not load the numbers from before registration.');
            return r.json() as Promise<PlacesNow>;
        }).catch((e) => { base = null; throw e; })),
        /** Starts from the copy of the last visit, if there is one. */
        restore: async () => {
            const got = await readSaved(termId);
            if (got) { rows = got.rows; snaps = got.snaps; base = Promise.resolve(got.base); savedIs = versionOf(got.term, got.places); }
            return got;
        },
        /** Downloads what is missing. */
        sync: async () => { await Promise.all([readRows(), readSnaps()]); checked = true; },
        /** Just these courses' changes, for a first visit: shown while sync downloads the rest. */
        ofCourses: async (abbrs: string[]) => read(`${await query()}&or=(${abbrs.map((a) => `section.like.${encodeURIComponent(`"${a}|*"`)}`).join(',')})${SELECT}`),
        /** Saves all of it for the next visit, every 10 minutes at most. */
        keep: async (term: LoadedTerm, places: PlacesNow) => {
            if (Date.now() - savedAt < 10 * MIN) return;
            const is = versionOf(term, places);
            if (is === savedIs) return;
            savedIs = is;
            savedAt = Date.now();
            await save(termId, { term, places, base: await history.base(), snaps, rows });
        },
    };
    return history;
};
