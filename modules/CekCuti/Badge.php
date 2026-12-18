<?php

namespace Modules\CekCuti;

use App\Core\Modules\MenuBadge;
use GuzzleHttp\Client;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Throwable;

/**
 * Tidak menghasilkan angka badge. Dipanggil saat sidebar dimuat untuk
 * memanaskan cache data cuti dari SIPECUT, agar halaman Cek Cuti cepat.
 * Dipindah apa adanya dari Notif_Controller versi monolith.
 */
class Badge implements MenuBadge
{
    public function hitung(): array
    {
        $nip_lama = Auth::user()->nip_lama;

        try {
            Cache::flexible('cuti_' . $nip_lama, [2 * 60 * 60, 6 * 60 * 60], function () use ($nip_lama) {
                $response = (new Client())->get('https://sipecut.bps.go.id/api/v1/cuti_rwusul/bynip/id/' . $nip_lama);

                if ($response->getStatusCode() == 200) {
                    $return_data = [];
                    $data = json_decode($response->getBody(), true);
                    foreach ($data['data'] as $item) {
                        $return_data[] = [
                            'p_id' => $item['p_id'],
                            'p_niplama' => $item['p_niplama'],
                            'p_nmcuti' => $item['p_nmcuti'],
                            'p_jmlcuti' => $item['p_jmlcuti'],
                            'p_tglmulai' => $item['p_tglmulai'],
                            'p_tglselesai' => $item['p_tglselesai'],
                            'p_statuslabel' => $item['p_statuslabel'],
                        ];
                    }

                    return $return_data;
                }
            });
        } catch (Throwable $e) {
            // Sama seperti sebelumnya: kegagalan SIPECUT tidak mengganggu sidebar.
        }

        return [];
    }
}
