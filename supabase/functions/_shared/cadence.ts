// How often the live term's schedule file is downloaded. Pure TypeScript with
// no imports: used by the sync function (Deno) and the tests.
//
// Times are counted from each registration opening (registration_windows):
//   first 5 minutes after an opening    every 15 seconds (the registrar's
//                                        robots.txt asks for at least 10)
//   until an hour after it              every minute
//   other daytime, 08:00-22:00 Almaty   every 5 minutes
//   night, 22:00-08:00 Almaty           every 10 minutes

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const BURST_FOR = 5 * MINUTE;
export const ACTIVE_FOR = 60 * MINUTE;
/** Almaty time is UTC+5 all year. */
const ALMATY = 5 * 60 * MINUTE;

export type Cadence = 'burst' | 'active' | 'day' | 'night';

export const GAPS: Record<Cadence, number> = {
    burst: 15 * SECOND,
    active: MINUTE,
    day: 5 * MINUTE,
    night: 10 * MINUTE,
};

/** Almaty hour (0-23) of a moment. */
const almatyHour = (ms: number) => new Date(ms + ALMATY).getUTCHours();

/** The cadence at `now`, given when registration windows open (epoch ms). */
export const cadenceAt = (now: number, opens: readonly number[]): Cadence => {
    if (opens.some((t) => now >= t && now < t + BURST_FOR)) return 'burst';
    if (opens.some((t) => now >= t && now < t + ACTIVE_FOR)) return 'active';
    const h = almatyHour(now);
    return h >= 22 || h < 8 ? 'night' : 'day';
};

/**
 * The first 2 minutes after an opening, when the registrar is slowest. Starts
 * stay at least 10 s apart (15 s burst calls), so 8 can start in them and up
 * to PILE_MAX run at once.
 */
export const PILE_FOR = 2 * MINUTE;
export const PILE_MAX = 7;

/**
 * How many downloads may run at once at `now`: PILE_MAX in the first 2 minutes
 * after an opening (one slow file must not hold the term for all of it; the
 * 09:00 file of 2026-12-22 took 73 s), otherwise 1.
 */
export const pileAt = (now: number, opens: readonly number[]) => (opens.some((t) => now >= t && now < t + PILE_FOR) ? PILE_MAX : 1);

/**
 * The gap a new download needs since the last one started. A little shorter
 * than the cadence, because cron calls arrive a few seconds early or late:
 * 15 s -> 10 s, 1 min -> 50 s, 5 min -> 4 min 50 s.
 */
export const claimGapMs = (gap: number) => gap - Math.min(10 * SECOND, gap / 3);

/**
 * The registrar's "generated at" cell ("2026-12-21 21:43:05", Almaty time) as
 * an ISO time: the moment the numbers in the file were read. null when it does
 * not look like such a time, or is not within the last day.
 */
export const registrarTime = (generatedAt: string, now: number): string | null => {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(generatedAt.trim());
    if (!m) return null;
    const at = Date.parse(`${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}+05:00`);
    if (Number.isNaN(at) || at > now + 5 * MINUTE || at < now - 24 * 60 * MINUTE) return null;
    return new Date(at).toISOString();
};
