// Backing off when the registrar says it is overloaded. Pure TypeScript with
// no imports: used by the sync function (Deno) and the tests.
//
// A 429 (Too Many Requests) or 503 (Service Unavailable) pauses every request
// to the registrar: for as long as its Retry-After header asks, or, without
// one, 1, 2, 4, 8 minutes, then 10 minutes for each further refusal in a row.

const MINUTE = 60_000;

/** Statuses that mean "the server is overloaded, come back later". */
export const THROTTLE_STATUSES: readonly number[] = [429, 503];

/** The longest pause taken: a wrong Retry-After must not freeze the data for days. */
export const MAX_WAIT = 60 * MINUTE;
const MAX_BACKOFF = 10 * MINUTE;

/**
 * Retry-After as milliseconds from now: either a number of seconds or an HTTP
 * date. null when missing or unreadable; never negative.
 */
export const retryAfterMs = (header: string | null, now: number): number | null => {
    const value = header?.trim();
    if (!value) return null;
    if (/^\d+$/.test(value)) return Number(value) * 1000;
    // An HTTP date names its month; Date.parse would also take "-5" as a year.
    if (!/[A-Za-z]{3}/.test(value)) return null;
    const at = Date.parse(value);
    return Number.isNaN(at) ? null : Math.max(0, at - now);
};

/**
 * How long to pause after a refusal. strikes counts this refusal too (the
 * first refusal is strike 1).
 */
export const throttleWaitMs = (retryAfter: number | null, strikes: number): number => {
    if (retryAfter !== null) return Math.min(retryAfter, MAX_WAIT);
    return Math.min(MINUTE * 2 ** Math.max(0, strikes - 1), MAX_BACKOFF);
};
