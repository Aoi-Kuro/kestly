import React from 'react';

export interface Option<T extends string = string> {
    value: T;
    label: React.ReactNode;
    /** Shown in the closed button instead of label, if given. */
    short?: React.ReactNode;
}

interface Props<T extends string> {
    value: T;
    options: Option<T>[];
    onChange: (v: T) => void;
    onPreview?: (v: T | null) => void;
    caption?: React.ReactNode;
    className?: string;
    align?: 'left' | 'right';
    ariaLabel?: string;
}

export function Select<T extends string>({ value, options, onChange, onPreview, caption, className, align = 'left', ariaLabel }: Props<T>) {
    const [open, setOpen] = React.useState(false);
    const [active, setActive] = React.useState(-1);
    const root = React.useRef<HTMLDivElement>(null);
    const list = React.useRef<HTMLUListElement>(null);
    const id = React.useId();

    const current = options.find((o) => o.value === value);

    const close = React.useCallback(() => {
        setOpen(false);
        onPreview?.(null);
    }, [onPreview]);

    React.useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open, close]);

    React.useEffect(() => {
        if (!open) return;
        const i = Math.max(0, options.findIndex((o) => o.value === value));
        setActive(i);
        requestAnimationFrame(() => list.current?.children[i]?.scrollIntoView({ block: 'nearest' }));
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const choose = (v: T) => {
        onChange(v);
        close();
    };

    const onKey = (e: React.KeyboardEvent) => {
        if (!open) {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setOpen(true); }
            return;
        }
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
            setActive(next);
            onPreview?.(options[next].value);
            list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
        }
        if ((e.key === 'Enter' || e.key === ' ') && options[active]) { e.preventDefault(); choose(options[active].value); }
    };

    return (
        <div ref={root} className={`select ${open ? 'is-open' : ''} ${className ?? ''}`}>
            <button
                type="button"
                className="select-btn"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={id}
                aria-label={ariaLabel}
                onClick={() => (open ? close() : setOpen(true))}
                onKeyDown={onKey}
            >
                <span className="select-value">
                    {caption && <span className="select-caption">{caption}</span>}
                    {current?.short ?? current?.label}
                </span>
                <span className="chevron" aria-hidden />
            </button>
            <ul
                ref={list}
                id={id}
                role="listbox"
                className={`select-menu ${align === 'right' ? 'to-right' : ''}`}
                onMouseLeave={() => onPreview?.(null)}
            >
                {options.map((o, i) => (
                    <li
                        key={o.value}
                        role="option"
                        aria-selected={o.value === value}
                        className={`select-option ${i === active ? 'is-active' : ''}`}
                        onPointerEnter={() => { setActive(i); onPreview?.(o.value); }}
                        onClick={() => choose(o.value)}
                    >
                        {o.label}
                    </li>
                ))}
            </ul>
        </div>
    );
}
