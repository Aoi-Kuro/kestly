// The part of supabase-js the sync function uses, on a test database
// (./database.ts), with Storage in memory. Rows come back as JSON, like
// PostgREST's: times are strings.
import type { PGlite } from '@electric-sql/pglite';

type Result = { data: unknown, error: Error | null };
type Row = Record<string, unknown>;

/** files: what was uploaded, by path. failUpload: return an error message to refuse a file. */
export const fakeSupabase = (db: PGlite, files: Map<string, unknown>, failUpload: (path: string) => string | null) => {
    const ask = async (sql: string, params: unknown[]): Promise<Result> => {
        try {
            return { data: (await db.query<{ j: unknown }>(sql, params)).rows.map((r) => r.j), error: null };
        } catch (e) {
            return { data: null, error: e as Error };
        }
    };

    const from = (table: string) => {
        const params: unknown[] = [];
        const where: string[] = [];
        const p = (v: unknown) => `$${params.push(v)}`;
        let make = () => '';
        let order = '';
        let single = false;
        const cond = () => (where.length ? ` where ${where.join(' and ')}` : '');
        const insert = (rows: Row | Row[], conflict = '') => {
            const list = Array.isArray(rows) ? rows : [rows];
            const cols = Object.keys(list[0]);
            const values = list.map((r) => `(${cols.map((c) => p(r[c])).join(', ')})`).join(', ');
            make = () => `insert into ${table} (${cols.join(', ')}) values ${values}${conflict}`;
            return query;
        };
        const query = {
            select: (cols: string) => { make = () => `select to_jsonb(t) as j from (select ${cols} from ${table}${cond()}${order}) t`; return query; },
            update: (row: Row) => {
                const set = Object.keys(row).map((c) => `${c} = ${p(row[c])}`).join(', ');
                make = () => `update ${table} set ${set}${cond()}`;
                return query;
            },
            delete: () => { make = () => `delete from ${table}${cond()}`; return query; },
            insert: (rows: Row | Row[]) => insert(rows),
            upsert: (rows: Row | Row[]) => {
                const cols = Object.keys(Array.isArray(rows) ? rows[0] : rows);
                return insert(rows, ` on conflict (id) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`);
            },
            eq: (c: string, v: unknown) => { where.push(`${c} = ${p(v)}`); return query; },
            gte: (c: string, v: unknown) => { where.push(`${c} >= ${p(v)}`); return query; },
            lte: (c: string, v: unknown) => { where.push(`${c} <= ${p(v)}`); return query; },
            not: (c: string, _is: 'is', _null: null) => { where.push(`${c} is not null`); return query; },
            order: (c: string, o: { ascending: boolean }) => { order = ` order by ${c}${o.ascending ? '' : ' desc'}`; return query; },
            maybeSingle: () => { single = true; return query; },
            then: <T,>(done: (r: Result) => T, failed?: (e: unknown) => T) => ask(make(), params)
                .then((r) => (single && r.data ? { ...r, data: (r.data as unknown[])[0] ?? null } : r)).then(done, failed),
        };
        return query;
    };

    return {
        from,
        rpc: async (name: string, args: Row) => {
            const names = Object.keys(args);
            const r = await ask(`select to_jsonb(${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})) as j`, names.map((n) => args[n]));
            return r.data ? { ...r, data: (r.data as unknown[])[0] } : r;
        },
        storage: {
            from: () => ({
                upload: async (path: string, body: Blob) => {
                    const refused = failUpload(path);
                    if (refused) return { error: new Error(refused) };
                    files.set(path, JSON.parse(await body.text()));
                    return { error: null };
                },
            }),
        },
    };
};
