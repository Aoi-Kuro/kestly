// The home page (/): the logo, what Kestly is, and the way into its two parts.
// Its only control is the theme switch, shared with the builder and Monitor.

import React from 'react';

import { Logo } from '../components/Logo';
import { ThemeButton } from '../components/ThemeButton';
import { useTheme } from '../lib/theme';
import { useLook } from '../lib/look';

/** The wall of courses (an easter egg): its own file, fetched only when first shown. */
const Wall = React.lazy(() => import('./Wall'));

/** A minute with no input at all brings the wall; any input sends it away again. */
const IDLE_MS = 60_000;
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;
type WallState = 'off' | 'on' | 'leaving';

const useIdleWall = () => {
    const [state, setState] = React.useState<WallState>('off');
    const current = React.useRef(state);
    current.current = state;
    const timer = React.useRef(0);
    const arm = React.useCallback(() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setState('on'), IDLE_MS);
    }, []);
    React.useEffect(() => {
        const act = () => {
            if (current.current === 'on') setState('leaving');
            else if (current.current === 'off') arm();
        };
        for (const e of ACTIVITY) window.addEventListener(e, act, { passive: true, capture: true });
        arm();
        return () => {
            window.clearTimeout(timer.current);
            for (const e of ACTIVITY) window.removeEventListener(e, act, { capture: true });
        };
    }, [arm]);
    /** The last card has gone: wait for the next quiet minute. */
    const gone = React.useCallback(() => { setState('off'); arm(); }, [arm]);
    return { state, gone };
};

const GitHubMark = () => (
    <svg className="home-gh" viewBox="0 0 16 16" aria-hidden>
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
);

export const Home: React.FC = () => {
    const { theme, toggle } = useTheme();
    useLook(); // follows a change made in another open tab
    const wall = useIdleWall();
    return (
        <div className="app home">
            {wall.state !== 'off' && <React.Suspense fallback={null}><Wall leaving={wall.state === 'leaving'} onGone={wall.gone} /></React.Suspense>}
            <header className="top home-top">
                <div className="spacer" />
                <ThemeButton theme={theme} onToggle={toggle} />
            </header>
            <main className="home-main">
                <Logo className="home-logo" />
                <h1 className="home-name">Kestly</h1>
                <p className="home-desc">Build your Nazarbayev University schedule and watch seats fill during registration.</p>
                <nav className="home-actions" aria-label="Kestly">
                    <a className="home-btn is-primary" href="/craft">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden><rect x="3.5" y="4.5" width="17" height="16" rx="2.5" /><path d="M3.5 9.5h17M8.5 2.5v4M15.5 2.5v4M7.5 13.5h4v3.5h-4z" /></svg>
                        <span>Builder</span>
                        <svg className="icon home-arrow" viewBox="0 0 24 24" aria-hidden><path d="M5 12h13M13 6l6 6-6 6" /></svg>
                    </a>
                    <a className="home-btn" href="/tide">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M3 18.5h18" /><path d="M3.5 15c2.5 0 3-6.5 6-6.5s3 4 5.5 4 3-6 5.5-6" /></svg>
                        <span>Monitor</span>
                        <svg className="icon home-arrow" viewBox="0 0 24 24" aria-hidden><path d="M5 12h13M13 6l6 6-6 6" /></svg>
                    </a>
                    <a className="home-btn" href="/stats">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M3 20.5h18M6.5 17v-5M12 17V4.5M17.5 17V9" /></svg>
                        <span>Stats</span>
                        <svg className="icon home-arrow" viewBox="0 0 24 24" aria-hidden><path d="M5 12h13M13 6l6 6-6 6" /></svg>
                    </a>
                </nav>
            </main>
            <footer className="home-foot">
                <a href="https://t.me/aoi_kuro" target="_blank" rel="noopener noreferrer">by @aoi_kuro</a>
                <a href="https://github.com/Aoi-Kuro/kestly" target="_blank" rel="noopener noreferrer" aria-label="Kestly on GitHub" title="Kestly on GitHub">
                    <GitHubMark />
                </a>
            </footer>
        </div>
    );
};
