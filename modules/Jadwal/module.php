<?php

use App\Core\Akses;

// Kalender jadwal kegiatan kantor.
return [
    'nama' => 'Jadwal',
    'deskripsi' => 'Kalender jadwal kegiatan, terhubung dengan Pinjam Zoom/Ruang.',
    'aktif' => true,
    'urutan' => 30,

    // Jadwal memakai Pinjam_Zoom dan Zoom_Service milik modul Pinjam.
    'bergantung_pada' => ['Pinjam'],

    'menu' => fn (Akses $akses): array => $akses->pegawaiProvinsi() ? [[
        'judul' => 'Jadwal',
        'href' => '/lopi/jadwal',
        'ikon' => 'CalendarDays',
    ]] : [],
];
