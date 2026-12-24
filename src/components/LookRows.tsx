// "High contrast" and "Color blindness", in both settings panels: each is one
// choice for the whole site.
import React from 'react';

import { setHighContrast, setVision, useHighContrast, useVision, type Vision } from '../lib/look';
import { Row, Seg, Switch } from './SettingsPanel';

const NOTE: Record<Vision, string> = {
    protan: 'For protanopia and protanomaly: red looks dark, close to green and brown.',
    deutan: 'For deuteranopia and deuteranomaly, the most common: green and red look alike.',
    tritan: 'For tritanopia and tritanomaly: blue looks like green, yellow like pink.',
};

export const LookRows: React.FC = () => {
    const vision = useVision();
    const high = useHighContrast();
    return (
        <>
            <Row label="High contrast">
                <Switch label="High contrast" on={high} onChange={setHighContrast} />
            </Row>
            <Row label="Color blindness" stack>
                <Seg<Vision | 'off'> label="Color blindness" value={vision ?? 'off'} onChange={(v) => setVision(v === 'off' ? null : v)} options={[
                    ['off', 'Off'],
                    ['protan', 'Red', 'Red-blind (protan)'],
                    ['deutan', 'Green', 'Green-blind (deutan)'],
                    ['tritan', 'Blue', 'Blue-blind (tritan)'],
                ]} />
            </Row>
            {vision && (
                <div key={vision} className="vision-note">
                    <p>{NOTE[vision]}</p>
                    <div className="vision-seats" aria-label="Seat colors">
                        <span className="seats seats-open">Free</span>
                        <span className="seats seats-tight">Almost full</span>
                        <span className="seats seats-full">Full</span>
                    </div>
                </div>
            )}
        </>
    );
};
