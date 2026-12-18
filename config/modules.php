<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Modul yang dimatikan
    |--------------------------------------------------------------------------
    |
    | Modul ditemukan otomatis dari folder modules/. Untuk mematikan modul
    | tanpa mengubah kodenya, tulis namanya di MODULES_NONAKTIF pada .env,
    | dipisah koma. Contoh:
    |
    |   MODULES_NONAKTIF=Buku,Kesehatan
    |
    | Menu dan route modul tersebut akan hilang. Setelah mengubah .env di
    | server, jalankan: php artisan optimize:clear
    |
    */

    'nonaktif' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('MODULES_NONAKTIF', ''))
    ))),

];
