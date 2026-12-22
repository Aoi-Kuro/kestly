// Builds the data snapshot shipped with the site (public/data), straight from
// the NU Registrar. Live data comes from Supabase; this is the offline fallback.
//
//   npm run data                 newest term listed on the registrar page
//   npm run data -- 826 [file]   a given term, optionally from a local .xls

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getDocumentProxy, getResolvedPDFJS } from 'unpdf';
import XLSX from 'xlsx';

import {
    discoverTerms, parseScheduleRows, placesOf, registrarXlsUrl, REGISTRAR_SCHEDULES_PAGE,
} from '../supabase/functions/_shared/schedule.ts';
import {
    parseRequisitePages, readPdfPages, registrarReqUrl, REQ_LEVELS,
} from '../supabase/functions/_shared/requisites.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'data');

let [termId, file] = process.argv.slice(2);
let listed = [];

if (!termId) {
    const html = await (await fetch(REGISTRAR_SCHEDULES_PAGE)).text();
    listed = discoverTerms(html);
    if (!listed.length) throw new Error('No terms found on the registrar page');
    termId = listed[0].id;
}

const bytes = file
    ? await readFile(file)
    : new Uint8Array(await (await fetch(registrarXlsUrl(termId))).arrayBuffer());

const wb = XLSX.read(bytes);
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
const term = parseScheduleRows(rows, termId);

await mkdir(out, { recursive: true });
const fetchedAt = new Date().toISOString();
await writeFile(path.join(out, `term-${termId}.json`), JSON.stringify({ ...term, fetchedAt }));
await writeFile(path.join(out, `places-${termId}.json`), JSON.stringify({ fetchedAt, places: placesOf(term) }));
await writeFile(path.join(out, 'terms.json'), JSON.stringify({
    updatedAt: fetchedAt,
    terms: [{ id: term.id, name: term.name }],
}));

// Prerequisites, corequisites, antirequisites and registration priorities.
const { OPS } = await getResolvedPDFJS();
const reqs = {};
for (const level of REQ_LEVELS) {
    const res = await fetch(registrarReqUrl(termId, level));
    if (!res.ok) { console.warn(`requirements level ${level}: HTTP ${res.status}`); continue; }
    parseRequisitePages(await readPdfPages(await getDocumentProxy(new Uint8Array(await res.arrayBuffer())), OPS), reqs);
}
await writeFile(path.join(out, `reqs-${termId}.json`), JSON.stringify({ checkedAt: fetchedAt, changedAt: fetchedAt, courses: reqs }));
console.log(`Requirements: ${Object.keys(reqs).length} courses`);

const sections = term.courses.reduce((n, c) => n + c.sections.length, 0);
console.log(`${term.name} (${termId}): ${term.courses.length} courses, ${sections} sections -> public/data`);
