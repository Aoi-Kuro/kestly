import React from 'react';

// Tiny stroke icons drawn geometrically (text glyphs like + × ✓ sit off-centre).
// Ring icons draw the circle in the same SVG as the mark, so both snap to the
// same pixels even when the element sits at a fractional position.
const Svg: React.FC<React.PropsWithChildren<{ size?: number, box?: number, className?: string }>> = ({ size = 12, box = 12, className = 'glyph', children }) => (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${box} ${box}`} aria-hidden>{children}</svg>
);

export const Cross: React.FC<{ size?: number }> = ({ size }) => <Svg size={size}><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></Svg>;

/** Circle with a plus (not added) or a filled circle with a check (added). */
export const AddRing: React.FC<{ added: boolean, size?: number }> = ({ added, size = 24 }) => (
    <Svg size={size} box={24} className={`ring ${added ? 'is-on' : ''}`}>
        <circle className="ring-circle" cx="12" cy="12" r="11.25" />
        {added ? <path className="ring-mark" d="M7.5 12.4l3 3 6-6.4" /> : <path className="ring-mark" d="M12 7v10M7 12h10" />}
    </Svg>
);
