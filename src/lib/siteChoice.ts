// A choice of the whole site (Color blindness, High contrast): kept in its own
// localStorage key, shown as an attribute of <html> that the CSS reads, set
// before the first paint by theme-init.js, followed by other open tabs.
import React from 'react';
import { flushSync } from 'react-dom';

import { crossfade } from './crossfade';

export const siteChoice = <T extends string>(key: string, attribute: string, values: readonly T[]) => {
    const read = (): T | null => {
        try { const v = localStorage.getItem(key); return values.find((x) => x === v) ?? null; } catch { return null; }
    };
    let current: T | null | undefined;
    const get = () => (current === undefined ? (current = read()) : current);
    const listeners = new Set<() => void>();
    const apply = (v: T | null) => {
        current = v;
        const root = document.documentElement;
        if (v) root.setAttribute(attribute, v); else root.removeAttribute(attribute);
        listeners.forEach((l) => l());
    };
    const onStorage = (e: StorageEvent) => { if (e.key === key || e.key === null) apply(read()); };
    const subscribe = (l: () => void) => {
        if (!listeners.size) window.addEventListener('storage', onStorage);
        listeners.add(l);
        return () => { listeners.delete(l); if (!listeners.size) window.removeEventListener('storage', onStorage); };
    };
    return {
        use: () => React.useSyncExternalStore(subscribe, get),
        set: (v: T | null) => {
            if (v === get()) return;
            try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* private mode */ }
            crossfade(() => flushSync(() => apply(v)));
        },
        /** No crossfade of its own: for a reset of several choices at once. */
        clear: () => { try { localStorage.removeItem(key); } catch { /* private mode */ } if (get()) apply(null); },
    };
};
