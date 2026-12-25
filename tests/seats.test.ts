import { describe, expect, it } from 'vitest';

import { isClosed, isFull } from '../src/lib/seats';

describe('a section now', () => {
    it.each([
        ['closed with students', 27, 0, true, true],
        ['capacity not published', 0, 0, false, false],
        ['no seat left', 65, 65, false, true],
        ['more students than seats', 55, 50, false, true],
        ['free seats', 42, 65, false, false],
    ])('%s', (_, enr, cap, closed, full) => {
        expect([isClosed({ enr, cap }), isFull({ enr, cap })]).toEqual([closed, full]);
    });
});
