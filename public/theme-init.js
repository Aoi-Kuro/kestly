// Runs before first paint (loaded without defer from <head>) so the page never
// flashes the wrong theme. Saved choice first, otherwise the device setting.
try {
    var t = localStorage.getItem('kestly.theme');
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
} catch (e) {}
// "Reduce motion" in Monitor's settings: for the whole site, before first paint.
try {
    if (localStorage.getItem('kestly.motion') === 'reduce') document.documentElement.classList.add('reduce-motion');
} catch (e) {}
// "Color blindness" and "High contrast" in the settings: for the whole site too (lib/look.ts).
try {
    var v = localStorage.getItem('kestly.vision');
    if (v === 'protan' || v === 'deutan' || v === 'tritan') document.documentElement.dataset.vision = v;
    if (localStorage.getItem('kestly.contrast') === 'high') document.documentElement.dataset.contrast = 'high';
} catch (e) {}
// A page reached from another Kestly page through the page crossfade
// (@view-transition in styles.css) skips its own entrance animation.
addEventListener('pagereveal', function (e) {
    document.documentElement.classList.toggle('vt-nav', !!e.viewTransition);
});
