<?php

use App\Core\Akses;

// Toples Apresiasi: pegawai saling mengirim apresiasi per sesi.
return [
    'nama' => 'Apresiasi',
    'deskripsi' => 'Toples Apresiasi antarpegawai dalam satu satuan kerja.',
    'aktif' => true,
    'urutan' => 50,

    'badge' => \Modules\Apresiasi\Badge::class,

    'menu' => function (Akses $akses): array {
        $sub = $akses->punyaPeran('appreciate')
            ? [
                ['judul' => 'Master', 'href' => '/lopi/appreciate/master'],
                ['judul' => 'Kirim', 'href' => '/lopi/appreciate'],
                ['judul' => 'Untukmu', 'href' => '/lopi/appreciate/buka'],
                ['judul' => 'Approval', 'href' => '/lopi/appreciate/aproval'],
                ['judul' => 'Rekap Pegawai', 'href' => '/lopi/appreciate/rekap'],
                ['judul' => 'Baca', 'href' => '/lopi/appreciate/baca'],
            ]
            : [
                ['judul' => 'Kirim', 'href' => '/lopi/appreciate'],
                ['judul' => 'Untukmu', 'href' => '/lopi/appreciate/buka'],
            ];

        return [[
            'judul' => 'Toples Apresiasi',
            'href' => '/lopi/appreciate',
            'ikon' => 'SmilePlus',
            'sub' => $sub,
        ]];
    },
];
