<?php

namespace App\Http\Middleware;

use App\Core\Akses;
use App\Core\Modules\ModuleRegistry;
use App\Model\Umum\Peran;
use App\Model\Umum\Satuan_Kerja_Tahun;
use Illuminate\Http\Request;
use Inertia\Middleware;
use Tighten\Ziggy\Ziggy;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        if($request->isMethod('get')){
            return [
                ...parent::share($request),
                'name' => config('app.name'),
                'auth' => [
                    'user' => $request->user(),
                    'peran' => Peran::get_my_peran(),
                    'satuan_kerja_tahun' => Satuan_Kerja_Tahun::where('tahun', session('tahun_active'))->get(),
                ],
                'tahun_active' => session('tahun_active'),
                'flash' => [
                    'success' => fn () => $request->session()->get('success'),
                    'error' => fn () => $request->session()->get('error'),
                    'info' => fn () => $request->session()->get('info'),
                    // Add other flash message types as needed
                ],
                'ziggy' => fn (): array => [
                    ...(new Ziggy)->toArray(),
                    'location' => $request->url(),
                ],
                // Menu sidebar dari inti + setiap modul aktif (lihat modules/<Nama>/module.php).
                'menu' => fn (): array => $request->user()
                    ? app(ModuleRegistry::class)->menu(app(Akses::class))
                    : [],
                'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
            ];
        }else if($request->isMethod('post')){
            return [
            ];
        }

        return [];
    }
}
