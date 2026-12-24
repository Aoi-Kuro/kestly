// @ts-expect-error The project has no Node types (Vitest gives ?raw CSS as empty).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { toPdf } from '../src/lib/pdf';
import { HIGH_PALETTES, paletteOf, VISION_PALETTES, VISIONS } from '../src/lib/look';
import type { Palette } from '../src/lib/look';
import { closest, contrast } from './helpers/colour';
import type { SEEN } from './helpers/colour';

const sheet = (name: string) => (readFileSync(`src/${name}.css`, 'utf8') as string).replace(/\r/g, '');
/** The same palette in a stylesheet's rule. */
const inCss = (css: string, selector: string) => {
    const rule = css.split(`${selector} {`)[1].split('}')[0];
    const at = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(rule)?.[1];
    return { seats: [at('ok'), at('warn'), at('bad')], slots: Array.from({ length: 8 }, (_, i) => at(`s${i + 1}`)) };
};
/** 8 is the usual target for "clearly different" to that vision; full vision needs 15. */
const toldApart = (p: Palette, as: keyof typeof SEEN) => {
    expect(p.slots).toHaveLength(8);
    for (const set of [p.seats, p.slots]) {
        expect(closest(set, as)).toBeGreaterThan(12);
        expect(closest(set, 'normal')).toBeGreaterThan(15);
    }
};
const LIGHT = '[data-theme="light"]';

describe.each(['dark', 'light'] as const)('%s theme', (theme) => {
    const light = theme === 'light' ? LIGHT : '';
    it.each(VISIONS)('%s: colours told apart, readable, and the same in the CSS', (v) => {
        const p = VISION_PALETTES[v][theme], on = theme === 'dark' ? '#141414' : '#f3f3f3';
        toldApart(p, v);
        for (const c of p.seats) expect(contrast(c, on)).toBeGreaterThanOrEqual(4.5); // text
        for (const c of p.slots) expect(contrast(c, on)).toBeGreaterThanOrEqual(2.2);
        expect(inCss(sheet('vision'), `:root[data-vision="${v}"]${light}`)).toEqual(p);
    });
    it.each(['normal', ...VISIONS] as const)('high contrast, %s: the same, 7:1 for text and 4.5:1 for marks', (v) => {
        const p = HIGH_PALETTES[v][theme], on = theme === 'dark' ? '#1a1a1a' : '#ffffff';
        toldApart(p, v);
        for (const c of p.seats) expect(contrast(c, on)).toBeGreaterThanOrEqual(7);
        for (const c of p.slots) expect(contrast(c, on)).toBeGreaterThanOrEqual(4.5);
        expect(inCss(sheet('contrast'), `:root[data-contrast="high"]${v === 'normal' ? '' : `[data-vision="${v}"]`}${light}`)).toEqual(p);
    });
});

it('paletteOf: the usual colours unless a look is on', () => {
    expect(paletteOf({ vision: null, high: false }, true)).toBeNull();
    expect(paletteOf({ vision: 'tritan', high: false }, true)).toBe(VISION_PALETTES.tritan.dark);
    expect(paletteOf({ vision: null, high: true }, false)).toBe(HIGH_PALETTES.normal.light);
    expect(paletteOf({ vision: 'protan', high: true }, false)).toBe(HIGH_PALETTES.protan.light);
});

it('the PDF uses the same colours', () => {
    const o = { colored: true, dark: false, landscape: false, legend: true };
    const pdf = (look?: Parameters<typeof toPdf>[4]) => new TextDecoder('latin1').decode(toPdf('Week',
        [{ abbr: 'CHEM 101', st: '1L', color: 2, day: 'M', start: 540, end: 590, room: '7.105', lane: 0, lanes: 1 }],
        [{ abbr: 'CHEM 101', ects: 6, color: 2, sections: '1L' }], o, look));
    const op = (hex: string) => `${[1, 3, 5].map((i) => String(Math.round(parseInt(hex.slice(i, i + 2), 16) / 2.55) / 100)).join(' ')} rg`;
    const mine = op(VISION_PALETTES.deutan.light.slots[2]), high = op(HIGH_PALETTES.normal.light.slots[2]);
    expect(pdf({ vision: 'deutan', high: false })).toContain(mine);
    expect(pdf({ vision: null, high: true })).toContain(high);
    expect(pdf()).not.toContain(mine);
});
