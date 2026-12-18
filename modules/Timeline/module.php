<?php

use App\Core\Akses;

// Timeline kegiatan. Nonaktif sejak versi monolith.
return [
    'nama' => 'Timeline',
    'deskripsi' => 'Timeline kegiatan (nonaktif).',
    'aktif' => false,
    'urutan' => 930,
    'bergantung_pada' => ['RumahLink'],
];
