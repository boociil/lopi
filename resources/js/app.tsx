import '../css/app.css';

import { createInertiaApp } from '@inertiajs/react';
import { createRoot } from 'react-dom/client';
import { initializeTheme } from './hooks/use-appearance';
import { LoadingProvider } from '@/props/LoadingContext';

const appName ='LOPI';

/**
 * Halaman Inertia dari inti (resources/js/pages) dan dari setiap modul
 * (modules/<Nama>/resources/js/pages). Nama halaman = path setelah "pages/"
 * tanpa ekstensi, mis. Inertia::render('buku/list') mencari
 * modules/Buku/resources/js/pages/buku/list.tsx.
 */
const semuaHalaman: Record<string, () => Promise<unknown>> = {};
for (const [path, muat] of Object.entries({
    ...import.meta.glob('./pages/**/*.tsx'),
    ...import.meta.glob('/modules/*/resources/js/pages/**/*.tsx'),
})) {
    const nama = path.replace(/^.*?\/pages\//, '').replace(/\.tsx$/, '');
    if (semuaHalaman[nama]) {
        console.warn(`Nama halaman ganda: "${nama}" (${path}). Gunakan nama yang unik per modul.`);
    }
    semuaHalaman[nama] = muat;
}

function resolveHalaman(nama: string) {
    const muat = semuaHalaman[nama];
    if (!muat) {
        throw new Error(`Halaman "${nama}" tidak ditemukan di resources/js/pages maupun modules/*/resources/js/pages.`);
    }
    return muat() as Promise<any>;
}

createInertiaApp({
    title: (title) => title ? `${title} - ${appName}` : appName,
    resolve: (name) => resolveHalaman(name),
    setup({ el, App, props }) {
        const root = createRoot(el);

        root.render(<LoadingProvider><App {...props} /></LoadingProvider>);
    },
    progress: {
        color: '#4B5563',
        includeCSS: true,
        showSpinner: true
    },
});

// This will set light / dark mode on load...
initializeTheme();
