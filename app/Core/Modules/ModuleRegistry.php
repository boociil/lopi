<?php

namespace App\Core\Modules;

use App\Core\Akses;
use App\Core\Menu\MenuInti;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Daftar semua modul di folder modules/.
 *
 * Modul ditemukan otomatis: setiap folder modules/<Nama> yang punya module.php.
 * Modul dianggap aktif bila 'aktif' => true di module.php DAN namanya tidak
 * tercantum di config('modules.nonaktif').
 */
class ModuleRegistry
{
    /** @var array<string, Modul>|null */
    private ?array $semua = null;

    public function __construct(private readonly string $folder)
    {
    }

    /** @return array<string, Modul> semua modul, aktif maupun tidak, urut */
    public function semua(): array
    {
        if ($this->semua !== null) {
            return $this->semua;
        }

        $hasil = [];
        foreach (glob($this->folder . '/*/module.php') ?: [] as $file) {
            $modul = Modul::dariFile(dirname($file));
            $hasil[$modul->nama] = $modul;
        }

        uasort($hasil, fn (Modul $a, Modul $b) => [$a->urutan, $a->nama] <=> [$b->urutan, $b->nama]);

        return $this->semua = $hasil;
    }

    /** @return array<string, Modul> hanya modul yang aktif */
    public function aktif(): array
    {
        $nonaktif = array_map('strtolower', config('modules.nonaktif', []));

        $aktif = array_filter(
            $this->semua(),
            fn (Modul $m) => $m->aktif && ! in_array(strtolower($m->nama), $nonaktif, true)
        );

        // Modul yang bergantung pada modul nonaktif ikut dinonaktifkan.
        do {
            $berubah = false;
            foreach ($aktif as $nama => $modul) {
                foreach ($modul->bergantungPada as $dep) {
                    if (! isset($aktif[$dep])) {
                        unset($aktif[$nama]);
                        $berubah = true;
                        break;
                    }
                }
            }
        } while ($berubah);

        return $aktif;
    }

    public function apakahAktif(string $nama): bool
    {
        return isset($this->aktif()[$nama]);
    }

    /**
     * Menu sidebar untuk user saat ini: menu inti + menu setiap modul aktif.
     * Menu modul yang error dilewati (dicatat di log) agar sidebar tetap tampil.
     *
     * @return array<int, array<string, mixed>>
     */
    public function menu(Akses $akses): array
    {
        $items = [];

        foreach (MenuInti::items($akses) as $item) {
            $items[] = $item;
        }

        foreach ($this->aktif() as $modul) {
            if (! $modul->menu) {
                continue;
            }
            try {
                foreach (($modul->menu)($akses) ?? [] as $item) {
                    $item['urutan'] ??= $modul->urutan;
                    $items[] = $item;
                }
            } catch (Throwable $e) {
                Log::error("Menu modul {$modul->nama} gagal dibuat: " . $e->getMessage());
            }
        }

        usort($items, fn ($a, $b) => $a['urutan'] <=> $b['urutan']);

        return array_map([$this, 'keFrontend'], $items);
    }

    /** @return array<string, class-string<MenuBadge>> nama modul => kelas badge */
    public function badges(): array
    {
        $hasil = [];
        foreach ($this->aktif() as $modul) {
            if ($modul->badge) {
                $hasil[$modul->nama] = $modul->badge;
            }
        }

        return $hasil;
    }

    /**
     * Ubah format menu module.php (bahasa Indonesia) ke format yang dipakai
     * komponen sidebar (NavGeneral di resources/js/types).
     */
    private function keFrontend(array $item): array
    {
        $sub = array_map(fn ($s) => array_filter([
            'title' => $s['judul'],
            'href' => $s['href'],
            'badgeRoute' => $s['badge_route'] ?? null,
            'badgeInterval' => $s['badge_interval'] ?? null,
            'badgeOutline' => $s['badge_outline'] ?? null,
            'prefetch' => $s['prefetch'] ?? $item['prefetch'] ?? null,
        ], fn ($v) => $v !== null), $item['sub'] ?? []);

        return array_filter([
            'type' => $sub ? 'group' : 'item',
            'title' => $item['judul'],
            'href' => $item['href'],
            'icon' => $item['ikon'] ?? null,
            'subItems' => $sub ?: null,
            'badgeRoute' => $item['badge_route'] ?? null,
            'badgeInterval' => $item['badge_interval'] ?? null,
            'prefetch' => $item['prefetch'] ?? null,
        ], fn ($v) => $v !== null);
    }
}
