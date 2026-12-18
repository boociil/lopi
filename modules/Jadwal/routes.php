<?php

use Illuminate\Support\Facades\Route;
use Modules\Jadwal\Controllers\Jadwal_Controller;


Route::group(
[
    'prefix' => 'jadwal',
    'middleware' => ['auth', 'check_maintenance', 'statistik', 'check_satuan_kerja:7600'],
], function () {
    Route::get('/', [Jadwal_Controller::class, 'index'])->name('jadwal-index');
    Route::post('/', [Jadwal_Controller::class, 'index'])->name('jadwal-index');
    Route::post('/tambah', [Jadwal_Controller::class, 'tambah'])->name('jadwal-tambah');
    Route::post('/{jadwal}/ubah', [Jadwal_Controller::class, 'ubah'])->name('jadwal-ubah');
    Route::post('/{jadwal}/hapus', [Jadwal_Controller::class, 'hapus'])->name('jadwal-hapus');
    Route::post('/{jadwal}/approval/ruang', [Jadwal_Controller::class, 'approval_ruang'])->name('jadwal-approval-ruang');
    Route::post('/{jadwal}/approval/zoom', [Jadwal_Controller::class, 'approval_zoom'])->name('jadwal-approval-zoom');
});

