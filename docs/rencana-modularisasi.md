# Rencana Bertahap: Menata LOPI Menjadi Modul-Modul

> **Status (Desember 2026):** Tahap 1–3 dan sebagian Tahap 4–5 sudah dikerjakan di branch `modular-monolith`. Arsitektur hasilnya dijelaskan di [README.md](../README.md), dan cara menambah modul di [modul.md](../modul.md). Yang belum dikerjakan: Tahap 0 (CI, staging), pintu resmi antara Jadwal dan Pinjam (Tahap 4), dan pemindahan sinkronisasi Google ke modul Jadwal. Daftar keterkaitan yang tersisa ada di README.

Tujuannya agar LOPI:

- mudah dirawat, karena setiap fitur punya tempat yang jelas;
- aman dikembangkan, karena perubahan di satu fitur tidak merusak fitur lain;
- mudah ditambah fitur baru, cukup menambah satu folder modul lalu mengaktifkannya.

LOPI tetap **satu aplikasi Laravel** (*modular monolith*), bukan dipecah jadi microservices. Alasannya ada di bagian "Kenapa bukan microservices" di akhir dokumen.

---

## 1. Kondisi sekarang

Hasil membaca kode pada Desember 2026.

| Bagian | Lokasi sekarang | Masalahnya |
|---|---|---|
| Route | `routes/modul/*.php` (sudah per fitur) | Didaftarkan manual di `routes/web.php`. Beberapa dimatikan dengan komentar. |
| Controller | `app/Http/Controllers/Lopi/*` | Semua fitur tercampur dalam satu folder. |
| Model | `app/Model/Lopi/*` | Sama, tercampur. |
| Halaman React | `resources/js/pages/*`, `resources/js/props/*` | Tercampur. Komponen per fitur ada di `props/`, namanya membingungkan. |
| Migration | `database/migrations` | Tercampur, tidak jelas milik fitur mana. |
| Menu sidebar | `resources/js/components/app-sidebar.tsx` | Ditulis manual. Aturan siapa boleh melihat menu terpisah dari aturan akses di server, sehingga bisa berbeda. Contohnya kasus Buku yang tampil di akun kabupaten. |
| Badge notifikasi | `Notif_Controller.php` | Satu controller membaca tabel Apresiasi, Buku, Jadwal, dan Pinjam sekaligus. Error di salah satunya menggagalkan semua badge. |
| Cek pegawai provinsi | Diulang di banyak controller dan di sidebar | Logika yang sama ditulis berkali-kali dengan cara berbeda. |
| Pengujian otomatis | Hanya `ExampleTest` | Belum ada yang menjaga fitur lama saat ada perubahan. |
| Deploy | Manual | Belum ada pemeriksaan otomatis sebelum upload. |

Ketergantungan antarfitur yang ditemukan:

- **Pinjam Zoom dan Pinjam Ruang ↔ Jadwal**: saling membaca dan menulis tabel Jadwal.
- **Jadwal ↔ Sinkronisasi Google**: lewat `app/Services` dan `app/Jobs`.
- **Notifikasi → Apresiasi, Buku, Jadwal, Pinjam.**
- **Semua fitur → Pengguna, Peran, Satuan Kerja, Tahun Aktif.** Ini menjadi inti (*core*), bukan modul.

Fitur yang sudah dimatikan di `routes/web.php`: Rumah Link, IT-Valet, dan Timeline. Monica tidak didaftarkan sama sekali.

---

## 2. Gambaran akhir

```
app/                      ← INTI: dipakai semua modul
  Core/                   ← pengguna, peran, satuan kerja, SSO, tahun aktif, helper akses
  Providers/ModuleServiceProvider.php   ← memuat modul yang aktif

modules/
  Buku/
    module.php            ← identitas modul: nama, aktif/tidak, menu, aturan akses, badge
    routes.php
    Controllers/
    Models/
    Database/migrations/
    resources/js/pages/   ← halaman React milik Buku
    resources/js/components/
    tests/
  Jadwal/
  Pinjam/
  Apresiasi/
  ...

config/modules.php        ← daftar modul yang dinyalakan
resources/js/             ← hanya bagian bersama: layout, sidebar, komponen ui/
```

Contoh `modules/Buku/module.php`:

```php
return [
    'nama'   => 'Buku',
    'prefix' => 'buku',
    // Aturan akses dipakai untuk route DAN menu,
    // jadi keduanya tidak mungkin berbeda.
    'akses'  => ['satuan_kerja' => ['7600']],
    'menu'   => [
        'judul' => 'Buku',
        'ikon'  => 'BookOpen',
        'sub'   => [
            ['judul' => 'List Buku',     'href' => '/buku'],
            ['judul' => 'Pinjaman Buku', 'href' => '/buku/master',    'syarat' => 'admin_buku'],
            ['judul' => 'Master Buku',   'href' => '/buku/manajemen', 'syarat' => 'admin_buku'],
        ],
    ],
    // Badge dihitung oleh kelas milik modul sendiri.
    'badge'  => \Modules\Buku\Badge::class,
];
```

Hasilnya:

- **Fitur baru** cukup dibuat sebagai folder modul baru, lalu dinyalakan di `config/modules.php`. Kode inti dan modul lain tidak perlu disentuh.
- **Fitur yang bermasalah** bisa dimatikan dengan satu baris konfigurasi. Menu dan route-nya ikut hilang.
- **Menu dibuat oleh server** dari `module.php`. Menu dan hak akses selalu sesuai, dan `app-sidebar.tsx` tidak perlu diedit untuk setiap fitur baru.
- **Badge per modul diisolasi.** Kalau badge Buku error, badge lain tetap tampil.

---

## 3. Aturan antarmodul

1. **Modul hanya boleh memakai inti, bukan modul lain secara langsung.** Modul tidak boleh membaca tabel modul lain atau memanggil model modul lain.
2. **Kalau terpaksa butuh modul lain, lewat satu pintu resmi.** Contoh: modul Pinjam memanggil `JadwalService::buatDariZoom(...)` milik modul Jadwal, bukan menulis ke tabel `siakip2_jadwal` sendiri. Ketergantungannya dicatat di `module.php`.
3. **URL, nama route, dan nama tabel tidak berubah.** Ini hanya pindah lokasi file. Bagi pengguna, tidak ada yang berbeda.
4. **Setiap modul punya pengujian minimal**: halaman bisa dibuka oleh yang berhak dan ditolak (403) untuk yang tidak berhak.
5. **Komponen tampilan bersama tetap di `resources/js/components/ui`**, misalnya tombol, dialog, dan tombol tahan-untuk-hapus. Modul memakainya, bukan menyalinnya.

---

## 4. Tahapan

Setiap tahap bisa di-deploy sendiri, dan aplikasi tetap berjalan normal di antara tahap-tahapnya. Ukuran pekerjaan hanya perkiraan kasar.

### Tahap 0: Pasang pengaman (kecil)
Sebelum memindahkan apa pun, pastikan kesalahan cepat ketahuan.

- [ ] Buat pemeriksaan otomatis (GitHub Actions) yang menjalankan `tsc`, `npm run build`, dan `php artisan test` setiap ada push.
- [ ] Tulis *smoke test*: setiap halaman utama bisa dibuka oleh akun provinsi, dan halaman khusus provinsi ditolak untuk akun kabupaten.
- [ ] Siapkan lingkungan staging, misalnya subfolder `/lopi-staging` dengan database salinan, untuk mencoba sebelum ke production.
- [ ] Putuskan nasib fitur mati (Rumah Link, IT-Valet, Timeline, Monica): diarsipkan atau dihapus.

**Selesai kalau:** setiap push otomatis diperiksa, dan ada tempat mencoba sebelum production.

### Tahap 1: Fondasi modul (sedang)
Membuat "rumah" untuk modul tanpa memindahkan fitur apa pun.

- [ ] Tambahkan folder `modules/` dan daftarkan di `composer.json` (`"Modules\\": "modules/"`). Ini cukup sekali, dan modul baru tidak perlu mengubah composer lagi.
- [ ] Buat `ModuleServiceProvider` yang membaca `config/modules.php`, lalu memuat route, migration, dan view setiap modul yang aktif.
- [ ] Buat helper akses di inti, misalnya `Akses::pegawaiProvinsi()`, sebagai pengganti logika `have_7600` yang tersebar.
- [ ] Kirim daftar menu dari server ke frontend lewat `HandleInertiaRequests`, lalu ubah `app-sidebar.tsx` agar membaca daftar itu. Menu lama tetap jalan selama masa transisi.
- [ ] Ubah `Notif_Controller` menjadi pengumpul: memanggil `Badge` setiap modul, dan masing-masing dibungkus `try/catch`.
- [ ] Perluas pencarian halaman di `resources/js/app.tsx` dan `vite.config.ts` agar juga membaca `modules/*/resources/js/pages`.

**Selesai kalau:** ada satu modul contoh kosong yang menu dan route-nya muncul hanya dari folder dan konfigurasinya.

### Tahap 2: Modul percontohan Buku (sedang)
Buku dipilih karena paling mandiri: tabel sendiri, notifikasi sendiri, dan tidak dipakai fitur lain. Kodenya juga paling baru dikerjakan.

- [ ] Pindahkan controller, model, route, migration, dan halaman Buku ke `modules/Buku`.
- [ ] Pindahkan aturan "khusus 7600" dan menu Buku ke `module.php`. Hapus versi manualnya di sidebar.
- [ ] Pindahkan hitungan badge Buku dari `Notif_Controller` ke `modules/Buku/Badge.php`.
- [ ] Tulis pengujian Buku: akses provinsi, penolakan kabupaten, dan peran admin buku.
- [ ] Coba di staging, lalu deploy.

**Selesai kalau:** tidak ada lagi kode Buku di luar `modules/Buku`, dan mematikan Buku di `config/modules.php` menghilangkan menu sekaligus route-nya.

Catat semua yang ternyata sulit di tahap ini, lalu perbarui dokumen ini sebelum lanjut.

### Tahap 3: Fitur yang mandiri (sedang, per fitur kecil)
Ulangi pola Tahap 2 satu per satu, dengan satu deploy per fitur:

1. **Edit File**: hampir tanpa backend, paling mudah.
2. **Kesehatan**
3. **OneTap**
4. **Cek Cuti**: sekalian putuskan apakah boleh dipakai kabupaten, karena sekarang menu dan aksesnya berbeda.
5. **Apresiasi**: sekalian perbaiki bug tombol Hapus sesi (`where('id', ...)` seharusnya `where('master_id', ...)`) dan pengirim anonim yang masih ikut terkirim ke browser.
6. **KMS**

### Tahap 4: Fitur yang saling terkait (besar)
Jadwal, Pinjam (Zoom, Ruang, Mobil, Non-BMN), dan Sinkronisasi Google dikerjakan terakhir, karena paling sering diubah dan paling banyak bergantung satu sama lain.

- [ ] Tetapkan pemilik data: tabel jadwal milik modul **Jadwal**, tabel peminjaman milik modul **Pinjam**.
- [ ] Buat pintu resmi di modul Jadwal (`JadwalService`) untuk membuat, mengubah, dan menghapus jadwal dari luar. Ubah Pinjam Zoom dan Pinjam Ruang agar memakai pintu itu.
- [ ] Pindahkan `Zoom_Service`, `Google_Event_Local_Service`, dan `SaveEventPesertaJob` ke modul pemiliknya.
- [ ] Lengkapi pengujian alur yang pernah bermasalah: hapus Zoom harus ikut menghapus jadwal, dan jadwal yang dihapus tidak tampil lagi.

### Tahap 5: Merapikan inti (kecil sampai sedang)
- [ ] Kelompokkan Pengguna, Peran, Satuan Kerja, SSO, Profil, Beranda, dan Admin Pengguna ke `app/Core`.
- [ ] Hapus sisa `routes/modul/*` dan `app/Http/Controllers/Lopi` yang sudah kosong.
- [ ] Tulis panduan singkat **"Cara membuat modul baru"**, berisi templat folder dan `module.php`.

### Tahap 6 (opsional): Deploy per modul
Lihat bagian berikutnya sebelum memutuskan.

---

## 5. Soal "cukup upload file fiturnya saja"

Setelah Tahap 1 sampai 5, ini yang realistis:

**Backend (PHP): bisa per modul.**
Upload folder `modules/NamaFitur`, nyalakan di `config/modules.php`, lalu jalankan:

```
php artisan migrate
php artisan optimize:clear
```

Kode inti dan modul lain tidak tersentuh.

**Frontend (React): masih satu kali build untuk semua.**
Vite menyatukan semua halaman menjadi satu paket di `public/build`. Kalau ada halaman baru, `npm run build` harus dijalankan ulang dan `public/build` diganti. Kode modul lain sebenarnya tidak berubah, hanya paketnya dibuat ulang.

Build per modul secara terpisah memang bisa, tapi rumit. Setiap modul perlu memakai React yang sama dengan aplikasi utama (lewat *import map* atau *externals*). Kalau tidak, aplikasi akan error. Untuk ukuran LOPI, ini tidak sebanding dengan manfaatnya.

**Yang disarankan: otomatiskan deploy.**
Satu perintah atau satu push menjalankan pemeriksaan, build, upload, dan `optimize:clear`. "Update keseluruhan" jadi tidak terasa merepotkan, dan risikonya kecil karena setiap modul sudah teruji. Ini lebih aman daripada mengupload file satu per satu secara manual.

---

## 6. Risiko dan cara menanganinya

| Risiko | Penanganan |
|---|---|
| Halaman rusak setelah file dipindah | Satu fitur per deploy, smoke test, dan coba di staging dulu |
| Nama halaman Inertia berubah | `Inertia::render('buku/manajemen')` tetap dibuat menunjuk ke file yang benar lewat resolver di Tahap 1 |
| Nama route Ziggy berubah | Nama route tidak diubah, misalnya `buku-tambah` tetap `buku-tambah` |
| Cache route dan config lama di server | Selalu jalankan `php artisan optimize:clear` setelah deploy |
| Migration tercatat dua kali | Migration lama hanya dipindah, nama filenya tidak diubah, jadi Laravel tetap mengenalinya |
| Pekerjaan fitur baru terhambat | Fitur yang belum dipindah tetap bisa dikembangkan seperti biasa. Fitur baru langsung dibuat sebagai modul. |

---

## 7. Kenapa bukan microservices

Semua fitur LOPI berbagi login SSO, sesi tahun aktif, data pengguna dan peran, serta satu tampilan sidebar. Jadwal dan Zoom juga saling menulis data. Kalau dipecah menjadi beberapa aplikasi Laravel, semua itu harus disambungkan lewat API. Akibatnya ada banyak server, banyak `.env`, dan banyak deploy. Bebannya lebih besar daripada masalah yang diselesaikan.

*Modular monolith* memberi manfaat utamanya, yaitu fitur terpisah, bisa dimatikan sendiri, dan tidak saling merusak, tanpa biaya tersebut. Kalau nanti satu modul benar-benar perlu berdiri sendiri, misalnya Sinkronisasi Google karena berat dan bergantung pada layanan luar, modul yang sudah rapi jauh lebih mudah dikeluarkan.
