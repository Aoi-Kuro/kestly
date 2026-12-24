export const num = (v: number) => Math.round(v).toLocaleString('en-US');

/** "71%"; never a rounded 0% or 100% for what is only close to it. */
export const pct = (v: number, digits = 0) => {
    const p = v * 100, step = 10 ** -digits;
    if (p > 0 && p < step / 2) return `<${step.toFixed(digits)}%`;
    if (p < 100 && p > 100 - step / 2) return `>${(100 - step).toFixed(digits)}%`;
    return `${p.toFixed(digits)}%`;
};

/** "10 s", "1.4 min", "2 h 5 min", "1 d 3 h" */
export const duration = (ms: number) => {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    if (s < 600) return `${(s / 60).toFixed(1)} min`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
    return `${Math.floor(m / 1440)} d${Math.floor(m / 60) % 24 ? ` ${Math.floor(m / 60) % 24} h` : ''}`;
};

/** "48", "3.9k", "12k": for small boxes. */
export const compact = (v: number) => (v < 1000 ? String(v) : v < 9950 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v / 1000)}k`);
