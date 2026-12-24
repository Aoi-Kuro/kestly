// Registration key dates, typed in from the registrar's "Registration Key Dates"
// tables (one for undergraduates, one for Master's + PhD, sometimes one for a
// single school). Times are Almaty time, UTC+5 all year. Classes start/end are
// the first and last day in the term's schedule file.

export type Group = 'y4' | 'y3' | 'y2' | 'y1' | 'gr' | 'gse';

export const GROUPS: { id: Group, label: string, title?: string }[] = [
    { id: 'y4', label: 'Year 4+' },
    { id: 'y3', label: 'Year 3' },
    { id: 'y2', label: 'Year 2' },
    { id: 'y1', label: 'Year 1' },
    { id: 'gr', label: "Master's & PhD" },
    { id: 'gse', label: 'GSE Year 1', title: "GSE Master's, first year: Educational Leadership and Multilingual Education" },
];
const MAIN: Group[] = ['y4', 'y3', 'y2', 'y1', 'gr'];

/** When each group's priority round opens; a group missing from a round has no slot in it. */
export interface Round { n: number, opens: Partial<Record<Group, number>> }

interface Deadlines {
    dropDeadline: number,
    waitlistDrop: number,
    addDeadline: number,
    withdrawEnd: number,
}

export interface KeyDates extends Deadlines {
    posted: number,
    rounds: Round[],
    classesStart: number,
    classesEnd: number,
    /** Groups with their own table this term (their own deadlines). */
    own?: Partial<Record<Group, Deadlines>>,
}

/** The groups a term's tables cover. */
export const groupsOf = (k: KeyDates) => GROUPS.filter((g) => MAIN.includes(g.id) || k.own?.[g.id]);

/** The dates as one group sees them: its own deadlines, only the rounds it is in. */
const view = (k: KeyDates, g: Group | null): KeyDates => {
    const own = g ? k.own?.[g] : undefined;
    const mine = (r: Round) => (g ? r.opens[g] !== undefined : MAIN.some((x) => r.opens[x] !== undefined));
    return { ...k, ...own, rounds: k.rounds.filter(mine) };
};

/** "2026-12-22 09:00" (or a bare date) in Almaty time → ms. */
const at = (s: string) => Date.parse(`${s.length === 10 ? `${s}T00:00` : s.replace(' ', 'T')}:00+05:00`);

const round = (n: number, y4: string, y3: string, y2: string, y1: string, gr: string, extra: Partial<Record<Group, string>> = {}): Round => ({
    n,
    opens: { y4: at(y4), y3: at(y3), y2: at(y2), y1: at(y1), gr: at(gr), ...Object.fromEntries(Object.entries(extra).map(([g, t]) => [g, at(t)])) },
});

const DATES: Record<string, KeyDates> = {
    // Spring 2027
    826: {
        posted: at('2026-11-30'),
        rounds: [
            round(1, '2026-12-22 09:00', '2026-12-22 11:00', '2026-12-22 13:00', '2026-12-22 15:00', '2026-12-22 14:00'),
            round(2, '2026-12-23 09:00', '2026-12-23 11:00', '2026-12-23 13:00', '2026-12-23 15:00', '2026-12-23 14:00'),
            round(3, '2026-12-24 09:00', '2026-12-24 09:00', '2026-12-24 09:00', '2026-12-24 09:00', '2026-12-24 14:00'),
        ],
        classesStart: at('2027-01-11'),
        dropDeadline: at('2027-01-20 12:00'),
        waitlistDrop: at('2027-01-20 13:00'),
        addDeadline: at('2027-01-22 17:30'),
        withdrawEnd: at('2027-03-10 17:30'),
        classesEnd: at('2027-04-23'),
    },
    // Fall 2026: first-years had their first round a week after everyone else.
    825: {
        posted: at('2026-07-14'),
        rounds: [
            round(1, '2026-08-05 09:00', '2026-08-05 11:00', '2026-08-05 13:00', '2026-08-12 09:00', '2026-08-12 14:00'),
            round(2, '2026-08-13 09:00', '2026-08-13 11:00', '2026-08-13 13:00', '2026-08-13 15:00', '2026-08-13 14:00'),
            round(3, '2026-08-14 09:00', '2026-08-14 09:00', '2026-08-14 09:00', '2026-08-14 09:00', '2026-08-14 14:00'),
        ],
        classesStart: at('2026-08-17'),
        dropDeadline: at('2026-08-26 12:00'),
        waitlistDrop: at('2026-08-26 13:00'),
        addDeadline: at('2026-08-28 17:30'),
        withdrawEnd: at('2026-10-14 17:30'),
        classesEnd: at('2026-11-27'),
    },
    // Summer 2026. First-year GSE Master's students (Educational Leadership,
    // Multilingual Education) had their own table: one opening on May 4 and
    // earlier deadlines.
    824: {
        posted: at('2026-04-06'),
        rounds: [
            round(1, '2026-05-12 10:00', '2026-05-12 11:00', '2026-05-12 12:00', '2026-05-12 13:00', '2026-05-12 15:00', { gse: '2026-05-04 10:00' }),
            round(2, '2026-05-13 10:00', '2026-05-13 10:00', '2026-05-13 11:00', '2026-05-13 11:00', '2026-05-13 15:00'),
            round(3, '2026-05-14 10:00', '2026-05-14 10:00', '2026-05-14 10:00', '2026-05-14 10:00', '2026-05-14 15:00'),
        ],
        classesStart: at('2026-06-01'),
        dropDeadline: at('2026-06-03 12:00'),
        waitlistDrop: at('2026-06-03 13:00'),
        addDeadline: at('2026-06-05 17:30'),
        withdrawEnd: at('2026-07-03 17:30'),
        classesEnd: at('2026-07-22'),
        own: {
            gse: {
                dropDeadline: at('2026-05-20 12:00'),
                waitlistDrop: at('2026-05-20 13:00'),
                addDeadline: at('2026-05-22 17:30'),
                withdrawEnd: at('2026-07-08 17:30'),
            },
        },
    },
};

export const keyDatesFor = (termId: string | undefined) => (termId ? DATES[termId] : undefined);

/** Courses can still be added (undefined: no dates for this term). */
export const addingOpen = (termId: string, t: number) => {
    const k = keyDatesFor(termId);
    return k && t < k.addDeadline;
};

/** The server's last download right after a deadline has this long to arrive. */
export const LAST_READ_MS = 10 * 60_000;

/**
 * Whether new seat numbers can still come: until registration closes (the add
 * deadline), then once more right after withdrawal ends. The server downloads
 * by the same dates (terms.registration_closes, withdrawal_ends).
 */
export const placesMoving = (termId: string | undefined, t: number) => {
    const k = keyDatesFor(termId);
    return !k || t < k.addDeadline + LAST_READ_MS || (t >= k.withdrawEnd && t < k.withdrawEnd + LAST_READ_MS);
};

export type Phase = 'before' | 'plan' | 'priority' | 'open' | 'extra' | 'withdraw' | 'term' | 'done';

export const PHASE_NAME: Record<Phase, string> = {
    before: 'Before', plan: 'Planning', priority: 'Priority rounds', open: 'Add & drop',
    extra: 'Extra places', withdraw: 'Withdraw only', term: 'Classes', done: 'Over',
};

/** When a group (or, with none chosen, the first of the main groups) gets in. */
const slot = (r: Round, g: Group | null) =>
    (g ? r.opens[g]! : Math.min(...MAIN.map((x) => r.opens[x] ?? Infinity)));

export const phaseAt = (all: KeyDates, g: Group | null, t: number): Phase => {
    const k = view(all, g);
    if (t < k.posted) return 'before';
    if (t < slot(k.rounds[0], g)) return 'plan';
    if (t < slot(k.rounds[k.rounds.length - 1], g)) return 'priority';
    if (t < k.dropDeadline) return 'open';
    if (t < k.addDeadline) return 'extra';
    if (t < k.withdrawEnd) return 'withdraw';
    if (t < k.classesEnd) return 'term';
    return 'done';
};

export interface Station { at: number, name: string, dateOnly?: boolean, round?: number }

export const stations = (all: KeyDates, g: Group | null): Station[] => {
    const k = view(all, g);
    const last = k.rounds.length;
    const list: Station[] = [
        { at: k.posted, name: 'Schedules posted', dateOnly: true },
        ...k.rounds.map((r) => ({
            at: slot(r, g),
            round: r.n,
            name: last === 1 ? 'Registration opens' : `Round ${r.n}${r.n === last && g !== 'gr' ? ' (all)' : ''}`,
        })),
        { at: k.classesStart, name: 'Classes start', dateOnly: true },
        { at: k.dropDeadline, name: 'Drop deadline' },
        { at: k.addDeadline, name: 'Registration closes' },
        { at: k.withdrawEnd, name: 'Withdrawal ends' },
        { at: k.classesEnd, name: 'Classes end', dateOnly: true },
    ];
    return list.sort((a, b) => a.at - b.at);
};

// ── Almaty clock ────────────────────────────────────────
const local = (ms: number) => new Date(ms + 5 * 3600_000);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "9:00" */
export const clock = (ms: number) => { const d = local(ms); return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
/** "Dec 22" */
export const day = (ms: number) => { const d = local(ms); return `${MO[d.getUTCMonth()]} ${d.getUTCDate()}`; };
/** "Tue" */
export const weekday = (ms: number) => WD[local(ms).getUTCDay()];
/** Hours since local midnight, e.g. 13.5 */
export const hourOf = (ms: number) => { const d = local(ms); return d.getUTCHours() + d.getUTCMinutes() / 60; };
/** Local day key "2026-12-22" */
export const dayKey = (ms: number) => local(ms).toISOString().slice(0, 10);
