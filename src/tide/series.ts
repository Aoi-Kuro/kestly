// Tide's data model: for each section, its seat numbers as a list of changes,
// exactly as the recorder stores them (place_changes). A change with no
// numbers means the section left the schedule.

export interface Change { t: number, enr: number | null, cap: number | null }

export interface SectionSeries {
    key: string;
    /** "2L" */
    st: string;
    /** "L", "R", "Lb"... */
    type: string;
    /** Capacity at its first record: the 100% line. */
    cap0: number;
    changes: Change[];
    /** When it first appeared, if after the first check. */
    addedAt?: number;
    /** When it left the schedule. */
    removedAt?: number;
}

export interface CourseSeries {
    abbr: string;
    title: string;
    sections: SectionSeries[];
    /** Sum of the first capacities of the sections present at the first check. */
    cap0: number;
}

/** The state at time t: the last change at or before it; null before it existed or after removal. */
export const stateAt = (s: SectionSeries, t: number): { enr: number, cap: number } | null => {
    const c = s.changes;
    if (!c.length || t < c[0].t) return null;
    let lo = 0, hi = c.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (c[mid].t <= t) lo = mid; else hi = mid - 1;
    }
    const x = c[lo];
    return x.enr === null || x.cap === null ? null : { enr: x.enr, cap: x.cap };
};

/** A course's enrolled and capacity at t, both as shares of its first total capacity. */
export const courseAt = (c: CourseSeries, t: number) => {
    let enr = 0, cap = 0;
    for (const s of c.sections) {
        const v = stateAt(s, t);
        if (v) { enr += v.enr; cap += v.cap; }
    }
    return { enr, cap, load: c.cap0 ? enr / c.cap0 : 0, capRatio: c.cap0 ? cap / c.cap0 : 0 };
};

/** Capacity changes of a section (not counting its appearance or removal). */
export const capChanges = (s: SectionSeries) => {
    const out: { t: number, from: number, to: number }[] = [];
    let prev: number | null = null;
    for (const c of s.changes) {
        if (c.cap !== null && prev !== null && c.cap !== prev) out.push({ t: c.t, from: prev, to: c.cap });
        if (c.cap !== null) prev = c.cap;
    }
    return out;
};

export const TYPE_NAMES: Record<string, string> = {
    L: 'Lecture', S: 'Seminar', R: 'Recitation', Lb: 'Lab', PLb: 'Lab', CLb: 'Lab', Int: 'Internship',
    T: 'Tutorial', St: 'Studio', P: 'Practice', W: 'Workshop', D: 'Discussion',
};
export const typeName = (type: string) => TYPE_NAMES[type] ?? type;

/**
 * "All" of a type: its sections as one, enrolled and capacity summed at every
 * change of any of them; 100% is the sum of their first capacities.
 */
export const totalOf = (key: string, type: string, sections: SectionSeries[]): SectionSeries => {
    const times = [...new Set(sections.flatMap((x) => x.changes.map((c) => c.t)))].sort((a, b) => a - b);
    const changes: Change[] = [];
    for (const t of times) {
        let enr = 0, cap = 0, any = false;
        for (const x of sections) {
            const v = stateAt(x, t);
            if (v) { enr += v.enr; cap += v.cap; any = true; }
        }
        const c: Change = any ? { t, enr, cap } : { t, enr: null, cap: null };
        const last = changes[changes.length - 1];
        if (!last || last.enr !== c.enr || last.cap !== c.cap) changes.push(c);
    }
    const first = sections.filter((x) => !x.addedAt).reduce((n, x) => n + x.cap0, 0);
    return { key, st: 'All', type, cap0: first || changes.find((c) => c.cap)?.cap || 1, changes };
};
