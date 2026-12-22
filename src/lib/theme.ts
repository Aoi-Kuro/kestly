import React from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'light' | 'dark';
const KEY = 'kestly.theme';
const query = () => window.matchMedia('(prefers-color-scheme: light)');

function saved(): Theme | null {
    try {
        const t = localStorage.getItem(KEY);
        return t === 'light' || t === 'dark' ? t : null;
    } catch {
        return null;
    }
}

const device = (): Theme => (query().matches ? 'light' : 'dark');

let vtSeq = 0;

/** Follows the device until the user picks a theme; the pick is remembered. */
export function useTheme() {
    const [theme, setTheme] = React.useState<Theme>(() => saved() ?? device());
    const current = React.useRef(theme);
    current.current = theme;

    React.useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);

    React.useEffect(() => {
        const mq = query();
        const onChange = () => { if (!saved()) setTheme(device()); };
        mq.addEventListener('change', onChange);
        // The builder, Monitor and the home page share one choice: another open tab switching follows here.
        const onStorage = (e: StorageEvent) => {
            if (e.key !== KEY) return;
            const t = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : device();
            current.current = t;
            setTheme(t);
        };
        window.addEventListener('storage', onStorage);
        return () => { mq.removeEventListener('change', onChange); window.removeEventListener('storage', onStorage); };
    }, []);

    const toggle = React.useCallback(() => {
        const next: Theme = current.current === 'dark' ? 'light' : 'dark';
        current.current = next;
        try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
        const apply = () => {
            document.documentElement.dataset.theme = next;
            flushSync(() => setTheme(next));
        };
        // One crossfade of the whole page, as in Impulse: the browser fades a
        // snapshot of the old page into the new one, so no element runs its own
        // colour transition (thousands of those made the switch lag on a big grid).
        const root = document.documentElement;
        const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>, ready: Promise<void> } };
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('reduce-motion');
        if (!doc.startViewTransition || reduce || document.visibilityState !== 'visible') { apply(); return; }
        const seq = ++vtSeq;
        root.classList.add('theme-vt');
        try {
            const vt = doc.startViewTransition(apply);
            vt.ready.catch(() => { /* a second switch mid-fade skips this one */ });
            vt.finished.finally(() => { if (seq === vtSeq) root.classList.remove('theme-vt'); });
        } catch {
            root.classList.remove('theme-vt');
            apply();
        }
    }, []);

    return { theme, toggle };
}
