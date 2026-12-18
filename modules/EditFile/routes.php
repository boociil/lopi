<?php

use Illuminate\Support\Facades\Route;
use Modules\EditFile\Controllers\Edit_File_Controller;

Route::group(
[
    'prefix' => 'edit-file',
    'middleware' => ['auth', 'check_maintenance', 'statistik'],
], function () {
    Route::get('/', [Edit_File_Controller::class, 'pdf'])->name('edit-file-index');
    Route::get('/pdf', [Edit_File_Controller::class, 'pdf'])->name('edit-file-pdf');
    Route::get('/jpg', [Edit_File_Controller::class, 'jpg'])->name('edit-file-jpg');
    Route::get('/png', [Edit_File_Controller::class, 'png'])->name('edit-file-png');
});
