// @ts-expect-error The project has no Node types (Vitest gives ?raw CSS as empty).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { VISIONS } from '../src/lib/look';
import { closest, contrast } from './helpers/colour';

const sheet = (name: string) => (readFileSync(`src/${name}.css`, 'utf8') as string).replace(/\r/g, '');
const SHEETS = ['styles', 'tide/tide', 'vision', 'contrast'].map(sheet), MINE = sheet('stats/palette');

/** Every custom property of the rules for exactly these selectors, the later ones winning. */
const read = (css: string, selectors: string[], into: Map<string, string>) => {
    for (const s of selectors) for (const part of css.split(`\n${s} {`).slice(1)) {
        for (const [, k, v] of part.split('}')[0].matchAll(/--([\w-]+): ([^;]+);/g)) into.set(k, v);
    }
};

describe.each(['dark', 'light'] as const)('%s theme', (theme) => {
    const light = theme === 'light' ? '[data-theme="light"]' : '';
    it.each([false, true].flatMap((high) => (['normal', ...VISIONS] as const).map((v) => [high ? 'high contrast' : 'usual contrast', v, high] as const)))('%s, %s: every meaning has its own colour', (_, v, high) => {
        const vision = v === 'normal' ? '' : `[data-vision="${v}"]`, look = `${high ? '[data-contrast="high"]' : ''}${vision}${light}`;
        const vars = new Map<string, string>();
        for (const css of SHEETS) read(`\n${css}`, [':root', `:root${light}`, ...(high ? [`:root[data-contrast="high"]${light}`] : []), `:root${look}`], vars);
        read(`\n${MINE}`, ['.stats', ...(light ? [`:root${light} .stats`] : []), `:root${look} .stats`], vars);
        const hex = (k: string): string => { const x = vars.get(k)!; const m = /^var\(--([\w-]+)\)$/.exec(x); return m ? hex(m[1]) : x; };
        const all = ['taken', 'y4', 'y3', 'y2', 'gr', 'y1', 'full'].map(hex), on = hex('bg');
        const steps = ['low', 'mid', 'high', 'full'].map(hex);
        for (const c of [...all, ...steps]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
        // 8 is "clearly different"; both to that vision and to full colour vision.
        for (const as of [v, 'normal'] as const) {
            expect(closest(all, as)).toBeGreaterThan(10);
            expect(closest([hex('taken'), hex('full')], as)).toBeGreaterThan(20);
            // Neighbours in the squares, which are in order: a lower bar.
            expect(closest(steps, as)).toBeGreaterThan(8);
        }
        // In the light theme fuller is darker, step by step. The usual colours start
        // from green, told from amber by its hue: darker from amber on.
        const usual = v === 'normal' && !high;
        if (light) for (let i = usual ? 2 : 1; i < 4; i++) expect(contrast(steps[i], on)).toBeGreaterThan(contrast(steps[i - 1], on));
        // Large numbers in these: 3:1, and 4.5:1 in high contrast.
        for (const k of ['taken', 'full', 'given']) expect(contrast(hex(k), on)).toBeGreaterThanOrEqual(high ? 4.5 : 3);
        for (const c of all) expect(contrast(c, on)).toBeGreaterThanOrEqual(high ? 4.5 : 2.2);
    });
});
