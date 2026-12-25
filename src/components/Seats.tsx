import React from 'react';

import { isClosed, isFull } from '../lib/seats';

/** Round "enrolled/capacity" pill, or "Closed"; colour by how full the section is. */
export const Seats: React.FC<{ enr: number, cap: number }> = ({ enr, cap }) => {
    const closed = isClosed({ enr, cap });
    const tone = isFull({ enr, cap }) ? 'full' : !cap ? 'none' : enr / cap >= 0.8 ? 'tight' : 'open';
    const left = Math.max(cap - enr, 0);
    const [pulse, setPulse] = React.useState(false);
    const prev = React.useRef(enr);

    React.useEffect(() => {
        if (prev.current !== enr) {
            prev.current = enr;
            setPulse(true);
            const t = window.setTimeout(() => setPulse(false), 900);
            return () => window.clearTimeout(t);
        }
    }, [enr]);

    return (
        <span
            className={`seats seats-${tone} ${pulse ? 'is-pulse' : ''}`}
            title={closed ? `Closed: no more seats, ${enr} enrolled` : cap ? `${enr} enrolled of ${cap}, ${left} ${left === 1 ? 'seat' : 'seats'} left` : 'Capacity not published'}
        >
            {closed ? 'Closed' : `${enr}/${cap}`}
        </span>
    );
};
