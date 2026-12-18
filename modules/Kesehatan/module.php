<?php

use App\Core\Akses;

// Catatan kesehatan pegawai.
return [
    'nama' => 'Kesehatan',
    'deskripsi' => 'Catatan kesehatan pegawai.',
    'aktif' => true,
    'urutan' => 60,

    'menu' => fn (Akses $akses): array => $akses->pegawaiProvinsi() ? [[
        'judul' => 'Kesehatan',
        'href' => '/lopi/kesehatan',
        'ikon' => 'Hospital',
    ]] : [],
];
