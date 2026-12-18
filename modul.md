# Cara Menambah Modul (Fitur Baru)

Panduan ini memakai contoh modul baru **Inventaris** (daftar barang kantor). Ganti nama dan isinya sesuai fitur yang ingin dibuat. Penjelasan arsitektur ada di [README.md](README.md).

Prinsipnya: **semua kode fitur baru masuk ke satu folder `modules/<Nama>/`.** Kode inti dan modul lain tidak perlu disentuh.

---

## Ringkasan langkah

1. Buat folder `modules/Inventaris/`.
2. Tulis `module.php`: nama, urutan, menu, dan akses.
3. Tulis `routes.php`.
4. Tulis controller, model, dan migration.
5. Tulis halaman React di `resources/js/pages/`.
6. Jalankan migration, test, dan build.
7. Deploy.

---

## 1. Struktur folder

```
modules/Inventaris/
├── module.php                     wajib
├── routes.php                     opsional (hampir selalu ada)
├── Badge.php                      opsional, angka badge di menu
├── Controllers/
│   └── Inventaris_Controller.php
├── Models/
│   └── Barang.php
├── Database/
│   └── migrations/
│       └── 2027_01_10_000001_create_siakip2_inventaris_barang_table.php
└── resources/js/
    ├── pages/inventaris/          halaman Inertia
    │   └── index.tsx
    └── components/                komponen khusus modul ini
```

Aturan nama:

- **Nama folder = nama modul = bagian namespace**, ditulis dalam PascalCase tanpa spasi. Contoh: `Inventaris` menjadi `Modules\Inventaris\...`.
- Namespace mengikuti folder: `modules/Inventaris/Models/Barang.php` memakai `namespace Modules\Inventaris\Models;`.
- Tidak perlu `composer dump-autoload` untuk modul baru, karena `Modules\` sudah didaftarkan sekali di `composer.json`.

---

## 2. `module.php`

```php
<?php

use App\Core\Akses;

return [
    'nama' => 'Inventaris',              // WAJIB sama dengan nama folder
    'deskripsi' => 'Daftar barang inventaris kantor.',
    'aktif' => true,                     // false = modul dimatikan
    'urutan' => 65,                      // posisi di sidebar (lihat tabel di bawah)

    // Opsional: modul lain yang wajib aktif. Kalau salah satunya mati, modul ini ikut mati.
    // 'bergantung_pada' => ['Jadwal'],

    // Opsional: alias middleware khusus modul ini.
    // 'middleware' => [
    //     'admin_inventaris' => \Modules\Inventaris\Middleware\Admin_Inventaris::class,
    // ],

    // Opsional: kelas penghitung angka badge (lihat langkah 7).
    // 'badge' => \Modules\Inventaris\Badge::class,

    // Menu sidebar. Kembalikan [] bila user tidak boleh melihat menu ini.
    'menu' => function (Akses $akses): array {
        if (! $akses->pegawaiProvinsi()) {
            return [];
        }

        return [[
            'judul' => 'Inventaris',
            'href' => '/lopi/inventaris',
            'ikon' => 'Package',          // nama ikon lucide, lihat langkah 2b
        ]];
    },
];
```

### 2a. Bentuk menu

**Menu tunggal:**
```php
['judul' => 'Inventaris', 'href' => '/lopi/inventaris', 'ikon' => 'Package']
```

**Menu bergrup (dengan submenu):**
```php
[
    'judul' => 'Inventaris',
    'href' => '/lopi/inventaris',
    'ikon' => 'Package',
    'sub' => [
        ['judul' => 'Daftar Barang', 'href' => '/lopi/inventaris'],
        ['judul' => 'Peminjaman',    'href' => '/lopi/inventaris/pinjam'],
    ],
]
```

**Pilihan tambahan** (di menu atau submenu):

| Kunci | Arti |
|---|---|
| `'urutan' => 66` | Posisi menu ini sendiri, bila berbeda dari urutan modul |
| `'prefetch' => false` | Jangan prefetch halaman, untuk data yang sering berubah. Di menu grup, berlaku untuk semua submenunya. |
| `'badge_route' => 'inventaris-badge'` | Badge yang diperbarui sendiri (lihat langkah 7b) |
| `'badge_interval' => 180` | Interval pembaruan badge, dalam detik (bawaan 180) |
| `'badge_outline' => true` | Badge bergaya garis tepi |

`href` selalu diawali `/lopi/`, mengikuti menu yang sudah ada.

Fungsi `menu` boleh mengembalikan **lebih dari satu** item menu, misalnya modul Pinjam yang punya satu grup.

### 2b. Ikon
Ikon ditulis sebagai nama ikon [lucide](https://lucide.dev/icons), misalnya `'BookOpen'`. Hanya ikon yang terdaftar di `resources/js/lib/menu-icons.ts` yang bisa dipakai. Kalau ikon yang dibutuhkan belum ada, tambahkan di file itu:

```ts
import { ..., Package } from 'lucide-react';

const IKON: Record<string, LucideIcon> = {
    ...,
    Package,
};
```

Nama yang tidak terdaftar akan tampil sebagai ikon puzzle, tanpa error.

### 2c. Urutan menu yang sudah dipakai

| Urutan | Menu |
|---:|---|
| 0 | Beranda (inti) |
| 10 | OneTap |
| 20 | Cek Cuti |
| 30 | Jadwal |
| 40 | Approvement (Pinjam) |
| 50 | Toples Apresiasi |
| 60 | Kesehatan |
| 70 | Peran (inti) |
| 80 | Pengguna (inti) |
| 90 | Edit File |
| 100 | Buku |
| 900+ | modul tanpa menu |

Pilih angka di antaranya. Contohnya, 65 berarti tampil setelah Kesehatan.

### 2d. Aturan akses yang tersedia (`Akses`)

| Metode | Benar bila |
|---|---|
| `$akses->pegawaiProvinsi()` | User punya peran di BPS Provinsi (7600) pada tahun aktif |
| `$akses->anggotaSatuanKerja('7603')` | User punya peran di satuan kerja dengan kode tersebut |
| `$akses->punyaPeran('zoom')` | User punya peran dengan nama tersebut |
| `$akses->adminGlobal()` | Admin global |
| `$akses->superAdmin()` | Admin global tanpa tahun |
| `$akses->user()` | Objek user yang login, mis. `$akses->user()->role_buku` |

Kalau butuh aturan baru yang mungkin dipakai modul lain, tambahkan metodenya di `app/Core/Akses.php`.

---

## 3. `routes.php`

```php
<?php

use Illuminate\Support\Facades\Route;
use Modules\Inventaris\Controllers\Inventaris_Controller;

Route::group([
    'prefix' => 'inventaris',
    // Pengaman SEBENARNYA ada di sini, bukan di menu.
    'middleware' => ['auth', 'check_maintenance', 'statistik', 'check_satuan_kerja:7600'],
], function () {
    Route::get('/', [Inventaris_Controller::class, 'index'])->name('inventaris-index');
    Route::post('/tambah', [Inventaris_Controller::class, 'tambah'])->name('inventaris-tambah');
});
```

- File ini dimuat otomatis dengan middleware `web`. Tidak perlu menambah `require` di `routes/web.php`.
- **Samakan aturan akses route dengan aturan menu.** Menu yang disembunyikan tidak mencegah orang membuka URL-nya langsung.
- Nama route harus unik di seluruh aplikasi. Gunakan awalan nama modul, misalnya `inventaris-...`.

Middleware yang tersedia dari inti: `auth`, `check_maintenance`, `statistik`, `check_satuan_kerja:<kode>` (bisa beberapa, dipisah `|`), `auth_admin:<level>`.

---

## 4. Controller, model, migration

**Controller:** `modules/Inventaris/Controllers/Inventaris_Controller.php`

```php
<?php

namespace Modules\Inventaris\Controllers;

use App\Http\Controllers\Controller;
use Inertia\Inertia;
use Modules\Inventaris\Models\Barang;

class Inventaris_Controller extends Controller
{
    public function index()
    {
        return Inertia::render('inventaris/index', [
            'barang' => Barang::orderBy('nama')->get(),
        ]);
    }
}
```

**Model:** `modules/Inventaris/Models/Barang.php`

```php
<?php

namespace Modules\Inventaris\Models;

use Illuminate\Database\Eloquent\Model;

class Barang extends Model
{
    protected $table = 'siakip2_inventaris_barang';
    protected $fillable = ['nama', 'jumlah'];
}
```

**Migration:** `modules/Inventaris/Database/migrations/2027_01_10_000001_create_siakip2_inventaris_barang_table.php`. Buat seperti migration Laravel biasa. Cara cepatnya:

```bash
php artisan make:migration create_siakip2_inventaris_barang_table --path=modules/Inventaris/Database/migrations
```

Migration modul dimuat otomatis oleh `php artisan migrate`, termasuk ketika modulnya nonaktif.

Aturan:

- Nama tabel diawali `siakip2_` dan sebaiknya memuat nama modul, supaya tidak bentrok.
- Model dan tabel milik modul **hanya dipakai oleh modul itu sendiri**. Data inti (User, Peran, Satuan_Kerja) boleh dipakai siapa saja.

---

## 5. Halaman React

`modules/Inventaris/resources/js/pages/inventaris/index.tsx`

```tsx
import AppLayout from '@/layouts/app-layout';
import { Head } from '@inertiajs/react';
import Heading from '@/components/heading';

export default function Index({ barang }: { barang: { id: number; nama: string; jumlah: number }[] }) {
    return (
        <AppLayout breadcrumbs={[{ title: 'Inventaris', href: '/lopi/inventaris' }]}>
            <Head title="Inventaris" />
            <div className="p-4">
                <Heading title="Inventaris" description="Daftar barang kantor." />
                <ul>{barang.map((b) => <li key={b.id}>{b.nama} ({b.jumlah})</li>)}</ul>
            </div>
        </AppLayout>
    );
}
```

- **Nama halaman** = path setelah `pages/` tanpa `.tsx`. File di atas dipanggil dengan `Inertia::render('inventaris/index')`.
- Simpan halaman di subfolder bernama modul (`pages/inventaris/...`) supaya namanya tidak bentrok dengan modul lain.
- Komponen bersama diimpor dengan `@/...`, mis. `@/components/ui/button` atau `@/components/hold-to-delete-button`.
- Komponen milik modul ini cukup diimpor relatif, mis. `../../components/form-barang`.
- Komponen modul lain **sebaiknya tidak dipakai**. Kalau terpaksa, gunakan `@modules/<Modul>/...` dan catat di `bergantung_pada`.
- Class Tailwind di folder `modules/` otomatis ikut ter-build.

---

## 6. Jalankan dan periksa

```bash
php artisan migrate                    # membuat tabel modul
php artisan test --filter=ModulTest    # cek module.php, route, dan nama halaman
npx tsc --noEmit                       # cek TypeScript
npm run dev                            # buka http://localhost:8000/inventaris
```

`ModulTest` akan gagal bila:

- `nama` di `module.php` tidak sama dengan nama folder;
- modul di `bergantung_pada` tidak ada;
- kelas middleware atau badge tidak ditemukan;
- route modul aktif tidak terdaftar;
- ada `Inertia::render('...')` yang halamannya tidak ada, atau ada nama halaman ganda.

---

## 7. (Opsional) Badge angka di menu

### 7a. Badge biasa (ikut `/notif/count`)
Buat `modules/Inventaris/Badge.php`:

```php
<?php

namespace Modules\Inventaris;

use App\Core\Akses;
use App\Core\Modules\MenuBadge;
use Modules\Inventaris\Models\Barang;

class Badge implements MenuBadge
{
    public function __construct(private readonly Akses $akses)
    {
    }

    public function hitung(): array
    {
        // Kunci = href menu dengan '/' diganti '-'
        return [
            '-lopi-inventaris' => Barang::where('jumlah', 0)->count(),
        ];
    }
}
```

Lalu daftarkan di `module.php` dengan `'badge' => \Modules\Inventaris\Badge::class`. Kalau kelas ini error, hanya badge Inventaris yang hilang. Badge modul lain tetap tampil, dan errornya tercatat di `storage/logs`.

### 7b. Badge live (diperbarui sendiri)
Untuk angka yang perlu cepat berubah, seperti "Pinjaman Buku":

1. Buat route ringan yang mengembalikan `{ "count": 3 }`, mis. `inventaris-badge`.
2. Di menu atau submenu `module.php`, tambahkan `'badge_route' => 'inventaris-badge'` dan bila perlu `'badge_interval' => 60`.
3. Untuk memperbarui badge langsung setelah ada aksi di halaman:
   ```ts
   import { refreshMenuBadge } from '@/lib/menu-badge';
   refreshMenuBadge('/lopi/inventaris', +1);   // href menu, perubahan angka
   ```

---

## 8. Mematikan dan menghapus modul

**Mematikan sementara**, tanpa mengubah kode, di `.env`:
```
MODULES_NONAKTIF=Inventaris
```
Lalu jalankan `php artisan optimize:clear`. Menu dan route modul hilang (URL-nya 404), tetapi tabel dan datanya tetap ada.

**Mematikan permanen:** ubah `'aktif' => false` di `module.php`.

**Menghapus modul:**
1. Matikan dulu, lalu pastikan tidak ada modul lain yang mencantumkannya di `bergantung_pada`.
2. Hapus folder `modules/<Nama>/`.
3. Tabel di database **tidak** ikut terhapus. Hapus manual bila memang tidak dibutuhkan, dan backup dulu.
4. Jalankan `npm run build` dan `php artisan optimize:clear`.

---

## 9. Deploy modul baru

**Backend (PHP):** upload folder `modules/Inventaris/` ke server, lalu jalankan:

```bash
php artisan migrate --force
php artisan optimize:clear
```

**Frontend (React):** halaman React modul baru dibundel bersama aplikasi oleh Vite. Jadi setelah menambah atau mengubah halaman, jalankan:

```bash
npm run build
```

Lalu ganti folder `public/build` di server. Kode modul lain tidak berubah, hanya paketnya yang dibuat ulang.

Kalau modul baru memakai ikon yang belum ada, `resources/js/lib/menu-icons.ts` juga ikut berubah. Perubahan ini sudah masuk lewat `npm run build`.

---

## 10. Daftar periksa sebelum deploy

- [ ] `nama` di `module.php` sama dengan nama folder.
- [ ] Aturan akses di `routes.php` (middleware) sama dengan aturan di `'menu'`.
- [ ] Nama route, nama tabel, dan nama halaman diawali nama modul, sehingga unik.
- [ ] Tidak memakai model atau tabel modul lain. Kalau terpaksa, sudah dicatat di `bergantung_pada`.
- [ ] Ikon menu terdaftar di `menu-icons.ts`.
- [ ] `php artisan test --filter=ModulTest` lulus.
- [ ] `npx tsc --noEmit` tidak menambah error baru.
- [ ] `npm run build` berhasil.
- [ ] Sudah dicoba dengan akun provinsi **dan** akun kabupaten.

---

## Tanya jawab

**Modul saya butuh data user atau peran. Boleh?**
Boleh. `App\Model\Umum\User`, `Peran`, `Satuan_Kerja_Tahun`, dan `App\Core\Akses` adalah bagian inti.

**Modul saya butuh data dari modul lain, mis. jadwal.**
Catat `'bergantung_pada' => ['Jadwal']` di `module.php`. Pakai satu pintu yang jelas (Service atau Model), dan jangan menulis langsung ke tabel modul lain. Lebih baik lagi kalau modul pemilik data menyediakan Service untuk itu.

**Bagaimana mengubah menu yang sudah ada?**
Edit fungsi `'menu'` di `module.php` modul tersebut. Sidebar tidak perlu disentuh.

**Halaman saya tidak ditemukan ("Halaman ... tidak ditemukan").**
Pastikan file ada di `modules/<Nama>/resources/js/pages/...` dan namanya sama dengan yang dipakai `Inertia::render(...)`. Jalankan ulang `npm run dev` atau `npm run build`.

**Route saya tidak muncul.**
Cek modulnya aktif dan tidak tercantum di `MODULES_NONAKTIF`, lalu jalankan `php artisan optimize:clear` dan `php artisan route:list --path=<prefix>`.
