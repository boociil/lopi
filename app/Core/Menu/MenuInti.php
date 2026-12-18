<?php

namespace App\Core\Menu;

use App\Core\Akses;

/**
 * Menu milik inti aplikasi (bukan modul): Beranda, Peran, Pengguna.
 *
 * Nilai 'urutan' menentukan posisi di sidebar bersama menu modul.
 * Daftar urutan yang dipakai ada di modul.md.
 */
class MenuInti
{
    /** @return array<int, array<string, mixed>> */
    public static function items(Akses $akses): array
    {
        $items = [[
            'judul' => 'Beranda',
            'href' => '/lopi/beranda',
            'ikon' => 'LayoutGrid',
            'urutan' => 0,
        ]];

        if ($akses->pegawaiProvinsi() && $akses->superAdmin()) {
            $items[] = [
                'judul' => 'Peran',
                'href' => '/lopi/peran',
                'ikon' => 'LockKeyholeOpen',
                'urutan' => 70,
            ];
        }

        if ($akses->pegawaiProvinsi() && $akses->adminGlobal()) {
            $items[] = [
                'judul' => 'Pengguna',
                'href' => '/lopi/admin/pengguna',
                'ikon' => 'UserRoundCog',
                'urutan' => 80,
            ];
        }

        return $items;
    }
}
