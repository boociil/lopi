<?php

namespace App\Http\Controllers\Lopi;

use App\Model\Lopi\Sync_Google\Calendar_User;

use App\Http\Controllers\Controller;
use App\Model\Lopi\User_Setting;
use App\Model\Umum\User;
use Illuminate\Support\Facades\Auth;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class Profile_Controller extends Controller
{
    public function index(Request $request)
    {
        $profile_no_wa = User_Setting::where('category', 'profile')
            ->where('key', 'no_wa')
            ->where('username', Auth::user()->username)
            ->first();
        $no_whatsapp = null;
        if($profile_no_wa){
            $no_whatsapp = $profile_no_wa->data;
        }

        $calendar_id = "";
        $Calendar_User = Calendar_User::where('username', Auth::user()->username)
            ->first();
        if($Calendar_User){
            $calendar_id = $Calendar_User->google_calendar_id;
        }

        return Inertia::render('profile', [
                "no_whatsapp" => $no_whatsapp,
                'calendar_id' => $calendar_id,
            ]);
    }


    public function proxy_image($username)
    {
        // Tentukan path cache di storage lokal
        $cachePath = 'image-cache/' . $username;

        // 1. Cek apakah gambar sudah ada di cache lokal
        if (Storage::disk('public')->exists($cachePath)) {
            return response()->file(storage_path('app/public/' . $cachePath));
        }

        // 2. Jika baru-baru ini gagal diambil, jangan coba lagi dulu.
        //    Tanpa ini, setiap tampilan avatar (sidebar, header, kalender)
        //    memicu request ke simpeg yang bisa tertahan sampai timeout.
        $failKey = 'proxy_image_failed:' . $username;
        if (Cache::has($failKey)) {
            return $this->imageNotFound();
        }

        $user = User::where('username', $username)->first();
        if (! $user || empty($user->nip_lama)) {
            Cache::put($failKey, true, now()->addHour());
            return $this->imageNotFound();
        }

        // 3. Ambil gambar dari simpeg (butuh akses VPN/jaringan internal BPS)
        $targetUrl = "https://simpeg.bps.go.id/apis/pegawai/avatar/" . $user->nip_lama;

        try {
            $response = Http::timeout(5)->get($targetUrl);
        } catch (\Throwable $e) {
            // Server tidak bisa menjangkau simpeg (timeout, DNS, VPN, SSL, dll.)
            Log::warning('proxy_image: gagal menghubungi simpeg', [
                'username' => $username,
                'error' => $e->getMessage(),
            ]);
            Cache::put($failKey, true, now()->addMinutes(30));
            return $this->imageNotFound();
        }

        if ($response->failed()) {
            Cache::put($failKey, true, now()->addHour());
            return $this->imageNotFound();
        }

        $imageContent = $response->body();

        // 4. Deteksi MIME type dari isi gambar dan pastikan memang gambar
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mimeType = $finfo->buffer($imageContent);

        if (! is_string($mimeType) || ! str_starts_with($mimeType, 'image/')) {
            Cache::put($failKey, true, now()->addHour());
            return $this->imageNotFound();
        }

        // 5. Simpan ke storage lokal. Kalau gagal (mis. folder tidak bisa
        //    ditulisi), gambar tetap dikirim ke browser.
        try {
            Storage::disk('public')->put($cachePath, $imageContent);
        } catch (\Throwable $e) {
            Log::warning('proxy_image: gagal menyimpan cache avatar', [
                'username' => $username,
                'error' => $e->getMessage(),
            ]);
        }

        // 6. Return gambar beserta MIME type yang benar
        return response($imageContent, 200)
            ->header('Content-Type', $mimeType)
            ->header('Cache-Control', 'public, max-age=31536000'); // Cache browser 1 tahun
    }

    /**
     * Avatar tidak tersedia: frontend akan menampilkan AvatarFallback (inisial).
     * Di-cache browser sebentar agar tidak diminta ulang di setiap halaman.
     */
    private function imageNotFound()
    {
        return response('', 404)->header('Cache-Control', 'public, max-age=1800');
    }
}
