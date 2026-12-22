// An easter egg on the home page: after a quiet minute, real courses as Builder
// shows them appear card by card behind everything, piled in rows that start at
// random offsets, the whole wall turned a little, its rows drifting slowly one
// left, the next right. Any input sends them away, card by card. Decoration only.

import React from 'react';

import { WALL_COURSES } from './wallCourses';

const ANGLE = -12;
/** A card's height and the space between rows and cards. */
const ROW = 46, GAP = 10;
/** The narrowest a card is (CSS min-width), so a row always reaches across. */
const CARD_W = 170;
/** How far a row drifts either way (wall-drift in home.css). */
const DRIFT = 90;
/** Cards appear over this long, each at its own moment; they leave faster. */
const IN_MS = 7000, OUT_MS = 900, OUT_FADE = 300;

/** The same wall every visit: a fixed seed. */
const seeded = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
};

interface WallProps { leaving: boolean, onGone: () => void }

const Wall: React.FC<WallProps> = ({ leaving, onGone }) => {
    const rows = React.useMemo(() => {
        // Big enough to cover the screen once turned (and the window grown to it).
        const w = Math.max(window.innerWidth, window.screen?.width || 0);
        const h = Math.max(window.innerHeight, window.screen?.height || 0);
        const a = Math.abs(ANGLE) * Math.PI / 180;
        const fw = w * Math.cos(a) + h * Math.sin(a) + 2 * (CARD_W + DRIFT);
        const fh = w * Math.sin(a) + h * Math.cos(a) + 2 * ROW;
        const nRows = Math.ceil(fh / (ROW + GAP));
        const perRow = Math.ceil(fw / CARD_W) + 2;
        const rnd = seeded(826);
        const out: { shift: number, cards: { key: string, abbr: string, title: string, color: number, d: number, o: number }[] }[] = [];
        let k = 0;
        for (let r = 0; r < nRows; r++) {
            // A very large screen runs out of courses: it starts over (never in sight of itself).
            const cards = Array.from({ length: perRow }, (_, j) => {
                const [abbr, title] = WALL_COURSES[(k + j) % WALL_COURSES.length];
                return { key: `${abbr}#${k + j}`, abbr, title, color: Math.floor(rnd() * 8), d: Math.round(rnd() * IN_MS), o: Math.round(rnd() * OUT_MS) };
            });
            k += perRow;
            out.push({ shift: -Math.round(rnd() * CARD_W * 1.4), cards });
        }
        return out;
    }, []);
    // On after the first frame, so every card fades in from nothing.
    const [on, setOn] = React.useState(false);
    React.useEffect(() => {
        let r2 = 0;
        const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setOn(true)); });
        return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
    }, []);
    React.useEffect(() => {
        if (!leaving) return;
        const t = window.setTimeout(onGone, OUT_MS + OUT_FADE + 100);
        return () => window.clearTimeout(t);
    }, [leaving, onGone]);
    return (
        <div className={`wall ${on && !leaving ? 'is-on' : ''}`} aria-hidden>
            <div className="wall-field" style={{ '--angle': `${ANGLE}deg`, '--row': `${ROW}px`, '--gap': `${GAP}px` } as React.CSSProperties}>
                {rows.map((r, i) => (
                    <div key={i} className="wall-row" style={{ translate: `${r.shift}px 0` }}>
                        {r.cards.map((c) => (
                            <div key={c.key} className={`wall-card c${c.color}`} style={{ '--d': `${c.d}ms`, '--o': `${c.o}ms` } as React.CSSProperties}>
                                <span className="swatch" />
                                <span className="wall-text"><b>{c.abbr}</b><span>{c.title}</span></span>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default Wall;
