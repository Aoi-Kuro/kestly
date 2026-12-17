// Turns the chosen sections into a plain-text timetable or an iCalendar (.ics) file.
import type { Course, Section } from '../../supabase/functions/_shared/schedule.ts';

export interface Chosen { c: Course, s: Section }

const DAYS: [string, string, string][] = [
    ['M', 'Monday', 'MO'], ['T', 'Tuesday', 'TU'], ['W', 'Wednesday', 'WE'],
    ['R', 'Thursday', 'TH'], ['F', 'Friday', 'FR'], ['S', 'Saturday', 'SA'],
];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const room = (r: string) => r.replace(/\s*-\s*cap:\s*\d+\s*$/i, '').trim();
/** Keeps a UID to [A-Za-z0-9-], so nothing from the data can break the line or inject a property. */
const uidPart = (v: string) => v.replace(/[^A-Za-z0-9-]/g, '');
const dayNames = (days: string) => DAYS.filter(([d]) => days.includes(d)).map(([, n]) => n.slice(0, 3)).join(' ');

/** "11-JAN-27" or "2027-01-11" → Date (local midnight); undefined when unreadable. */
export function parseTermDate(s: string): Date | undefined {
    let m = /^(\d{1,2})-([A-Z]{3})-(\d{2,4})$/i.exec(s.trim());
    if (m) {
        const month = MONTHS.indexOf(m[2].toUpperCase());
        const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        return month < 0 ? undefined : new Date(year, month, Number(m[1]));
    }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim());
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

const fmtDay = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function toText(termName: string, start: string, end: string, chosen: Chosen[]): string {
    const out: string[] = [`${termName} timetable`];
    const a = parseTermDate(start), b = parseTermDate(end);
    if (a && b) out.push(`Classes ${fmtDay(a)} – ${fmtDay(b)}`);

    const courses = [...new Map(chosen.map((x) => [x.c.abbr, x.c])).values()];
    out.push('', 'COURSES');
    for (const c of courses) {
        out.push('', `${c.abbr} · ${c.title} · ${c.ects} ECTS`);
        for (const { s } of chosen.filter((x) => x.c.abbr === c.abbr)) {
            const when = s.meetings.length
                ? s.meetings.map((m) => `${dayNames(m.days)} ${hhmm(m.start)}–${hhmm(m.end)}`).join(', ')
                : s.online ? 'Online' : 'No time set';
            const extra = [s.faculty, room(s.room)].filter(Boolean).join(' · ');
            out.push(`  ${s.st.padEnd(6)} ${when}${extra ? `  (${extra})` : ''}`);
        }
    }

    out.push('', 'WEEK');
    for (const [d, name] of DAYS) {
        const slots = chosen.flatMap(({ c, s }) => s.meetings.filter((m) => m.days.includes(d)).map((m) => ({ c, s, m })))
            .sort((x, y) => x.m.start - y.m.start);
        if (!slots.length) continue;
        out.push('', name);
        for (const { c, s, m } of slots) {
            const r = room(s.room);
            out.push(`  ${hhmm(m.start)}–${hhmm(m.end)}  ${c.abbr} ${s.st}${r ? `  ${r}` : ''}`);
        }
    }
    return out.join('\n') + '\n';
}

// ---- iCalendar ----
const pad = (n: number) => String(n).padStart(2, '0');
const icsDate = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds lines longer than 75 octets, as RFC 5545 asks. */
function fold(line: string): string {
    const bytes = new TextEncoder().encode(line);
    if (bytes.length <= 75) return line;
    const parts: string[] = [];
    let cur = '', size = 0;
    for (const ch of line) {
        const n = new TextEncoder().encode(ch).length;
        if (size + n > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; size = 0; }
        cur += ch; size += n;
    }
    parts.push(cur);
    return parts.join('\r\n ');
}

/** Weekly repeating events from term start to term end, in Almaty time. */
export function toIcs(termId: string, termName: string, start: string, end: string, chosen: Chosen[], now = new Date()): string | undefined {
    const first = parseTermDate(start), last = parseTermDate(end);
    if (!first || !last) return undefined;
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kestly//Timetable//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        `X-WR-CALNAME:${icsText(`${termName} classes`)}`, 'X-WR-TIMEZONE:Asia/Almaty',
        'BEGIN:VTIMEZONE', 'TZID:Asia/Almaty', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
        'TZOFFSETFROM:+0500', 'TZOFFSETTO:+0500', 'TZNAME:+05', 'END:STANDARD', 'END:VTIMEZONE',
    ];
    for (const { c, s } of chosen) {
        s.meetings.forEach((m, i) => {
            const byDay = DAYS.filter(([d]) => m.days.includes(d));
            if (!byDay.length) return;
            // First class: the earliest meeting day on or after the term's first day.
            const day = new Date(first);
            while (!byDay.some(([d]) => DAYS[(day.getDay() + 6) % 7][0] === d)) day.setDate(day.getDate() + 1);
            const t = (min: number) => `${icsDate(day)}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
            const r = room(s.room);
            lines.push(
                'BEGIN:VEVENT',
                `UID:${uidPart(termId)}-${uidPart(c.abbr)}-${uidPart(s.st)}-${i}@kestly.pages.dev`,
                `DTSTAMP:${stamp}`,
                `DTSTART;TZID=Asia/Almaty:${t(m.start)}`,
                `DTEND;TZID=Asia/Almaty:${t(m.end)}`,
                `RRULE:FREQ=WEEKLY;BYDAY=${byDay.map(([, , code]) => code).join(',')};UNTIL=${icsDate(last)}T185959Z`,
                `SUMMARY:${icsText(`${c.abbr} ${s.st}`)}`,
                `DESCRIPTION:${icsText([c.title, s.faculty].filter(Boolean).join('\n'))}`,
                ...(r ? [`LOCATION:${icsText(r)}`] : []),
                'END:VEVENT',
            );
        });
    }
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
}

export function download(name: string, body: BlobPart, type: string) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
