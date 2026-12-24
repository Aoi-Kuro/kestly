// Measuring colours for the palette tests: how different, and how readable.

type C = number[];
const lin = (v: number) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const parse = (hex: string): C => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const mul = (m: C, c: C) => [0, 3, 6].map((i) => Math.max(0, Math.min(1, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])));
const lab = ([r, g, b]: C) => {
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
/** Machado et al. 2009, full severity. */
export const SEEN = {
    normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998],
    deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881],
    tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039],
};
/** The smallest OKLab difference (x100) between any two colours, as seen with this vision. */
export const closest = (hexes: string[], as: keyof typeof SEEN) => {
    const seen = hexes.map((h) => lab(mul(SEEN[as], parse(h))));
    return Math.min(...seen.flatMap((a, i) => seen.slice(0, i).map((b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))));
};
export const contrast = (a: string, b: string) => {
    const [x, y] = [a, b].map((h) => { const [r, g, bl] = parse(h); return .2126 * r + .7152 * g + .0722 * bl + .05; });
    return Math.max(x, y) / Math.min(x, y);
};
