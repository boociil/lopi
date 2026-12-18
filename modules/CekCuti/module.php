<?php

use App\Core\Akses;

// Cek cuti pegawai dari SIPECUT.
return [
    'nama' => 'CekCuti',
    'deskripsi' => 'Melihat data cuti pegawai dari SIPECUT.',
    'aktif' => true,
    'urutan' => 20,

    // Bukan angka badge: memanaskan cache data cuti saat sidebar dimuat.
    'badge' => \Modules\CekCuti\Badge::class,

    // Catatan: menu tampil untuk semua pegawai, tetapi route-nya khusus
    // provinsi (check_satuan_kerja:7600). Sama seperti versi monolith.
    'menu' => fn (Akses $akses): array => [[
        'judul' => 'Cek Cuti',
        'href' => '/lopi/cek_cuti',
        'ikon' => 'CalendarCheck',
    ]],
];
