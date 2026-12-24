import React from 'react';

import type { TermInfo } from '../lib/data';
import { motionOK } from '../lib/motion';
import { Select } from './Select';

/** The semester picker in the top bar: as wide as the name in it, gliding to the next one's width. */
export const TermSelect: React.FC<{ terms: TermInfo[], value: string, onChange: (id: string) => void }> = ({ terms, value, onChange }) => {
    const box = React.useRef<HTMLDivElement>(null);
    const width = React.useRef(0);
    React.useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        el.getAnimations().forEach((a) => a.cancel());
        const now = el.getBoundingClientRect().width;
        const was = width.current;
        width.current = now;
        if (was && Math.abs(was - now) > 0.5 && motionOK()) {
            el.animate([{ width: `${was}px` }, { width: `${now}px` }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
    }, [value]);
    // Phones show "Spring ’27" in the closed button so it stays on one line.
    const options = terms.map((t) => ({
        value: t.id,
        label: t.name,
        short: <span key={t.id} className="term-name"><span className="term-long">{t.name}</span><span className="term-short">{t.name.replace(/\s+\d{2}(\d{2})$/, ' ’$1')}</span></span>,
    }));
    return <div ref={box} className="term-pick"><Select className="term-select" align="right" value={value} options={options} onChange={onChange} ariaLabel="Semester" /></div>;
};
