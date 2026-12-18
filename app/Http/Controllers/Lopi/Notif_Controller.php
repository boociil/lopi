<?php

namespace App\Http\Controllers\Lopi;

use App\Core\Modules\ModuleRegistry;
use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Angka badge sidebar: gabungan hasil MenuBadge dari setiap modul aktif.
 *
 * Setiap modul dihitung terpisah. Bila satu modul error, modul lain tetap
 * mengembalikan angkanya (dulu satu error menggagalkan semua badge).
 */
class Notif_Controller extends Controller
{
    public function get_menu_count(ModuleRegistry $registry)
    {
        $hasil = [];

        foreach ($registry->badges() as $modul => $kelas) {
            try {
                $hasil += app($kelas)->hitung();
            } catch (Throwable $e) {
                Log::error("Badge modul {$modul} gagal dihitung: " . $e->getMessage());
            }
        }

        return $hasil;
    }
}
