# Petunjuk SSO BPS Baru — Next.js (App Router)

> **Baca [`petunjuk_sso.md`](./petunjuk_sso.md) terlebih dahulu.** Dokumen ini
> hanya berisi implementasi Next.js. Aturan keamanan, endpoint, kontrak klaim,
> dan checklist umum ada di dokumen umum.
>
> Target: Next.js 14/15 App Router, React 18/19, TypeScript, Node.js runtime
> untuk route handler SSO.

## 0. Yang harus dilakukan AI

1. Cari login/auth yang sudah ada (`middleware.ts`, `app/login`, `app/(auth)`,
   `auth.ts`, NextAuth, dsb).
2. Jika sudah ada halaman login, ubah tombol/primary action ke route SSO baru.
   Jangan membuat halaman login duplikat.
3. Jika belum ada, buat `app/login/page.tsx` minimal dengan satu tombol
   **Login SSO BPS**.
4. Tambahkan env SSO ke `.env.local` dan `.env.example` (placeholder saja).
5. Implementasikan route handler `app/api/auth/sso/route.ts` (start) dan
   `app/api/auth/sso/callback/route.ts` (callback), plus logout.
6. Simpan state + PKCE verifier + sesi di cookie **HttpOnly** bertanda tangan
   (`jose`), jangan di localStorage.
7. Cocokkan `preferred_username` ke user lokal yang aktif.
8. Uji state salah, user tidak dikenal, user nonaktif, dan logout.

> **Penting:** semua langkah token exchange dan userinfo harus berjalan di
> server (route handler / server action), **bukan** di client component.
> Jangan pernah memakai prefix `NEXT_PUBLIC_` untuk client secret.

---

## 1. Dependency

```bash
npm install jose
```

`jose` dipakai untuk menandatangani dan memverifikasi cookie sesi (JWT) tanpa
menambah dependency besar. Jika aplikasi sudah memakai library sesi lain
(iron-session, NextAuth, database session), gunakan yang sudah ada asalkan
cookie tetap `HttpOnly` dan datanya diverifikasi di server.

Opsional untuk verifikasi ID token (JWKS):

```bash
npm install jose
```

`jose` sudah mendukung `createRemoteJWKSet` + `jwtVerify`, jadi tidak perlu
library tambahan.

Database (contoh): `pg`, `mysql2`, `@prisma/client`, atau `drizzle-orm` sesuai
stack aplikasi. Bagian user lookup di bawah sengaja memakai placeholder.

---

## 2. Environment

`.env.local` (contoh format, **jangan commit secret asli**):

```dotenv
NODE_ENV=development
APP_URL=http://localhost:3000

# Kunci untuk menandatangani cookie sesi. BUKAN client secret.
# Minimal 32 byte acak, contoh hasil: openssl rand -base64 48
SESSION_SECRET=ganti-dengan-string-acak-minimal-32-byte

SSO_BASE_URL=https://accounts.bps.go.id
SSO_REALM=pegawai
SSO_CLIENT_ID=isi-client-id
SSO_CLIENT_SECRET=isi-client-secret
SSO_REDIRECT_URI=http://localhost:3000/api/auth/sso/callback
SSO_SCOPE=openid profile email
SSO_POST_LOGOUT_REDIRECT_URI=http://localhost:3000/login
```

`.env.example`:

```dotenv
NODE_ENV=
APP_URL=
SESSION_SECRET=
SSO_BASE_URL=
SSO_REALM=
SSO_CLIENT_ID=
SSO_CLIENT_SECRET=
SSO_REDIRECT_URI=
SSO_SCOPE=
SSO_POST_LOGOUT_REDIRECT_URI=
```

Aturan:

- `SSO_CLIENT_SECRET` **hanya** dibaca di server. Jangan pernah memberi prefix
  `NEXT_PUBLIC_`.
- `SESSION_SECRET` berbeda dari client secret.
- `SSO_REDIRECT_URI` harus **sama persis** dengan yang didaftarkan di SSO
  (skema, host, port, path, trailing slash).
- Development dan production memakai redirect URI berbeda; daftarkan keduanya.
- Setelah mengubah env, restart `next dev`/`next start`. Env dibaca saat proses
  start, bukan hot-reload.

Helper konfigurasi (server-only):

```ts
// lib/sso/config.ts
import 'server-only';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Konfigurasi SSO '${name}' belum diisi.`);
  }
  return value;
}

export const ssoConfig = {
  baseUrl: (process.env.SSO_BASE_URL ?? 'https://accounts.bps.go.id').replace(/\/+$/, ''),
  realm: process.env.SSO_REALM ?? 'pegawai',
  clientId: required('SSO_CLIENT_ID'),
  clientSecret: required('SSO_CLIENT_SECRET'),
  redirectUri: required('SSO_REDIRECT_URI'),
  scope: process.env.SSO_SCOPE ?? 'openid profile email',
  postLogoutRedirectUri: process.env.SSO_POST_LOGOUT_REDIRECT_URI,
  sessionSecret: required('SESSION_SECRET'),
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
};

const prefix = `${ssoConfig.baseUrl}/realms/${ssoConfig.realm}/protocol/openid-connect`;

export const ssoEndpoints = {
  authorize: `${prefix}/auth`,
  token: `${prefix}/token`,
  userinfo: `${prefix}/userinfo`,
  logout: `${prefix}/logout`,
  jwks: `${prefix}/certs`,
};
```

`import 'server-only'` membuat build gagal jika file ini tanpa sengaja
di-import dari client component.

---

## 3. Struktur file yang disarankan

```text
app/
  api/
    auth/
      sso/
        route.ts            # start: redirect ke SSO
        callback/
          route.ts          # callback: tukar code, buat sesi
      logout/
        route.ts            # logout
  login/
    page.tsx                # halaman login minimal
  dashboard/
    page.tsx                # contoh halaman terproteksi
middleware.ts               # proteksi route (opsional, lihat bagian 8)
lib/
  sso/
    config.ts
    pkce.ts
    session.ts
    users.ts
```

---

## 4. Helper PKCE, session, dan user

### 4.1 PKCE + random

```ts
// lib/sso/pkce.ts
import 'server-only';
import { createHash, randomBytes } from 'node:crypto';

export function randomUrlSafe(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value === '') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\') || /[\u0000-\u001f]/.test(value)) return '/';
  return value;
}

export function resolveInternalUrl(path: string, base: string): URL {
  const baseUrl = new URL(base);
  const target = new URL(path, baseUrl);
  return target.origin === baseUrl.origin ? target : baseUrl;
}
```

### 4.2 Cookie sesi bertanda tangan dengan `jose`

Kita memakai dua cookie terpisah:

- `sso_tx` — data transaksi sementara (state, verifier, returnTo), umur pendek
  (~10 menit), dihapus setelah callback.
- `sso_session` — sesi login pengguna setelah berhasil, umur sesuai kebijakan.

Keduanya ditandatangani (JWS) dan `HttpOnly`, sehingga tidak bisa dibaca/diubah
dari JavaScript.

```ts
// lib/sso/session.ts
import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { ssoConfig } from './config';

const encoder = new TextEncoder();
const secretKey = encoder.encode(ssoConfig.sessionSecret);

const TX_COOKIE = 'sso_tx';
const SESSION_COOKIE = 'sso_session';
const TX_MAX_AGE = 10 * 60; // 10 menit
const SESSION_MAX_AGE = 8 * 60 * 60; // 8 jam

const secure = process.env.NODE_ENV === 'production';

export type TxPayload = JWTPayload & {
  state: string;
  verifier: string;
  returnTo: string;
  tahun?: string;
};

export type SessionPayload = JWTPayload & {
  userId: string | number;
  username: string;
  name: string | null;
  role: string | null;
};

async function sign(payload: Record<string, unknown>, maxAge: number): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer('sso-bps-app')
    .setAudience('sso-bps-app')
    .setExpirationTime(`${maxAge}s`)
    .sign(secretKey);
}

async function verify<T>(token: string): Promise<T | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey, {
      issuer: 'sso-bps-app',
      audience: 'sso-bps-app',
    });
    return payload as T;
  } catch {
    return null;
  }
}

export async function saveTx(data: TxPayload): Promise<void> {
  const token = await sign(data, TX_MAX_AGE);
  (await cookies()).set(TX_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: TX_MAX_AGE,
  });
}

export async function readTx(): Promise<TxPayload | null> {
  const token = (await cookies()).get(TX_COOKIE)?.value;
  if (!token) return null;
  return verify<TxPayload>(token);
}

export async function clearTx(): Promise<void> {
  (await cookies()).delete(TX_COOKIE);
}

export async function saveSession(data: SessionPayload): Promise<void> {
  const token = await sign(data, SESSION_MAX_AGE);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verify<SessionPayload>(token);
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
```

Catatan:

- `cookies()` pada Next.js 15 bersifat async; kode di atas memakai `await`.
  Untuk Next.js 14, `cookies()` masih sinkron — sesuaikan (`cookies().set(...)`
  tanpa `await`).
- Jangan simpan access token di cookie ini. Cukup identitas minimal untuk sesi
  lokal.
- Mengganti nama cookie sesi saat login (mis. menambahkan suffix acak) adalah
  cara sederhana meniru session regeneration. Lihat bagian 9.

### 4.3 User lookup

```ts
// lib/sso/users.ts
import 'server-only';

export type LocalUser = {
  id: string | number;
  username: string;
  name: string | null;
  email: string | null;
  role: string | null;
  active: boolean;
};

export async function findActiveUser(username: string): Promise<LocalUser | null> {
  // TODO: ganti dengan query database aplikasi.
  //
  // Contoh Prisma:
  // const user = await prisma.user.findFirst({
  //   where: { username, active: true },
  //   select: { id: true, username: true, name: true, email: true, role: true, active: true },
  // });
  // return user ?? null;
  //
  // Contoh pg:
  // const { rows } = await pool.query(
  //   'SELECT id, username, name, email, role, active FROM users WHERE username = $1 AND active = true LIMIT 1',
  //   [username],
  // );
  // return rows[0] ?? null;

  throw new Error('findActiveUser belum diimplementasikan.');
}
```

Aturan: cari dengan `preferred_username`, hanya user aktif, jangan auto-provision
tanpa instruksi eksplisit.

---

## 5. Route handler start — `app/api/auth/sso/route.ts`

```ts
// app/api/auth/sso/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { ssoConfig, ssoEndpoints } from '@/lib/sso/config';
import { pkceChallenge, randomUrlSafe, safeReturnPath } from '@/lib/sso/pkce';
import { saveTx } from '@/lib/sso/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const state = randomUrlSafe(32);
  const verifier = randomUrlSafe(32);
  const challenge = pkceChallenge(verifier);
  const returnTo = safeReturnPath(req.nextUrl.searchParams.get('redirect'));

  await saveTx({ state, verifier, returnTo });

  const authorize = new URL(ssoEndpoints.authorize);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('client_id', ssoConfig.clientId);
  authorize.searchParams.set('redirect_uri', ssoConfig.redirectUri);
  authorize.searchParams.set('scope', ssoConfig.scope);
  authorize.searchParams.set('state', state);
  authorize.searchParams.set('code_challenge', challenge);
  authorize.searchParams.set('code_challenge_method', 'S256');

  return NextResponse.redirect(authorize.toString());
}
```

Catatan:

- `runtime = 'nodejs'` wajib karena kita memakai `node:crypto` dan `jose`
  dengan secret dari env server.
- Jangan memakai `fetch` dari client untuk memulai login. Cukup `<a href>` atau
  navigasi server agar cookie transaksi ikut tersimpan.
- `dynamic = 'force-dynamic'` mencegah hasil route di-cache.

---

## 6. Route handler callback — `app/api/auth/sso/callback/route.ts`

```ts
// app/api/auth/sso/callback/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { ssoConfig, ssoEndpoints } from '@/lib/sso/config';
import { findActiveUser } from '@/lib/sso/users';
import { resolveInternalUrl } from '@/lib/sso/pkce';
import {
  clearTx,
  readTx,
  saveSession,
} from '@/lib/sso/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const browserHeaders = {
  Accept: 'application/json, text/plain, */*',
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/142.0.0.0 Safari/537.36',
};

function loginError(code: string) {
  return NextResponse.redirect(new URL(`/login?error=${code}`, ssoConfig.appUrl));
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl;

  if (url.searchParams.get('error')) {
    console.warn('SSO provider error:', url.searchParams.get('error'));
    return loginError('provider');
  }

  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';
  const tx = await readTx();

  if (!tx || !code || !state || state !== tx.state) {
    console.warn('SSO callback ditolak: state/code tidak valid');
    await clearTx();
    return loginError('state');
  }

  // Hapus transaksi agar code tidak bisa diproses dua kali.
  await clearTx();

  let token: { access_token?: string; id_token?: string };

  try {
    const basic = Buffer.from(
      `${ssoConfig.clientId}:${ssoConfig.clientSecret}`,
    ).toString('base64');

    const tokenRes = await fetch(ssoEndpoints.token, {
      method: 'POST',
      headers: {
        ...browserHeaders,
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: ssoConfig.redirectUri,
        code_verifier: tx.verifier,
      }),
      cache: 'no-store',
    });

    if (!tokenRes.ok) {
      const body = (await tokenRes.text()).slice(0, 500);
      console.error('SSO token exchange gagal', tokenRes.status, body);
      return loginError('token');
    }

    token = await tokenRes.json();

    if (!token.access_token) {
      console.error('SSO access token tidak ditemukan');
      return loginError('token');
    }
  } catch (error) {
    console.error('SSO token exchange error', (error as Error).message);
    return loginError('token');
  }

  let claims: {
    sub?: string;
    preferred_username?: string;
    name?: string;
    email?: string;
  };

  try {
    const infoRes = await fetch(ssoEndpoints.userinfo, {
      headers: {
        ...browserHeaders,
        Authorization: `Bearer ${token.access_token}`,
      },
      cache: 'no-store',
    });

    if (!infoRes.ok) {
      const body = (await infoRes.text()).slice(0, 500);
      console.error('SSO userinfo gagal', infoRes.status, body);
      return loginError('userinfo');
    }

    claims = await infoRes.json();

    if (!claims.preferred_username) {
      console.error('SSO userinfo tanpa preferred_username');
      return loginError('userinfo');
    }
  } catch (error) {
    console.error('SSO userinfo error', (error as Error).message);
    return loginError('userinfo');
  }

  let user;

  try {
    user = await findActiveUser(claims.preferred_username);

    if (!user) {
      console.warn('SSO user tidak ditemukan/nonaktif:', claims.preferred_username);
      return loginError('access');
    }
  } catch (error) {
    console.error('SSO user lookup error', (error as Error).message);
    return loginError('access');
  }

  await saveSession({
    userId: user.id,
    username: user.username,
    name: claims.name ?? user.name,
    role: user.role,
  });

  const destination = resolveInternalUrl(tx.returnTo, ssoConfig.appUrl);
  return NextResponse.redirect(destination);
}
```

Catatan:

- Jika client memakai `client_secret_post`, kirim `client_id` + `client_secret`
  di body dan hapus header `Authorization`. **Jangan kirim dua-duanya.**
- Header browser-like dipertahankan untuk menghindari WAF Cloudflare (lihat
  `petunjuk_sso.md` bagian 6).
- Jangan log `code`, token, atau body penuh.
- Callback ini **publik**. Jangan menambahkan pengecekan sesi login di sini.

---

## 7. Halaman login — `app/login/page.tsx`

### 7.1 Jika belum ada login

```tsx
// app/login/page.tsx
type Props = {
  // Next.js 15: searchParams adalah Promise.
  // Next.js 14: hapus Promise dan await di bawah.
  searchParams: Promise<{ error?: string }>;
};

export default async function LoginPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const hasError = Boolean(error);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Login Aplikasi</h1>

      {hasError && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          Login SSO gagal. Silakan coba lagi.
        </p>
      )}

      {/* Navigasi biasa, bukan fetch, agar cookie transaksi ikut tersimpan. */}
      <a
        href="/api/auth/sso"
        className="inline-block rounded-lg bg-blue-600 px-5 py-3 text-center font-medium text-white hover:bg-blue-700"
      >
        Login SSO BPS
      </a>
    </main>
  );
}
```

Jika memakai pemilihan tahun/unit kerja, kirim sebagai query:

```tsx
<a href={`/api/auth/sso?redirect=/dashboard`}>Login SSO BPS</a>
```

Untuk tahun, tambahkan form GET yang mengarah ke `/api/auth/sso` dan teruskan
`tahun` di query. Tambahkan field opsional `tahun?: string` pada `TxPayload`,
simpan di route start, lalu setelah callback simpan nilainya ke sesi aplikasi
atau database. Jangan mengandalkan query setelah login selesai.

### 7.2 Jika login sudah ada

- Cari tombol/form login utama.
- Ubah `action`/`href` menjadi `/api/auth/sso` (atau route start aplikasi).
- Pertahankan desain, validasi, dan pemilihan tahun/unit kerja.
- Jangan menambahkan form password kalau aplikasi full SSO.
- Jangan memakai `router.push`/`fetch` untuk memulai login; gunakan `<a href>`
  atau `redirect()` server agar cookie HttpOnly transaksi ter-set sebelum
  browser meninggalkan aplikasi.

---

## 8. Middleware dan proteksi route

Ada dua pendekatan. Pilih salah satu, jangan campur.

### 8.1 Proteksi di layout/server component (disarankan)

Next.js App Router tidak mewajibkan middleware. Cara paling aman adalah cek
sesi di layout server untuk grup route terproteksi:

```tsx
// app/(protected)/layout.tsx
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/sso/session';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect('/login');
  return <>{children}</>;
}
```

Letakkan halaman terproteksi di dalam `app/(protected)/`. Route
`app/api/auth/**` dan `app/login` berada di luar grup ini sehingga tetap publik.

### 8.2 Middleware (opsional)

`middleware.ts` berjalan di Edge runtime dan **tidak bisa** memakai `node:crypto`
atau secret berat. Karena itu:

- Jangan melakukan token exchange atau verifikasi user di middleware.
- Middleware hanya boleh mengecek keberadaan cookie sesi (bukan
  mempercayai isinya untuk otorisasi sensitif).
- Verifikasi sesi sebenarnya tetap di server component/route handler.

```ts
// middleware.ts
import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_PREFIXES = ['/login', '/api/auth'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const hasSession = req.cookies.has('sso_session');
  if (!hasSession) {
    const login = new URL('/login', req.url);
    login.searchParams.set('redirect', pathname);
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
```

Aturan:

- Jangan menaruh `/api/auth/sso/callback` di balik pengecekan sesi login.
- Jangan mengandalkan middleware saja untuk otorisasi; tetap verifikasi di
  server yang memproses data.

---

## 9. Session regeneration

JWT cookie tidak punya session ID yang bisa di-regenerate seperti session
server. Dua opsi aman:

1. **Rotasi cookie saat login:** `saveSession` menulis cookie baru dengan
   `issuedAt` baru. Cookie transaksi lama (`sso_tx`) sudah dihapus di callback.
2. **Session server-side (lebih kuat):** simpan ID sesi acak di cookie dan
   simpan data sesi di Redis/DB. Saat login, buat ID sesi baru dan hapus yang
   lama. Gunakan ini jika aplikasi butuh pencabutan sesi (logout di semua
   perangkat, dsb).

Jika memakai opsi 2, ganti `saveSession`/`getSession` dengan lookup ke store.
Jangan menaruh data sensitif di cookie yang bisa dibaca client.

---

## 10. Logout — `app/api/auth/logout/route.ts`

```ts
// app/api/auth/logout/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { ssoConfig } from '@/lib/sso/config';
import { destroySession } from '@/lib/sso/session';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  await destroySession();

  // Logout federated hanya jika post_logout_redirect_uri terdaftar.
  // Jika belum, cukup redirect ke /login (cegah loop).
  if (ssoConfig.postLogoutRedirectUri) {
    const url = new URL(`${ssoConfig.baseUrl}/realms/${ssoConfig.realm}/protocol/openid-connect/logout`);
    url.searchParams.set('post_logout_redirect_uri', ssoConfig.postLogoutRedirectUri);
    // id_token_hint opsional; hanya jika disimpan dan didukung client.
    return NextResponse.redirect(url.toString());
  }

  return NextResponse.redirect(new URL('/login', ssoConfig.appUrl));
}
```

Tombol logout di UI:

```tsx
<form action="/api/auth/logout" method="post">
  <button type="submit">Logout</button>
</form>
```

Aturan:

- Gunakan `POST` untuk logout (hindari logout via link GET yang bisa di-CSRF).
- Jika memakai federated logout, simpan `id_token` di sesi server (bukan
  cookie client) dan tambahkan `id_token_hint`.
- Jika `post_logout_redirect_uri` belum didaftarkan di SSO, **jangan** arahkan
  ke endpoint logout SSO; cukup hapus sesi lokal.

---

## 11. Integrasi ke aplikasi yang sudah ada

Inventarisasi dulu:

```bash
rg -n "login|logout|auth|middleware|cookies" app middleware.ts lib 2>/dev/null | head -100
```

Jika sudah ada:

- **NextAuth/Auth.js:** paling aman menambahkan provider OIDC Keycloak baru
  dengan konfigurasi `issuer` = `{SSO_BASE_URL}/realms/{SSO_REALM}` dan flow
  authorization code + PKCE. Jangan mencampur dua sistem sesi. Jika memilih
  implementasi manual di dokumen ini, hapus/ matikan NextAuth agar tidak ada dua
  cookie sesi.
- **iron-session / custom cookie:** gunakan helper `getSession`/`saveSession`
  di atas atau adaptasi ke format yang ada; jangan membuat dua mekanisme sesi.
- **Middleware lama:** pastikan route callback SSO tetap publik.
- **Halaman login lama:** ubah tombol utama ke `/api/auth/sso`.

Jika belum ada:

- Tambahkan `app/login/page.tsx`, `app/dashboard/page.tsx`, dan grup
  `app/(protected)/layout.tsx`.

Jangan menghapus login lama sebelum cutover 2027 disetujui.

---

## 12. Verifikasi ID token (opsional tetapi dianjurkan)

Jika ingin memverifikasi `id_token` selain memanggil `userinfo`:

```ts
// lib/sso/idtoken.ts
import 'server-only';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ssoConfig, ssoEndpoints } from './config';

const jwks = createRemoteJWKSet(new URL(ssoEndpoints.jwks));

export async function verifyIdToken(idToken: string) {
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: `${ssoConfig.baseUrl}/realms/${ssoConfig.realm}`,
    audience: ssoConfig.clientId,
  });
  return payload;
}
```

Aturan:

- Verifikasi `iss`, `aud`, `exp`, dan signature lewat JWKS.
- Jika memakai `nonce`, simpan di cookie transaksi dan cocokkan.
- Jangan mempercayai `id_token` tanpa verifikasi.
- `userinfo` tetap dipanggil dengan access token untuk identitas login.

---

## 13. Contoh test

Jika memakai Vitest/Jest dengan mock `fetch`, uji minimal:

- Start menghasilkan redirect ke host/realm yang benar dengan `state`,
  `code_challenge`, dan `S256`.
- Callback dengan state salah ditolak dan mengarah ke `/login?error=state`.
- Callback sukses membuat cookie `sso_session` dan redirect ke `returnTo`.
- Callback menolak user tidak dikenal/nonaktif (`error=access`).
- Logout menghapus cookie sesi.

Contoh (Vitest, disederhanakan):

```ts
import { describe, it, expect, vi } from 'vitest';

describe('sso callback', () => {
  it('menolak state yang salah', async () => {
    // Arrange: siapkan Request dengan ?code=abc&state=salah,
    // dan cookie sso_tx yang berisi state berbeda.
    // Act: panggil GET dari route callback.
    // Assert: response.redirect ke /login?error=state dan cookie sso_tx terhapus.
  });
});
```

Jangan memanggil SSO asli di test otomatis. Gunakan `vi.stubGlobal('fetch', ...)`
atau MSW untuk meniru token/userinfo.

---

## 14. Checklist Next.js

- [ ] `.env.example` berisi variabel SSO tanpa secret.
- [ ] Client secret tidak berprefix `NEXT_PUBLIC_` dan tidak masuk bundle.
- [ ] `lib/sso/config.ts` memakai `import 'server-only'`.
- [ ] Route start memakai `runtime = 'nodejs'` dan `dynamic = 'force-dynamic'`.
- [ ] Start menyimpan state + verifier di cookie HttpOnly sebelum redirect.
- [ ] Callback memvalidasi state dan menghapus cookie transaksi.
- [ ] Token exchange mengirim `code_verifier`.
- [ ] Userinfo memakai Bearer token.
- [ ] Hanya user aktif yang diterima.
- [ ] Cookie `HttpOnly`, `Secure` (production), `SameSite=Lax`.
- [ ] Redirect tujuan hanya path internal.
- [ ] Callback SSO tidak diproteksi login.
- [ ] Logout `POST` menghapus cookie sesi.
- [ ] Header UA/Accept browser-like untuk token/userinfo.
- [ ] Tidak ada token/code/secret di log.
- [ ] `next build` dan `next lint`/typecheck lulus.
- [ ] Uji state salah, token gagal, user tidak dikenal, logout.

---

## 15. Troubleshooting Next.js

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `state mismatch` | Cookie transaksi tidak tersimpan sebelum redirect | Mulai login via `<a href>`, bukan fetch; pastikan `saveTx` selesai sebelum redirect. |
| Cookie tidak terkirim | `secure: true` di HTTP lokal, domain/path salah | Set `NODE_ENV` benar; cookie `path: '/'`; akses via `localhost` yang sama. |
| `invalid_client` | Basic vs POST, secret salah, env belum restart | Cek metode client; restart dev/server setelah ubah env. |
| `invalid_grant` | code/redirect/verifier tidak cocok | Pastikan `SSO_REDIRECT_URI` persis, callback sekali, cookie verifier utuh. |
| 403 `Just a moment...` | WAF Cloudflare | Kirim UA/Accept browser-like; hubungi admin SSO; jangan bypass. |
| `cookies() should be awaited` | Next.js 15 async API | Tambahkan `await cookies()` dan `async` pada helper. |
| Build error `server-only` | File server di-import client component | Pindahkan logic ke route handler/server component. |
| Redirect loop | Callback ikut diproteksi middleware | Kecualikan `/api/auth/**` dan `/login` dari middleware. |
| Session hilang setelah login | Cookie tidak di-set di response | Pastikan `saveSession` dipanggil di route handler sebelum `NextResponse.redirect`. |
| `preferred_username` kosong | Scope kurang / claim tidak diminta | Konfirmasi scope ke admin SSO; jangan fallback ke email. |
