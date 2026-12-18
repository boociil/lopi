<?php

use Illuminate\Support\Facades\Route;
use Modules\RumahLink\Controllers\Rumah_Link_Controller;

// Route /petugas (dulu berada di routes/modul/jadwal.php).
// Catatan: halaman 'rumah_link' yang dirender controller ini tidak ada di frontend
// sejak versi monolith.
Route::group(
[
    'prefix' => 'petugas',
    'middleware' => ['auth', 'check_maintenance', 'statistik', 'check_satuan_kerja:7600'],
], function () {
    Route::get('/', [Rumah_Link_Controller::class, 'index'])->name('rumah_link-index');
    Route::post('/tambah', [Rumah_Link_Controller::class, 'tambah'])->name('rumah_link-tambah');
    Route::post('/{petugas}/ubah', [Rumah_Link_Controller::class, 'ubah'])->name('rumah_link-ubah');
    Route::post('/{petugas}/hapus', [Rumah_Link_Controller::class, 'hapus'])->name('rumah_link-hapus');
});
