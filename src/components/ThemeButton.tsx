import React from 'react';

import type { Theme } from '../lib/theme';

/** The light/dark switch, the same on every page (the choice is shared through localStorage). */
export const ThemeButton: React.FC<{ theme: Theme, onToggle: () => void }> = ({ theme, onToggle }) => (
    <button type="button" className="btn theme-btn" onClick={onToggle}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
        {theme === 'dark'
            ? <svg key="sun" className="icon swap" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>
            : <svg key="moon" className="icon swap" viewBox="0 0 24 24" aria-hidden><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>}
    </button>
);
