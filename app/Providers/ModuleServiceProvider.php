<?php

namespace App\Providers;

use App\Core\Akses;
use App\Core\Modules\ModuleRegistry;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/**
 * Memuat semua modul di folder modules/.
 *
 * Untuk setiap modul AKTIF: alias middleware dan route-nya didaftarkan.
 * Migration dimuat untuk SEMUA modul (aktif maupun tidak), supaya riwayat
 * migration di database tetap utuh walau sebuah modul dimatikan.
 */
class ModuleServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(ModuleRegistry::class, fn () => new ModuleRegistry(base_path('modules')));

        // Akses menyimpan peran user, jadi dibuat ulang setiap request.
        $this->app->scoped(Akses::class);
    }

    public function boot(ModuleRegistry $registry, Router $router): void
    {
        foreach ($registry->semua() as $modul) {
            if ($dir = $modul->folderMigration()) {
                $this->loadMigrationsFrom($dir);
            }
        }

        foreach ($registry->aktif() as $modul) {
            foreach ($modul->middleware as $alias => $kelas) {
                $router->aliasMiddleware($alias, $kelas);
            }

            if (! $this->app->routesAreCached() && ($file = $modul->fileRoute())) {
                Route::middleware('web')->group($file);
            }
        }
    }
}
