<?php

use App\Core\Akses;

// Halaman kumpulan tautan (link) yang bisa dibagikan.
return [
    'nama' => 'OneTap',
    'deskripsi' => 'Halaman kumpulan tautan.',
    'aktif' => true,
    'urutan' => 10,

    'menu' => fn (Akses $akses): array => $akses->pegawaiProvinsi() ? [[
        'judul' => 'OneTap',
        'href' => '/lopi/onetap',
        'ikon' => 'Link2',
    ]] : [],
];
