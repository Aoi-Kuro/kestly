// What /stats reads. A first visit: the numbers right now (the schedule and places
// files, small), then every change since registration began. Later visits: the page
// as it was, then the changes since (lib/seatHistory.ts, shared with Monitor).

import { loadPlaces, loadTerm } from '../lib/data';
import type { Course, Places, Term } from '../lib/data';
import { placesTime, seatHistory } from '../lib/seatHistory';
import type { PlacesNow, Row } from '../lib/seatHistory';
import { timelineOf } from '../tide/sample';
import type { Timeline } from '../tide/sample';
import type { Change, CourseSeries } from '../tide/series';

export interface Source {
    tl: Timeline;
    /** The registrar's time of the numbers shown. */
    now: number;
    /** When the numbers were read. */
    snaps: number[];
    get: (c: Course) => CourseSeries;
    /** The changes are here; without them only the numbers right now are known. */
    history: boolean;
}

/**
 * Each course's sections over time: the numbers of the night before, every
 * change, and the numbers right now, which are always the registrar's latest
 * (a change the recorder missed can't leave a course behind).
 */
export const sourceOf = (tl: Timeline, base: Places, rows: Row[], live: Places, now: number, snaps: number[], history: boolean): Source => {
    const start = tl.start - 1;
    const sections = new Map<string, Change[]>();
    for (const [key, [enr, cap]] of Object.entries(base)) sections.set(key, [{ t: start, enr, cap }]);
    for (const r of [...rows].sort((a, b) => a.t - b.t || a.id - b.id)) {
        const list = sections.get(r.section) ?? [];
        const last = list[list.length - 1];
        if (!last || last.enr !== r.enr || last.cap !== r.cap) list.push({ t: Math.max(r.t, start), enr: r.enr, cap: r.cap });
        sections.set(r.section, list);
    }
    for (const [key, [enr, cap]] of Object.entries(live)) {
        const list = sections.get(key) ?? [];
        const last = list[list.length - 1];
        // Rows newer than the places file: they are right, not the file.
        if (!last || (last.t <= now && (last.enr !== enr || last.cap !== cap))) list.push({ t: now, enr, cap });
        sections.set(key, list);
    }
    const byCourse = new Map<string, CourseSeries['sections']>();
    for (const [key, changes] of sections) {
        const [abbr, st] = key.split('|');
        const list = byCourse.get(abbr) ?? [];
        list.push({ key, st, type: st.replace(/^\d+/, ''), cap0: changes[0].cap ?? 0, changes });
        byCourse.set(abbr, list);
    }
    return { tl, now, snaps, history, get: (c) => ({ abbr: c.abbr, title: c.title, cap0: 0, sections: byCourse.get(c.abbr) ?? [] }) };
};

/**
 * show is called with what is known, each time that grows: the page as it was at
 * the last visit, if there was one (else the numbers right now, without their
 * history), then everything up to now. Nothing is read after that.
 */
export const loadStats = async (termId: string, signal: AbortSignal, show: (term: Term, src: Source) => void) => {
    const tl = timelineOf(termId);
    if (!tl) throw new Error('This term has no registration dates yet.');
    const seats = seatHistory(termId, signal);
    const source = (places: PlacesNow, base: PlacesNow, history = true) => sourceOf(tl, base.places, seats.rows(), places.places, placesTime(places), seats.snaps(), history);
    const got = await seats.restore();
    if (got) show(got.term, source(got.places, got.base));
    const files = Promise.all([loadTerm(termId, true), loadPlaces(termId, true), seats.base()]);
    const changes = seats.sync();
    changes.catch(() => { /* told below, once the first numbers are shown */ });
    const [{ data: term }, { data: places }, base] = await files;
    if (!seats.rows().length) show(term, source(places, base, false));
    await changes;
    show(term, source(places, base));
    void seats.keep(term, places);
};
