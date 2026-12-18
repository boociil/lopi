<?php

namespace Modules\Apresiasi;

use App\Core\Akses;
use App\Core\Modules\MenuBadge;
use App\Model\Umum\Peran;
use Carbon\Carbon;
use Modules\Apresiasi\Models\Appreciate_Data;
use Modules\Apresiasi\Models\Appreciate_Master;

/**
 * Jumlah apresiasi yang menunggu approval (khusus pemegang peran 'appreciate').
 * Logika dipindah apa adanya dari Notif_Controller versi monolith.
 */
class Badge implements MenuBadge
{
    public function __construct(private readonly Akses $akses)
    {
    }

    public function hitung(): array
    {
        $count = 0;

        if ($this->akses->punyaPeran('appreciate')) {
            $satuan_kerja_tahun_kode = [];
            foreach (Peran::get_my_peran_satuan_kerja_kerja_tahun() as $item) {
                if (! in_array($item->parent_id, $satuan_kerja_tahun_kode)) {
                    $satuan_kerja_tahun_kode[] = $item->parent_id;
                }
            }

            $master_id = Appreciate_Master::where('isi_awal', '<=', Carbon::today()->format('Y-m-d'))
                ->where('satuan_kerja_tahun_id', $satuan_kerja_tahun_kode)
                ->orderBy('isi_awal', 'desc')
                ->limit(1)
                ->pluck('id')
                ->all();

            $count = Appreciate_Data::whereIn('master_id', $master_id)->where('status', '0')->count();
        }

        return ['-lopi-appreciate-aproval' => $count];
    }
}
