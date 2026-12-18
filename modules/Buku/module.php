<?php

use App\Core\Akses;

// Peminjaman buku perpustakaan kantor. Khusus pegawai BPS Provinsi.
return [
    'nama' => 'Buku',
    'deskripsi' => 'Katalog dan peminjaman buku perpustakaan kantor.',
    'aktif' => true,
    'urutan' => 100,

    'middleware' => [
        'auth_admin_buku' => \Modules\Buku\Middleware\Auth_Admin_Buku::class,
        'auth_super_admin_buku' => \Modules\Buku\Middleware\Auth_Super_Admin_Buku::class,
    ],

    'menu' => function (Akses $akses): array {
        if (! $akses->pegawaiProvinsi()) {
            return [];
        }

        $sub = [['judul' => 'List Buku', 'href' => '/lopi/buku']];

        if (in_array($akses->user()->role_buku ?? 'umum', ['admin_buku', 'super_admin'], true)) {
            // Badge "Pinjaman Buku" diperbarui sendiri lewat endpoint ringan,
            // terpisah dari /notif/count.
            $sub[] = [
                'judul' => 'Pinjaman Buku',
                'href' => '/lopi/buku/master',
                'badge_route' => 'buku-notif-count',
                'badge_interval' => 180,
                'badge_outline' => true,
            ];
            $sub[] = ['judul' => 'Master Buku', 'href' => '/lopi/buku/manajemen'];
            $sub[] = ['judul' => 'Manajemen Admin', 'href' => '/lopi/buku/admin'];
        }

        return [[
            'judul' => 'Buku',
            'href' => '/lopi/buku',
            'ikon' => 'BookOpen',
            // Data buku sering berubah, jadi jangan memakai cache prefetch Inertia.
            'prefetch' => false,
            'sub' => $sub,
        ]];
    },
];
