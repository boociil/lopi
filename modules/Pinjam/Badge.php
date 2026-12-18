<?php

namespace Modules\Pinjam;

use App\Core\Akses;
use App\Core\Modules\MenuBadge;
use Modules\Jadwal\Models\Jadwal;
use Modules\Pinjam\Models\Pinjam_Mobil;
use Modules\Pinjam\Models\Pinjam_Zoom;

/**
 * Jumlah peminjaman yang menunggu persetujuan, sesuai peran approver.
 * Logika dipindah apa adanya dari Notif_Controller versi monolith.
 */
class Badge implements MenuBadge
{
    public function __construct(private readonly Akses $akses)
    {
    }

    public function hitung(): array
    {
        $jadwal = 0;
        $zoom = 0;
        $mobil = 0;

        if ($this->akses->punyaPeran('ruang') || $this->akses->punyaPeran('zoom')) {
            $jadwal = Jadwal::where('status', 'menunggu')->count();
        }
        if ($this->akses->punyaPeran('zoom')) {
            $zoom = Pinjam_Zoom::where('status', 'menunggu')->count();
        }
        if ($this->akses->punyaPeran('mobil')) {
            $mobil = Pinjam_Mobil::where('status', 'menunggu')->count();
        }

        return [
            '-lopi-pinjam-jadwal' => $jadwal,
            '-lopi-pinjam-mobil' => $mobil,
            '-lopi-pinjam-ruang' => 0, // belum dihitung, sama seperti versi monolith
            '-lopi-pinjam-zoom' => $zoom,
        ];
    }
}
