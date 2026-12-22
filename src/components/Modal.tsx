import React from 'react';
import { createPortal } from 'react-dom';

import { useScrollLock } from '../lib/scrollLock';

interface Props {
    /** Called once the closing animation has finished. */
    onClose: () => void;
    /** Extra class for the dialog box, e.g. "regmap". */
    className?: string;
    role?: 'dialog' | 'alertdialog';
    label?: string;
    labelledBy?: string;
    /** On phones, a sheet that rises from the bottom instead of a full screen. */
    sheet?: boolean;
    /** Gets the focus when the dialog opens. */
    focus?: React.RefObject<HTMLElement | null>;
    /** Content; `close` plays the closing animation, then calls onClose. */
    children: (close: () => void) => React.ReactNode;
}

/**
 * A dialog over the page: rendered into <body> (the page's own animations would
 * otherwise pin "fixed" to the page, not the screen), closed by Escape, a click
 * on the backdrop or `close`, always through the closing animation.
 */
export const Modal: React.FC<Props> = ({ onClose, className, role = 'dialog', label, labelledBy, sheet, focus, children }) => {
    const [closing, setClosing] = React.useState(false);
    useScrollLock();
    const close = React.useCallback(() => setClosing(true), []);
    const done = React.useRef(false);
    const finish = React.useCallback(() => {
        if (done.current) return;
        done.current = true;
        onClose();
    }, [onClose]);
    // Normally the fade-out's end closes the dialog; this covers browsers that skip animations.
    React.useEffect(() => {
        if (!closing) return;
        const t = window.setTimeout(finish, 400);
        return () => window.clearTimeout(t);
    }, [closing, finish]);

    React.useEffect(() => {
        focus?.current?.focus({ preventScroll: true });
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [close, focus]);

    return createPortal(
        <div
            className={`modal-backdrop ${sheet ? 'is-sheet' : ''} ${closing ? 'is-closing' : ''}`}
            onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}
            // The backdrop's own fade-out (not a child's animation) ends the dialog.
            onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) finish(); }}
        >
            <div className={`modal ${className ?? ''}`} role={role} aria-modal="true" aria-label={label} aria-labelledby={labelledBy}>
                {children(close)}
            </div>
        </div>,
        document.body,
    );
};
