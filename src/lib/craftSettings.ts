// Builder's settings, kept in this browser (localStorage) and followed by other
// open tabs. "Reduce motion", "High contrast" and "Color
// blindness" are the whole site's (lib/motion.ts, lib/look.ts).
import React from 'react';

import { setClock12 } from './plan';
import { useReduceMotion } from './motion';
import { resetLook } from './look';

/** Full sections in the section lists: as any other, faded, or left out. */
export type FullSections = 'show' | 'dim' | 'hide';
/** The Saturday column: only when a chosen class meets then, always, or never. */
export type Saturday = 'auto' | 'always' | 'never';

export interface CraftSettings {
    /** New seat numbers every minute by themselves; off: only with Update. */
    auto: boolean;
    full: FullSections;
    /** Hours shrink so the whole day fits on screen. */
    fit: boolean;
    clock: '24' | '12';
    sat: Saturday;
    /** Pointing at a section shows where it would sit in the calendar. */
    preview: boolean;
    /** A notice when a planned course's teacher, time, room... changes. */
    notices: boolean;
}

const KEY = 'kestly.craft';
/** Before settings, the fit button kept its own key. */
const OLD_FIT_KEY = 'kestly.compact';
export const DEFAULTS: CraftSettings = { auto: true, full: 'show', fit: false, clock: '24', sat: 'auto', preview: true, notices: true };

const read = (): CraftSettings => {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CraftSettings>;
        const fit = v.fit ?? localStorage.getItem(OLD_FIT_KEY) === '1';
        return { ...DEFAULTS, ...v, fit };
    } catch {
        return DEFAULTS;
    }
};

export const useCraftSettings = () => {
    const [settings, setState] = React.useState<CraftSettings>(read);
    const { reduceMotion, setReduceMotion } = useReduceMotion();
    // Times are written in the chosen clock everywhere in the Builder.
    setClock12(settings.clock === '12');

    React.useEffect(() => {
        const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setState(read()); };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    const set = React.useCallback((patch: Partial<CraftSettings>) => {
        setState((s) => {
            const next = { ...s, ...patch };
            try { localStorage.setItem(KEY, JSON.stringify(next)); localStorage.removeItem(OLD_FIT_KEY); } catch { /* private mode */ }
            return next;
        });
    }, []);

    /** Builder's settings as at first (those of the whole site included); courses and plans stay. */
    const reset = React.useCallback(() => {
        try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_FIT_KEY); } catch { /* private mode */ }
        setState(DEFAULTS);
        setReduceMotion(false);
        resetLook();
    }, [setReduceMotion]);

    return { settings, set, reset, reduceMotion, setReduceMotion };
};
