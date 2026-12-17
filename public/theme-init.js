// Runs before first paint (loaded without defer from <head>) so the page never
// flashes the wrong theme. Saved choice first, otherwise the device setting.
try {
    var t = localStorage.getItem('kestly.theme');
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
} catch (e) {}
