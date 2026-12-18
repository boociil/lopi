<?php

namespace App\Core\Modules;

/**
 * Penghitung angka badge di sidebar untuk satu modul.
 *
 * Kunci hasil adalah href menu dengan '/' diganti '-',
 * mis. '/lopi/pinjam/zoom' menjadi '-lopi-pinjam-zoom'.
 */
interface MenuBadge
{
    /** @return array<string, int> */
    public function hitung(): array;
}
