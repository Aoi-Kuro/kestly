// Kestly sync: called every minute by pg_cron. Keeps the newest term live, and
// downloads each older term once (then it stays frozen). Publishes to Storage:
//   terms.json          list of terms with data
//   term-<id>.json      courses and sections (re-uploaded only when they change)
//   places-<id>.json    enrolled/capacity per section, plus when they were checked
// Only callers that send the shared secret (header x-kestly-sync-secret, the
// value of SYNC_SECRET) get in: the cron job reads it from Supabase Vault.
// Runs are also throttled in the database.
//
// Registration opens at XX:00:00, so the run that starts on the hour waits
// until XX:00:10 and always checks. The registrar may be slow or failing then:
// a download may take up to 2 minutes, only one runs at a time (a lease in the
// database), and on failure the last good numbers stay published and the next
// minute tries again.

// SheetJS 0.20.3 (the npm registry copy, 0.18.5, is unmaintained and vulnerable).
// The deploy bundler can't fetch from cdn.sheetjs.com, so this is the file from
// https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs, unchanged
// (sha256 1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db).
// @deno-types="../_shared/vendor/xlsx-0.20.3.d.ts"
import * as XLSX from '../_shared/vendor/xlsx-0.20.3.mjs';
import { createClient } from 'npm:@supabase/supabase-js@2';

import {
    byNewest, discoverTerms, parseScheduleRows, placesOf, registrarXlsUrl, REGISTRAR_SCHEDULES_PAGE,
} from '../_shared/schedule.ts';
import type { Places, Term } from '../_shared/schedule.ts';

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
const MIN_GAP = 50_000;         // never fetch the same term twice within 50 s
const QUIET_AFTER = 60 * MINUTE; // no changes for an hour...
const QUIET_GAP = 3 * MINUTE;    // ...then fetch only every 3 minutes
const DISCOVER_GAP = 60 * MINUTE;
const BACKFILL_RETRY = 24 * 60 * MINUTE; // a past term that failed is retried daily
const HOUR_CHECK_AT = 10_000;   // on-the-hour check, 10 s after XX:00:00
const FETCH_TIMEOUT = 120_000;  // the registrar may take this long to answer
const LEASE = '150 seconds';    // covers a whole run (the platform stops runs at 150 s)
const PAGE_TIMEOUT = 20_000;    // the term list is not urgent

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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

const fetchOk = async (url: string, timeout = FETCH_TIMEOUT) => {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'Kestly schedule sync (student project)' },
        signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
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
const syncTerm = async (row: TermRow, force: boolean, deadline: number, backfill = false, onHour = false) => {
    const now = Date.now();
    const lastFetched = row.last_fetched ? Date.parse(row.last_fetched) : 0;
    const lastChanged = row.last_changed ? Date.parse(row.last_changed) : 0;

    if (!force && !backfill && !onHour) {
        if (now - lastFetched < MIN_GAP) return { term: row.id, skipped: 'fetched under a minute ago' };
        // Quiet mode, unless the registrar is failing: then retry every minute.
        if (!row.error_since && lastChanged && now - lastChanged > QUIET_AFTER && now - lastFetched < QUIET_GAP) {
            return { term: row.id, skipped: 'quiet: nothing changed for an hour' };
        }
    }

    // Take the term for this download: skips if another download is still running.
    const gap = force ? '0 seconds' : backfill ? '24 hours' : onHour ? '5 seconds' : `${MIN_GAP / 1000} seconds`;
    const claim = async () => {
        const { data, error } = await sb.rpc('claim_term', { p_id: row.id, p_gap: gap, p_lease: LEASE });
        if (error) throw error;
        return data === true;
    };
    let claimed = await claim();
    // On the hour, a download started before XX:00 holds pre-registration
    // numbers: wait for it to finish (up to a minute), then check again.
    for (let i = 0; onHour && !claimed && i < 12 && deadline - Date.now() > 60_000; i++) {
        await sleep(5_000);
        claimed = await claim();
    }
    if (!claimed) return { term: row.id, skipped: 'another run has it' };

    try {
        const result = await download(row, Math.min(FETCH_TIMEOUT, deadline - Date.now() - 8_000));
        await sb.from('terms').update({ busy_until: null, last_error: null, error_since: null }).eq('id', row.id);
        return result;
    } catch (e) {
        // Keep the last good numbers; the next minute tries again.
        await sb.from('terms').update({
            busy_until: null,
            last_error: message(e).slice(0, 500),
            error_since: row.error_since ?? new Date().toISOString(),
        }).eq('id', row.id);
        throw e;
    }
};

const download = async (row: TermRow, timeout: number) => {
    if (timeout < 15_000) throw new Error('Not enough time left in this run');
    const bytes = new Uint8Array(await (await fetchOk(registrarXlsUrl(row.id), timeout)).arrayBuffer());
    const wb = XLSX.read(bytes);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    const term: Term = parseScheduleRows(rows, row.id);
    if (!term.courses.length) throw new Error('The registrar file has no courses');
    // A busy server can send an error page or a cut-off file: don't publish a
    // schedule that suddenly lost half its sections.
    const sectionCount = term.courses.reduce((n, c) => n + c.sections.length, 0);
    if (row.sections && sectionCount < row.sections / 2) {
        throw new Error(`Suspicious file: ${sectionCount} sections, had ${row.sections}`);
    }

    const checkedAt = new Date().toISOString();
    const places = placesOf(term);

    // Courses without enrolment numbers: only re-upload when the schedule itself changed.
    const stable = term.courses.map((c) => ({ ...c, sections: c.sections.map(({ enr: _enr, ...s }) => s) }));
    const dataHash = await sha256(JSON.stringify(stable));
    const dataChanged = dataHash !== row.data_hash;
    if (dataChanged) await upload(`term-${row.id}.json`, { ...term, fetchedAt: checkedAt }, 300);

    const prev = row.places ?? {};
    const changed = Object.entries(places).filter(([k, [enr, cap]]) => prev[k]?.[0] !== enr || prev[k]?.[1] !== cap);
    const placesChanged = changed.length > 0 || Object.keys(prev).length !== Object.keys(places).length;
    const changedAt = placesChanged ? checkedAt : (row.last_changed ?? checkedAt);

    await upload(`places-${row.id}.json`, { checkedAt, changedAt, generatedAt: term.generatedAt, places }, 30);

    for (let i = 0; i < changed.length; i += 500) {
        const { error } = await sb.from('place_changes').insert(
            changed.slice(i, i + 500).map(([section, [enr, cap]]) => ({ term_id: row.id, section, enr, cap, at: checkedAt })),
        );
        if (error) throw error;
    }

    const { error } = await sb.from('terms').update({
        name: term.name || row.name,
        data_hash: dataHash,
        places,
        sections: Object.keys(places).length,
        generated_at: term.generatedAt,
        last_changed: changedAt,
    }).eq('id', row.id);
    if (error) throw error;

    if (dataChanged) await publishIndex();

    return { term: row.id, courses: term.courses.length, dataChanged, placesChanged: changed.length };
};

Deno.serve(async (req) => {
    // Nobody without the secret gets past this line (no quota burn, no registrar load).
    if (!sameSecret(req.headers.get(SECRET_HEADER))) {
        return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
    // Skipping the throttle (manual runs) needs the same secret, checked above.
    const force = new URL(req.url).searchParams.get('force') === '1';

    // The run started by cron at XX:00 waits until XX:00:10, then always checks.
    const started = new Date();
    const deadline = started.getTime() + 145_000;
    const intoHour = started.getUTCMinutes() * MINUTE + started.getUTCSeconds() * 1000 + started.getUTCMilliseconds();
    const onHour = started.getUTCMinutes() === 0 && intoHour < 40_000;
    if (onHour && intoHour < HOUR_CHECK_AT) await sleep(HOUR_CHECK_AT - intoHour);

    try {
        // New terms can wait an hour; never let the term list hold up the seat check.
        let discovered: Awaited<ReturnType<typeof discover>> = null;
        if (!onHour) {
            try {
                discovered = await discover(force);
            } catch (e) {
                console.error('discover failed', e);
            }
        }
        const { data: terms, error } = await sb.from('terms').select('*').eq('active', true);
        if (error) throw error;

        const results: Record<string, unknown>[] = [];
        for (const row of (terms ?? []) as TermRow[]) {
            try {
                results.push(await syncTerm(row, force, deadline, false, onHour));
            } catch (e) {
                console.error(`sync ${row.id} failed`, e);
                results.push({ term: row.id, error: message(e) });
            }
        }

        // Past terms: download each once, one per run, only when this run parsed
        // nothing else (keeps every run within the CPU limit).
        let backfill: Record<string, unknown> | null = null;
        if (!onHour && results.every((r) => 'skipped' in r)) {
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

        // Which term is live may have changed; the site shows past terms as final.
        if (discovered) await publishIndex();

        return Response.json({ ok: true, onHour, discovered: discovered?.map((t) => t.id) ?? null, results, backfill });
    } catch (e) {
        console.error(e);
        return Response.json({ ok: false, error: 'internal error' }, { status: 500 });
    }
});
