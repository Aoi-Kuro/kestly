// Loading schedule data: Supabase Storage (live), falling back to the
// snapshot shipped with the site in /data.
import React from 'react';

import type { Places, Term } from '../../supabase/functions/_shared/schedule.ts';

export type { Course, Meeting, Places, Section, Term } from '../../supabase/functions/_shared/schedule.ts';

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
const getJson = async <T,>(file: string, fresh: boolean | 'revalidate' = false): Promise<{ data: T, live: boolean }> => {
    const bust = fresh === true ? `?t=${Date.now()}` : '';
    const init: RequestInit = fresh === 'revalidate' ? { cache: 'no-cache' } : {};
    if (LIVE) {
        try {
            const res = await fetch(`${LIVE}/${file}${bust}`, init);
            if (res.ok) return { data: await res.json() as T, live: true };
        } catch { /* fall back */ }
    }
    const res = await fetch(`${SNAPSHOT}/${file}${bust}`, init);
    if (!res.ok) throw new Error(`Could not load ${file}`);
    return { data: await res.json() as T, live: false };
};

export const loadTerms = async () => (await getJson<{ terms: TermInfo[] }>('terms.json')).data.terms;

/** Term files from Supabase carry fetchedAt: when the schedule last changed. */
export type LoadedTerm = Term & { fetchedAt?: string };

export const loadTerm = (id: string, revalidate = false) => getJson<LoadedTerm>(`term-${id}.json`, revalidate && 'revalidate');

export const loadPlaces = (id: string, fresh = false) => getJson<PlacesFile>(`places-${id}.json`, fresh);

const HIDDEN_MS = 60 * 60_000;
// The server reads the registrar at the top of every minute and is done within
// about 15 s, so the page asks right after that: hh:mm:20.
const POLL_AT_SECOND = 20;

/** Places for a term: every minute while the tab is visible, at least hourly while hidden. */
export const usePlaces = (termId: string | undefined) => {
    const [state, setState] = React.useState<{ file?: PlacesFile, live: boolean, loading: boolean, error?: string }>({ live: false, loading: false });
    const lastFetch = React.useRef(0);

    const refresh = React.useCallback(async (fresh = false) => {
        if (!termId) return;
        lastFetch.current = Date.now();
        setState((s) => ({ ...s, loading: true }));
        try {
            const { data, live } = await loadPlaces(termId, fresh);
            setState({ file: data, live, loading: false });
        } catch (e) {
            setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
        }
    }, [termId]);

    React.useEffect(() => {
        setState({ live: false, loading: false });
        refresh();
        const tick = () => {
            const visible = document.visibilityState === 'visible';
            if (visible || Date.now() - lastFetch.current >= HIDDEN_MS) refresh(true);
        };
        // First poll at the next hh:mm:20, then every minute.
        let interval = 0;
        const wait = ((POLL_AT_SECOND - new Date().getSeconds() + 60) % 60 || 60) * 1000;
        const first = window.setTimeout(() => { tick(); interval = window.setInterval(tick, 60_000); }, wait);
        const onShow = () => { if (document.visibilityState === 'visible') refresh(true); };
        document.addEventListener('visibilitychange', onShow);
        return () => { window.clearTimeout(first); window.clearInterval(interval); document.removeEventListener('visibilitychange', onShow); };
    }, [refresh]);

    return { ...state, refresh };
};
