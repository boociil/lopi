<?php

use App\Core\Akses;

// Approvement peminjaman Zoom, Ruang, Mobil, dan barang Non-BMN.
return [
    'nama' => 'Pinjam',
    'deskripsi' => 'Peminjaman Zoom, Ruang, Mobil, dan Non-BMN.',
    'aktif' => true,
    'urutan' => 40,

    // Pinjam menulis ke tabel jadwal milik modul Jadwal.
    'bergantung_pada' => ['Jadwal'],

    'badge' => \Modules\Pinjam\Badge::class,

    'menu' => fn (Akses $akses): array => $akses->pegawaiProvinsi() ? [[
        'judul' => 'Approvement',
        'href' => '/lopi/pinjam',
        'ikon' => 'PackageSearch',
        'sub' => [
            ['judul' => 'Zoom', 'href' => '/lopi/pinjam/zoom'],
            ['judul' => 'Ruang', 'href' => '/lopi/pinjam/ruang'],
            ['judul' => 'Mobil', 'href' => '/lopi/pinjam/mobil'],
        ],
    ]] : [],
];
