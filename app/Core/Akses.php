<?php

namespace App\Core;

use App\Model\Umum\Peran;
use App\Model\Umum\Satuan_Kerja_Tahun;
use App\Model\Umum\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;

/**
 * Satu tempat untuk aturan "siapa boleh apa" yang dipakai menu modul.
 *
 * Logikanya sama persis dengan sidebar versi monolith, sehingga menu yang
 * tampil tidak berubah. Data peran disimpan sementara, dan otomatis dimuat
 * ulang bila user atau tahun aktif berubah.
 */
class Akses
{
    public const KODE_PROVINSI = '7600';

    private ?Collection $peran = null;
    private ?Collection $satuanKerjaTahun = null;
    private ?string $kunci = null;

    /** Kosongkan cache bila user atau tahun aktif sudah berbeda. */
    private function segarkan(): void
    {
        $kunci = Auth::id() . '|' . session('tahun_active');
        if ($kunci !== $this->kunci) {
            $this->kunci = $kunci;
            $this->peran = null;
            $this->satuanKerjaTahun = null;
        }
    }

    public function user(): ?User
    {
        return Auth::user();
    }

    public function login(): bool
    {
        return Auth::check();
    }

    /** Peran user pada tahun aktif (termasuk peran tanpa tahun). */
    public function peran(): Collection
    {
        $this->segarkan();

        return $this->peran ??= collect($this->login() ? Peran::get_my_peran() : []);
    }

    /** Satuan kerja pada tahun aktif. */
    public function satuanKerjaTahun(): Collection
    {
        $this->segarkan();

        return $this->satuanKerjaTahun ??= Satuan_Kerja_Tahun::where('tahun', session('tahun_active'))->get();
    }

    /** Punya peran apa pun di satuan kerja dengan kode tertentu (tahun aktif). */
    public function anggotaSatuanKerja(string $kode): bool
    {
        $satker = $this->satuanKerjaTahun()->firstWhere('kode_satuan_kerja', $kode);

        return $satker !== null && $this->peran()->contains('parent_id', $satker->id);
    }

    /** Pegawai BPS Provinsi (7600). Dulu `have_7600` di sidebar. */
    public function pegawaiProvinsi(): bool
    {
        return $this->anggotaSatuanKerja(self::KODE_PROVINSI);
    }

    /** Punya peran dengan nama tertentu, mis. 'appreciate', 'zoom', 'mobil'. */
    public function punyaPeran(string $nama): bool
    {
        return $this->peran()->contains('peran', $nama);
    }

    /** Admin global (tipe_peran global, peran admin), dengan atau tanpa tahun. */
    public function adminGlobal(): bool
    {
        return $this->peran()->contains(
            fn ($p) => $p->tipe_peran === 'global' && $p->peran === 'admin'
        );
    }

    /** Super admin: admin global tanpa tahun. */
    public function superAdmin(): bool
    {
        return $this->peran()->contains(
            fn ($p) => $p->tipe_peran === 'global' && $p->peran === 'admin' && $p->tahun === null
        );
    }
}
