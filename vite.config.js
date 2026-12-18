import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import laravel, { refreshPaths } from 'laravel-vite-plugin';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
    base:'./',
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.tsx'],
            // Muat ulang browser juga saat file PHP modul berubah.
            refresh: [...refreshPaths, 'modules/**/*.php'],
        }),
        react(),
        tailwindcss(),
    ],
    esbuild: {
        jsx: 'automatic',
    },
    resolve: {
        alias: {
            '@modules': resolve(__dirname, 'modules'),
            'ziggy-js': resolve(__dirname, 'vendor/tightenco/ziggy'),
        },
    },
});
