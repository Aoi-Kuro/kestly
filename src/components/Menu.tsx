import React from 'react';

export interface MenuItem {
    label: string;
    /** Run the action and close; or, with `panel`, open that panel in place of the list. */
    onSelect?: () => void;
    panel?: (close: () => void) => React.ReactNode;
    disabled?: boolean;
}

/** A button that opens a short list of actions (opens upwards). An item can open a panel instead. */
export const Menu: React.FC<{ label: React.ReactNode, items: MenuItem[], disabled?: boolean, className?: string }> = ({ label, items, disabled, className }) => {
    const [open, setOpenState] = React.useState(false);
    const [panel, setPanel] = React.useState<MenuItem | null>(null);
    const setOpen = (v: boolean | ((o: boolean) => boolean)) => { setOpenState(v); setPanel(null); };
    const root = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
    }, [open]);

    return (
        <div ref={root} className={`select menu ${open ? 'is-open' : ''} ${className ?? ''}`}>
            <button type="button" className="btn" disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {label}
            </button>
            <ul className="select-menu to-up" role="menu">
                {panel?.panel ? <li role="none" className="menu-panel">{panel.panel(() => setOpen(false))}</li> : items.map((it) => (
                    <li key={it.label} role="none">
                        <button type="button" role="menuitem" disabled={it.disabled} tabIndex={open ? 0 : -1}
                            className="select-option menu-item"
                            onClick={() => { if (it.panel) setPanel(it); else { setOpen(false); it.onSelect?.(); } }}>
                            <span className="menu-label">{it.label}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
};
