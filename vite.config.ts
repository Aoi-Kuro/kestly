import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    server: { port: 5180 },
    build: {
        rollupOptions: {
            // index.html: the home page (/); craft.html: the builder (/craft);
            // tide.html: Tide, the seat history ("Monitor", /tide); stats.html: one
            // registration in numbers (/stats).
            input: { home: 'index.html', craft: 'craft.html', tide: 'tide.html', stats: 'stats.html' },
        },
    },
});
