import React from 'react';

/** Round "enrolled/capacity" pill; colour by how full the section is. */
export const Seats: React.FC<{ enr: number, cap: number }> = ({ enr, cap }) => {
    const tone = !cap ? 'none' : enr >= cap ? 'full' : enr / cap >= 0.8 ? 'tight' : 'open';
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
            title={cap ? `${enr} enrolled of ${cap} · ${left} ${left === 1 ? 'seat' : 'seats'} left` : 'Capacity not published'}
        >
            {enr}/{cap}
        </span>
    );
};
