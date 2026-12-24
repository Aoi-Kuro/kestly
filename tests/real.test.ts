import { describe, expect, it } from 'vitest';

import { changesOf } from '../src/tide/real';

const row = (id: number, t: number, enr: number) => ({ id, section: 'MATH 350|1L', enr, cap: 180, t });

describe('changesOf', () => {
    it('follows the registrar\'s time when downloads were stored the other way round', () => {
        // Read at 26, 41 and 57 s; the second was stored first, and the third equals the first.
        const got = changesOf({ t: 0, enr: 130, cap: 180 }, [row(1, 41, 142), row(2, 26, 143), row(3, 57, 143)]);
        expect(got.map((x) => [x.t, x.enr])).toEqual([[0, 130], [26, 143], [41, 142], [57, 143]]);
    });
    it('leaves out readings that changed nothing', () => {
        expect(changesOf(undefined, [row(1, 10, 5), row(2, 20, 5), row(3, 30, 6)]).map((x) => x.t)).toEqual([10, 30]);
    });
});
