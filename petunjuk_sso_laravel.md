# Petunjuk SSO BPS Baru — Laravel / PHP

> **Baca [`petunjuk_sso.md`](./petunjuk_sso.md) terlebih dahulu.** Dokumen ini
> hanya berisi langkah implementasi untuk Laravel. Semua aturan keamanan,
> endpoint, kontrak klaim, dan checklist ada di dokumen umum.
>
> Target: Laravel 10/11/12, PHP 8.2+.

## 0. Ringkasan yang harus dilakukan AI

1. Cari login/auth yang sudah ada.
2. Jangan membuat halaman login baru jika sudah ada; ubah tombol/action-nya.
3. Tambahkan konfigurasi SSO baru di `.env` + `config/services.php`.
4. Tambahkan route start, callback, dan logout.
5. Implementasikan controller dengan authorization code + PKCE + state.
6. Cocokkan `preferred_username` ke user lokal yang aktif.
7. Perbarui halaman login dan CSP bila perlu.
8. Uji dan jalankan `php artisan route:list`, build frontend, serta test.

---

## 1. Inventarisasi login yang sudah ada

Cari dengan perintah berikut:

```bash
rg -n "login|sso|auth" routes app/Http/Controllers resources/js/pages resources/views | head -100
php artisan route:list | grep -Ei "login|sso|logout"
```

Yang perlu diketahui:

- Route login saat ini dan nama route-nya.
- Halaman login: Blade (`resources/views/auth/...`) atau Inertia
  (`resources/js/pages/auth/...`).
- Tombol login dan target form/action.
- Middleware auth yang melindungi route aplikasi.
- Model user dan kolom identitas (`username`, `active`, role).
- Apakah aplikasi memakai pemilihan tahun/unit kerja di login.

Jika login sudah ada:

- Pertahankan tampilan dan validasi yang sudah ada.
- Ganti hanya target tombol login utama ke route SSO baru.
- Jangan menambahkan form password kalau aplikasi memang full SSO.

Jika belum ada:

- Buat halaman login minimal dengan satu tombol **Login SSO BPS**.
- Tidak perlu form email/password.
- Tambahkan halaman error yang menampilkan pesan umum.

---

## 2. Environment

### 2.1 Nama variabel yang dipakai

Tambahkan ke `.env` (contoh, bukan secret asli):

```dotenv
SSO_BASE_URL=https://accounts.bps.go.id
SSO_REALM=pegawai
SSO_CLIENT_ID=isi-client-id
SSO_CLIENT_SECRET=isi-client-secret
SSO_REDIRECT_URI=https://aplikasi.bps.go.id/auth/sso/callback
SSO_SCOPE="openid profile email"
SSO_POST_LOGOUT_REDIRECT_URI=https://aplikasi.bps.go.id/login
```

Tambahkan juga placeholder kosong ke `.env.example`:

```dotenv
SSO_BASE_URL=
SSO_REALM=
SSO_CLIENT_ID=
SSO_CLIENT_SECRET=
SSO_REDIRECT_URI=
SSO_SCOPE=
SSO_POST_LOGOUT_REDIRECT_URI=
```

Aturan:

- Jangan commit `.env`.
- Jangan menaruh secret di JavaScript/Inertia props.
- `SSO_REDIRECT_URI` harus sama persis dengan yang didaftarkan di SSO.
- Untuk lokal, daftarkan redirect lokal terpisah.

### 2.2 Pemetaan dari nama variabel lama

Jika aplikasi lama sudah memakai nama variabel lain (misalnya `*_new`), petakan
ke nama kanonik agar kode baru tidak bergantung pada nama lama:

| Nama lama | Nama kanonik baru | Catatan |
|---|---|---|
| `SSO_Url_new` | `SSO_BASE_URL` | Nilai harus `https://accounts.bps.go.id` |
| `SSO_Realm_new` | `SSO_REALM` | Nilai harus `pegawai` |
| `Client_Id_new` | `SSO_CLIENT_ID` | Jangan hardcode |
| `Client_Secret_new` | `SSO_CLIENT_SECRET` | Server-side saja |
| `Client_URL_new` | `SSO_REDIRECT_URI` | Harus persis dengan yang didaftarkan |
| `SSO_Scope_new` | `SSO_SCOPE` | Scope aktual harus dikonfirmasi |

Rekomendasi: migrasikan ke nama kanonik di atas, lalu hapus variabel lama
setelah kode lama dihapus. Jika belum bisa migrasi, buat alias di
`config/services.php` (lihat bawah) agar kode baru tidak bergantung pada nama
lama.

> **Penting:** pastikan nilai production bukan `localhost`, dan jangan mengubah
> path callback tanpa mendaftarkan ulang redirect URI ke pengelola SSO.

Jalankan setelah mengubah env:

```bash
php artisan config:clear
php artisan config:cache   # di production
```

---

## 3. Konfigurasi `config/services.php`

Tambahkan:

```php
'sso' => [
    'base_url' => env('SSO_BASE_URL', 'https://accounts.bps.go.id'),
    'realm' => env('SSO_REALM', 'pegawai'),
    'client_id' => env('SSO_CLIENT_ID'),
    'client_secret' => env('SSO_CLIENT_SECRET'),
    'redirect_uri' => env('SSO_REDIRECT_URI'),
    'scope' => env('SSO_SCOPE', 'openid profile email'),
    'post_logout_redirect_uri' => env('SSO_POST_LOGOUT_REDIRECT_URI'),
],
```

Untuk kompatibilitas dengan konfigurasi lama sementara, boleh pakai fallback:

```php
'base_url' => env('SSO_BASE_URL', env('SSO_Url_new', 'https://accounts.bps.go.id')),
'realm' => env('SSO_REALM', env('SSO_Realm_new', 'pegawai')),
'client_id' => env('SSO_CLIENT_ID', env('Client_Id_new')),
'client_secret' => env('SSO_CLIENT_SECRET', env('Client_Secret_new')),
'redirect_uri' => env('SSO_REDIRECT_URI', env('Client_URL_new')),
```

Setelah stabil, hapus fallback dan variabel lama.

---

## 4. Route

Untuk aplikasi baru, gunakan pola ini:

```php
use App\Http\Controllers\Auth\SsoController;

Route::get('/login', [SsoController::class, 'showLogin'])->name('login');

Route::get('/auth/sso', [SsoController::class, 'redirectToProvider'])
    ->name('sso.start');

Route::get('/auth/sso/callback', [SsoController::class, 'callback'])
    ->name('sso.callback');

Route::post('/logout', [SsoController::class, 'logout'])
    ->middleware('auth')
    ->name('logout');
```

Aturan route:

- `sso.callback` **tidak boleh** memakai middleware `auth`, karena pengguna
  belum login saat callback.
- `sso.start` juga harus bisa diakses tamu.
- Jangan memakai route `/login` untuk callback.
- Jika aplikasi sudah punya route `logout`, ubah handler-nya, jangan membuat
  route duplikat.

### 4.1 Kompatibilitas dengan route gabungan yang sudah terdaftar

Sebagian aplikasi lama memakai satu route gabungan:

```php
Route::get('/sso', [SsoController::class, 'handle'])->name('sso');
```

Route ini menangani dua kondisi:

- tanpa `code` → redirect ke SSO;
- dengan `code` → tukar token dan login.

Jika redirect URI lama sudah didaftarkan dengan path tersebut, **jangan langsung
mengganti path-nya**. Pilihan aman:

1. Pertahankan path lama sebagai callback/start (kompatibel), lalu rapikan
   controller-nya.
2. Atau daftarkan `/auth/sso/callback` ke pengelola SSO lebih dulu, baru ubah
   route.

Jika memakai pola route terpisah, tombol login harus menunjuk ke `sso.start`,
bukan langsung ke callback.

---

## 5. Controller lengkap (native Laravel HTTP client)

Contoh ini tidak membutuhkan package SSO eksternal. Sesuaikan namespace model
dengan aplikasi.

```php
<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Model\Umum\User; // sesuaikan dengan model user aplikasi
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\View\View;

class SsoController extends Controller
{
    private function cfg(string $key): string
    {
        $value = config('services.sso.' . $key);

        if (!is_string($value) || $value === '') {
            throw new \RuntimeException("Konfigurasi SSO '{$key}' belum diisi.");
        }

        return $value;
    }

    /** @return array{authorize:string,token:string,userinfo:string,logout:string} */
    private function endpoints(): array
    {
        $base = rtrim($this->cfg('base_url'), '/');
        $realm = $this->cfg('realm');
        $prefix = "{$base}/realms/{$realm}/protocol/openid-connect";

        return [
            'authorize' => "{$prefix}/auth",
            'token' => "{$prefix}/token",
            'userinfo' => "{$prefix}/userinfo",
            'logout' => "{$prefix}/logout",
        ];
    }

    /**
     * WAF SSO baru menolak request server yang terlihat seperti bot.
     * Kirim header browser-like untuk request token/userinfo.
     */
    private function browserHeaders(): array
    {
        return [
            'User-Agent' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) '
                . 'AppleWebKit/537.36 (KHTML, like Gecko) '
                . 'Chrome/142.0.0.0 Safari/537.36',
            'Accept' => 'application/json, text/plain, */*',
        ];
    }

    public function showLogin(): View
    {
        // Aplikasi baru: return view('auth.login');
        // Jika memakai Inertia: return Inertia::render('auth/login', [...]);
        return view('auth.login');
    }

    public function redirectToProvider(Request $request): RedirectResponse
    {
        $state = Str::random(40);
        $verifier = Str::random(64);
        $challenge = rtrim(
            strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'),
            '='
        );

        $request->session()->put('sso_state', $state);
        $request->session()->put('sso_verifier', $verifier);

        $returnTo = $this->safeReturnPath($request->query('redirect'));
        $request->session()->put('sso_return_to', $returnTo);

        // Khusus aplikasi yang memakai tahun aktif:
        if ($request->filled('tahun')) {
            $request->session()->put(
                'tahun_active',
                $request->string('tahun')->toString()
            );
        }

        $query = http_build_query([
            'client_id' => $this->cfg('client_id'),
            'redirect_uri' => $this->cfg('redirect_uri'),
            'response_type' => 'code',
            'scope' => $this->cfg('scope'),
            'state' => $state,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986);

        return redirect()->away($this->endpoints()['authorize'] . '?' . $query);
    }

    public function callback(Request $request): RedirectResponse
    {
        $expectedState = (string) $request->session()->pull('sso_state', '');
        $verifier = (string) $request->session()->pull('sso_verifier', '');
        $state = (string) $request->query('state', '');
        $code = (string) $request->query('code', '');

        if ($code === '' || $state === '' || $expectedState === ''
            || !hash_equals($expectedState, $state) || $verifier === '') {
            Log::warning('SSO callback ditolak: code/state/verifier tidak valid');

            return redirect()->route('login')->withErrors([
                'sso' => 'Sesi login SSO tidak valid. Silakan coba lagi.',
            ]);
        }

        try {
            $tokenResponse = Http::asForm()
                ->withBasicAuth($this->cfg('client_id'), $this->cfg('client_secret'))
                ->withHeaders($this->browserHeaders())
                ->timeout(20)
                ->post($this->endpoints()['token'], [
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                    'redirect_uri' => $this->cfg('redirect_uri'),
                    'code_verifier' => $verifier,
                ]);

            if (!$tokenResponse->successful()) {
                Log::warning('SSO token exchange gagal', [
                    'status' => $tokenResponse->status(),
                    'body' => Str::limit($tokenResponse->body(), 500),
                ]);

                throw new \RuntimeException('Token exchange gagal.');
            }

            $token = $tokenResponse->json();
            $accessToken = $token['access_token'] ?? null;

            if (!is_string($accessToken) || $accessToken === '') {
                throw new \RuntimeException('Access token tidak ditemukan.');
            }
        } catch (\Throwable $e) {
            Log::error('SSO token exchange error', [
                'message' => $e->getMessage(),
            ]);

            return redirect()->route('login')->withErrors([
                'sso' => 'Login SSO gagal. Silakan coba lagi.',
            ]);
        }

        try {
            $userinfoResponse = Http::withToken($accessToken)
                ->withHeaders($this->browserHeaders())
                ->timeout(20)
                ->get($this->endpoints()['userinfo']);

            if (!$userinfoResponse->successful()) {
                Log::warning('SSO userinfo gagal', [
                    'status' => $userinfoResponse->status(),
                    'body' => Str::limit($userinfoResponse->body(), 500),
                ]);

                throw new \RuntimeException('Userinfo gagal.');
            }

            $claims = $userinfoResponse->json();
            $username = $claims['preferred_username'] ?? null;

            if (!is_string($username) || $username === '') {
                throw new \RuntimeException('preferred_username tidak ada.');
            }
        } catch (\Throwable $e) {
            Log::error('SSO userinfo error', ['message' => $e->getMessage()]);

            return redirect()->route('login')->withErrors([
                'sso' => 'Login SSO gagal. Silakan coba lagi.',
            ]);
        }

        $user = User::query()
            ->where('username', $username)
            ->first();

        if (!$user) {
            Log::warning('SSO user tidak ditemukan', ['username' => $username]);

            return redirect()->route('login')->withErrors([
                'sso' => 'Akun ini tidak memiliki akses ke aplikasi.',
            ]);
        }

        if ((int) $user->active !== 1) {
            Log::warning('SSO user nonaktif', ['username' => $username]);

            return redirect()->route('login')->withErrors([
                'sso' => 'Akun ini tidak aktif.',
            ]);
        }

        $this->updateProfileFromClaims($user, $claims);
        $user->save();

        Auth::login($user, true);
        $request->session()->regenerate();
        $request->session()->put('sso_id_token', $token['id_token'] ?? null);

        $returnTo = $this->safeReturnPath(
            $request->session()->pull('sso_return_to', '/')
        );

        return redirect()->to($returnTo);
    }

    public function logout(Request $request): RedirectResponse
    {
        // Jika ingin federated logout, ambil id_token SEBELUM invalidate.
        // $idToken = $request->session()->pull('sso_id_token');

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }

    private function updateProfileFromClaims(User $user, array $claims): void
    {
        // Sesuaikan nama field lokal dengan skema aplikasi.
        $map = [
            'name' => 'nama',
            'nip' => 'nip',
            'nip-lama' => 'nip_lama',
            'foto' => 'foto_url',
            'jabatan' => 'jabatan',
            'golongan' => 'golongan',
        ];

        foreach ($map as $claim => $field) {
            $value = $claims[$claim] ?? null;

            if (is_string($value) && $value !== '') {
                $user->{$field} = $value;
            }
        }
    }

    private function safeReturnPath(?string $value): string
    {
        if (!is_string($value) || $value === ''
            || !str_starts_with($value, '/')
            || str_starts_with($value, '//')
            || str_contains($value, '\\')
            || preg_match('/[\x00-\x1F]/', $value) === 1) {
            return '/';
        }

        return $value;
    }
}
```

Catatan penting:

- `Auth::login()` lalu `session()->regenerate()` menjaga data sesi tetapi
  mengganti ID sesi.
- `preferred_username` adalah kunci login; jangan memakai email.
- `updateProfileFromClaims` opsional. Jangan gagal login hanya karena `nip`
  tidak ada.
- Jika memakai `client_secret_post`, hapus `withBasicAuth()` dan tambahkan
  `client_id` + `client_secret` ke body. Jangan kirim dua-duanya.
- Jangan memakai `env()` langsung di controller production; gunakan
  `config()`.
- Jika butuh federated logout, tambahkan setelah test bahwa client SSO
  mendukung `post_logout_redirect_uri`.

---

## 6. Halaman login

### 6.1 Jika aplikasi memakai Blade

Buat `resources/views/auth/login.blade.php`:

```blade
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Login</title>
</head>
<body>
    <main style="max-width: 420px; margin: 10vh auto; font-family: sans-serif;">
        <h1>Login Aplikasi</h1>

        @if ($errors->any())
            <p style="color: #b00020;">{{ $errors->first() }}</p>
        @endif

        <a href="{{ route('sso.start') }}"
           style="display:inline-block; padding:12px 20px; background:#1f6feb; color:#fff; text-decoration:none; border-radius:8px;">
            Login SSO BPS
        </a>
    </main>
</body>
</html>
```

Jika aplikasi memakai pemilihan tahun/unit kerja, letakkan form kecil di atas
tombol dan kirim sebagai query ke `sso.start`:

```blade
<form method="GET" action="{{ route('sso.start') }}">
    <label for="tahun">Tahun</label>
    <select name="tahun" id="tahun">
        @foreach ($tahunArray as $tahun)
            <option value="{{ $tahun }}">{{ $tahun }}</option>
        @endforeach
    </select>
    <button type="submit">Login SSO BPS</button>
</form>
```

### 6.2 Jika aplikasi memakai Inertia/React

Cari halaman login (umumnya di `resources/js/pages/auth/`), lalu:

1. Hapus form/tombol SSO lama jika ada.
2. Jadikan tombol SSO baru sebagai primary action.
3. Pertahankan dropdown tahun/unit kerja jika masih dipakai.
4. Arahkan ke route start SSO, misalnya `sso.start`, atau ke path lama yang
   redirect URI-nya sudah terdaftar.

Contoh:

```tsx
import { Link } from '@inertiajs/react';
import { Button } from '@/components/ui/button';

<Button asChild className="w-full">
    <Link href={route('sso.start', { tahun: data.tahun })}>
        Login SSO BPS
    </Link>
</Button>
```

Jangan memakai `fetch`/axios untuk memulai login; cukup navigasi biasa agar
cookie session dan redirect SSO bekerja normal.

---

## 7. Middleware dan sesi

Pastikan:

- Route callback tidak berada di grup middleware `auth`.
- Middleware auth mengarahkan tamu ke `route('login')`.
- Jika aplikasi memakai `tahun_active`, set sebelum redirect SSO dan
  pastikan nilainya bertahan setelah `session()->regenerate()`.
- Session driver production harus persisten (database/redis/file), bukan
  `array`.
- Cookie sesi production: `Secure`, `HttpOnly`, `SameSite=Lax`.
- Jika di balik reverse proxy, konfigurasikan `TrustProxies` dan `APP_URL`
  dengan benar.

Contoh middleware auth Laravel standar sudah cukup; jangan menambahkan
pengecekan yang membuat callback ikut terblokir.

---

## 8. Model dan skema user

### 8.1 Aplikasi baru

Rekomendasi kolom:

```php
Schema::table('users', function (Blueprint $table) {
    $table->string('sso_sub')->nullable()->unique()->after('username');
});
```

Saat login:

1. Cari `username = preferred_username`.
2. Jika ketemu, isi `sso_sub` bila masih kosong.
3. Jika tidak ketemu dan auto-provision diizinkan, buat user nonaktif.
4. Jangan menyimpan password dari SSO.

### 8.2 Aplikasi dengan skema user yang sudah ada

Jika aplikasi sudah punya tabel user, jangan memaksakan kolom baru. Periksa
dulu:

- kolom username/identitas yang dipakai login;
- kolom status aktif;
- kolom role/permission;
- field profil yang ingin diisi dari klaim SSO.

Pencocokan `preferred_username` ke kolom username yang ada biasanya sudah
cukup. Tambahkan kolom `sso_sub` hanya jika aplikasi butuh kunci stabil
tambahan dan sudah disiapkan migrasinya. Jangan menambah kolom baru tanpa
koordinasi.

---

## 9. Penerapan pada aplikasi Laravel yang sudah berjalan

Sebelum mengubah kode, inventarisasi area berikut:

| Area | Yang dicari |
|---|---|
| Route | Route login, logout, dan callback yang sudah ada |
| Controller/provider | Implementasi SSO lama atau package yang dipakai |
| Halaman login | Blade (`resources/views/auth/...`) atau Inertia (`resources/js/pages/auth/...`) |
| Middleware | Middleware `auth` dan pengecekan tambahan (tahun/unit kerja) |
| CSP | Directive `form-action`/`connect-src` yang menyebut host SSO |
| Environment | Nama variabel SSO lama dan nilai redirect URI yang terdaftar |

Langkah penerapan:

1. **Jadikan SSO baru satu-satunya tombol login.**
   - Hapus form/tombol SSO lama setelah cutover disetujui.
   - Ubah label tombol baru menjadi "Login SSO BPS".
2. **Route:**
   - Jika path callback lama sudah terdaftar, pertahankan path itu sebagai
     start+callback atau daftarkan path baru sebelum mengubahnya.
   - Jangan menghapus route lama sebelum migrasi stabil.
3. **Kode provider (jika memakai package):**
   - Pastikan base URL memakai `{SSO_BASE_URL}/realms/{realm}` (bukan
     `/auth/realms/...`).
   - Header `User-Agent` + `Accept` browser-like wajib dipertahankan untuk
     menghindari 403 Cloudflare.
   - Scope sebaiknya dibaca dari config, bukan hardcode.
4. **Controller:**
   - Cocokkan `preferred_username`, bukan email.
   - Perlakukan klaim `nip`, `nip-lama`, `foto`, `jabatan`, `golongan` sebagai
     opsional.
   - Gunakan `Auth::login()` + `session()->regenerate()`.
5. **Session:**
   - Jika aplikasi memakai `tahun_active` atau konteks serupa, set sebelum
     redirect SSO.
   - Callback tidak boleh terkena middleware yang mewajibkan konteks tersebut.
6. **CSP:**
   - Jika memakai form submit ke SSO, tambahkan `https://accounts.bps.go.id`
     ke `form-action`. Jika hanya redirect lewat anchor, tetap audit CSP.
7. **Setelah cutover:**
   - Hapus controller/route/tombol SSO lama.
   - Hapus variabel environment lama.
   - Ganti nama variabel lama menjadi nama kanonik agar tidak membingungkan.

### 9.1 Jika memakai package `cloudwalkerid/jkd-sso`

Provider bawaan package memakai path lama `.../auth/realms/...`. Buat subclass
yang menimpa base URL:

```php
protected function getBaseUrlWithRealm()
{
    return rtrim($this->authServerUrl, '/') . '/realms/' . $this->realm;
}
```

Ini wajib agar sesuai SSO baru. Jangan kembali ke provider asli tanpa override
tersebut.

Pastikan dependency tersedia:

```bash
composer require cloudwalkerid/jkd-sso:dev-master
```

Namun untuk aplikasi baru, implementasi native HTTP di bagian 5 lebih mudah
dirawat dan tidak bergantung pada package `dev-master`.

---

## 10. Contoh test Laravel

Tambahkan feature test dengan `Http::fake()`:

```php
use Illuminate\Support\Facades\Http;

it('menolak callback dengan state salah', function () {
    $this->withSession([
        'sso_state' => 'state-asli',
        'sso_verifier' => 'verifier-asli',
    ])->get('/auth/sso/callback?code=abc&state=state-palsu')
        ->assertRedirect('/login');
});

it('login sukses dengan user aktif', function () {
    Http::fake([
        'accounts.bps.go.id/*/protocol/openid-connect/token' => Http::response([
            'access_token' => 'token-palsu',
            'id_token' => 'id-token-palsu',
        ]),
        'accounts.bps.go.id/*/protocol/openid-connect/userinfo' => Http::response([
            'sub' => 'sub-1',
            'preferred_username' => 'useraktif',
            'name' => 'User Aktif',
        ]),
    ]);

    // Buat user aktif di database test terlebih dahulu.
    $this->withSession([
        'sso_state' => 'state-asli',
        'sso_verifier' => 'verifier-asli',
        'sso_return_to' => '/dashboard',
    ])->get('/auth/sso/callback?code=abc&state=state-asli')
        ->assertRedirect('/dashboard');

    $this->assertAuthenticated();
});
```

Sesuaikan path dan model dengan aplikasi. Jangan memanggil SSO asli di test
otomatis.

---

## 11. Checklist Laravel

- [ ] `.env.example` berisi variabel SSO baru tanpa secret.
- [ ] `config/services.php` memakai `config()`, bukan `env()` di controller.
- [ ] Route callback publik.
- [ ] `php artisan route:list` menampilkan start/callback/logout.
- [ ] Halaman login hanya menampilkan tombol SSO baru (setelah cutover).
- [ ] `state` + PKCE + redirect URI tervalidasi.
- [ ] Hanya user `active = 1` yang bisa login.
- [ ] `Auth::login` + `session()->regenerate()`.
- [ ] `tahun_active` (jika dipakai) tetap benar.
- [ ] Logout menghapus sesi dan cookie.
- [ ] CSP mengizinkan host SSO baru bila diperlukan.
- [ ] `php artisan config:clear` dan build frontend dijalankan.
- [ ] Test state salah, user tidak dikenal, user nonaktif, login sukses.

---

## 12. Troubleshooting khusus Laravel

| Gejala | Cek |
|---|---|
| `Route [login] not defined` | Pastikan route `login` ada atau ganti redirect. |
| Callback selalu ke login | Middleware `auth` membungkus callback; session tidak terbaca. |
| `state mismatch` | Session driver, cookie domain, `SameSite`, atau multi-tab. |
| `invalid_client` | Client secret, Basic vs POST, config cache. |
| `invalid_grant` | Redirect URI tidak sama, code sudah dipakai, verifier hilang. |
| 403 Cloudflare | Header UA/Accept, izin server ke SSO, jangan bypass. |
| Login sukses tetapi logout sendiri | Middleware `tahun_active` atau `active` menolak user. |
| User ditemukan tapi data tidak update | Kolom tidak fillable; set properti langsung atau tambahkan `$fillable`. |
