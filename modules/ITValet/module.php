<?php

use App\Core\Akses;

// IT-Valet: aset TI. Nonaktif sejak versi monolith.
// Catatan: model-modelnya memakai laravel/scout yang tidak terpasang,
// dan route-nya merujuk kelas Livewire yang tidak ada. Perlu diperbaiki
// sebelum dinyalakan.
return [
    'nama' => 'ITValet',
    'deskripsi' => 'Manajemen aset TI (nonaktif, belum selesai).',
    'aktif' => false,
    'urutan' => 920,
    'bergantung_pada' => ['Timeline'],
];
