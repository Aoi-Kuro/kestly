import React from 'react';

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

/** Follows the device until the user picks a theme; the pick is remembered. */
export function useTheme() {
    const [theme, setTheme] = React.useState<Theme>(() => saved() ?? device());

    React.useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);

    React.useEffect(() => {
        const mq = query();
        const onChange = () => { if (!saved()) setTheme(device()); };
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    const toggle = React.useCallback(() => {
        // Fade every surface together instead of snapping.
        const root = document.documentElement;
        root.classList.add('theme-fade');
        window.setTimeout(() => root.classList.remove('theme-fade'), 350);
        setTheme((t) => {
            const next: Theme = t === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
            return next;
        });
    }, []);

    return { theme, toggle };
}
