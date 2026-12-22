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
 * How many downloads of the live term may run at once. A new one starts when
 * one is due (the cadence) even if earlier ones are still waiting on a slow
 * registrar, so the record has no gaps: right after an opening a file took up
 * to 117 s on 2026-12-22, while one was due every 15 s. When the registrar is
 * quick they never overlap.
 */
export const PILE_MAX = 7;
export const maxDownloads = (cadence: Cadence) => (cadence === 'burst' ? PILE_MAX : 3);

/**
 * Cron calls go round LANES copies of the sync function, one per 15-second
 * slot, so a lane is called every 3 minutes: longer than a worker lives (150 s
 * from its boot), so every call starts a fresh worker with its whole time for
 * a slow download. (A warm worker takes new calls late in its life: on
 * 2026-12-22 such calls were cut off with the registrar still answering.)
 */
export const LANES = 12;
export const laneAt = (now: number) => (Math.floor(now / (15 * SECOND)) % LANES) + 1;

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
