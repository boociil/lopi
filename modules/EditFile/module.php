<?php

use App\Core\Akses;

// Alat sederhana untuk mengolah file PDF, JPG, dan PNG di browser.
return [
    'nama' => 'EditFile',
    'deskripsi' => 'Edit dan kompres file PDF, JPG, PNG.',
    'aktif' => true,
    'urutan' => 90,

    'menu' => fn (Akses $akses): array => [[
        'judul' => 'Edit File',
        'href' => '/lopi/edit-file/pdf',
        'ikon' => 'FilePenLine',
        'sub' => [
            ['judul' => 'PDF', 'href' => '/lopi/edit-file/pdf'],
            ['judul' => 'JPG', 'href' => '/lopi/edit-file/jpg'],
            ['judul' => 'PNG', 'href' => '/lopi/edit-file/png'],
        ],
    ]],
];
