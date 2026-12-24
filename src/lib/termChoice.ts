// The semester a page shows. It is the newest one until another is picked; the
// pick is kept in the address (/craft#823), so a reload or a shared link opens
// the same semester. Monitor adds the open course: /tide#826/ANT%20110.
import React from 'react';

import type { TermInfo } from './data';

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** "#826", "#826/ANT%20110", or a course alone (links from before semesters were in the address). */
export const parseHash = (hash: string): { term?: string, course: string | null } => {
    const m = /^#?(\d+)(?:\/(.*))?$/.exec(hash);
    return m ? { term: m[1], course: m[2] ? decode(m[2]) : null } : { course: decode(hash.replace(/^#/, '')) || null };
};
export const hashOf = (term: string, course?: string | null) => `#${term}${course ? `/${encodeURIComponent(course)}` : ''}`;

/** terms: newest first. picked: chosen by the user or the address, not just the newest. */
export const useTermChoice = (terms: TermInfo[]) => {
    const [wanted, setWanted] = React.useState(() => parseHash(location.hash).term);
    React.useEffect(() => {
        const on = () => setWanted(parseHash(location.hash).term);
        window.addEventListener('hashchange', on);
        return () => window.removeEventListener('hashchange', on);
    }, []);
    const pick = React.useCallback((id: string) => {
        history.replaceState(null, '', hashOf(id));
        setWanted(id);
    }, []);
    const picked = !!wanted && terms.some((t) => t.id === wanted);
    return { termId: picked ? wanted : terms[0]?.id as string | undefined, picked, pick };
};
