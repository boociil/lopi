# Petunjuk SSO BPS Baru — Node.js + Express

> **Baca [`petunjuk_sso.md`](./petunjuk_sso.md) terlebih dahulu.** Dokumen ini
> hanya berisi implementasi Express. Aturan keamanan dan kontrak klaim ada di
> dokumen umum.
>
> Target: Node.js 20+, Express 4/5, ESM.

## 0. Yang harus dilakukan AI

1. Cari login/auth yang sudah ada.
2. Jika sudah ada, ubah tombol/route login ke SSO baru; jangan duplikasi.
3. Jika belum ada, buat halaman login minimal dengan tombol SSO.
4. Tambahkan env SSO ke `.env` + `.env.example`.
5. Implementasikan start, callback, dan logout.
6. Gunakan `express-session` dengan store produksi (Redis), bukan MemoryStore.
7. Uji state salah, user tidak dikenal, user nonaktif, dan logout.

---

## 1. Dependency

Minimal:

```bash
npm init -y
npm install express express-session
```

Produksi (disarankan):

```bash
npm install connect-redis redis
```

Jika memakai TypeScript, tambahkan tipe:

```bash
npm install -D typescript @types/express @types/express-session @types/node tsx
```

Atur `package.json`:

```json
{
  "type": "module",
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js"
  }
}
```

---

## 2. Environment

`.env` (contoh format, jangan isi secret asli di repo):

```dotenv
NODE_ENV=development
PORT=3000
SESSION_SECRET=ganti-dengan-string-acak-minimal-32-byte

SSO_BASE_URL=https://accounts.bps.go.id
SSO_REALM=pegawai
SSO_CLIENT_ID=isi-client-id
SSO_CLIENT_SECRET=isi-client-secret
SSO_REDIRECT_URI=http://localhost:3000/auth/sso/callback
SSO_SCOPE=openid profile email
SSO_POST_LOGOUT_REDIRECT_URI=http://localhost:3000/login
```

`.env.example`:

```dotenv
NODE_ENV=
PORT=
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

- `SESSION_SECRET` berbeda dari client secret.
- Jangan pernah mengirim `SSO_CLIENT_SECRET` ke browser.
- Di production, `SSO_REDIRECT_URI` harus HTTPS dan persis terdaftar.
- Jangan memakai `dotenv` yang mengekspos env ke frontend.

---

## 3. Struktur file yang disarankan

```text
server.js
lib/sso.js
lib/users.js
views/login.html          # atau render HTML inline
.env
.env.example
```

---

## 4. Konfigurasi dan helper `lib/sso.js`

```js
import crypto from 'node:crypto';

export const ssoConfig = {
    baseUrl: process.env.SSO_BASE_URL ?? 'https://accounts.bps.go.id',
    realm: process.env.SSO_REALM ?? 'pegawai',
    clientId: process.env.SSO_CLIENT_ID,
    clientSecret: process.env.SSO_CLIENT_SECRET,
    redirectUri: process.env.SSO_REDIRECT_URI,
    scope: process.env.SSO_SCOPE ?? 'openid profile email',
    postLogoutRedirectUri: process.env.SSO_POST_LOGOUT_REDIRECT_URI,
};

export const ssoEndpoints = (() => {
    const base = ssoConfig.baseUrl.replace(/\/+$/, '');
    const prefix = `${base}/realms/${ssoConfig.realm}/protocol/openid-connect`;

    return {
        authorize: `${prefix}/auth`,
        token: `${prefix}/token`,
        userinfo: `${prefix}/userinfo`,
        logout: `${prefix}/logout`,
    };
})();

export const browserUserAgent =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/142.0.0.0 Safari/537.36';

export const browserHeaders = {
    Accept: 'application/json, text/plain, */*',
    'User-Agent': browserUserAgent,
};

export function randomUrlSafe(bytes = 32) {
    return crypto.randomBytes(bytes).toString('base64url');
}

export function pkceChallenge(verifier) {
    return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function safeReturnPath(value) {
    if (typeof value !== 'string' || value === '') return '/';
    if (!value.startsWith('/') || value.startsWith('//')) return '/';
    if (value.includes('\\') || /[\u0000-\u001f]/.test(value)) return '/';
    return value;
}

export function assertSsoConfig() {
    const required = [
        'clientId',
        'clientSecret',
        'redirectUri',
    ];

    for (const key of required) {
        if (!ssoConfig[key]) {
            throw new Error(`Konfigurasi SSO '${key}' belum diisi.`);
        }
    }
}
```

---

## 5. Server Express lengkap

```js
import express from 'express';
import session from 'express-session';
import {
    assertSsoConfig,
    browserHeaders,
    pkceChallenge,
    randomUrlSafe,
    safeReturnPath,
    ssoConfig,
    ssoEndpoints,
} from './lib/sso.js';
import { findActiveUser } from './lib/users.js';

assertSsoConfig();

const app = express();
app.set('trust proxy', 1);

app.use(
    session({
        name: 'sso.sid',
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 8 * 60 * 60 * 1000,
        },
    }),
);

// -----------------------------
// Halaman login minimal
// -----------------------------
app.get('/login', (req, res) => {
    const error = req.query.error;

    res.type('html').send(`
        <!doctype html>
        <html lang="id">
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Login</title>
        </head>
        <body style="font-family: sans-serif; max-width: 420px; margin: 10vh auto;">
            <h1>Login Aplikasi</h1>
            ${error ? `<p style="color:#b00020">Login SSO gagal. Silakan coba lagi.</p>` : ''}
            <a href="/auth/sso?redirect=/"
               style="display:inline-block;padding:12px 20px;background:#1f6feb;color:#fff;text-decoration:none;border-radius:8px;">
                Login SSO BPS
            </a>
        </body>
        </html>
    `);
});

// -----------------------------
// Mulai login SSO
// -----------------------------
app.get('/auth/sso', (req, res, next) => {
    const state = randomUrlSafe(32);
    const verifier = randomUrlSafe(32);
    const challenge = pkceChallenge(verifier);

    req.session.sso = {
        state,
        verifier,
        returnTo: safeReturnPath(req.query.redirect),
    };

    // Simpan session SEBELUM redirect agar state tidak hilang.
    req.session.save((err) => {
        if (err) return next(err);

        const url = new URL(ssoEndpoints.authorize);
        url.searchParams.set('response_type', 'code');
        url.searchParams.set('client_id', ssoConfig.clientId);
        url.searchParams.set('redirect_uri', ssoConfig.redirectUri);
        url.searchParams.set('scope', ssoConfig.scope);
        url.searchParams.set('state', state);
        url.searchParams.set('code_challenge', challenge);
        url.searchParams.set('code_challenge_method', 'S256');

        res.redirect(url.toString());
    });
});

// -----------------------------
// Callback SSO
// -----------------------------
app.get('/auth/sso/callback', async (req, res, next) => {
    const stored = req.session.sso;
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!stored || !code || !state || state !== stored.state) {
        delete req.session.sso;

        return res.redirect('/login?error=state');
    }

    const { verifier, returnTo } = stored;
    delete req.session.sso;

    let token;

    try {
        const basic = Buffer.from(
            `${ssoConfig.clientId}:${ssoConfig.clientSecret}`,
        ).toString('base64');

        const tokenResponse = await fetch(ssoEndpoints.token, {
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
                code_verifier: verifier,
            }),
            cache: 'no-store',
        });

        if (!tokenResponse.ok) {
            console.error('SSO token exchange gagal', tokenResponse.status);
            return res.redirect('/login?error=token');
        }

        token = await tokenResponse.json();

        if (!token?.access_token) {
            console.error('SSO access token tidak ditemukan');
            return res.redirect('/login?error=token');
        }
    } catch (error) {
        console.error('SSO token exchange error', error.message);
        return res.redirect('/login?error=token');
    }

    let claims;

    try {
        const userinfoResponse = await fetch(ssoEndpoints.userinfo, {
            headers: {
                ...browserHeaders,
                Authorization: `Bearer ${token.access_token}`,
            },
            cache: 'no-store',
        });

        if (!userinfoResponse.ok) {
            console.error('SSO userinfo gagal', userinfoResponse.status);
            return res.redirect('/login?error=userinfo');
        }

        claims = await userinfoResponse.json();

        if (!claims?.preferred_username) {
            console.error('SSO userinfo tanpa preferred_username');
            return res.redirect('/login?error=userinfo');
        }
    } catch (error) {
        console.error('SSO userinfo error', error.message);
        return res.redirect('/login?error=userinfo');
    }

    try {
        const user = await findActiveUser(claims.preferred_username);

        if (!user) {
            console.warn('SSO user tidak ditemukan/nonaktif', {
                username: claims.preferred_username,
            });

            return res.redirect('/login?error=access');
        }

        // Regenerate session ID untuk mencegah session fixation.
        req.session.regenerate((err) => {
            if (err) return next(err);

            req.session.user = {
                id: user.id,
                username: user.username,
                name: claims.name ?? user.name ?? null,
                email: claims.email ?? user.email ?? null,
                role: user.role,
            };

            req.session.save((err) => {
                if (err) return next(err);
                res.redirect(safeReturnPath(returnTo));
            });
        });
    } catch (error) {
        next(error);
    }
});

// -----------------------------
// Route terproteksi (contoh)
// -----------------------------
function requireAuth(req, res, next) {
    if (!req.session.user) {
        return res.redirect('/login');
    }

    next();
}

app.get('/dashboard', requireAuth, (req, res) => {
    res.type('html').send(`
        <h1>Dashboard</h1>
        <p>Login sebagai ${req.session.user.username}</p>
        <form method="POST" action="/logout">
            <button type="submit">Logout</button>
        </form>
    `);
});

// -----------------------------
// Logout
// -----------------------------
app.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
        if (err) return next(err);

        res.clearCookie('sso.sid');
        res.redirect('/login');
    });
});

app.use((err, req, res, next) => {
    console.error('Unhandled error', err);
    res.status(500).send('Terjadi kesalahan.');
});

app.listen(process.env.PORT ?? 3000, () => {
    console.log(`Server berjalan di port ${process.env.PORT ?? 3000}`);
});
```

### 5.1 `lib/users.js` (placeholder)

Ganti dengan query database aplikasi.

```js
export async function findActiveUser(username) {
    // Contoh dengan PostgreSQL:
    //
    // const result = await pool.query(
    //   `SELECT id, username, name, email, role
    //      FROM users
    //     WHERE username = $1 AND active = true
    //     LIMIT 1`,
    //   [username],
    // );
    //
    // return result.rows[0] ?? null;

    throw new Error('findActiveUser belum diimplementasikan.');
}
```

Aturan:

- Gunakan `preferred_username`, bukan email.
- Hanya kembalikan user aktif.
- Jangan membuat user otomatis di fungsi ini.
- Jangan menyimpan token SSO ke cookie browser.

---

## 6. Jika aplikasi sudah punya login

Cari:

```bash
rg -n "login|logout|session|passport|auth" server.js src routes app 2>/dev/null | head -100
```

Jika sudah ada halaman login:

- Ganti link/form login utama agar menuju `/auth/sso?redirect=...`.
- Jangan menambahkan form password baru.
- Jika memakai Passport/Auth.js/strategi lain, tetap gunakan protokol SSO ini
  atau ganti strategi ke OIDC; jangan mencampur dua sesi.
- Pertahankan middleware role/permission lokal.

Jika belum ada:

- Pakai halaman login minimal di atas.
- Tambahkan halaman `/dashboard` sebagai tujuan default.

---

## 7. Sesi produksi

MemoryStore hanya untuk development. Di production:

```js
import { createClient } from 'redis';
import RedisStore from 'connect-redis';

const redis = createClient({ url: process.env.REDIS_URL });
await redis.connect();

app.use(
    session({
        store: new RedisStore({ client: redis }),
        // ...opsi lain
    }),
);
```

Pastikan:

- `trust proxy` benar di balik Nginx/Cloudflare.
- Cookie `Secure` aktif di HTTPS.
- Domain cookie tidak bentrok dengan aplikasi lain.
- Session dibersihkan saat logout.
- Callback tidak memakai middleware yang mewajibkan login.

---

## 8. Logout federated (opsional)

Hanya jika client SSO mendukung `post_logout_redirect_uri`:

1. Saat login, simpan `token.id_token` di server session.
2. Saat logout, ambil `id_token` sebelum destroy session.
3. Redirect ke:

```text
{logout}?id_token_hint={id_token}&post_logout_redirect_uri={registered_uri}
```

Jika belum didaftarkan, cukup logout lokal. Jangan membuat loop redirect.

---

## 9. Checklist Express

- [ ] `.env.example` berisi variabel SSO tanpa secret.
- [ ] `SESSION_SECRET` kuat dan berbeda dari client secret.
- [ ] Store session production (Redis) terpasang.
- [ ] Start menyimpan state + verifier sebelum redirect.
- [ ] Callback memvalidasi state dengan tepat.
- [ ] Token exchange mengirim `code_verifier`.
- [ ] Userinfo memakai Bearer token.
- [ ] Hanya user aktif yang diizinkan.
- [ ] Session ID di-regenerate setelah login.
- [ ] Redirect tujuan hanya path internal.
- [ ] Logout menghapus session + cookie.
- [ ] Header UA/Accept browser-like untuk request server.
- [ ] Tidak ada secret di frontend.
- [ ] Uji state salah, token gagal, user tidak dikenal, logout.

---

## 10. Troubleshooting Express

| Gejala | Penyebab | Solusi |
|---|---|---|
| `state mismatch` | session belum tersimpan sebelum redirect | Panggil `req.session.save()` sebelum redirect. |
| Cookie hilang di production | `secure` + HTTP, proxy, domain | Pastikan HTTPS, `trust proxy`, dan cookie domain. |
| `invalid_client` | Basic vs POST, secret salah | Cek konfigurasi client; jangan kirim dua metode. |
| `invalid_grant` | code/redirect/verifier tidak cocok | Pastikan callback sekali dan `SSO_REDIRECT_URI` persis. |
| 403 `Just a moment...` | WAF Cloudflare | Kirim UA/Accept browser-like; hubungi admin SSO. |
| Session hilang setelah login | `regenerate` tidak menyimpan data | Set data setelah regenerate lalu `session.save()`. |
| User tidak ditemukan | `preferred_username` beda | Cek query DB dan status aktif. |
| Logout tidak menghapus cookie | nama cookie beda | Samakan `name` pada session dan `clearCookie`. |
