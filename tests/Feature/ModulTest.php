<?php

namespace Tests\Feature;

use App\Core\Modules\MenuBadge;
use App\Core\Modules\Modul;
use App\Core\Modules\ModuleRegistry;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * Menjaga aturan struktur modul (lihat modul.md). Tidak membutuhkan database.
 *
 * Jalankan: php artisan test --filter=ModulTest
 */
class ModulTest extends TestCase
{
    private function registry(): ModuleRegistry
    {
        return $this->app->make(ModuleRegistry::class);
    }

    public function test_setiap_modul_punya_module_php_yang_valid(): void
    {
        $folders = glob(base_path('modules/*'), GLOB_ONLYDIR);
        $this->assertNotEmpty($folders);

        foreach ($folders as $folder) {
            $nama = basename($folder);
            $this->assertFileExists("$folder/module.php", "Modul $nama tidak punya module.php");

            $modul = Modul::dariFile($folder);
            $this->assertSame($nama, $modul->nama, "Nilai 'nama' di modules/$nama/module.php harus sama dengan nama foldernya.");

            foreach ($modul->bergantungPada as $dep) {
                $this->assertArrayHasKey($dep, $this->registry()->semua(), "Modul $nama bergantung pada modul $dep yang tidak ada.");
            }
            foreach ($modul->middleware as $alias => $kelas) {
                $this->assertTrue(class_exists($kelas), "Middleware $alias ($kelas) di modul $nama tidak ditemukan.");
            }
            if ($modul->badge) {
                $this->assertTrue(is_subclass_of($modul->badge, MenuBadge::class), "Badge modul $nama harus mengimplementasikan MenuBadge.");
            }
        }
    }

    public function test_route_modul_aktif_terdaftar(): void
    {
        $actions = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->getActionName())->implode("\n");

        foreach ($this->registry()->aktif() as $modul) {
            if (! $modul->fileRoute()) {
                continue;
            }
            $this->assertStringContainsString(
                "Modules\\{$modul->nama}\\",
                $actions,
                "Route modul {$modul->nama} tidak terdaftar."
            );
        }
    }

    public function test_route_modul_nonaktif_tidak_terdaftar(): void
    {
        $actions = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->getActionName())->implode("\n");
        $nonaktif = array_diff_key($this->registry()->semua(), $this->registry()->aktif());

        foreach ($nonaktif as $modul) {
            $this->assertStringNotContainsString("Modules\\{$modul->nama}\\Controllers\\", $actions);
        }
    }

    public function test_setiap_halaman_inertia_punya_file(): void
    {
        $halaman = [];
        foreach (glob(base_path('resources/js/pages/{,*/,*/*/}*.tsx'), GLOB_BRACE) as $f) {
            $halaman[] = substr($f, strlen(base_path('resources/js/pages/')), -4);
        }
        foreach (glob(base_path('modules/*/resources/js/pages/{,*/,*/*/}*.tsx'), GLOB_BRACE) as $f) {
            $halaman[] = preg_replace('#^.*/resources/js/pages/#', '', substr($f, 0, -4));
        }

        $this->assertSame(
            array_unique($halaman),
            $halaman,
            'Ada nama halaman ganda antara inti dan modul. Nama halaman harus unik.'
        );

        // Halaman yang memang belum ada sejak versi monolith.
        $dikecualikan = ['rumah_link'];

        $files = array_merge(
            glob(base_path('app/{,*/,*/*/,*/*/*/,*/*/*/*/}*.php'), GLOB_BRACE),
            glob(base_path('modules/*/{,*/,*/*/}*.php'), GLOB_BRACE),
        );
        foreach ($files as $file) {
            preg_match_all("/Inertia::render\\(\\s*['\"]([^'\"]+)['\"]/", file_get_contents($file), $m);
            foreach ($m[1] as $nama) {
                if (in_array($nama, $dikecualikan, true)) {
                    continue;
                }
                $this->assertContains($nama, $halaman, "Halaman '$nama' (dipakai di $file) tidak ditemukan.");
            }
        }
    }
}
