import React from 'react';

/**
 * Craft and Tide beside the logo: the page you are on is lit, with an orange
 * line on the bar's bottom edge under it; the other is dimmed. The line carries
 * a view-transition name, so going from one page to the other it slides across.
 */
export const PageNav: React.FC<{ current: 'craft' | 'tide' }> = ({ current }) => (
    <nav className="pages" aria-label="Pages">
        {(['craft', 'tide'] as const).map((p) => (
            <a key={p} href={`/${p}`} className={`page-link ${p === current ? 'is-on' : ''}`} aria-current={p === current ? 'page' : undefined}>
                <span className="page-name">{p === 'craft' ? 'Craft' : 'Tide'}</span>
                {p === current && <span className="page-line" aria-hidden />}
            </a>
        ))}
    </nav>
);
