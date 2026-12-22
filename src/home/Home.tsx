// The home page (/): the logo, what Kestly is, and the way into its two parts.
// Its only control is the theme switch, shared with the builder and Monitor.

import React from 'react';

import { Logo } from '../components/Logo';
import { ThemeButton } from '../components/ThemeButton';
import { useTheme } from '../lib/theme';

export const Home: React.FC = () => {
    const { theme, toggle } = useTheme();
    return (
        <div className="app home">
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
                </nav>
            </main>
        </div>
    );
};
