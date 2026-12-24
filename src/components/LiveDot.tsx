import React from 'react';

import type { PlacesFile } from '../lib/data';
import { placesMoving } from '../lib/keydates';

const ago = (ms: number) => {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

/** Re-renders this component (not the page) every few seconds, to keep its age current. */
const useTick = (ms: number) => {
    const [, set] = React.useState(0);
    React.useEffect(() => {
        const t = window.setInterval(() => set((n) => n + 1), ms);
        return () => window.clearInterval(t);
    }, [ms]);
};

/**
 * Green: the server is reading the registrar on schedule. It reads every minute,
 * but every 3 minutes once nothing has changed for an hour (quiet mode in the
 * sync function); cron timing makes that 3 or 4 minutes in practice. 20 s of
 * leeway while the next reading arrives, so it doesn't blink. Grey otherwise.
 */
export const LiveDot: React.FC<{ file?: PlacesFile, live: boolean, past: boolean, termId?: string }> = ({ file, live, past, termId }) => {
    useTick(5_000);
    const checkedAt = file ? Date.parse(file.checkedAt) : NaN;
    const changedAt = file?.changedAt ? Date.parse(file.changedAt) : NaN;
    const quiet = checkedAt - changedAt > 60 * 60_000;
    const closed = !placesMoving(termId, Date.now());
    const fresh = !past && !closed && live && Date.now() - checkedAt < (quiet ? 4 : 1) * 60_000 + 20_000;
    const title = past ? 'Final seat numbers'
        : file && closed ? `Registration is closed: seat numbers read from the registrar ${ago(checkedAt)}`
        : file ? `Seat numbers read from the registrar ${ago(checkedAt)}${Number.isNaN(changedAt) ? '' : `; they last changed ${ago(changedAt)}`}`
            : 'Loading seat numbers';
    return (
        <div className={`live ${fresh ? 'is-live' : ''}`} role="img" aria-label={title} title={title}>
            <span className="live-dot" />
        </div>
    );
};
