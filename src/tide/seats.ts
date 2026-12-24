// What Monitor shows of one semester, and its loading: the copy of the last visit
// at once, the schedule and the changes since after it. Picking another semester
// closes this one: its downloads stop, and what still arrives is dropped. The old
// courses stay (fading, see "leaving") until the new semester has something to show.
import React from 'react';

import { loadTerm, sameTerm } from '../lib/data';
import type { LoadedTerm, Term } from '../lib/data';
import { motionOK } from '../lib/motion';
import { readSaved } from '../lib/seatHistory';
import { realHistory } from './real';
import type { RealSource } from './real';
import { sampleSource } from './sample';

interface State {
    termId: string;
    term: LoadedTerm | null;
    src: RealSource | null;
    error: string | null;
    busy: boolean;
    /** No copy of an earlier visit: gray cards stand in until the first courses are here. */
    firstVisit: boolean;
}
const blank = (termId: string): State => ({ termId, term: null, src: null, error: null, busy: false, firstVisit: false });

const openSeats = (termId: string, sample: boolean, switched: boolean, first: (term: Term) => string[], set: React.Dispatch<React.SetStateAction<State>>) => {
    const stop = new AbortController();
    const closed = () => stop.signal.aborted;
    let term: LoadedTerm | null = null;
    let hist: ReturnType<typeof realHistory> = null;
    let busy = false, last = 0;
    /** Shows something of this semester (in place of the one before). */
    const show = (patch: Partial<State>) => { if (!closed()) set((s) => ({ ...(s.termId === termId ? s : blank(termId)), ...patch, busy })); };
    /** Only the spinner: no reason to clear the semester before. */
    const tellBusy = () => { if (!closed()) set((s) => (s.termId === termId ? { ...s, busy } : s)); };

    const run = async (job: () => Promise<RealSource>) => {
        if (busy || closed()) return;
        busy = true;
        tellBusy();
        try {
            const src = await job();
            busy = false;
            last = Date.now();
            show({ term, src, error: null });
        } catch (e) {
            busy = false;
            show({ error: e instanceof Error ? e.message : String(e) });
        }
    };
    const begin = (t: LoadedTerm, abbrs: string[]) => {
        term = t;
        hist = realHistory(t, stop.signal);
        const h = hist;
        return h ? run(() => h.start(abbrs, (src) => show({ term: t, src }))) : Promise.resolve();
    };

    const start = async () => {
        const fresh = loadTerm(termId, true).then((x) => x.data);
        fresh.catch(() => { /* told below */ });
        const saved = sample ? null : await readSaved(termId);
        if (closed()) return;
        // The schedule of the last visit first; the one now replaces it only if it changed.
        // Gray cards come once the courses of the semester before have faded (.16s in tide.css).
        if (!saved) window.setTimeout(() => show({ firstVisit: true }), switched && motionOK() ? 160 : 0);
        const early = saved ? begin(saved.term, []) : Promise.resolve();
        try {
            const now = await fresh;
            await early;
            if (closed()) return;
            if (sample) { const x = sampleSource(now); if (x) show({ term: now, src: { ...x, now: x.tl.end } }); }
            else if (!saved || !sameTerm(saved.term, now)) await begin(now, first(now));
        } catch (e) {
            if (!saved) show({ error: String(e) });
        }
    };
    const update = async () => { const h = hist; if (h) await run(() => h.update()); };
    return { start, update, retry: () => (hist ? update() : start()), lastUpdate: () => last, close: () => stop.abort() };
};

/** first: the courses at the top of the list, whose history loads first on a first visit. */
export const useSeats = (termId: string, sample: boolean, first: (term: Term) => string[]) => {
    const [st, set] = React.useState<State>(() => blank(termId));
    const session = React.useRef<ReturnType<typeof openSeats> | null>(null);
    const firstNow = React.useRef(first);
    firstNow.current = first;
    const openedOn = React.useRef(termId);
    React.useEffect(() => {
        const s = openSeats(termId, sample, termId !== openedOn.current, (t) => firstNow.current(t), set);
        session.current = s;
        // After a tick: React's development mode mounts twice, and would load everything twice.
        const go = window.setTimeout(() => { void s.start(); }, 0);
        return () => { window.clearTimeout(go); s.close(); };
    }, [termId, sample]);
    const [retrying, setRetrying] = React.useState(false);
    return {
        ...st,
        /** Another semester was picked; these are still the courses of the one before. */
        leaving: st.termId !== termId,
        busy: st.busy || retrying,
        update: React.useCallback(async () => { await session.current?.update(); }, []),
        retry: React.useCallback(async () => { setRetrying(true); await session.current?.retry(); setRetrying(false); }, []),
        lastUpdate: React.useCallback(() => session.current?.lastUpdate() ?? 0, []),
    };
};
