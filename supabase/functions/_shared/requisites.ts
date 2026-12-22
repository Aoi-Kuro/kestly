// Course requirements and registration priorities, from the registrar's PDFs
// (https://registrar.nu.edu.kz/course-requirements): one PDF per academic
// level lists every school. Each page is a ruled table:
//   # | Abbr | Title | Cr(US) | Cr(ECTS) | PreRequisite | CoRequisite |
//   AntiRequisite | 1st | 2nd | 3rd | 4th priority registration
// Rows and cells are read from the drawn borders (column positions differ
// between pages and terms), never guessed from where the text happens to sit.
//
// No imports here: Deno (the sync function) and Node (scripts, tests) each pass
// in their own pdf.js, through unpdf.

export const REQ_LEVELS = ['1', '2', '3'] as const; // undergraduate, master, PhD

export const registrarReqUrl = (termId: string, level: string) =>
    `https://registrar.nu.edu.kz/registrar_downloads/json?method=printDocument&name=course_requirements&termid=${encodeURIComponent(termId)}&academiclevel=${level}`;

export interface Requisites {
    /** As printed, e.g. "CHEM 211 Organic Chemistry I (6512) (C- and above)". Empty when none. */
    pre: string;
    co: string;
    anti: string;
    /** 1st to 4th priority registration. */
    prio: [string, string, string, string];
}

/** Course key -> its rows (a course is rarely listed twice, e.g. for two schools). */
export type ReqMap = Record<string, Requisites[]>;

export interface ReqFile { checkedAt: string, changedAt: string, courses: ReqMap }

/** "CHEM 431", "chem431" and "CHEM  431" are the same course. */
export const reqKey = (abbr: string) => abbr.toUpperCase().replace(/\s+/g, '');

/** A course of the schedule ("ANT 214/SOC 214" too) to its requirements, if listed. */
export const requisitesOf = (map: ReqMap | undefined, abbr: string): Requisites[] | undefined => {
    if (!map) return undefined;
    const whole = map[reqKey(abbr)];
    if (whole) return whole;
    for (const part of abbr.split('/')) {
        const hit = map[reqKey(part)];
        if (hit) return hit;
    }
    return undefined;
};

/** Text item: left x, baseline y (PDF units, y grows upward), width, text. */
export interface PdfText { x: number, y: number, w: number, s: string }
/** A drawn path's bounding box; filled: painted as an area (a shaded band), not a line. */
export interface PdfBox { x0: number, y0: number, x1: number, y1: number, filled: boolean }
export interface PdfPage { texts: PdfText[], boxes: PdfBox[] }

const COLUMNS = 12;
const EPS = 0.6;

/** Distinct values, merged when closer than EPS. */
const distinct = (values: number[]) => {
    const out: number[] = [];
    for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > EPS) out.push(v);
    return out;
};

const joinCell = (items: PdfText[]) => items
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map((t) => t.s.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

interface RawRow { cells: string[] }

/** One page: its table rows, cells in column order. A row with no number in its
 * first cell continues the row before it (a row split over two pages). */
const pageRows = (page: PdfPage): Array<RawRow & { numbered: boolean }> => {
    const verticals = page.boxes.filter((b) => !b.filled && Math.abs(b.x1 - b.x0) < EPS);
    const horizontals = page.boxes.filter((b) => Math.abs(b.y1 - b.y0) < EPS || b.filled);
    // The # column: between the two leftmost vertical borders (only the first
    // page prints the column headings).
    const edges = distinct(verticals.map((b) => b.x0));
    if (edges.length < COLUMNS + 1) return [];
    const hx = (edges[0] + edges[1]) / 2;

    // Row borders: horizontal lines (and shaded band edges) that cross the # column.
    const ys = distinct(horizontals
        .filter((b) => b.x0 - EPS <= hx && b.x1 + EPS >= hx)
        .flatMap((b) => (b.filled ? [b.y0, b.y1] : [b.y0])));
    const bands = page.boxes.filter((b) => b.filled && b.x1 - b.x0 > 300);

    const rows: Array<RawRow & { numbered: boolean }> = [];
    for (let i = ys.length - 1; i > 0; i--) {
        const top = ys[i], bottom = ys[i - 1];
        if (top - bottom < 3) continue;
        const mid = (top + bottom) / 2;
        // School and programme headings are shaded bands across the table.
        if (bands.some((b) => b.y0 - EPS <= mid && b.y1 + EPS >= mid)) continue;
        const inside = page.texts.filter((t) => t.y > bottom && t.y < top && t.s.trim());
        if (!inside.length) continue;

        // Cell borders of this row.
        const xs = distinct(verticals
            .filter((b) => Math.min(b.y0, b.y1) < mid && Math.max(b.y0, b.y1) > mid)
            .map((b) => b.x0));
        if (xs.length !== COLUMNS + 1) continue;
        const cells: PdfText[][] = Array.from({ length: COLUMNS }, () => []);
        for (const t of inside) {
            const c = t.x + Math.min(t.w, 4) / 2; // where the text starts, a little in
            const col = xs.findIndex((x, k) => k < COLUMNS && c >= x - EPS && c < xs[k + 1]);
            if (col >= 0) cells[col].push(t);
        }
        const text = cells.map(joinCell);
        if (text[0] === '#') continue; // the column headings
        rows.push({ cells: text, numbered: /^\d+$/.test(text[0]) });
    }
    return rows;
};

/** Every page of one PDF -> course key -> requirements. */
export const parseRequisitePages = (pages: PdfPage[], into: ReqMap = {}): ReqMap => {
    const rows: RawRow[] = [];
    for (const page of pages) {
        for (const r of pageRows(page)) {
            if (r.numbered) rows.push({ cells: r.cells });
            else if (rows.length) {
                // Continued from the previous page: add to its cells.
                const last = rows[rows.length - 1];
                last.cells = last.cells.map((c, i) => (i === 0 ? c : [c, r.cells[i]].filter(Boolean).join(' ')));
            }
        }
    }
    for (const { cells } of rows) {
        const abbr = cells[1];
        if (!abbr) continue;
        const req: Requisites = {
            pre: cells[5], co: cells[6], anti: cells[7],
            prio: [cells[8], cells[9], cells[10], cells[11]],
        };
        const key = reqKey(abbr);
        const list = (into[key] ??= []);
        if (!list.some((r) => JSON.stringify(r) === JSON.stringify(req))) list.push(req);
    }
    return into;
};

/** The parts of pdf.js that reading a page needs (unpdf's getDocumentProxy result). */
interface PdfDoc {
    numPages: number;
    getPage(n: number): Promise<{
        getTextContent(): Promise<{ items: Array<{ str?: string, transform?: number[], width?: number }> }>;
        getOperatorList(): Promise<{ fnArray: number[], argsArray: unknown[] }>;
    }>;
}

/**
 * Reads the text and drawn shapes of every page. constructPath (pdf.js 5+)
 * carries [paint op, path, bounding box]; this table is drawn without
 * transforms, so the box is in page units, like the text.
 */
export const readPdfPages = async (doc: PdfDoc, ops: { constructPath: number, fill: number, eoFill: number }): Promise<PdfPage[]> => {
    const pages: PdfPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const texts: PdfText[] = [];
        for (const it of content.items) {
            if (!it.str?.trim() || !it.transform) continue;
            texts.push({ x: it.transform[4], y: it.transform[5], w: it.width ?? 0, s: it.str });
        }
        const list = await page.getOperatorList();
        const boxes: PdfBox[] = [];
        list.fnArray.forEach((fn, i) => {
            if (fn !== ops.constructPath) return;
            const [paint, , box] = list.argsArray[i] as [number, unknown, ArrayLike<number> | null];
            if (!box || box.length < 4) return;
            boxes.push({ x0: box[0], y0: box[1], x1: box[2], y1: box[3], filled: paint === ops.fill || paint === ops.eoFill });
        });
        pages.push({ texts, boxes });
    }
    return pages;
};
