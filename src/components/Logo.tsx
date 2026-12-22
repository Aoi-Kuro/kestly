import React from 'react';

/** Kestly's mark: a sun rising over an open book. One copy for every page. */
export const Logo: React.FC<{ className?: string }> = ({ className }) => {
    // The book's outline cuts a gap into the sun; the mask needs an id unique on the page.
    const id = `kestly-gap-${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    return (
        <svg className={className} viewBox="5 5 54 54" aria-hidden>
            <defs>
                <mask id={id}>
                    <rect width="64" height="64" fill="#fff" />
                    <path d="M32 37Q21 31 7 34V54Q21 51 32 57Q43 51 57 54V34Q43 31 32 37Z" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
                </mask>
            </defs>
            <g mask={`url(#${id})`}>
                <g className="logo-rays" stroke="#FF8A3D" strokeWidth="3.6" strokeLinecap="round">
                    <line x1="19.01" y1="23.50" x2="13.81" y2="20.50" />
                    <line x1="24.50" y1="18.01" x2="21.50" y2="12.81" />
                    <line x1="32" y1="16" x2="32" y2="10" />
                    <line x1="39.50" y1="18.01" x2="42.50" y2="12.81" />
                    <line x1="44.99" y1="23.50" x2="50.19" y2="20.50" />
                </g>
                <circle className="logo-sun" cx="32" cy="31" r="10" fill="#FF8A3D" />
            </g>
            <path className="pg" d="M30.8 37.7Q21 31.2 7 34V54Q21 51 30.8 56.4Z" />
            <path className="pg" d="M33.2 37.7Q43 31.2 57 34V54Q43 51 33.2 56.4Z" />
        </svg>
    );
};
