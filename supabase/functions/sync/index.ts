// Kestly sync: called every minute by pg_cron, and every 15 seconds in the
// first minutes after a registration opening. Keeps the newest term live, and
// downloads each older term once (then it stays frozen). Publishes to Storage:
//   terms.json          list of terms with data
//   term-<id>.json      courses and sections (re-uploaded only when they change)
//   places-<id>.json    enrolled/capacity per section, plus when they were checked
//   reqs-<id>.json      prerequisites, corequisites, antirequisites and
//                       registration priorities of the live term (from PDFs)
// Only callers that send the shared secret (header x-kestly-sync-secret, the
// value of SYNC_SECRET) get in: the cron job reads it from Supabase Vault.
// Runs are also throttled in the database. How often the live term is
// downloaded depends on the time of day and on registration_windows (see
// _shared/cadence.ts); every download is logged in place_checks, and every
// change in place_changes, with the time the registrar generated the file.
//
// When a term's registration closes (terms.registration_closes) its downloads
// stop, except one last right then and one right after withdrawal ends.
//
// Cron calls get an answer at once; the run itself goes on in the background.
//
// Registration opens at XX:00:00, so the run that starts on the hour waits
// until XX:00:10 and always checks. In the day there are also checks at
// XX:59:00 and XX:59:30: people drop courses right before an opening. The registrar may be slow or failing then:
// a download may take up to 2 minutes, only one runs at a time (a lease in the
// database; in the first 2 minutes after an opening up to 7, started at least
// 10 s apart, and a download is saved only if its file is newer than the saved
// one), and on failure the last good numbers stay published and the next
// minute tries again. A 429 or 503 pauses every request to the registrar, for
// as long as its Retry-After asks (see _shared/backoff.ts).

// SheetJS 0.20.3 (the npm registry copy, 0.18.5, is unmaintained and vulnerable).
// The deploy bundler can't fetch from cdn.sheetjs.com, so this is the file from
// https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs, unchanged
// (sha256 1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db).
// @deno-types="../_shared/vendor/xlsx-0.20.3.d.ts"
import * as XLSX from '../_shared/vendor/xlsx-0.20.3.mjs';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { getDocumentProxy, getResolvedPDFJS } from 'npm:unpdf@3.1.0';

import {
    byNewest, discoverTerms, parseScheduleRows, placeChanges, placesOf, registrarXlsUrl, REGISTRAR_SCHEDULES_PAGE,
} from '../_shared/schedule.ts';
import type { Places, Term } from '../_shared/schedule.ts';
import { retryAfterMs, THROTTLE_STATUSES, throttleWaitMs } from '../_shared/backoff.ts';
import { cadenceAt, claimGapMs, closedCheck, fixedCheckAt, GAPS, LAST_FOR, maxDownloads, registrarTime } from '../_shared/cadence.ts';
import { parseRequisitePages, readPdfPages, registrarReqUrl, REQ_LEVELS } from '../_shared/requisites.ts';
import type { ReqMap } from '../_shared/requisites.ts';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY, { auth: { persistSession: false } });
const SYNC_SECRET = Deno.env.get('SYNC_SECRET') ?? '';
const SECRET_HEADER = 'x-kestly-sync-secret';

/** Compares in time that doesn't depend on where the strings differ. */
const sameSecret = (given: string | null) => {
    if (!SYNC_SECRET || given === null) return false;
    const a = new TextEncoder().encode(given), b = new TextEncoder().encode(SYNC_SECRET);
    let diff = a.length ^ b.length;
    for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
    return diff === 0;
};

const BUCKET = 'kestly';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DISCOVER_GAP = 60 * MINUTE;
const BACKFILL_RETRY = 24 * 60 * MINUTE; // a past term that failed is retried daily
const FETCH_TIMEOUT = 135_000;  // the registrar may take minutes; a run can't wait longer
const LEASE = '150 seconds';    // covers a whole run (the platform stops runs at 150 s)
const PAGE_TIMEOUT = 20_000;    // the term list is not urgent
const REQ_GAP = '2 hours';      // each requirements PDF is read at most this often
const REQ_TIMEOUT = 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The platform stops a worker 150 s after it boots, whatever request it is on:
// a warm worker also takes new requests, late in its life. At 13:00 on
// 2026-12-22 the opening's call came to a worker booted at 12:59:01; its
// download (the registrar took ~100 s then) was stopped at 13:01:31 unsaved.
// Cron calls therefore go round the sync-lane-NN copies of this function (see
// laneAt): each call gets a fresh worker. A download starts only with at least
// MIN_LEFT of the worker's life ahead (always so on a fresh one).
const BOOTED = Date.now();
const WORKER_LIFE = 150_000;
const MIN_LEFT = 100_000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface TermRow {
    id: string;
    name: string;
    active: boolean;
    data_hash: string | null;
    places: Places | null;
    last_fetched: string | null;
    last_changed: string | null;
    sections: number | null;
    error_since: string | null;
    /** When the registrar made the saved numbers. */
    places_generated_at: string | null;
    registration_closes: string | null;
    withdrawal_ends: string | null;
}

const sha256 = async (s: string) => Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
    (b) => b.toString(16).padStart(2, '0'),
).join('');

const upload = async (path: string, body: unknown, maxAge: number) => {
    const { error } = await sb.storage.from(BUCKET).upload(
        path,
        new Blob([JSON.stringify(body)], { type: 'application/json' }),
        { upsert: true, contentType: 'application/json', cacheControl: String(maxAge) },
    );
    if (error) throw new Error(`upload ${path}: ${error.message}`);
};

// The registrar's last 429/503: no request goes out before `until` (epoch ms).
// Loaded from sync_state at the start of every run, saved there on a refusal,
// so overlapping runs and later runs all keep to it.
const pause = { until: 0, strikes: 0, ignore: false };

/** The registrar refused (429/503): a request was sent. */
class Throttled extends Error {}
/** A pause is running: no request was sent. */
class Paused extends Error {}

const loadPause = async (force: boolean) => {
    const { data, error } = await sb.from('sync_state')
        .select('registrar_wait_until, registrar_strikes').eq('id', 1).maybeSingle();
    if (error) throw error;
    const until = data?.registrar_wait_until ? Date.parse(data.registrar_wait_until) : 0;
    pause.until = Math.max(pause.until, until);
    pause.strikes = data?.registrar_strikes ?? 0;
    pause.ignore = force; // a manual run may check whether the registrar is back
};

const savePause = async () => {
    const { error } = await sb.from('sync_state').upsert({
        id: 1,
        registrar_wait_until: pause.until ? new Date(pause.until).toISOString() : null,
        registrar_strikes: pause.strikes,
    });
    if (error) console.error('saving the registrar pause failed', error);
};

const fetchOk = async (url: string, timeout = FETCH_TIMEOUT) => {
    if (!pause.ignore && Date.now() < pause.until) {
        throw new Paused(`The registrar asked to wait until ${new Date(pause.until).toISOString()}`);
    }
    const res = await fetch(url, {
        headers: { 'User-Agent': 'Kestly schedule sync (student project)' },
        signal: AbortSignal.timeout(timeout),
    });
    if (THROTTLE_STATUSES.includes(res.status)) {
        await res.body?.cancel();
        pause.strikes += 1;
        const wait = throttleWaitMs(retryAfterMs(res.headers.get('Retry-After'), Date.now()), pause.strikes);
        pause.until = Math.max(pause.until, Date.now() + wait);
        pause.ignore = false; // even a manual run stops after a refusal
        await savePause();
        throw new Throttled(`${url} -> HTTP ${res.status}, pausing ${Math.round(wait / 1000)} s`);
    }
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    if (pause.strikes) {
        pause.strikes = 0;
        pause.until = 0;
        await savePause();
    }
    return res;
};

const publishIndex = async () => {
    const { data, error } = await sb.from('terms').select('id, name, active').not('data_hash', 'is', null).order('id', { ascending: false });
    if (error) throw error;
    await upload('terms.json', { updatedAt: new Date().toISOString(), terms: [...(data ?? [])].sort(byNewest) }, 300);
};

/** Reads the registrar page for new terms, at most hourly. The newest one is synced. */
const discover = async (force: boolean) => {
    const { data: state } = await sb.from('sync_state').select('discovered_at').eq('id', 1).maybeSingle();
    if (!force && state?.discovered_at && Date.now() - Date.parse(state.discovered_at) < DISCOVER_GAP) return null;

    const listed = discoverTerms(await (await fetchOk(REGISTRAR_SCHEDULES_PAGE, PAGE_TIMEOUT)).text());
    if (!listed.length) throw new Error('No terms found on the registrar page');

    const newest = listed[0].id;
    const { error } = await sb.from('terms').upsert(
        listed.map((t) => ({ id: t.id, name: t.name, active: t.id === newest })),
        { onConflict: 'id' },
    );
    if (error) throw error;
    await sb.from('sync_state').upsert({ id: 1, discovered_at: new Date().toISOString() });
    return listed;
};

// deadline: when this run must be done (the platform stops it at 150 s).
// opens: when registration windows open (epoch ms), for the live term's cadence.
const syncTerm = async (row: TermRow, force: boolean, deadline: number, backfill = false, fixed = false, opens: number[] = []) => {
    const now = Date.now();
    const lastFetched = row.last_fetched ? Date.parse(row.last_fetched) : 0;

    // Registration over: only the last downloads (a term no longer live gets just those too).
    const time = (s: string | null) => (s ? Date.parse(s) : null);
    const state = force || backfill ? 'open' : closedCheck(now, time(row.registration_closes), time(row.withdrawal_ends), time(row.places_generated_at));
    if (state === 'closed' || (state === 'open' && !row.active && !force && !backfill)) return { term: row.id, skipped: 'registration closed' };

    const cadence = cadenceAt(now, opens);
    // While the registrar is failing, retry at least every minute.
    const wantGap = claimGapMs(row.error_since || state === 'last' ? Math.min(GAPS[cadence], MINUTE) : GAPS[cadence]);
    if (!force && !backfill && !fixed && now - lastFetched < wantGap) {
        return { term: row.id, skipped: `${cadence}: fetched ${Math.round((now - lastFetched) / 1000)} s ago` };
    }

    // Not enough of this worker's life left for a slow download: leave it to
    // the next call (claiming nothing) rather than be stopped halfway.
    if (!force && deadline - Date.now() < (backfill ? 30_000 : MIN_LEFT)) {
        return { term: row.id, skipped: `worker has ${Math.round((deadline - Date.now()) / 1000)} s left` };
    }

    // The live term: one of several download slots, so a download still waiting
    // on a slow registrar never holds back the next one that is due.
    const live = !force && !backfill;
    let slot: number | null = null;
    if (live) {
        const max = maxDownloads(cadence);
        const { data, error } = await sb.rpc('claim_term_slot', {
            p_id: row.id, p_gap: fixed ? '5 seconds' : `${wantGap / 1000} seconds`, p_lease: LEASE, p_max: max,
        });
        if (error) throw error;
        if (data === null || data === undefined) return { term: row.id, skipped: `${max} downloads running, or one started under ${Math.round(wantGap / 1000)} s ago` };
        slot = Number(data);
    }

    // Take the term for this download: skips if another download is still running.
    const gap = force ? '0 seconds' : backfill ? '24 hours' : fixed ? '5 seconds' : `${wantGap / 1000} seconds`;
    const claim = async () => {
        const { data, error } = await sb.rpc('claim_term', { p_id: row.id, p_gap: gap, p_lease: LEASE });
        if (error) throw error;
        return data === true;
    };
    // Force and past terms: the single-download lease.
    const claimed = slot !== null || await claim();
    if (!claimed) return { term: row.id, skipped: 'another run has it' };

    const startedAt = new Date().toISOString();
    try {
        const result = await download(row, Math.min(FETCH_TIMEOUT, deadline - Date.now() - 8_000), startedAt, !backfill);
        // A slot leaves the single-download lease alone: another run may hold it.
        await sb.from('terms').update(slot !== null ? { last_error: null, error_since: null } : { busy_until: null, last_error: null, error_since: null }).eq('id', row.id);
        return result;
    } catch (e) {
        // Keep the last good numbers; the next minute tries again.
        await sb.from('terms').update({
            ...(slot !== null ? {} : { busy_until: null }),
            last_error: message(e).slice(0, 500),
            error_since: row.error_since ?? new Date().toISOString(),
        }).eq('id', row.id);
        // A failed request is part of the record (a gap in the numbers); a pause sent nothing.
        if (!backfill && !(e instanceof Paused)) {
            await logCheck({ term_id: row.id, started_at: startedAt, finished_at: new Date().toISOString(), ok: false, error: message(e).slice(0, 500) });
        }
        throw e;
    } finally {
        if (slot !== null) await sb.from('term_downloads').delete().eq('id', slot);
    }
};

interface Check {
    term_id: string;
    started_at: string;
    finished_at: string;
    ok: boolean;
    generated_at?: string | null;
    changed?: number;
    error?: string;
}

/** One row per download of the live term; a failed log never fails the sync. */
const logCheck = async (check: Check) => {
    const { error } = await sb.from('place_checks').insert(check);
    if (error) console.error('logging the check failed', error);
};

// Reading one registrar file takes about 55 MB at its peak and the platform
// stops a worker at 256 MB (546 WORKER_RESOURCE_LIMIT). Downloads piled up at
// an opening can share a worker, so parses wait their turn here: downloads still
// run side by side, and each parse takes about 0.2 s.
let parseQueue: Promise<unknown> = Promise.resolve();
// Only what parseScheduleRows reads: raw values of the first sheet (checked to
// give the same term as the default options).
const XLS_OPTIONS = {
    dense: true, sheets: 0, cellStyles: false, cellNF: false, cellHTML: false, cellText: false, cellDates: false, cellFormula: false,
} as const;
const parseXls = (buffer: ArrayBuffer, termId: string): Promise<Term> => {
    const turn = parseQueue.then(() => {
        // The file and the workbook are only reachable inside this function, so
        // they can be freed as soon as the rows are made.
        const wb = XLSX.read(new Uint8Array(buffer), XLS_OPTIONS);
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        return parseScheduleRows(rows, termId);
    });
    parseQueue = turn.catch(() => undefined);
    return turn;
};

// log: record this download in place_checks (the live term, not a backfill).
const download = async (row: TermRow, timeout: number, startedAt: string, log: boolean) => {
    if (timeout < 15_000) throw new Error('Not enough time left in this run');
    const term: Term = await parseXls(await (await fetchOk(registrarXlsUrl(row.id), timeout)).arrayBuffer(), row.id);
    if (!term.courses.length) throw new Error('The registrar file has no courses');
    // A busy server can send an error page or a cut-off file: don't publish a
    // schedule that suddenly lost half its sections.
    const sectionCount = term.courses.reduce((n, c) => n + c.sections.length, 0);
    if (row.sections && sectionCount < row.sections / 2) {
        throw new Error(`Suspicious file: ${sectionCount} sections, had ${row.sections}`);
    }

    const checkedAt = new Date().toISOString();
    // When the registrar read these numbers: the download itself may take minutes.
    const generatedAt = registrarTime(term.generatedAt, Date.now());
    const places = placesOf(term);

    // Courses without enrolment numbers: only re-upload when the schedule itself changed.
    const stable = term.courses.map((c) => ({ ...c, sections: c.sections.map(({ enr: _enr, ...s }) => s) }));
    const dataHash = await sha256(JSON.stringify(stable));
    const dataChanged = dataHash !== row.data_hash;

    // Saved only if the registrar made this file after the saved one (downloads
    // running at once can finish out of order); what changed is counted against
    // the numbers it replaces.
    const { data: prevSaved, error: acceptError } = await sb.rpc('accept_places', { p_id: row.id, p_generated: generatedAt, p_places: places });
    if (acceptError) throw acceptError;
    if (prevSaved === null || prevSaved === undefined) {
        if (log) {
            await logCheck({
                term_id: row.id, started_at: startedAt, finished_at: checkedAt, ok: true,
                generated_at: generatedAt, changed: 0, error: 'older than the saved numbers: not saved',
            });
        }
        return { term: row.id, courses: term.courses.length, dataChanged: false, placesChanged: 0, stale: true };
    }
    const prev = prevSaved as Places;
    if (dataChanged) await upload(`term-${row.id}.json`, { ...term, fetchedAt: checkedAt }, 300);
    // Includes capacity changes, new sections and removed ones (null numbers).
    const changed = placeChanges(prev, places);
    const placesChanged = changed.length > 0;
    const changedAt = placesChanged ? checkedAt : (row.last_changed ?? checkedAt);

    await upload(`places-${row.id}.json`, { checkedAt, changedAt, generatedAt: term.generatedAt, places }, 30);

    for (let i = 0; i < changed.length; i += 500) {
        const { error } = await sb.from('place_changes').insert(
            changed.slice(i, i + 500).map(([section, enr, cap]) => ({
                term_id: row.id, section, enr, cap, at: checkedAt, generated_at: generatedAt,
            })),
        );
        if (error) throw error;
    }

    const { error } = await sb.from('terms').update({
        name: term.name || row.name,
        data_hash: dataHash,
        // places: saved by accept_places (a slower, older download must not overwrite it)
        sections: Object.keys(places).length,
        generated_at: term.generatedAt,
        last_changed: changedAt,
    }).eq('id', row.id);
    if (error) throw error;

    if (dataChanged) await publishIndex();
    if (log) {
        await logCheck({
            term_id: row.id, started_at: startedAt, finished_at: checkedAt, ok: true,
            generated_at: generatedAt, changed: changed.length,
        });
    }

    return { term: row.id, courses: term.courses.length, dataChanged, placesChanged: changed.length };
};

interface ReqRow { term_id: string, level: string, data: ReqMap | null, data_hash: string | null, courses: number | null, checked_at: string | null }

/** Marks a level that has no PDF (the registrar answers with a page instead). */
const NO_PDF = 'none';

/**
 * Downloads and parses one requirements PDF (one level of one term), and
 * republishes reqs-<term>.json when its rows changed. The PDF's bytes change
 * on every download (it carries the time it was made), so what is compared is
 * the parsed rows. past: a frozen term, read once; a missing PDF is recorded
 * as such instead of being an error.
 */
const readRequisites = async (termId: string, due: ReqRow, deadline: number, past: boolean) => {
    try {
        const timeout = Math.min(REQ_TIMEOUT, deadline - Date.now() - 10_000);
        if (timeout < 15_000) throw new Error('Not enough time left in this run');
        const bytes = new Uint8Array(await (await fetchOk(registrarReqUrl(termId, due.level), timeout)).arrayBuffer());
        const isPdf = String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
        if (!isPdf && !past) throw new Error('The registrar sent no PDF');
        let map: ReqMap = {};
        if (isPdf) {
            const { OPS } = await getResolvedPDFJS();
            map = parseRequisitePages(await readPdfPages(await getDocumentProxy(bytes), OPS));
        }
        const count = Object.keys(map).length;
        // An error page or a cut-off file must not wipe what is published.
        if (!past && !count) throw new Error('The requirements PDF has no courses');
        if (due.courses && count < due.courses / 2) throw new Error(`Suspicious requirements PDF: ${count} courses, had ${due.courses}`);

        const hash = count ? await sha256(JSON.stringify(map)) : NO_PDF;
        const changed = hash !== due.data_hash;
        const now = new Date().toISOString();
        const { error: saveError } = await sb.from('term_requisites').update({
            last_error: null,
            ...(changed ? { data: map, data_hash: hash, courses: count, changed_at: now } : {}),
        }).eq('term_id', termId).eq('level', due.level);
        if (saveError) throw saveError;

        if (changed && count) {
            // Read every level again now: another run may have saved one meanwhile.
            const { data: fresh, error: freshError } = await sb.from('term_requisites').select('level, data').eq('term_id', termId);
            if (freshError) throw freshError;
            const all: ReqMap = {};
            for (const r of (fresh ?? []) as Pick<ReqRow, 'level' | 'data'>[]) {
                const levelMap = r.level === due.level ? map : r.data;
                for (const [k, list] of Object.entries(levelMap ?? {})) {
                    const into = (all[k] ??= []);
                    for (const x of list) if (!into.some((y) => JSON.stringify(y) === JSON.stringify(x))) into.push(x);
                }
            }
            await upload(`reqs-${termId}.json`, { checkedAt: now, changedAt: now, courses: all }, 300);
        }
        return { term: termId, level: due.level, courses: count, changed, ...(isPdf ? {} : { noPdf: true }) };
    } catch (e) {
        await sb.from('term_requisites').update({ last_error: message(e).slice(0, 500) }).eq('term_id', termId).eq('level', due.level);
        throw e;
    }
};

const claimRequisites = async (termId: string, level: string, gap: string) => {
    const { data, error } = await sb.rpc('claim_requisites', { p_term: termId, p_level: level, p_gap: gap });
    if (error) throw error;
    return data === true;
};

/** Requirements of the live term: one level per call, the one checked longest ago, at most every REQ_GAP. */
const syncRequisites = async (termId: string, deadline: number) => {
    await sb.from('term_requisites').upsert(
        REQ_LEVELS.map((level) => ({ term_id: termId, level })),
        { onConflict: 'term_id,level', ignoreDuplicates: true },
    );
    const { data, error } = await sb.from('term_requisites').select('*').eq('term_id', termId);
    if (error) throw error;
    const rows = (data ?? []) as ReqRow[];
    const due = [...rows].sort((a, b) => (a.checked_at ? Date.parse(a.checked_at) : 0) - (b.checked_at ? Date.parse(b.checked_at) : 0))[0];
    if (!due || !(await claimRequisites(termId, due.level, REQ_GAP))) return null;
    return readRequisites(termId, due, deadline, false);
};

/**
 * Past terms: each level read once (a failure is retried daily), newest term
 * first, one PDF per call. Their requirements never change after that.
 */
const backfillRequisites = async (pastIds: string[], deadline: number) => {
    if (!pastIds.length) return null;
    await sb.from('term_requisites').upsert(
        pastIds.flatMap((term_id) => REQ_LEVELS.map((level) => ({ term_id, level }))),
        { onConflict: 'term_id,level', ignoreDuplicates: true },
    );
    const retry = new Date(Date.now() - BACKFILL_RETRY).toISOString();
    const { data, error } = await sb.from('term_requisites').select('term_id, level, checked_at')
        .in('term_id', pastIds).is('data_hash', null)
        .or(`checked_at.is.null,checked_at.lt.${retry}`);
    if (error) throw error;
    const order = new Map(pastIds.map((id, i) => [id, i]));
    const next = [...(data ?? [])].sort((a, b) => order.get(a.term_id)! - order.get(b.term_id)! || a.level.localeCompare(b.level))[0];
    if (!next || !(await claimRequisites(next.term_id, next.level, '24 hours'))) return null;
    const { data: termRows, error: rowsError } = await sb.from('term_requisites').select('*').eq('term_id', next.term_id);
    if (rowsError) throw rowsError;
    const rows = (termRows ?? []) as ReqRow[];
    const due = rows.find((r) => r.level === next.level)!;
    return readRequisites(next.term_id, due, deadline, true);
};

// Supabase's runtime: keeps the worker alive for work after the response.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

Deno.serve(async (req) => {
    // Nobody without the secret gets past this line (no quota burn, no registrar load).
    if (!sameSecret(req.headers.get(SECRET_HEADER))) {
        return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
    // Skipping the throttle (manual runs) needs the same secret, checked above.
    const force = new URL(req.url).searchParams.get('force') === '1';
    // The 15-second job (body {"burst": true}) is never the on-the-hour check, only the one at XX:59:30.
    const body = await req.json().catch(() => ({})) as { burst?: boolean };
    const started = new Date();

    // Cron calls are answered at once and the run goes on in the background:
    // pg_net sends its calls in batches and waits for a whole batch to be
    // answered, so a call held open by a slow download (73 s at 09:00 on
    // 2026-12-22) held back every 15-second call queued behind it. A manual
    // run (?force=1) waits and returns what it did.
    if (force) return Response.json(await run(force, body?.burst === true, started));
    EdgeRuntime.waitUntil(run(force, body?.burst === true, started).then((r) => {
        if (!r.ok) console.error('sync run failed', r);
    }));
    return Response.json({ ok: true, accepted: true }, { status: 202 });
});

const run = async (force: boolean, burst: boolean, started: Date): Promise<Record<string, unknown>> => {
    // The registrar said 429/503 recently: send it nothing until it said to.
    try {
        await loadPause(force);
    } catch (e) {
        console.error('reading the registrar pause failed', e);
    }
    if (!pause.ignore && Date.now() < pause.until) {
        return { ok: true, paused: new Date(pause.until).toISOString() };
    }

    // A run for a fixed check (XX:59:00, XX:59:30, XX:00:10) waits for its moment, then always checks.
    // 145 s from the request, but never past this worker's own end.
    const deadline = Math.min(started.getTime() + 145_000, BOOTED + WORKER_LIFE - 5_000);
    const checkAt = fixedCheckAt(started.getTime(), burst);
    const fixed = checkAt !== null;
    if (fixed && Date.now() < checkAt) await sleep(checkAt - Date.now());

    try {
        // Registration openings near now set how often the live term is downloaded.
        const { data: windows, error: windowsError } = await sb.from('registration_windows').select('opens_at')
            .gte('opens_at', new Date(started.getTime() - 2 * HOUR).toISOString())
            .lte('opens_at', new Date(started.getTime() + HOUR).toISOString());
        if (windowsError) console.error('reading registration windows failed', windowsError);
        const opens = (windows ?? []).map((w) => Date.parse(w.opens_at));
        // Within an hour of an opening the registrar is busiest: only seat numbers then.
        const rush = ['burst', 'active'].includes(cadenceAt(Date.now(), opens));

        // New terms can wait an hour, and never come before the seat check: not at
        // a fixed check, nor near an opening (at 13:00:18 on 2026-12-22 reading the term
        // list held the first burst download back 16 s).
        let discovered: Awaited<ReturnType<typeof discover>> = null;
        if (!fixed && (!rush || force)) {
            try {
                discovered = await discover(force);
            } catch (e) {
                console.error('discover failed', e);
            }
        }
        const { data: terms, error } = await sb.from('terms').select('*').eq('active', true);
        if (error) throw error;

        // A term whose withdrawal just ended, if a newer one is live by then.
        const { data: ending, error: endingError } = await sb.from('terms').select('*').eq('active', false).not('data_hash', 'is', null)
            .lte('withdrawal_ends', new Date().toISOString()).gte('withdrawal_ends', new Date(Date.now() - LAST_FOR).toISOString());
        if (endingError) console.error('reading the terms ending withdrawal failed', endingError);

        const results: Record<string, unknown>[] = [];
        for (const row of [...(terms ?? []), ...(ending ?? [])] as TermRow[]) {
            try {
                results.push(await syncTerm(row, force, deadline, false, fixed, opens));
            } catch (e) {
                console.error(`sync ${row.id} failed`, e);
                results.push({ term: row.id, error: message(e) });
            }
        }

        // Past terms: download each once, one per run, only when this run parsed
        // nothing else (keeps every run within the CPU limit).
        let backfill: Record<string, unknown> | null = null;
        if (!fixed && !rush && results.every((r) => 'skipped' in r)) {
            const retry = new Date(Date.now() - BACKFILL_RETRY).toISOString();
            const { data: past } = await sb.from('terms').select('*')
                .eq('active', false).is('data_hash', null)
                .or(`last_fetched.is.null,last_fetched.lt.${retry}`);
            const row = ([...(past ?? [])] as TermRow[]).sort(byNewest)[0];
            if (row) {
                try {
                    backfill = await syncTerm(row, false, deadline, true);
                } catch (e) {
                    console.error(`backfill ${row.id} failed`, e);
                    backfill = { term: row.id, error: message(e) };
                }
            }
        }

        // Requirements: only in a run that parsed nothing else (CPU limit).
        let requisites: Record<string, unknown> | null = null;
        const live = (terms ?? [])[0] as TermRow | undefined;
        if (!fixed && !rush && live && results.every((r) => 'skipped' in r) && (!backfill || 'skipped' in backfill)) {
            try {
                requisites = await syncRequisites(live.id, deadline);
            } catch (e) {
                console.error(`requisites ${live.id} failed`, e);
                requisites = { term: live.id, error: message(e) };
            }
            // Nothing due for the live term: read one PDF of a past term.
            if (!requisites) {
                try {
                    const { data: past } = await sb.from('terms').select('id, name, active').eq('active', false).not('data_hash', 'is', null);
                    requisites = await backfillRequisites([...(past ?? [])].sort(byNewest).map((t) => t.id), deadline);
                } catch (e) {
                    console.error('requisites backfill failed', e);
                    requisites = { backfill: true, error: message(e) };
                }
            }
        }

        // Which term is live may have changed; the site shows past terms as final.
        if (discovered) await publishIndex();

        return { ok: true, fixed, discovered: discovered?.map((t) => t.id) ?? null, results, backfill, requisites };
    } catch (e) {
        console.error(e);
        return { ok: false, error: 'internal error' };
    }
};
