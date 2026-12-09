# Petunjuk Integrasi SSO BPS — SSO Baru (target 2027)

> **Dokumen ini adalah sumber kebenaran untuk integrasi SSO BPS generasi baru.**
> Mulai 2027, semua aplikasi BPS wajib menggunakan SSO baru. Jangan menggunakan
> endpoint, realm, atau pola SSO lama (`https://sso.bps.go.id`, realm
> `pegawai-bps`) untuk aplikasi baru.

## 0. Cara memakai dokumen ini (untuk AI)

1. Baca **seluruh dokumen ini** terlebih dahulu.
2. Tentukan stack aplikasi, lalu baca dokumen implementasi yang sesuai:
   - Laravel/PHP: [`petunjuk_sso_laravel.md`](./petunjuk_sso_laravel.md)
   - Node.js + Express: [`petunjuk_sso_nodejs.md`](./petunjuk_sso_nodejs.md)
   - Go: [`petunjuk_sso_go.md`](./petunjuk_sso_go.md)
   - Rust: [`petunjuk_sso_rust.md`](./petunjuk_sso_rust.md)
   - Next.js: [`petunjuk_sso_nextjs.md`](./petunjuk_sso_nextjs.md)
3. Periksa dulu apakah aplikasi sudah punya login/SSO. **Jangan membuat login
   kedua** jika sudah ada. Ganti target tombol/login yang ada.
4. Jika ada informasi yang tidak tersedia (client ID, client secret, redirect
   URI, scope tambahan), **berhenti dan tanyakan**. Jangan mengarang nilai.
5. Ikuti aturan wajib di bagian 5–9. Selesaikan checklist di bagian 12 sebelum
   menyatakan pekerjaan selesai.

---

## 1. Ringkasan arsitektur

SSO BPS baru menggunakan **OpenID Connect (OIDC) Authorization Code Flow** di
atas Keycloak. Aplikasi tidak menerima password pegawai. Aplikasi hanya:

1. Mengarahkan pengguna ke halaman login SSO BPS.
2. Menerima `code` di callback.
3. Menukar `code` menjadi token di sisi server.
4. Mengambil profil pengguna dari endpoint `userinfo`.
5. Mencocokkan pengguna SSO dengan pengguna lokal.
6. Membuat sesi login lokal.

**Wajib:** authorization code + PKCE (`S256`) + validasi `state` + sesi server.

---

## 2. Endpoint dan konfigurasi

### 2.1 Nilai dasar SSO baru

| Konfigurasi | Nilai |
|---|---|
| Base URL | `https://accounts.bps.go.id` |
| Realm | `pegawai` |
| Authorize | `{base}/realms/{realm}/protocol/openid-connect/auth` |
| Token | `{base}/realms/{realm}/protocol/openid-connect/token` |
| Userinfo | `{base}/realms/{realm}/protocol/openid-connect/userinfo` |
| Logout | `{base}/realms/{realm}/protocol/openid-connect/logout` |
| JWKS (opsional, jika verifikasi ID token) | `{base}/realms/{realm}/protocol/openid-connect/certs` |

> **Perhatikan:** SSO baru **tidak** memakai `/auth` sebelum `/realms`.
> SSO lama memakai `https://sso.bps.go.id` dan `.../auth/realms/...`.
> Jangan mencampur keduanya.

### 2.2 Variabel environment yang wajib

Gunakan nama kanonik berikut untuk aplikasi baru. Nilai di bawah adalah
**contoh format**, bukan kredensial asli.

```dotenv
SSO_BASE_URL=https://accounts.bps.go.id
SSO_REALM=pegawai
SSO_CLIENT_ID=isi-client-id-dari-admin-sso
SSO_CLIENT_SECRET=isi-client-secret-dari-admin-sso
SSO_REDIRECT_URI=https://nama-aplikasi.bps.go.id/auth/sso/callback
SSO_SCOPE="openid profile email"
# Opsional, hanya jika didukung konfigurasi client SSO:
SSO_POST_LOGOUT_REDIRECT_URI=https://nama-aplikasi.bps.go.id/login
```

Aturan:

- `SSO_CLIENT_SECRET` **hanya boleh ada di server**. Jangan pernah memakai
  prefix `NEXT_PUBLIC_`, `VITE_`, atau menaruhnya di bundle frontend.
- `SSO_REDIRECT_URI` harus **sama persis** dengan yang didaftarkan di SSO
  (skema, host, port, path, dan trailing slash). Tidak ada wildcard.
- Untuk lokal, daftarkan redirect lokal terpisah, misalnya
  `http://localhost:8000/auth/sso/callback`; jangan memakai redirect produksi
  saat development.
- `SSO_SCOPE` default `openid profile email`. Jika butuh klaim BPS tambahan,
  tanyakan nama scope resminya ke pengelola SSO. Jangan mengarang scope.
- Jangan memakai nama lama `SSO_Url`, `Client_Id`, `Client_Secret`, `Client_URL`
  untuk aplikasi baru. Jika aplikasi lama masih memakai nama tersebut, lihat
  pemetaan di dokumen Laravel.

### 2.3 Yang harus diminta ke pengelola SSO

Sebelum coding, pastikan sudah menerima:

- Client ID dan client secret untuk environment yang dipakai.
- Realm: `pegawai`.
- Redirect URI yang didaftarkan (development dan production).
- Scope yang diizinkan.
- Apakah client memakai `client_secret_basic` atau `client_secret_post`.
- Apakah klaim BPS seperti `nip`, `nip-lama`, `foto`, `jabatan`, `golongan`
  diaktifkan untuk client tersebut.
- Apakah logout federated dan `post_logout_redirect_uri` didukung.

---

## 3. Alur login yang wajib

```text
Browser                    Aplikasi                      SSO BPS
   |                          |                             |
   | klik "Login SSO"         |                             |
   |------------------------->|                             |
   |                          | buat state + PKCE verifier  |
   |                          | simpan di server session    |
   |                          |---------------------------->|
   |                          |        redirect authorize   |
   |<-------------------------|                             |
   | login di halaman SSO BPS                               |
   |------------------------------------------------------->|
   |                          |<-- callback ?code&state ----|
   |                          | validasi state              |
   |                          | tukar code -> token         |
   |                          |--------------------------->|
   |                          |<-- access_token/id_token ---|
   |                          | ambil userinfo              |
   |                          |--------------------------->|
   |                          |<-- claims ------------------|
   |                          | cari user lokal + aktif     |
   |                          | buat sesi lokal             |
   |<-------------------------| redirect ke halaman tujuan  |
```

### 3.1 Saat mulai login

Aplikasi membuat:

- `state`: minimal 32 byte acak, dikodekan URL-safe.
- `code_verifier`: 43–128 karakter acak.
- `code_challenge = BASE64URL(SHA256(code_verifier))`.

Simpan `state` dan `code_verifier` di **session server**, bukan di localStorage
atau query yang bisa dimanipulasi. Setelah itu redirect ke:

```text
{authorize}?response_type=code
  &client_id={client_id}
  &redirect_uri={redirect_uri}
  &scope={scope}
  &state={state}
  &code_challenge={code_challenge}
  &code_challenge_method=S256
```

### 3.2 Saat callback

Callback menerima `code` dan `state`.

1. Bandingkan `state` dari query dengan `state` di session. Jika beda/ kosong:
   tolak, hapus state, kembali ke login dengan pesan umum.
2. Tukar code di endpoint token:

```http
POST {token}
Content-Type: application/x-www-form-urlencoded
Accept: application/json, text/plain, */*
Authorization: Basic BASE64(client_id:client_secret)

grant_type=authorization_code
&code={code}
&redirect_uri={redirect_uri}
&code_verifier={code_verifier}
```

Jika client dikonfigurasi `client_secret_post`, kirim `client_id` dan
`client_secret` di body, bukan di header Basic. **Jangan mengirim keduanya
sekaligus.**

3. Periksa HTTP status dan keberadaan `access_token`.
4. Ambil userinfo:

```http
GET {userinfo}
Accept: application/json, text/plain, */*
Authorization: Bearer {access_token}
```

5. Baca `preferred_username`. Ini kunci utama pencocokan pengguna BPS.
6. Cari user lokal yang **aktif**. Jika tidak ada, tolak login.
7. Buat sesi lokal baru (regenerate session ID), lalu redirect ke halaman yang
   diminta atau halaman default.

### 3.3 Yang tidak boleh dilakukan

- Jangan menggunakan `email` sebagai identitas login utama.
- Jangan memakai `sub` sebagai username manusia; `sub` hanya ID stabil.
- Jangan membuat user lokal otomatis tanpa aturan bisnis yang disetujui.
- Jangan menerima username dari query/body selain dari userinfo yang sudah
  diverifikasi lewat token.
- Jangan menyimpan access token di localStorage atau cookie non-HttpOnly.

---

## 4. Kontrak klaim pengguna

Klaim yang lazim tersedia dari SSO baru:

| Klaim | Wajib | Fungsi |
|---|---|---|
| `sub` | ya | ID unik subjek di SSO. Stabil, bukan username. |
| `preferred_username` | ya untuk BPS | Username login, dasar pencocokan user lokal. |
| `name` | biasanya | Nama lengkap. |
| `given_name` | biasanya | Nama depan. |
| `family_name` | biasanya | Nama belakang. |
| `email` | biasanya | Email. |
| `email_verified` | biasanya | Status verifikasi email. |
| `locale` | biasanya | Locale. |

Klaim BPS tambahan **mungkin** ada jika diaktifkan untuk client:

- `nip`
- `nip-lama`
- `foto`
- `jabatan`
- `golongan`

Catatan penting: pada konfigurasi client yang umum dipakai, userinfo hanya
berisi `sub`, `email_verified`, `name`, `preferred_username`, `locale`,
`given_name`, `family_name`, `email`. **Jangan mengasumsikan `nip` selalu ada.**
Login harus tetap berhasil tanpa klaim tambahan; isi field lokal hanya jika
klaim tersedia.

### 4.1 Aturan pencocokan user

1. Cari berdasarkan `preferred_username` terlebih dahulu.
2. Jika skema baru punya kolom `sso_sub`, gunakan `sub` sebagai kunci stabil
   cadangan dan isi saat login pertama.
3. Hanya izinkan user dengan status aktif.
4. Jangan menimpa role/permission lokal dari klaim SSO. Role tetap ditentukan
   aplikasi.
5. Jika user tidak ditemukan:
   - Default aman: tolak dengan pesan "Akun tidak memiliki akses".
   - Auto-provision hanya jika diminta eksplisit; buat user nonaktif/tanpa role
     dan minta approval admin.

---

## 5. Aturan keamanan wajib

- **PKCE S256 wajib** untuk semua client, terutama public client.
- **State wajib** dan harus disimpan di server session.
- **Redirect URI exact match**; jangan membangun redirect dari input pengguna.
- **Client secret hanya server-side.**
- **HTTPS di production** dan cookie sesi `Secure`, `HttpOnly`,
  `SameSite=Lax`.
- **Regenerate session ID** setelah login berhasil untuk mencegah session
  fixation.
- **Validasi return path**: hanya boleh path internal yang diawali `/` dan
  tidak boleh `//`, backslash (`\`), karakter kontrol, atau URL absolut.
  Setelah membentuk URL tujuan, pastikan origin-nya sama dengan aplikasi.
- **Jangan log** authorization code, access token, refresh token, id token,
  client secret, atau cookie sesi. Log stage dan status HTTP saja.
- **Rate limit** endpoint start/callback/login untuk mengurangi brute force.
- **Jangan matikan verifikasi TLS** atau memakai `rejectUnauthorized: false`.
- **Jangan mengekspos error mentah** dari SSO ke pengguna. Tampilkan pesan umum,
  detail di server log.
- Jika memverifikasi ID token: validasi signature lewat JWKS, `iss`, `aud`,
  `exp`, dan `nonce`. Jika tidak memverifikasi ID token, tetap gunakan code
  exchange + userinfo melalui TLS; jangan percaya ID token tanpa verifikasi.
- **Nonce** opsional tetapi dianjurkan jika memakai ID token.

---

## 6. Aturan operasional: WAF/Cloudflare SSO BPS

Kasus yang pernah terjadi: request server ke endpoint token SSO baru ditolak
Cloudflare dengan status `403` dan body HTML `Just a moment...`, meskipun
authorization URL di browser berhasil. Penyebabnya adalah request server yang
terlihat seperti bot.

Aturan implementasi:

- Untuk request server ke token/userinfo, kirim header yang menyerupai browser:
  - `User-Agent`: user agent browser modern (Chrome/Firefox).
  - `Accept: application/json, text/plain, */*`.
- Jangan mencoba menembus challenge Cloudflare, scrape, atau memakai teknik
  bypass. Jika tetap 403, hubungi pengelola SSO dan minta server aplikasi
  diizinkan.
- Simpan konfigurasi user agent di satu tempat (konstanta/config), jangan
  tersebar.
- Log status dan potongan body yang sudah dibatasi (maksimal ~500 karakter)
  untuk diagnosis, tetapi jangan log token/code.

---

## 7. Aturan implementasi untuk AI

Saat menerapkan SSO ke aplikasi, AI **wajib**:

1. **Inventarisasi dulu**: cari route login, form login, tombol login,
   middleware auth, model user, dan session yang sudah ada.
2. Jika login sudah ada:
   - ubah tombol/primary action agar mengarah ke route SSO baru;
   - pertahankan desain, validasi tahun/unit kerja, dan alur redirect yang ada;
   - jangan membuat halaman login duplikat.
3. Jika belum ada login:
   - buat halaman login minimal dengan satu tombol **Login SSO BPS**;
   - tidak perlu form password;
   - sediakan halaman error/login gagal yang ramah.
4. Tambahkan route baru dengan nama yang jelas:
   - `GET /auth/sso` (mulai login)
   - `GET /auth/sso/callback` (callback)
   - `POST /logout` (logout; GET hanya jika aplikasi memang memakai GET)
5. Jangan mengubah route lama yang masih dipakai sampai migrasi disetujui.
6. Tambahkan variabel ke `.env.example` dengan nilai kosong/placeholder, bukan
   secret asli.
7. Implementasikan penanganan error per tahap:
   - `state_invalid`
   - `token_exchange_failed`
   - `userinfo_failed`
   - `user_not_found`
   - `user_inactive`
8. Pastikan callback **tidak** dilindungi middleware auth, karena pengguna
   belum punya sesi saat callback.
9. Pastikan route logout memakai method yang aman (POST) atau dilindungi CSRF
   sesuai framework.
10. Jalankan build/typecheck/test dan laporkan file yang berubah.

AI **dilarang**:

- Mengarang endpoint, realm, client ID, secret, atau redirect URI.
- Menggunakan endpoint SSO lama untuk aplikasi baru.
- Menyimpan secret di frontend.
- Membuat auto-register user tanpa instruksi eksplisit.
- Menghapus fitur login lama tanpa persetujuan.
- Mengubah role/permission dari klaim SSO tanpa aturan bisnis.
- Menonaktifkan state/PKCE “supaya cepat jalan”.

---

## 8. Logout

Minimal yang wajib:

1. Hapus sesi lokal.
2. Hapus cookie sesi.
3. Redirect ke halaman login.

Logout federated (opsional, hanya jika didukung client SSO):

- Redirect ke `{logout}` dengan `id_token_hint` (simpan `id_token` di server
  session saat login) dan `post_logout_redirect_uri` yang sudah didaftarkan.
- Jika `post_logout_redirect_uri` belum didaftarkan, **jangan** mengarahkan ke
  SSO logout; cukup logout lokal untuk menghindari error/loop.

---

## 9. Migrasi dari SSO lama

| Aspek | SSO lama | SSO baru |
|---|---|---|
| Base URL | `https://sso.bps.go.id` | `https://accounts.bps.go.id` |
| Realm | `pegawai-bps` | `pegawai` |
| Path | `/auth/realms/...` | `/realms/...` |
| Client | client lama | client baru dari admin SSO |
| Scope | `openid profile-pegawai` | default `openid profile email` |

Langkah migrasi yang aman:

1. Daftarkan client dan redirect URI baru.
2. Tambahkan konfigurasi baru tanpa menghapus konfigurasi lama.
3. Tambahkan route SSO baru berdampingan dengan route lama.
4. Ubah tombol login utama ke SSO baru.
5. Uji seluruh alur di staging.
6. Setelah stabil dan cutover 2027, hapus route/tombol/kode SSO lama.
7. Jangan mengganti path callback lama tanpa mendaftarkan ulang redirect URI.

> Untuk langkah migrasi pada stack tertentu, lihat dokumen implementasi yang
> sesuai (`petunjuk_sso_laravel.md`, `petunjuk_sso_nextjs.md`, dan seterusnya).

---

## 10. Checklist pengujian

- [ ] Tombol login mengarah ke host/realm/client yang benar.
- [ ] Authorization URL berisi `state`, `code_challenge`, dan `S256`.
- [ ] Callback menolak state yang salah/kosong.
- [ ] Callback menukar code dengan `code_verifier` yang benar.
- [ ] Userinfo diambil dengan Bearer token.
- [ ] User dikenal dan aktif dapat login.
- [ ] User tidak dikenal ditolak dengan pesan umum.
- [ ] User nonaktif ditolak.
- [ ] Session ID berubah setelah login.
- [ ] Redirect tujuan hanya path internal.
- [ ] Logout menghapus sesi dan cookie.
- [ ] Route terproteksi mengarahkan ke login.
- [ ] Tidak ada secret/token di bundle frontend.
- [ ] Callback berfungsi di production HTTPS dan di balik reverse proxy.
- [ ] Error SSO tidak membocorkan detail sensitif.
- [ ] Build/typecheck/test lulus.

---

## 11. Troubleshooting

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `invalid_client` | client ID/secret salah, client auth method beda | Cek kredensial dan metode `client_secret_basic` vs `post`. |
| `invalid_grant` | code kedaluwarsa/sudah dipakai, redirect mismatch, verifier salah | Pastikan callback hanya sekali, redirect sama persis, simpan verifier. |
| `invalid_redirect_uri` | URI tidak terdaftar | Daftarkan URI persis; jangan menambah/mengurangi slash. |
| 403 `Just a moment...` | WAF/Cloudflare menolak request server | Kirim UA/Accept browser-like; hubungi admin SSO; jangan bypass. |
| `state mismatch` | Session tidak tersimpan, cookie hilang, multi-tab, domain proxy | Cek session store, `SameSite`, domain cookie, `trust proxy`, gunakan satu tab saat tes. |
| User tidak ditemukan | `preferred_username` beda, user nonaktif, case-sensitive | Cek userinfo dan data user lokal; jangan fallback ke email. |
| Redirect loop | callback dilindungi auth, cookie tidak terbaca | Pastikan callback publik dan session cookie bisa dibaca di path callback. |
| Login sukses tapi kembali ke login | session tidak persisten / `tahun_active` belum diset | Cek middleware aplikasi dan session regeneration. |

---

## 12. Template prompt untuk AI berikutnya

Gunakan prompt ini saat meminta AI menerapkan SSO:

```text
Baca `petunjuk_sso.md` dan `petunjuk_sso_<stack>.md` di root repo ini.
Terapkan SSO BPS baru (bukan SSO lama) ke aplikasi ini.

Konteks:
- Stack: <Laravel/Express/Go/Rust/Next.js>
- Login saat ini: <sudah ada / belum ada / file terkait>
- Redirect URI yang terdaftar: <isi>
- Client ID/secret: <isi dari env, jangan hardcode>
- Scope: <isi>
- Aturan user: <hanya user aktif di DB / auto-provision nonaktif>
- Path callback harus tetap: <isi jika sudah terdaftar>

Yang harus dilakukan:
1. Inventarisasi login/auth yang ada.
2. Ubah/tambah tombol login ke route SSO baru.
3. Implementasikan start + callback + logout sesuai dokumen.
4. Tambahkan env ke `.env.example` tanpa secret asli.
5. Uji state mismatch, user tidak dikenal, user nonaktif, logout, dan redirect.
6. Laporkan file yang berubah dan hasil build/test.

Jangan mengarang endpoint/client/redirect. Jika ada yang belum pasti, tanya dulu.
```

---

## 13. Definition of done

Pekerjaan SSO dianggap selesai jika:

1. Pengguna dapat login lewat SSO BPS baru tanpa password lokal.
2. Identitas diambil dari `preferred_username` hasil userinfo, bukan input user.
3. State, PKCE, dan redirect URI tervalidasi.
4. User tidak dikenal/nonaktif ditolak dengan aman.
5. Sesi lokal dibuat ulang setelah login dan logout membersihkannya.
6. Tidak ada secret di frontend.
7. Semua checklist pengujian lulus.
8. Dokumentasi `.env.example` diperbarui.
