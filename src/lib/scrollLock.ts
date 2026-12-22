import React from 'react';

// While a dialog or sheet is open the page under it must not scroll.
// Several can be open at once (a course and the settings), so locks are counted.
let locks = 0;

const lock = () => {
    if (locks++ > 0) return;
    const html = document.documentElement;
    // Where the page does not keep room for its scroll bar (scrollbar-gutter: stable),
    // hiding the bar would widen the page and shift it right: pad for it instead.
    const bar = window.innerWidth - html.clientWidth;
    if (bar > 0 && !getComputedStyle(html).scrollbarGutter?.includes('stable')) document.body.style.paddingRight = `${bar}px`;
    html.classList.add('scroll-locked');
};

const unlock = () => {
    if (--locks > 0) return;
    document.documentElement.classList.remove('scroll-locked');
    document.body.style.paddingRight = '';
};

/** Locks the page's scrolling while `active` is true. */
export const useScrollLock = (active = true) => {
    React.useEffect(() => {
        if (!active) return;
        lock();
        return unlock;
    }, [active]);
};
