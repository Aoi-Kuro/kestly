// "Reduce motion" is the whole site's: theme-init.js applies it before the first
// paint of every page, and both settings panels (Builder, Monitor) change it.
import React from 'react';

export const MOTION_KEY = 'kestly.motion';

const readMotion = () => { try { return localStorage.getItem(MOTION_KEY) === 'reduce'; } catch { return false; } };

/** Animations wanted: neither the site setting nor the device asks for less motion. */
export const motionOK = () => !document.documentElement.classList.contains('reduce-motion')
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useReduceMotion = () => {
    const [reduceMotion, setReduce] = React.useState(readMotion);
    React.useEffect(() => {
        const onStorage = (e: StorageEvent) => {
            if (e.key !== MOTION_KEY && e.key !== null) return;
            const r = readMotion();
            document.documentElement.classList.toggle('reduce-motion', r);
            setReduce(r);
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);
    const setReduceMotion = React.useCallback((on: boolean) => {
        try { if (on) localStorage.setItem(MOTION_KEY, 'reduce'); else localStorage.removeItem(MOTION_KEY); } catch { /* private mode */ }
        document.documentElement.classList.toggle('reduce-motion', on);
        setReduce(on);
    }, []);
    return { reduceMotion, setReduceMotion };
};
