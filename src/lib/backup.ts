// A backup of everything Kestly keeps in this browser: the plan of every term,
// both pages' settings, the theme, what change notices were already seen...
// (every localStorage key that starts with "kestly."). Restoring it in another
// browser, or another Kestly tab, replaces what is there.

const PREFIX = 'kestly.';
const FORMAT = 'kestly-backup';

interface Backup {
    format: typeof FORMAT;
    version: 1;
    savedAt: string;
    data: Record<string, string>;
}

const keys = () => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(PREFIX)) out.push(k);
    }
    return out;
};

/** Downloads the backup file: kestly-backup-2026-12-22.kestly (JSON inside). */
export const saveBackup = () => {
    const data: Record<string, string> = {};
    for (const k of keys()) data[k] = localStorage.getItem(k) ?? '';
    const backup: Backup = { format: FORMAT, version: 1, savedAt: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kestly-backup-${new Date().toLocaleDateString('sv')}.kestly`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

/** Reads a backup file and puts it in place of what this browser has. Throws on a file that isn't one. */
export const restoreBackup = async (file: File) => {
    let backup: Backup;
    try { backup = JSON.parse(await file.text()); } catch { throw new Error('This file isn’t a Kestly backup.'); }
    if (backup?.format !== FORMAT || typeof backup.data !== 'object' || !backup.data) throw new Error('This file isn’t a Kestly backup.');
    const entries = Object.entries(backup.data).filter(([k, v]) => k.startsWith(PREFIX) && typeof v === 'string');
    for (const k of keys()) localStorage.removeItem(k);
    for (const [k, v] of entries) localStorage.setItem(k, v);
};
