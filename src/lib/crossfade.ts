// One crossfade of the whole page for a change of colours (theme, colour
// blindness), as in Impulse: the browser fades a snapshot of the old page into
// the new one, so no element runs its own colour transition (thousands of those
// made the switch lag on a big grid).
import { motionOK } from './motion';

let seq = 0;

/** Runs `apply` (which must change the page at once) inside the crossfade, or just runs it where there is none. */
export const crossfade = (apply: () => void) => {
    const root = document.documentElement;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>, ready: Promise<void> } };
    if (!doc.startViewTransition || !motionOK() || document.visibilityState !== 'visible') { apply(); return; }
    const mine = ++seq;
    root.classList.add('theme-vt');
    try {
        const vt = doc.startViewTransition(apply);
        vt.ready.catch(() => { /* a second switch mid-fade skips this one */ });
        vt.finished.finally(() => { if (mine === seq) root.classList.remove('theme-vt'); });
    } catch {
        root.classList.remove('theme-vt');
        apply();
    }
};
