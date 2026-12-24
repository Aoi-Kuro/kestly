import React from 'react';

/**
 * Something couldn't be loaded. Opens a gap for itself and closes it again when
 * text is null, still showing the last text meanwhile.
 */
export const LoadError: React.FC<{ text: string | null, busy: boolean, onRetry: () => void }> = ({ text, busy, onRetry }) => {
    const [last, setLast] = React.useState(text);
    if (text && text !== last) setLast(text);
    if (!last) return null;
    const leaving = !text;
    return (
        <div className={`load-error ${leaving ? 'is-leaving' : ''}`} onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) setLast(null); }}>
            <div className="load-error-clip">
                <div className="load-error-box">
                    <svg className="icon" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9.5" /><path d="M12 7v6M12 16.6v.1" /></svg>
                    <p role="alert">{last}</p>
                    <button type="button" className="btn" onClick={onRetry} disabled={busy || leaving}>
                        <span key={busy ? 'busy' : 'idle'}>{busy ? 'Trying…' : 'Try again'}</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
