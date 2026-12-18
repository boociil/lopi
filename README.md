# LOPI: Modular Monolith

LOPI adalah aplikasi internal BPS Provinsi Sulawesi Barat (Laravel 12 + Inertia + React), dijalankan di `https://sulbar.web.bps.go.id/lopi`.

> Ingin menambah fitur baru? Baca **[modul.md](modul.md)**.

---

## Apa itu modular monolith?

LOPI tetap **satu aplikasi Laravel**: satu server, satu database, satu login, dan satu kali deploy. Bedanya, setiap fitur kini tinggal di **foldernya sendiri** di `modules/`, lengkap dengan route, controller, model, migration, halaman React, menu, dan aturan aksesnya.

```
              ┌──────────────────────── LOPI (satu aplikasi Laravel) ────────────────────────┐
              │                                                                               │
  Browser ──▶ │   INTI (app/, resources/js/)                                                  │
              │   login SSO · pengguna & peran · tahun aktif · layout & sidebar · Beranda     │
              │   ModuleRegistry  ── membaca ──▶  modules/*/module.php                        │
              │        │                                                                      │
              │        ├─▶ Buku     ├─▶ Jadwal ◀─▶ Pinjam     ├─▶ Apresiasi   ├─▶ OneTap       │
              │        ├─▶ CekCuti  ├─▶ Kesehatan             ├─▶ EditFile    ├─▶ ...          │
              │                                                                               │
              └────────────────────────────── satu database MySQL ───────────────────────────┘
```

Yang didapat dari susunan ini:

- **Satu fitur, satu folder.** Semua kode sebuah fitur ada di `modules/<Nama>/`.
- **Menu disusun server.** Menu ditulis di `module.php` dan sudah difilter sesuai hak akses. Frontend hanya menampilkannya.
- **Route dimuat otomatis.** Tidak perlu mendaftarkan route modul di `routes/web.php`.
- **Badge terisolasi.** Badge dihitung per modul, jadi error di satu modul tidak mengganggu yang lain.
- **Fitur bisa dimatikan tanpa mengubah kode,** cukup `MODULES_NONAKTIF=Buku` di `.env`.

---

## Struktur folder

```
app/
  Core/
    Akses.php                  aturan "siapa boleh apa" (pegawai provinsi, peran, admin)
    Menu/MenuInti.php          menu milik inti: Beranda, Peran, Pengguna
    Modules/
      ModuleRegistry.php       menemukan modul, menyusun menu, mengumpulkan badge
      Modul.php                isi satu module.php
      MenuBadge.php            kontrak penghitung badge
  Providers/ModuleServiceProvider.php   memuat route, middleware, migration modul
  Http/Controllers/            controller INTI (Auth, Admin, Umum, Lopi/Profile, Lopi/Notif)
  Model/Umum/                  model INTI (User, Peran, Satuan_Kerja, ...)
  Model/Lopi/                  model inti yang dipakai banyak fitur (User_Setting, Sync_Google)
  Services/                    layanan bersama (Wablas, Google Calendar, ...)

config/modules.php             daftar modul yang dimatikan (dari .env)

modules/
  Buku/                        contoh satu modul
    module.php                 identitas modul: menu, akses, badge, middleware, dependensi
    routes.php                 route modul
    Controllers/               namespace Modules\Buku\Controllers
    Models/                    namespace Modules\Buku\Models
    Middleware/
    Database/migrations/
    resources/js/pages/buku/   halaman Inertia (nama halaman: 'buku/list', dst.)
    resources/js/lib/
  ...

resources/js/                  frontend INTI: layout, sidebar, komponen ui/, hooks, lib
  app.tsx                      mencari halaman di resources/js/pages DAN modules/*/resources/js/pages
  lib/menu-icons.ts            ikon yang boleh dipakai menu modul
  lib/menu-badge.ts            event untuk memperbarui badge sidebar

tests/Feature/ModulTest.php    menjaga aturan struktur modul
```

---

## Daftar modul

Urutan menentukan posisi menu di sidebar.

| Urutan | Modul | Status | Menu | Akses menu | Catatan |
|---:|---|---|---|---|---|
| 0 | *(inti)* Beranda | aktif | Beranda | semua | |
| 10 | `OneTap` | aktif | OneTap | provinsi | |
| 20 | `CekCuti` | aktif | Cek Cuti | semua | Route khusus provinsi, jadi kabupaten mendapat 403. |
| 30 | `Jadwal` | aktif | Jadwal | provinsi | Bergantung pada Pinjam |
| 40 | `Pinjam` | aktif | Approvement (Zoom, Ruang, Mobil) | provinsi | Bergantung pada Jadwal. Rute Non-BMN tanpa menu. |
| 50 | `Apresiasi` | aktif | Toples Apresiasi | semua | Submenu admin untuk peran `appreciate` |
| 60 | `Kesehatan` | aktif | Kesehatan | provinsi | |
| 70 | *(inti)* Peran | | Peran | super admin provinsi | |
| 80 | *(inti)* Pengguna | | Pengguna | admin global provinsi | |
| 90 | `EditFile` | aktif | Edit File | semua | |
| 100 | `Buku` | aktif | Buku | provinsi | Submenu admin untuk `role_buku` |
| 900 | `Kms` | aktif | (tanpa menu) | | Belum selesai |
| 910 | `RumahLink` | aktif | (tanpa menu) | | Route `/petugas`. Halamannya belum ada, jadi masih error 500. |
| 920 | `ITValet` | **nonaktif** | | | Belum selesai, butuh `laravel/scout` dan kelas yang belum ada |
| 930 | `Timeline` | **nonaktif** | | | |
| 940 | `Monica` | **nonaktif** | | | |

---

## Cara kerja

### 1. Menemukan modul
`ModuleRegistry` membaca setiap `modules/<Nama>/module.php`. Sebuah modul **aktif** bila:

- `'aktif' => true` di `module.php`, **dan**
- namanya tidak ada di `MODULES_NONAKTIF` pada `.env`, **dan**
- semua modul di `'bergantung_pada'` juga aktif.

Contohnya, mematikan `Jadwal` otomatis ikut mematikan `Pinjam`.

### 2. Memuat modul (`ModuleServiceProvider`)

| Bagian | Modul aktif | Modul nonaktif |
|---|---|---|
| `routes.php` | dimuat (grup middleware `web`) | tidak dimuat, jadi URL-nya 404 |
| Alias middleware dari `module.php` | didaftarkan | tidak |
| Migration (`Database/migrations`) | dimuat | **tetap dimuat**, supaya riwayat migration di database utuh |
| Menu dan badge | tampil | tidak tampil |

### 3. Menu sidebar
Server menyusun menu di `HandleInertiaRequests` (prop `menu`): menu inti (`MenuInti`) ditambah hasil fungsi `'menu'` setiap modul aktif, lalu diurutkan berdasarkan `urutan`. Fungsi menu menerima `Akses`, jadi aturan akses ditulis di satu tempat.

`app-sidebar.tsx` hanya menampilkan apa yang dikirim server. Tidak ada daftar menu di frontend. Kalau fungsi menu sebuah modul error, menu modul itu dilewati dan dicatat di log, sedangkan sidebar tetap tampil.

### 4. Badge (angka di menu)
- **`/notif/count`** (`Notif_Controller`) memanggil kelas `MenuBadge` setiap modul aktif. Masing-masing dibungkus `try/catch`, jadi satu modul error tidak membuat badge lain hilang.
- **Badge live:** submenu dengan `badge_route` di `module.php` diperbarui sendiri secara berkala, dan bisa dipicu dari halaman lewat `refreshMenuBadge(href, delta)`. Contohnya "Pinjaman Buku".

### 5. Halaman frontend
`resources/js/app.tsx` mengumpulkan halaman dari `resources/js/pages/**` dan `modules/*/resources/js/pages/**`. Nama halaman adalah path setelah `pages/`. Jadi `Inertia::render('buku/list')` tetap bekerja setelah filenya pindah ke `modules/Buku/resources/js/pages/buku/list.tsx`.

Alias import:

- `@/...` → `resources/js/...` (inti)
- `@modules/...` → `modules/...`

### 6. Hak akses
Ada dua lapis, keduanya sebaiknya diisi:

- **Route:** middleware di `routes.php`, mis. `check_satuan_kerja:7600`. Inilah pengaman sebenarnya.
- **Menu:** fungsi `'menu'` di `module.php`. Ini hanya menentukan menu tampil atau tidak.

---

## Aturan antarmodul

1. **Modul memakai inti, bukan modul lain.** Modul boleh memakai `App\...` (User, Peran, Akses, komponen `@/components/ui`). Modul tidak boleh membaca tabel atau model modul lain.
2. **Kalau terpaksa,** catat di `'bergantung_pada'` dan lewati satu pintu, misalnya sebuah Service.
3. **URL, nama route, nama tabel, dan nama halaman harus unik** di seluruh aplikasi. `ModulTest` memeriksa nama halaman ganda.
4. **Komponen tampilan bersama** tetap di `resources/js/components`. Modul memakainya, bukan menyalinnya.

### Keterkaitan yang masih tersisa

Beberapa modul masih saling memakai. Keterkaitan ini sebaiknya dirapikan bertahap:

| Keterkaitan | Keterangan | Saran |
|---|---|---|
| `Jadwal` ↔ `Pinjam` | Jadwal memakai `Pinjam_Zoom` dan `Zoom_Service`. Pinjam menulis ke tabel jadwal. | Buat `JadwalService` sebagai satu pintu, lalu gabungkan atau pisahkan dengan jelas |
| Inti → `Jadwal` | `app/Services/Google_Event_Local_Service.php` (dipakai SSO) memakai model Jadwal | Pindahkan sinkronisasi Google ke modul Jadwal, dan biarkan SSO memanggilnya lewat event |
| Inti → `Pinjam` | `resources/js/components/calender_modules/dialogs/props-dialog.tsx` memakai tipe `PinjamMobilIEvent` | Pindahkan tipe itu ke komponen kalender bersama |
| `ITValet` → `Timeline` → `RumahLink` | Modul nonaktif yang saling memakai | Rapikan saat modul akan dinyalakan |

---

## Menjalankan

```bash
composer install
npm install
cp .env.example .env    # isi DB, SSO, dll.
php artisan key:generate
php artisan migrate
npm run dev              # atau: npm run build
php artisan serve
```

### Perintah yang berguna

```bash
php artisan test --filter=ModulTest   # cek struktur modul (tanpa database)
php artisan route:list                # semua route, termasuk route modul
npx tsc --noEmit                      # cek TypeScript
```

### Deploy ke production

```bash
composer install --no-dev -o      # perlu dijalankan sekali karena autoload Modules\ baru
npm run build
php artisan migrate --force
php artisan optimize:clear
php artisan optimize              # opsional: cache config & route
```

Setelah mengubah `MODULES_NONAKTIF` di `.env`, selalu jalankan `php artisan optimize:clear`. Kalau tidak, route dan config lama masih ter-cache.

