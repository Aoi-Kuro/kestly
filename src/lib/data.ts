// Loading schedule data: Supabase Storage (live), falling back to the
// snapshot shipped with the site in /data.
import React from 'react';

import type { Places, Term } from '../../supabase/functions/_shared/schedule.ts';
import type { ReqFile } from '../../supabase/functions/_shared/requisites.ts';
import { placesMoving } from './keydates';

export type { Course, Meeting, Places, Section, Term } from '../../supabase/functions/_shared/schedule.ts';
export type { ReqFile, ReqMap, Requisites } from '../../supabase/functions/_shared/requisites.ts';
export { requisitesOf } from '../../supabase/functions/_shared/requisites.ts';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const LIVE = SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/kestly` : null;
const SNAPSHOT = '/data';

/** active: still updating; past terms are frozen at their final numbers. */
export interface TermInfo { id: string, name: string, active?: boolean }
export interface PlacesFile { checkedAt: string, changedAt?: string, places: Places }

/**
 * fresh: skip every cache (small files read each minute).
 * 'revalidate': ask the server whether the cached copy is still current; an
 * unchanged file costs a 304 with no body (used for the big term file).
 */
/** Semester files read during this visit, newest last: a semester opened again shows at once. */
const kept = new Map<string, unknown>();
const KEPT = 12; // the schedule, places and requisites of 4 semesters
const keep = <T,>(file: string, data: T) => {
    kept.delete(file);
    kept.set(file, data);
    for (const k of kept.keys()) if (kept.size > KEPT) kept.delete(k);
    return data;
};

const getJson = async <T,>(file: string, fresh: boolean | 'revalidate' = false): Promise<{ data: T, live: boolean }> => {
    const bust = fresh === true ? `?t=${Date.now()}` : '';
    const init: RequestInit = fresh === 'revalidate' ? { cache: 'no-cache' } : {};
    if (LIVE) {
        try {
            const res = await fetch(`${LIVE}/${file}${bust}`, init);
            if (res.ok) return { data: keep(file, await res.json() as T), live: true };
        } catch { /* fall back */ }
    }
    const res = await fetch(`${SNAPSHOT}/${file}${bust}`, init);
    if (!res.ok) throw new Error(`Could not load ${file}`);
    return { data: await res.json() as T, live: false };
};

export const loadTerms = async () => (await getJson<{ terms: TermInfo[] }>('terms.json')).data.terms;

/** Term files from Supabase carry fetchedAt: when the schedule last changed. */
export type LoadedTerm = Term & { fetchedAt?: string };

/** The same version of a schedule. */
export const sameTerm = (a: LoadedTerm, b: LoadedTerm) => a.id === b.id && (a.fetchedAt ?? a.generatedAt) === (b.fetchedAt ?? b.generatedAt);

export const keptTerm = (id: string) => kept.get(`term-${id}.json`) as LoadedTerm | undefined;

export const loadTerm = (id: string, revalidate = false) => getJson<LoadedTerm>(`term-${id}.json`, revalidate && 'revalidate');

export const loadPlaces = (id: string, fresh = false) => getJson<PlacesFile>(`places-${id}.json`, fresh);

/** Prerequisites and registration priorities; only the live term has them. */
export const loadReqs = (id: string, revalidate = false) => getJson<ReqFile>(`reqs-${id}.json`, revalidate && 'revalidate');

/**
 * Requirements of a term: loaded with it, then asked again every few minutes
 * (an unchanged file costs a 304). missing: this term has none.
 */
export const useReqs = (termId: string | undefined, past = false) => {
    const [state, setState] = React.useState<{ termId?: string, file?: ReqFile, live: boolean, missing: boolean }>({ live: false, missing: false });
    // An answer for a term no longer shown is dropped.
    const wanted = React.useRef(termId);
    wanted.current = termId;
    const load = React.useCallback(async (revalidate: boolean) => {
        if (!termId) return;
        try {
            const { data, live } = await loadReqs(termId, revalidate);
            if (wanted.current === termId) setState((s) => (s.termId === termId && s.file?.changedAt === data.changedAt && s.live === live ? s : { termId, file: data, live, missing: false }));
        } catch {
            if (wanted.current === termId) setState((s) => (s.termId === termId && s.file ? s : { termId, live: false, missing: true }));
        }
    }, [termId]);
    React.useEffect(() => {
        setState({ termId, file: kept.get(`reqs-${termId}.json`) as ReqFile | undefined, live: false, missing: false });
        load(false);
        if (past) return; // final
        const tick = () => { if (document.visibilityState === 'visible') load(true); };
        const id = window.setInterval(tick, 5 * 60_000);
        document.addEventListener('visibilitychange', tick);
        return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick); };
    }, [load, termId, past]);
    const current = state.termId === termId ? state : { live: false, missing: false, file: undefined };
    return { ...current, reload: React.useCallback(() => load(true), [load]) };
};

const HIDDEN_MS = 60 * 60_000;
// The server reads the registrar at the top of every minute and is done within
// about 15 s, so the page asks right after that: hh:mm:20.
const POLL_AT_SECOND = 20;

/**
 * Places for a term: every minute while the tab is visible, at least hourly while hidden.
 * auto off (or a past term, whose numbers are final): no polling, only the first load,
 * a page coming back into view, and refresh().
 */
export const usePlaces = (termId: string | undefined, auto = true) => {
    const [state, setState] = React.useState<{ file?: PlacesFile, live: boolean, loading: boolean, error?: string }>({ live: false, loading: false });
    const lastFetch = React.useRef(0);
    // An answer for a term no longer shown is dropped.
    const wanted = React.useRef(termId);
    wanted.current = termId;

    const refresh = React.useCallback(async (fresh = false) => {
        if (!termId) return;
        lastFetch.current = Date.now();
        setState((s) => ({ ...s, loading: true }));
        try {
            const { data, live } = await loadPlaces(termId, fresh);
            if (wanted.current === termId) setState({ file: data, live, loading: false });
        } catch (e) {
            if (wanted.current === termId) setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
        }
    }, [termId]);

    React.useEffect(() => {
        setState({ file: kept.get(`places-${termId}.json`) as PlacesFile | undefined, live: false, loading: false });
        refresh();
        const onShow = () => { if (document.visibilityState === 'visible') refresh(true); };
        document.addEventListener('visibilitychange', onShow);
        return () => document.removeEventListener('visibilitychange', onShow);
    }, [refresh]);

    // Polling: first at the next hh:mm:20, then every minute (hidden tabs: hourly).
    React.useEffect(() => {
        if (!auto) return;
        const tick = () => {
            if (!placesMoving(termId, Date.now())) return; // registration closed
            const visible = document.visibilityState === 'visible';
            if (visible || Date.now() - lastFetch.current >= HIDDEN_MS) refresh(true);
        };
        let interval = 0;
        const wait = ((POLL_AT_SECOND - new Date().getSeconds() + 60) % 60 || 60) * 1000;
        const first = window.setTimeout(() => { tick(); interval = window.setInterval(tick, 60_000); }, wait);
        return () => { window.clearTimeout(first); window.clearInterval(interval); };
    }, [refresh, auto, termId]);

    return { ...state, refresh };
};
