// @ts-expect-error The project has no Node types (Vitest gives ?raw CSS as empty).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { toPdf } from '../src/lib/pdf';
import { HIGH_PALETTES, paletteOf, VISION_PALETTES, VISIONS } from '../src/lib/look';
import type { Palette } from '../src/lib/look';

type C = number[];
const lin = (v: number) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const parse = (hex: string): C => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const mul = (m: C, c: C) => [0, 3, 6].map((i) => Math.max(0, Math.min(1, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])));
const lab = ([r, g, b]: C) => {
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
/** Machado et al. 2009, full severity. */
const SEEN = {
    normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998],
    deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881],
    tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039],
};
/** The smallest OKLab difference (x100) between any two colours, as seen with this vision. */
const closest = (hexes: string[], as: keyof typeof SEEN) => {
    const seen = hexes.map((h) => lab(mul(SEEN[as], parse(h))));
    return Math.min(...seen.flatMap((a, i) => seen.slice(0, i).map((b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))));
};
const contrast = (a: string, b: string) => {
    const [x, y] = [a, b].map((h) => { const [r, g, bl] = parse(h); return .2126 * r + .7152 * g + .0722 * bl + .05; });
    return Math.max(x, y) / Math.min(x, y);
};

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
