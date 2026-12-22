// Kestly's data model and the parser for the NU Registrar's
// "course schedule by term" spreadsheet (rows as arrays of cells).
// Pure TypeScript with no imports: used by the Supabase sync function (Deno),
// the local data script (Node) and the tests.

export interface Meeting {
    /** Day letters, Mon..Sat = M T W R F S, e.g. "MWF". */
    days: string;
    /** Minutes after midnight. */
    start: number;
    end: number;
}

export interface Section {
    /** Registrar section name, e.g. "1L", "2PLb". */
    st: string;
    /** Letters of the section name: "L", "R", "PLb", ... */
    type: string;
    faculty: string;
    room: string;
    cap: number;
    enr: number;
    meetings: Meeting[];
    /** Listed as "Online/Distant": no fixed time. */
    online: boolean;
}

export interface Course {
    abbr: string;
    title: string;
    school: string;
    level: string;
    ects: number;
    us: number;
    sections: Section[];
}

export interface Term {
    id: string;
    name: string;
    /** When the registrar generated the file (their clock, as printed). */
    generatedAt: string;
    start: string;
    end: string;
    courses: Course[];
}

/** Enrolled and capacity per section, keyed "ABBR|ST". */
export type Places = Record<string, [number, number]>;

export const DAY_LETTERS = 'MTWRFS';

export const sectionKey = (abbr: string, st: string) => `${abbr}|${st}`;

export const sectionType = (st: string) => st.replace(/^\d+/, '').trim();

/** "02:00 PM" -> 840. Returns NaN when it isn't a time. */
export const parseClock = (s: string) => {
    const m = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(s.trim());
    if (!m) return NaN;
    let h = Number(m[1]) % 12;
    if (m[3].toUpperCase() === 'PM') h += 12;
    return h * 60 + Number(m[2]);
};

/** "02:00 PM-03:15 PM" -> [840, 915], or null. */
export const parseRange = (s: string): [number, number] | null => {
    const [a, b] = s.split('-');
    if (!a || !b) return null;
    const start = parseClock(a);
    const end = parseClock(b);
    return Number.isNaN(start) || Number.isNaN(end) ? null : [start, end];
};

const sortDays = (days: string) =>
    [...new Set(days.split(''))].sort((a, b) => DAY_LETTERS.indexOf(a) - DAY_LETTERS.indexOf(b)).join('');

export const parseScheduleRows = (rows: unknown[][], termId: string): Term => {
    const cell = (r: unknown[] | undefined, i: number) => String(r?.[i] ?? '').trim();

    const header = rows.findIndex((r) => cell(r, 0) === 'School' && cell(r, 2) === 'Course Abbr');
    if (header === -1) throw new Error('Header row (School, Level, Course Abbr, ...) not found');

    const col: Record<string, number> = {};
    rows[header].forEach((name, i) => { col[String(name).trim()] = i; });
    for (const need of ['Course Abbr', 'S/T', 'Course Title', 'Days', 'Time', 'Enr', 'Cap']) {
        if (!(need in col)) throw new Error(`Column "${need}" missing`);
    }
    const get = (r: unknown[], name: string) => (name in col ? cell(r, col[name]) : '');

    const courses = new Map<string, Course>();
    const sections = new Map<string, Section & { rooms: string[] }>();
    let start = '';
    let end = '';

    for (const r of rows.slice(header + 1)) {
        const abbr = get(r, 'Course Abbr');
        const st = get(r, 'S/T');
        if (!abbr || !st) continue;

        let course = courses.get(abbr);
        if (!course) {
            course = {
                abbr,
                title: get(r, 'Course Title'),
                school: get(r, 'School'),
                level: get(r, 'Level'),
                ects: Number(get(r, 'Cr(ECTS)')) || 0,
                us: Number(get(r, 'Cr(US)')) || 0,
                sections: [],
            };
            courses.set(abbr, course);
        }
        start ||= get(r, 'Start date');
        end ||= get(r, 'End date');

        const key = sectionKey(abbr, st);
        let section = sections.get(key);
        if (!section) {
            section = {
                st,
                type: sectionType(st),
                faculty: get(r, 'Faculty'),
                room: '',
                rooms: [],
                cap: Number(get(r, 'Cap')) || 0,
                enr: Number(get(r, 'Enr')) || 0,
                meetings: [],
                online: false,
            };
            sections.set(key, section);
            course.sections.push(section);
        }

        const room = get(r, 'Room');
        if (room && !section.rooms.includes(room)) section.rooms.push(room);

        const time = get(r, 'Time');
        const day = get(r, 'Days');
        const range = parseRange(time);
        if (!range) {
            if (/online|distant/i.test(time)) section.online = true;
            continue;
        }
        if (!day || !DAY_LETTERS.includes(day)) continue;
        const same = section.meetings.find((m) => m.start === range[0] && m.end === range[1]);
        if (same) same.days = sortDays(same.days + day);
        else section.meetings.push({ days: day, start: range[0], end: range[1] });
    }

    for (const s of sections.values()) {
        s.room = s.rooms.join(' / ');
        s.meetings.sort((a, b) => DAY_LETTERS.indexOf(a.days[0]) - DAY_LETTERS.indexOf(b.days[0]) || a.start - b.start);
        delete (s as Partial<typeof s>).rooms;
    }

    const list = [...courses.values()].sort((a, b) => a.abbr.localeCompare(b.abbr, 'en', { numeric: true }));
    list.forEach((c) => c.sections.sort((a, b) => a.st.localeCompare(b.st, 'en', { numeric: true })));

    return {
        id: termId,
        name: cell(rows[0], 0),
        generatedAt: cell(rows[1], 0),
        start,
        end,
        courses: list,
    };
};

export const placesOf = (term: Term): Places => {
    const out: Places = {};
    for (const c of term.courses) for (const s of c.sections) out[sectionKey(c.abbr, s.st)] = [s.enr, s.cap];
    return out;
};

/** One section's new numbers; null, null: the section is no longer in the schedule. */
export type PlaceChange = [section: string, enr: number | null, cap: number | null];

/**
 * What changed between two downloads: enrolled or capacity (a capacity can be
 * raised or cut), sections that appeared (their first numbers) and sections
 * that disappeared (null numbers). A section that comes back appears again.
 */
export const placeChanges = (prev: Places, next: Places): PlaceChange[] => {
    const out: PlaceChange[] = [];
    for (const [k, [enr, cap]] of Object.entries(next)) {
        if (prev[k]?.[0] !== enr || prev[k]?.[1] !== cap) out.push([k, enr, cap]);
    }
    for (const k of Object.keys(prev)) if (!(k in next)) out.push([k, null, null]);
    return out;
};

const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];

/** "Fall 2026" -> sortable number. Term ids are not chronological (Summer 2023 = 743, Fall 2023 = 723). */
export const termOrder = (name: string) => {
    const m = /([A-Za-z]+)\s+(\d{4})/.exec(name);
    if (!m) return 0;
    const season = SEASONS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
    return Number(m[2]) * 10 + Math.max(season, 0);
};

/** Newest first, by season and year. */
export const byNewest = (a: { name: string }, b: { name: string }) => termOrder(b.name) - termOrder(a.name);

/** Terms listed on registrar.nu.edu.kz/course-schedules, newest first. */
export const discoverTerms = (html: string) => {
    // Headings are split by tags ("for</strong> <strong>Spring 2027"), so turn each
    // link into a [T<id>] marker, drop the other tags, then read the plain text.
    const text = html
        .replace(/<a\b[^>]*termid=(\d+)[^>]*>/gi, ' [T$1] ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ');
    // The link sits after the name ("Spring 2027 ([T826] pdf"), before it
    // ("for [T743] Summer 2023"), or right after it ("Spring 2016 [T141]").
    const out: { id: string, name: string }[] = [];
    const re = /Course\s+schedules?\s+for\s+(?:\[T(\d+)\]\s*)?((?:Fall|Spring|Summer|Winter)\s+\d{4})\s*\(?\s*(?:\[T(\d+)\])?/gi;
    for (const m of text.matchAll(re)) {
        const id = m[1] ?? m[3];
        if (id && !out.some((t) => t.id === id)) out.push({ name: m[2], id });
    }
    return out.sort(byNewest);
};

export const registrarXlsUrl = (termId: string) =>
    `https://registrar.nu.edu.kz/registrar_downloads/json?method=printDocument&name=xls_school_schedule_by_term&termid=${encodeURIComponent(termId)}`;

export const REGISTRAR_SCHEDULES_PAGE = 'https://registrar.nu.edu.kz/course-schedules';
