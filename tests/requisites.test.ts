import { describe, expect, it } from 'vitest';

import { parseRequisitePages, requisitesOf } from '../supabase/functions/_shared/requisites';
import type { PdfBox, PdfPage, PdfText } from '../supabase/functions/_shared/requisites';
import { diffReq, reqStateOf } from '../src/lib/changes';

// A ruled table like the registrar's: 13 column borders, rows drawn cell by cell.
const EDGES = [42.8, 59.1, 91.3, 189.5, 216, 249.8, 381.3, 435, 490.2, 600.3, 690.5, 755.5, 799.1];
const line = (x0: number, y0: number, x1: number, y1: number): PdfBox => ({ x0, y0, x1, y1, filled: false });

/** A row from top to bottom (y grows upward); cells: column -> lines of text. */
const row = (top: number, bottom: number, cells: Record<number, string[]>) => {
    const boxes: PdfBox[] = [];
    for (let c = 0; c < 12; c++) {
        boxes.push(line(EDGES[c], bottom, EDGES[c], top), line(EDGES[c + 1], bottom, EDGES[c + 1], top));
        boxes.push(line(EDGES[c], top, EDGES[c + 1], top), line(EDGES[c], bottom, EDGES[c + 1], bottom));
    }
    const texts: PdfText[] = [];
    for (const [c, lines] of Object.entries(cells)) {
        lines.forEach((s, k) => texts.push({ x: EDGES[Number(c)] + 3, y: top - 7 - k * 7, w: s.length * 3, s }));
    }
    return { boxes, texts };
};

const page = (...parts: Array<{ boxes: PdfBox[], texts: PdfText[] }>): PdfPage => ({
    boxes: parts.flatMap((p) => p.boxes),
    texts: parts.flatMap((p) => p.texts),
});

describe('requirements PDF', () => {
    const band = { boxes: [{ x0: 42.8, y0: 470, x1: 799.1, y1: 480, filled: true }], texts: [{ x: 380, y: 473, w: 30, s: 'SSH' }] };
    const header = row(500, 480, { 0: ['#'], 1: ['Abbr'], 5: ['PreRequisite'] });
    const first = row(470, 440, {
        0: ['1'], 1: ['CHEM', '431'], 2: ['Computational', 'Chemistry'],
        5: ['CHEM 332 Physical Chemistry II', '(1056) (C and above)'],
        8: ['Chemistry'], 9: ['SSH, SoE'],
    });
    const second = row(440, 420, { 0: ['2'], 1: ['BIOL 341'], 7: ['BIOL 340'] });
    // Page 2 has no heading row; its first row continues BIOL 341.
    const cont = row(560, 545, { 9: ['Biology'] });
    const third = row(545, 530, { 0: ['3'], 1: ['WCS 150/ASC', '100'], 8: ['1 year UG'] });

    const map = parseRequisitePages([page(header, band, first, second), page(cont, third)]);

    it('reads cells by their borders, skipping headings and school bands', () => {
        expect(Object.keys(map).sort()).toEqual(['BIOL341', 'CHEM431', 'WCS150/ASC100']);
        expect(map.CHEM431[0]).toEqual({
            pre: 'CHEM 332 Physical Chemistry II (1056) (C and above)', co: '', anti: '',
            prio: ['Chemistry', 'SSH, SoE', '', ''],
        });
    });

    it('joins a row split over two pages', () => {
        expect(map.BIOL341[0].anti).toBe('BIOL 340');
        expect(map.BIOL341[0].prio[1]).toBe('Biology');
    });

    it('finds cross-listed courses by either code', () => {
        expect(requisitesOf(map, 'WCS 150/ASC 100')).toBe(map['WCS150/ASC100']);
        expect(requisitesOf(map, 'Chem 431')).toBe(map.CHEM431);
        expect(requisitesOf(map, 'NOPE 101')).toBeUndefined();
    });
});

describe('requirement change notices', () => {
    const base = { CHEM431: [{ pre: 'CHEM 332', co: '', anti: '', prio: ['Chemistry', '', '', ''] as [string, string, string, string] }] };

    it('reports a changed prerequisite or priority', () => {
        const next = { CHEM431: [{ ...base.CHEM431[0], pre: 'CHEM 332 OR CHEM 333', prio: ['Chemistry', 'SSH', '', ''] as [string, string, string, string] }] };
        expect(diffReq(reqStateOf(base, 'CHEM 431'), reqStateOf(next, 'CHEM 431'))).toEqual([
            { kind: 'req', field: 'pre', from: 'CHEM 332', to: 'CHEM 332 OR CHEM 333' },
            { kind: 'req', field: 'p2', from: '', to: 'SSH' },
        ]);
    });

    it('ignores spacing, and a course dropping out of the list', () => {
        const spaced = { CHEM431: [{ ...base.CHEM431[0], pre: ' CHEM  332 ' }] };
        expect(diffReq(reqStateOf(base, 'CHEM 431'), reqStateOf(spaced, 'CHEM 431'))).toEqual([]);
        expect(diffReq(reqStateOf(base, 'CHEM 431'), reqStateOf({}, 'CHEM 431'))).toEqual([]);
    });
});
