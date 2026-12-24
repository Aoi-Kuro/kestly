// A one-page A4 (portrait) PDF of the week, written by hand: vector shapes and
// the standard Helvetica fonts, so nothing has to be embedded or downloaded.

import { paletteOf, type Look } from './look';

export interface PdfBlock { abbr: string, st: string, color: number, day: string, start: number, end: number, room: string, conflict?: boolean, lane: number, lanes: number }
export interface PdfCourse { abbr: string, ects: number, color: number, sections: string }
export interface PdfOptions { colored: boolean, dark: boolean, landscape: boolean, legend: boolean }

const A4: [number, number] = [595.28, 841.89], M = 36;

// Helvetica / Helvetica-Bold advance widths (1/1000 em) for ASCII 32–126.
const REG = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
const BOLD = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);

/** Text in WinAnsi: Latin-1 as is, a few typographic marks remapped, the rest "?". */
const ansi = (s: string) => [...s].map((ch) => {
    if (ch === '–') return '\x96';
    if (ch === '—') return '\x97';
    if (ch === '’') return '\x92';
    if (ch === '•') return '\x95';
    const c = ch.charCodeAt(0);
    return c < 256 ? ch : '?';
}).join('');

const width = (s: string, size: number, bold = false) => {
    const t = bold ? BOLD : REG;
    let w = 0;
    for (const ch of s) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? t[c - 32] : ch === '\xb7' ? 278 : 556; }
    return w * size / 1000;
};

/** Cut text to fit maxW, ending with "..." when shortened. */
const fit = (s: string, size: number, maxW: number, bold = false) => {
    if (width(s, size, bold) <= maxW) return s;
    let t = s;
    while (t.length > 1 && width(`${t}...`, size, bold) > maxW) t = t.slice(0, -1);
    return t.length > 1 ? `${t.trimEnd()}...` : '';
};

type RGB = [number, number, number];
const hsl = (h: number, s: number, l: number): RGB => {
    s /= 100; l /= 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const grey = (v: number): RGB => [v, v, v];
const n = (v: number) => (Math.round(v * 100) / 100).toString();

// Same hues as the site's course colours (--h0 … --h7).
const HUES = [38, 152, 330, 12, 262, 174, 88, 215];
const DAYS: [string, string][] = [['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'], ['R', 'Thursday'], ['F', 'Friday'], ['S', 'Saturday']];
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const cleanRoom = (r: string) => r.replace(/\s*-\s*cap:\s*\d+/gi, '').trim();

export function toPdf(title: string, blocks: PdfBlock[], courses: PdfCourse[], o: PdfOptions, look: Look = { vision: null, high: false }): Uint8Array {
    const [W, H] = o.landscape ? [A4[1], A4[0]] : A4;
    // High contrast: pure black and white, as on the site.
    const high = look.high;
    const bg: RGB = o.dark ? grey(high ? 0 : 0.047) : grey(1);
    const ink: RGB = o.dark ? grey(high ? 1 : 0.925) : grey(high ? 0 : 0.067);
    const muted: RGB = high ? (o.dark ? grey(0.88) : grey(0.16)) : look.vision && o.colored ? (o.dark ? grey(0.78) : grey(0.28)) : o.dark ? grey(0.6) : grey(0.4);
    const rule: RGB = high ? (o.dark ? grey(0.45) : grey(0.55)) : o.dark ? grey(0.17) : grey(0.88);
    // Colour blindness, high contrast: the site's own colours for them, with stronger tints.
    const vp = paletteOf(look, o.dark);
    const red: RGB = vp ? rgb(vp.seats[2]) : o.dark ? [0.97, 0.44, 0.44] : [0.86, 0.15, 0.15];

    // Course colours: hue in colour mode. In black and white the first four
    // courses get plain shades, starting from the page colour (white, then light
    // to mid grey; on a black page the other way round), kept light enough for
    // the text; only courses 5-8 get a faint hatch on the page shade.
    const order = [...new Set(courses.map((c) => c.color))];
    const accent = (color: number): RGB => o.colored ? (vp ? rgb(vp.slots[color % 8]) : hsl(HUES[color % 8], 75, o.dark ? 60 : 50))
        : ink;
    const SHADES = o.dark ? [0.11, 0.19, 0.27, 0.35] : [1, 0.9, 0.8, 0.7];
    const patternOf = (color: number) => Math.max(0, order.indexOf(color)) % 8;
    const fillOf = (color: number): RGB => o.colored ? (vp ? mix(rgb(vp.slots[color % 8]), bg, 0.28) : mix(hsl(HUES[color % 8], 75, 60), bg, o.dark ? 0.22 : 0.18))
        : grey(SHADES[patternOf(color)] ?? SHADES[0]);
    const outline: RGB = high ? ink : o.dark ? grey(0.42) : grey(0.62);
    const hatchInk: RGB = o.dark ? grey(0.4) : grey(0.66);

    let s = '';
    const fill = (c: RGB) => { s += `${n(c[0])} ${n(c[1])} ${n(c[2])} rg\n`; };
    const stroke = (c: RGB) => { s += `${n(c[0])} ${n(c[1])} ${n(c[2])} RG\n`; };
    // Rounded rectangle, top-left coordinates.
    const rrect = (x: number, y: number, w: number, h: number, r: number, op: 'f' | 'S' | 'B' | 'W n') => {
        r = Math.min(r, w / 2, h / 2);
        const k = r * 0.5523, Y = H - y;
        s += `${n(x + r)} ${n(Y)} m ${n(x + w - r)} ${n(Y)} l ${n(x + w - r + k)} ${n(Y)} ${n(x + w)} ${n(Y - r + k)} ${n(x + w)} ${n(Y - r)} c `
            + `${n(x + w)} ${n(Y - h + r)} l ${n(x + w)} ${n(Y - h + r - k)} ${n(x + w - r + k)} ${n(Y - h)} ${n(x + w - r)} ${n(Y - h)} c `
            + `${n(x + r)} ${n(Y - h)} l ${n(x + r - k)} ${n(Y - h)} ${n(x)} ${n(Y - h + r - k)} ${n(x)} ${n(Y - h + r)} c `
            + `${n(x)} ${n(Y - r)} l ${n(x)} ${n(Y - r + k)} ${n(x + r - k)} ${n(Y)} ${n(x + r)} ${n(Y)} c h ${op}\n`;
    };
    const line = (x1: number, y1: number, x2: number, y2: number, w: number) => { s += `${n(w)} w ${n(x1)} ${n(H - y1)} m ${n(x2)} ${n(H - y2)} l S\n`; };
    // Text with its baseline at y (top-left coordinates).
    const text = (x: number, y: number, str: string, size: number, bold = false, align: 'l' | 'c' | 'r' = 'l') => {
        const w = width(str, size, bold);
        const ax = align === 'c' ? x - w / 2 : align === 'r' ? x - w : x;
        const esc = ansi(str).replace(/[\\()]/g, (c) => `\\${c}`);
        s += `BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${n(ax)} ${n(H - y)} Td (${esc}) Tj ET\n`;
    };

    // Faint hatch inside a rounded box (black and white mode, courses 5-8):
    // /, horizontal, dots, crossed.
    const hatch = (k: number, x: number, y: number, w: number, h: number, r: number) => {
        if (o.colored || k < 4) return;
        s += 'q\n'; rrect(x, y, w, h, r, 'W n'); stroke(hatchInk);
        const seg = (x1: number, y1: number, x2: number, y2: number) => { s += `${n(x1)} ${n(H - y1)} m ${n(x2)} ${n(H - y2)} l `; };
        s += '0.45 w 0 J\n';
        const diag = (dir: 1 | -1, step: number) => {
            for (let t = -h; t < w + h; t += step) dir > 0 ? seg(x + t, y + h, x + t + h, y) : seg(x + t, y, x + t + h, y + h);
        };
        const rows = (step: number) => { for (let t = y + step / 2; t < y + h; t += step) seg(x, t, x + w, t); };
        const cols = (step: number) => { for (let t = x + step / 2; t < x + w; t += step) seg(t, y, t, y + h); };
        if (k === 4) diag(1, 6);
        if (k === 5) rows(4.5);
        if (k === 7) { diag(1, 8); diag(-1, 8); }
        if (k === 6) {
            s += '1.1 w 1 J\n';
            for (let yy = y + 2.5; yy < y + h; yy += 5) for (let xx = x + 2.5 + ((yy - y) % 10 > 4 ? 2.5 : 0); xx < x + w; xx += 5) seg(xx, yy, xx, yy);
        }
        s += 'S\nQ\n';
    };

    const stripes = (c: RGB, x: number, y: number, w: number, h: number) => {
        s += 'q\n'; rrect(x, y, w, h, 4, 'W n'); stroke(c); s += '3 w 0 J\n';
        for (let t = -h; t < w + h; t += 9) s += `${n(x + t)} ${n(H - y - h)} m ${n(x + t + h)} ${n(H - y)} l `;
        s += 'S\nQ\n';
    };

    // Page background.
    fill(bg); s += `0 0 ${n(W)} ${n(H)} re f\n`;


    // Grid geometry.
    const days = DAYS.filter(([d]) => d !== 'S' || blocks.some((b) => b.day === 'S'));
    const first = Math.min(8 * 60, ...blocks.map((b) => Math.floor(b.start / 60) * 60));
    const last = Math.max(18 * 60, ...blocks.map((b) => Math.ceil(b.end / 60) * 60));
    const hours = (last - first) / 60;
    const legendRows = o.legend ? courses.length : 0;
    // Portrait: course list under the grid. Landscape: in a column on the right.
    const side = o.landscape && legendRows > 0;
    const sideW = side ? 180 : 0, sideGap = side ? 24 : 0;
    const legendH = legendRows && !side ? 22 + legendRows * 15 : 0;
    const footH = 34, top = M, headH = 18, gutter = 34;
    const gridTop = top + headH;
    const gridH = H - M - footH - legendH - gridTop - 8;
    const hourH = gridH / hours;
    const colW = (W - M * 2 - gutter - sideW - sideGap) / days.length;
    const x0 = M + gutter, gridRight = x0 + colW * days.length;

    // Day names and hour lines.
    fill(muted);
    days.forEach(([, name], i) => text(x0 + colW * i + colW / 2, top + 12, name, 9, true, 'c'));
    stroke(rule);
    for (let h = 0; h <= hours; h++) {
        const y = gridTop + h * hourH;
        line(x0, y, gridRight, y, 0.6);
        if (h < hours) { fill(muted); text(x0 - 6, y + 9, hhmm(first + h * 60), 7.5, false, 'r'); }
    }
    for (let i = 0; i <= days.length; i++) line(x0 + colW * i, gridTop, x0 + colW * i, gridTop + gridH, 0.6);

    // Blocks.
    for (const b of blocks) {
        const di = days.findIndex(([d]) => d === b.day);
        if (di < 0) continue;
        const bx = x0 + colW * di + 2 + (colW - 4) * b.lane / b.lanes;
        const bw = (colW - 4) / b.lanes - (b.lanes > 1 ? 2 : 0);
        const by = gridTop + (b.start - first) / 60 * hourH + 1;
        const bh = (b.end - b.start) / 60 * hourH - 2;
        fill(fillOf(b.color)); rrect(bx, by, bw, bh, 4, 'f');
        hatch(patternOf(b.color), bx, by, bw, bh, 4);
        // A clash is striped too, as on the site: its outline alone could pass for a course colour.
        if (vp && b.conflict) stripes(mix(red, fillOf(b.color), 0.25), bx, by, bw, bh);
        // B&W: a thin outline, so a white block still shows on a white page.
        if (!o.colored) { stroke(outline); s += '0.5 w\n'; rrect(bx, by, bw, bh, 4, 'S'); }
        else if (high) { stroke(accent(b.color)); s += '0.8 w\n'; rrect(bx, by, bw, bh, 4, 'S'); }
        fill(accent(b.color)); rrect(bx, by, 2.6, bh, 1.3, 'f');
        if (b.conflict) { stroke(red); s += vp ? '1.8 w\n' : '1 w\n'; rrect(bx, by, bw, bh, 4, 'S'); }
        const tx = bx + 6, tw = bw - 9;
        let ty = by + 10;
        const room = cleanRoom(b.room);
        // Narrow (side-by-side) blocks: code and section on separate lines, start time only.
        const one = `${b.abbr} ${b.st}`;
        const wide = width(one, 8, true) <= tw;
        const head = wide ? one : b.abbr, hs = width(head, 8, true) <= tw ? 8 : 7;
        fill(ink); text(tx, ty, fit(head, hs, tw, true), hs, true);
        const range = `${hhmm(b.start)}–${hhmm(b.end)}`;
        const lines = [wide ? '' : b.st, width(range, 7) <= tw ? range : hhmm(b.start), room].filter(Boolean);
        fill(muted);
        for (const l of lines) {
            if (ty + 9 > by + bh - 1) break;
            ty += 9;
            text(tx, ty, fit(l, 7, tw), 7);
        }
    }

    // Legend swatch: the course colour, or its hatch inside a thin outline.
    const swatch = (color: number, x: number, y: number) => {
        if (o.colored) { fill(accent(color)); rrect(x, y, 9, 9, 2, 'f'); return; }
        fill(fillOf(color)); rrect(x, y, 9, 9, 2, 'f');
        hatch(patternOf(color), x, y, 9, 9, 2);
        stroke(outline); s += '0.6 w\n'; rrect(x, y, 9, 9, 2, 'S');
    };

    // Course list beside the grid (landscape).
    if (side) {
        const lx0 = W - M - sideW;
        let y = gridTop + 8;
        for (const c of courses) {
            swatch(c.color, lx0, y - 7.5);
            fill(ink); text(lx0 + 15, y, c.abbr, 8.5, true);
            fill(muted); text(W - M, y, `${c.ects} ECTS`, 8, false, 'r');
            text(lx0 + 15, y + 11.5, fit(c.sections, 7.5, sideW - 15), 7.5);
            y += 30;
        }
    }

    // Course list under the grid (portrait).
    if (legendRows && !side) {
        let y = gridTop + gridH + 26;
        for (const c of courses) {
            swatch(c.color, M, y - 7.5);
            fill(ink); text(M + 15, y, c.abbr, 8.5, true);
            fill(muted);
            text(M + 15 + 64, y, fit(c.sections, 8, W - M - 60 - (M + 15 + 64)), 8);
            text(W - M, y, `${c.ects} ECTS`, 8, false, 'r');
            y += 15;
        }
    }

    // Footer, bottom left: the logo and name, both a link to the site.
    const LS = 16, lx = M, ly = H - M - LS;
    const P = (x: number, y: number) => `${n(lx + (x - 5) * LS / 54)} ${n(H - (ly + (y - 5) * LS / 54))}`;
    // Quadratic segment as a cubic (PDF has no quadratic curves).
    const Q = (x0: number, y0: number, qx: number, qy: number, x1: number, y1: number) =>
        `${P(x0 + 2 / 3 * (qx - x0), y0 + 2 / 3 * (qy - y0))} ${P(x1 + 2 / 3 * (qx - x1), y1 + 2 / 3 * (qy - y1))} ${P(x1, y1)} c `;
    const sun: RGB = o.colored ? [1, 0.541, 0.239] : ink;
    stroke(sun); fill(sun);
    s += `${n(3.6 * LS / 54)} w 1 J
`;
    for (const [a, b, c, d] of [[19.01, 23.5, 13.81, 20.5], [24.5, 18.01, 21.5, 12.81], [32, 16, 32, 10], [39.5, 18.01, 42.5, 12.81], [44.99, 23.5, 50.19, 20.5]])
        s += `${P(a, b)} m ${P(c, d)} l S
`;
    const k = 10 * 0.5523;
    s += `${P(42, 31)} m ${P(42, 31 + k)} ${P(32 + k, 41)} ${P(32, 41)} c ${P(32 - k, 41)} ${P(22, 31 + k)} ${P(22, 31)} c `
        + `${P(22, 31 - k)} ${P(32 - k, 21)} ${P(32, 21)} c ${P(32 + k, 21)} ${P(42, 31 - k)} ${P(42, 31)} c f
`;
    // Cut a thin gap between sun and book, then draw the two pages.
    stroke(bg); fill(bg);
    s += `${n(3 * LS / 54)} w 1 j
${P(32, 37)} m ${Q(32, 37, 21, 31, 7, 34)}${P(7, 54)} l ${Q(7, 54, 21, 51, 32, 57)}${Q(32, 57, 43, 51, 57, 54)}${P(57, 34)} l ${Q(57, 34, 43, 31, 32, 37)}h B
`;
    fill(ink);
    s += `${P(30.8, 37.7)} m ${Q(30.8, 37.7, 21, 31.2, 7, 34)}${P(7, 54)} l ${Q(7, 54, 21, 51, 30.8, 56.4)}h f
`;
    s += `${P(33.2, 37.7)} m ${Q(33.2, 37.7, 43, 31.2, 57, 34)}${P(57, 54)} l ${Q(57, 54, 43, 51, 33.2, 56.4)}h f
`;
    fill(ink); text(lx + LS + 5, ly + LS - 3.5, 'Kestly', 11, true);
    const linkR = [lx - 2, M - 2, lx + LS + 5 + width('Kestly', 11, true) + 2, M + LS + 2].map(n).join(' ');

    // Assemble the file.
    const objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R /Annots [8 0 R] >>`,
        `<< /Length ${s.length} >>\nstream\n${s}endstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        `<< /Title (${ansi(title).replace(/[\\()]/g, (c) => `\\${c}`)}) /Producer (Kestly) >>`,
        `<< /Type /Annot /Subtype /Link /Rect [${linkR}] /Border [0 0 0] /A << /S /URI /URI (https://kestly.pages.dev/) >> >>`,
    ];
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
}
