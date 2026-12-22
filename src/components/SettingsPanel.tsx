// The settings panel of Builder and Monitor: a gear in the top bar opening a small
// panel (a sheet from the bottom on phones). Every choice applies at once and is
// remembered. Each page brings its own sections; the foot is shared: backup,
// reset and the link to GitHub.

import React from 'react';
import { createPortal } from 'react-dom';

import { restoreBackup, saveBackup } from '../lib/backup';
import { useScrollLock } from '../lib/scrollLock';

/** One choice of a few, a thumb sliding under the chosen one. */
export function Seg<T extends string>({ value, options, onChange, label }: { value: T, options: [T, React.ReactNode, string?][], onChange: (v: T) => void, label: string }) {
    const i = Math.max(0, options.findIndex(([v]) => v === value));
    return (
        <div className="tseg" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': i } as React.CSSProperties}>
            <span className="tseg-thumb" aria-hidden />
            {options.map(([v, l, title]) => (
                <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'is-on' : ''} title={title}
                    onClick={() => onChange(v)}>{l}</button>
            ))}
        </div>
    );
}

export const Switch: React.FC<{ on: boolean, onChange: (on: boolean) => void, label: string }> = ({ on, onChange, label }) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
        <span className="switch-knob" />
    </button>
);

export const Row: React.FC<{ label: string, children: React.ReactNode, stack?: boolean }> = ({ label, children, stack }) => (
    <div className={`set-row ${stack ? 'is-stack' : ''}`}>
        <div className="set-label"><span>{label}</span></div>
        {children}
    </div>
);

export const Section: React.FC<{ title: string, i: number, children: React.ReactNode }> = ({ title, i, children }) => (
    <section className="set-sec" style={{ '--i': i } as React.CSSProperties}>
        <h3>{title}</h3>
        {children}
    </section>
);

/** Asks once more: the first tap arms it for 3 s, the second does it. */
const useArm = () => {
    const [armed, setArmed] = React.useState(false);
    React.useEffect(() => {
        if (!armed) return;
        const t = window.setTimeout(() => setArmed(false), 3000);
        return () => window.clearTimeout(t);
    }, [armed]);
    return [armed, setArmed] as const;
};

/** Backup: save everything to a file, or load such a file here (after a second tap). */
const BackupRows: React.FC = () => {
    const input = React.useRef<HTMLInputElement>(null);
    const [file, setFile] = React.useState<File | null>(null);
    const [note, setNote] = React.useState<{ text: string, bad?: boolean } | null>(null);
    const load = async () => {
        if (!file) return;
        try {
            await restoreBackup(file);
            setNote({ text: 'Restored. Reloading…' });
            window.setTimeout(() => window.location.reload(), 700);
        } catch (e) {
            setNote({ text: e instanceof Error ? e.message : String(e), bad: true });
        }
        setFile(null);
    };
    return (
        <>
            <div className="set-actions">
                <button type="button" className="set-btn" onClick={() => { saveBackup(); setNote({ text: 'Backup saved to your downloads.' }); }}>
                    <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>
                    Save backup
                </button>
                <button type="button" className="set-btn" onClick={() => input.current?.click()}>
                    <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14" /></svg>
                    Load backup
                </button>
                <input ref={input} type="file" accept=".kestly,.json,application/json" hidden
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); setNote(null); } }} />
            </div>
            {file && (
                <div className="set-confirm" key={file.name}>
                    <span>Replace everything here (courses of every term and all settings) with <b>{file.name}</b>?</span>
                    <div className="set-confirm-btns">
                        <button type="button" className="set-btn" onClick={() => setFile(null)}>Cancel</button>
                        <button type="button" className="set-btn is-danger" onClick={load}>Replace</button>
                    </div>
                </div>
            )}
            {note && <p key={note.text} className={`set-note ${note.bad ? 'is-bad' : ''}`}>{note.text}</p>}
        </>
    );
};

const ResetRow: React.FC<{ what: string, onReset: () => void }> = ({ what, onReset }) => {
    const [armed, setArmed] = useArm();
    const [done, setDone] = React.useState(0);
    React.useEffect(() => {
        if (!done) return;
        const t = window.setTimeout(() => setDone(0), 1800);
        return () => window.clearTimeout(t);
    }, [done]);
    return (
        <button type="button" className={`set-btn set-reset ${armed ? 'is-armed' : ''} ${done ? 'is-done' : ''}`}
            onClick={() => { if (!armed) { setArmed(true); return; } setArmed(false); onReset(); setDone(Date.now()); }}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M4 12a8 8 0 1 0 2.34-5.66" /><path d="M4 4v4.5h4.5" /></svg>
            <span key={armed ? 'a' : done ? 'd' : 'n'} className="set-swap">
                {armed ? 'Tap again to reset' : done ? 'Settings reset' : `Reset ${what} settings`}
            </span>
        </button>
    );
};

/** Same width as the sheet layout in styles.css. */
const PHONE = '(max-width: 560px)';

interface Props {
    /** "Builder" or "Monitor": names the panel and its reset button. */
    what: string;
    /** Puts this page's settings (not the courses) back as they were at first. */
    onReset: () => void;
    /** The page's own sections, numbered from 0 for their entrance. */
    sections: number;
    children: React.ReactNode;
}

export const SettingsPanel: React.FC<Props> = ({ what, onReset, sections, children }) => {
    const [open, setOpen] = React.useState(false);
    const [closing, setClosing] = React.useState(false);
    const btn = React.useRef<HTMLButtonElement>(null);
    const panel = React.useRef<HTMLDivElement>(null);
    const [pos, setPos] = React.useState<{ top: number, right: number } | null>(null);

    // On phones the panel is a sheet over the page: the page stays still under it.
    // On wider screens it is a small panel beside the page, which stays scrollable.
    const [phone, setPhone] = React.useState(() => window.matchMedia(PHONE).matches);
    React.useEffect(() => {
        const mq = window.matchMedia(PHONE);
        const on = () => setPhone(mq.matches);
        mq.addEventListener('change', on);
        return () => mq.removeEventListener('change', on);
    }, []);
    useScrollLock(open && phone);

    const place = React.useCallback(() => {
        const r = btn.current?.getBoundingClientRect();
        if (r) setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    }, []);
    const close = React.useCallback(() => setClosing(true), []);
    const toggle = () => { if (open && !closing) close(); else { place(); setClosing(false); setOpen(true); } };

    // Closing: the panel's fade-out ends it (or a timer, where animations are skipped).
    React.useEffect(() => {
        if (!closing) return;
        const t = window.setTimeout(() => { setOpen(false); setClosing(false); }, 260);
        return () => window.clearTimeout(t);
    }, [closing]);

    React.useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (!panel.current?.contains(t) && !btn.current?.contains(t)) close();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
        window.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', place);
        return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', place); };
    }, [open, close, place]);

    return (
        <>
            <button ref={btn} type="button" className={`btn settings-btn ${open && !closing ? 'is-open' : ''}`} onClick={toggle}
                aria-label="Settings" aria-expanded={open && !closing} title="Settings">
                <svg className="icon" viewBox="0 0 24 24" aria-hidden>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
            </button>
            {open && pos && createPortal(
                <div className={`set-layer ${closing ? 'is-closing' : ''}`}>
                    <div className="set-scrim" aria-hidden onPointerDown={close} />
                    <div ref={panel} className="set-panel" role="dialog" aria-label={`${what} settings`} style={{ top: pos.top, right: pos.right }}>
                        <div className="set-grip" aria-hidden />
                        {children}
                        <Section title="Backup" i={sections}>
                            <BackupRows />
                        </Section>
                        <div className="set-sec set-foot" style={{ '--i': sections + 1 } as React.CSSProperties}>
                            <ResetRow what={what} onReset={onReset} />
                        </div>
                        <a className="set-link" href="https://github.com/Aoi-Kuro/kestly" target="_blank" rel="noopener noreferrer"
                            style={{ '--i': sections + 2 } as React.CSSProperties}>
                            <svg className="set-gh" viewBox="0 0 16 16" aria-hidden>
                                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                            </svg>
                            <span>Kestly on GitHub</span>
                            <svg className="set-arrow" viewBox="0 0 24 24" aria-hidden><path d="M7 17 17 7M9 7h8v8" /></svg>
                        </a>
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
};
