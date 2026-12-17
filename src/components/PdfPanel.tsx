import React from 'react';

import type { PdfOptions } from '../lib/pdf';

const KEY = 'kestly.pdf';
const DEFAULTS: PdfOptions = { colored: true, dark: false, landscape: false, legend: true };
const read = (): PdfOptions => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULTS; }
};

/** Two-way switch: one rounded track, two halves. */
const Seg: React.FC<{ value: boolean, labels: [string, string], onChange: (v: boolean) => void }> = ({ value, labels, onChange }) => (
    <div className={`seg ${value ? '' : 'is-second'}`} role="radiogroup">
        {labels.map((l, i) => {
            const on = value === (i === 0);
            return <button key={l} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} onClick={() => onChange(i === 0)}>{l}</button>;
        })}
    </div>
);

/** All PDF choices at once, then one button. The choices are remembered. */
export const PdfPanel: React.FC<{ onDownload: (o: PdfOptions) => void, close: () => void }> = ({ onDownload, close }) => {
    const [o, setO] = React.useState(read);
    const set = (patch: Partial<PdfOptions>) => setO((x) => ({ ...x, ...patch }));
    return (
        <div className="pdf-panel">
            <Seg value={o.colored} labels={['Colored', 'B&W']} onChange={(v) => set({ colored: v })} />
            <Seg value={!o.dark} labels={['White', 'Black']} onChange={(v) => set({ dark: !v })} />
            <Seg value={!o.landscape} labels={['Vertical', 'Horizontal']} onChange={(v) => set({ landscape: !v })} />
            <Seg value={o.legend} labels={['Legend', 'No legend']} onChange={(v) => set({ legend: v })} />
            <button type="button" className="btn pdf-go" onClick={() => {
                try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode */ }
                onDownload(o);
                close();
            }}>Download PDF</button>
        </div>
    );
};
