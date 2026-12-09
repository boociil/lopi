# Petunjuk SSO BPS Baru — Rust

> **Baca [`petunjuk_sso.md`](./petunjuk_sso.md) terlebih dahulu.** Dokumen ini
> hanya berisi implementasi Rust. Aturan keamanan dan kontrak klaim ada di
> dokumen umum.
>
> Target: Rust stable, Axum 0.8, Tower Sessions 0.14, Reqwest 0.12.

## 0. Yang harus dilakukan AI

1. Cari login/auth yang sudah ada.
2. Jika sudah ada, ubah route/tombol login ke SSO baru.
3. Jika belum ada, buat halaman login minimal dengan tombol SSO.
4. Tambahkan env SSO ke environment dan contohnya.
5. Implementasikan start, callback, logout.
6. Gunakan session store server-side untuk production.
7. Uji state salah, user tidak dikenal, user nonaktif, dan logout.

---

## 1. Dependency

`Cargo.toml`:

```toml
[package]
name = "sso-bps"
version = "0.1.0"
edition = "2021"

[dependencies]
axum = "0.8"
tokio = { version = "1", features = ["full"] }
tower-sessions = { version = "0.14", features = ["memory-store"] }
reqwest = { version = "0.12", features = ["json"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rand = "0.8"
sha2 = "0.10"
base64 = "0.22"
url = "2"
```

Untuk produksi, gunakan session store Redis/Postgres (misalnya
`tower-sessions-redis-store` atau store SQL) dan `tracing` untuk logging.

---

## 2. Environment

```dotenv
APP_ENV=development
PORT=8080
SESSION_SECRET=ganti-dengan-string-acak-minimal-32-byte

SSO_BASE_URL=https://accounts.bps.go.id
SSO_REALM=pegawai
SSO_CLIENT_ID=isi-client-id
SSO_CLIENT_SECRET=isi-client-secret
SSO_REDIRECT_URI=http://localhost:8080/auth/sso/callback
SSO_SCOPE=openid profile email
SSO_POST_LOGOUT_REDIRECT_URI=http://localhost:8080/login
```

`.env.example`:

```dotenv
APP_ENV=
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

Jangan commit secret. Jangan menaruh client secret di kode frontend/WASM.

---

## 3. Implementasi lengkap `src/main.rs`

```rust
use std::env;
use std::sync::Arc;

use axum::{
    extract::{Query, State},
    http::{header::ACCEPT, StatusCode},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
    Router,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::RngCore;
use reqwest::header::USER_AGENT;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tower_sessions::{
    cookie::SameSite, MemoryStore, Session, SessionManagerLayer,
};
use url::Url;

const BROWSER_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) \
AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

const BROWSER_ACCEPT: &str = "application/json, text/plain, */*";

// ============================================================
// Config
// ============================================================

#[derive(Clone)]
struct Config {
    base_url: String,
    realm: String,
    client_id: String,
    client_secret: String,
    redirect_uri: String,
    scope: String,
    secure_cookie: bool,
}

impl Config {
    fn from_env() -> Self {
        let base_url = env::var("SSO_BASE_URL")
            .unwrap_or_else(|_| "https://accounts.bps.go.id".to_string());
        let realm =
            env::var("SSO_REALM").unwrap_or_else(|_| "pegawai".to_string());

        Self {
            base_url: base_url.trim_end_matches('/').to_string(),
            realm,
            client_id: required_env("SSO_CLIENT_ID"),
            client_secret: required_env("SSO_CLIENT_SECRET"),
            redirect_uri: required_env("SSO_REDIRECT_URI"),
            scope: env::var("SSO_SCOPE")
                .unwrap_or_else(|_| "openid profile email".to_string()),
            secure_cookie: env::var("APP_ENV").as_deref() == Ok("production"),
        }
    }

    fn realm_url(&self, suffix: &str) -> String {
        format!(
            "{}/realms/{}/protocol/openid-connect{}",
            self.base_url, self.realm, suffix
        )
    }

    fn authorize_url(&self) -> String {
        self.realm_url("/auth")
    }

    fn token_url(&self) -> String {
        self.realm_url("/token")
    }

    fn userinfo_url(&self) -> String {
        self.realm_url("/userinfo")
    }

    fn logout_url(&self) -> String {
        self.realm_url("/logout")
    }
}

fn required_env(key: &str) -> String {
    env::var(key).unwrap_or_else(|_| panic!("environment {key} wajib diisi"))
}

// ============================================================
// User
// ============================================================

#[derive(Clone)]
struct User {
    id: i64,
    username: String,
    name: String,
    email: String,
    role: String,
    active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SessionUser {
    id: i64,
    username: String,
    name: String,
    email: String,
    role: String,
}

// Ganti dengan query database (sqlx/diesel).
async fn find_active_user(username: &str) -> Result<Option<User>, String> {
    if username == "demo" {
        return Ok(Some(User {
            id: 1,
            username: "demo".to_string(),
            name: "User Demo".to_string(),
            email: "demo@example.go.id".to_string(),
            role: "user".to_string(),
            active: true,
        }));
    }

    // TODO: SELECT ... FROM users WHERE username = $1 AND active = true
    Ok(None)
}

// ============================================================
// SSO helpers
// ============================================================

#[derive(Deserialize)]
struct StartQuery {
    redirect: Option<String>,
    // Opsional untuk aplikasi yang memakai tahun aktif.
    tahun: Option<String>,
}

#[derive(Deserialize)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    #[serde(default)]
    id_token: Option<String>,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct UserInfo {
    sub: String,
    preferred_username: Option<String>,
    name: Option<String>,
    given_name: Option<String>,
    family_name: Option<String>,
    email: Option<String>,
    email_verified: Option<bool>,
    nip: Option<String>,
    #[serde(rename = "nip-lama")]
    nip_lama: Option<String>,
    foto: Option<String>,
    jabatan: Option<String>,
    golongan: Option<String>,
}

fn random_urlsafe(bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

fn pkce_challenge(verifier: &str) -> String {
    let sum = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(sum)
}

fn safe_return_path(value: Option<&str>) -> String {
    let Some(value) = value else {
        return "/".to_string();
    };

    if !value.starts_with('/')
        || value.starts_with("//")
        || value.contains('\\')
        || value.chars().any(|c| c.is_control())
    {
        return "/".to_string();
    }

    value.to_string()
}

fn choose(primary: Option<String>, fallback: String) -> String {
    primary.filter(|v| !v.is_empty()).unwrap_or(fallback)
}

// ============================================================
// App state & error
// ============================================================

#[derive(Clone)]
struct AppState {
    cfg: Arc<Config>,
    http: reqwest::Client,
}

#[derive(Debug)]
struct AppError(String);

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        eprintln!("SSO error: {}", self.0);
        (StatusCode::INTERNAL_SERVER_ERROR, "Terjadi kesalahan.").into_response()
    }
}

fn internal<E: std::fmt::Display>(error: E) -> AppError {
    AppError(error.to_string())
}

// ============================================================
// Handlers
// ============================================================

async fn login_page() -> Html<&'static str> {
    Html(
        r#"<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>Login</title></head>
<body style="font-family:sans-serif;max-width:420px;margin:10vh auto">
  <h1>Login Aplikasi</h1>
  <a href="/auth/sso?redirect=/"
     style="display:inline-block;padding:12px 20px;background:#1f6feb;color:#fff;text-decoration:none;border-radius:8px">
    Login SSO BPS
  </a>
</body>
</html>"#,
    )
}

async fn start_sso(
    State(state): State<AppState>,
    session: Session,
    Query(query): Query<StartQuery>,
) -> Result<Redirect, AppError> {
    let oauth_state = random_urlsafe(32).map_err(internal)?;
    let verifier = random_urlsafe(32).map_err(internal)?;
    let challenge = pkce_challenge(&verifier);

    session
        .insert("sso_state", oauth_state.clone())
        .await
        .map_err(internal)?;
    session
        .insert("sso_verifier", verifier.clone())
        .await
        .map_err(internal)?;
    session
        .insert(
            "sso_return_to",
            safe_return_path(query.redirect.as_deref()),
        )
        .await
        .map_err(internal)?;

    // Khusus aplikasi yang memakai tahun aktif.
    if let Some(tahun) = query.tahun {
        session
            .insert("tahun_active", tahun)
            .await
            .map_err(internal)?;
    }

    let mut url = Url::parse(&state.cfg.authorize_url()).map_err(internal)?;

    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("response_type", "code");
        pairs.append_pair("client_id", &state.cfg.client_id);
        pairs.append_pair("redirect_uri", &state.cfg.redirect_uri);
        pairs.append_pair("scope", &state.cfg.scope);
        pairs.append_pair("state", &oauth_state);
        pairs.append_pair("code_challenge", &challenge);
        pairs.append_pair("code_challenge_method", "S256");
    }

    Ok(Redirect::to(url.as_str()))
}

async fn callback(
    State(state): State<AppState>,
    session: Session,
    Query(query): Query<CallbackQuery>,
) -> Result<Redirect, AppError> {
    let expected_state: Option<String> = session
        .remove("sso_state")
        .await
        .map_err(internal)?;
    let verifier: Option<String> = session
        .remove("sso_verifier")
        .await
        .map_err(internal)?;
    let return_to: Option<String> = session
        .remove("sso_return_to")
        .await
        .map_err(internal)?;

    if query.error.is_some() {
        eprintln!("SSO provider error: {:?}", query.error);
        return Ok(Redirect::to("/login?error=provider"));
    }

    let code = query.code.filter(|v| !v.is_empty());
    let provided_state = query.state.filter(|v| !v.is_empty());

    let (Some(code), Some(provided_state), Some(expected_state), Some(verifier)) =
        (code, provided_state, expected_state, verifier)
    else {
        return Ok(Redirect::to("/login?error=state"));
    };

    if provided_state != expected_state {
        eprintln!("SSO state mismatch");
        return Ok(Redirect::to("/login?error=state"));
    }

    let token_response = state
        .http
        .post(state.cfg.token_url())
        .basic_auth(&state.cfg.client_id, Some(&state.cfg.client_secret))
        .header(ACCEPT, BROWSER_ACCEPT)
        .header(USER_AGENT, BROWSER_UA)
        .form(&[
            ("grant_type", "authorization_code"),
            ("code", code.as_str()),
            ("redirect_uri", state.cfg.redirect_uri.as_str()),
            ("code_verifier", verifier.as_str()),
        ])
        .send()
        .await
        .map_err(internal)?;

    if !token_response.status().is_success() {
        let status = token_response.status();
        let body = token_response.text().await.unwrap_or_default();
        eprintln!(
            "SSO token exchange gagal: status={} body={}",
            status,
            body.chars().take(500).collect::<String>()
        );
        return Ok(Redirect::to("/login?error=token"));
    }

    let token: TokenResponse = token_response.json().await.map_err(internal)?;

    let userinfo_response = state
        .http
        .get(state.cfg.userinfo_url())
        .bearer_auth(&token.access_token)
        .header(ACCEPT, BROWSER_ACCEPT)
        .header(USER_AGENT, BROWSER_UA)
        .send()
        .await
        .map_err(internal)?;

    if !userinfo_response.status().is_success() {
        let status = userinfo_response.status();
        let body = userinfo_response.text().await.unwrap_or_default();
        eprintln!(
            "SSO userinfo gagal: status={} body={}",
            status,
            body.chars().take(500).collect::<String>()
        );
        return Ok(Redirect::to("/login?error=userinfo"));
    }

    let claims: UserInfo = userinfo_response.json().await.map_err(internal)?;

    let Some(username) = claims.preferred_username.clone() else {
        eprintln!("SSO userinfo tanpa preferred_username");
        return Ok(Redirect::to("/login?error=userinfo"));
    };

    let Some(user) = find_active_user(&username).await.map_err(internal)? else {
        eprintln!("SSO user tidak ditemukan/nonaktif: {username}");
        return Ok(Redirect::to("/login?error=access"));
    };

    if !user.active {
        eprintln!("SSO user nonaktif: {username}");
        return Ok(Redirect::to("/login?error=access"));
    }

    // Regenerasi ID sesi untuk mencegah session fixation.
    session.cycle_id().await.map_err(internal)?;

    session
        .insert(
            "user",
            SessionUser {
                id: user.id,
                username: user.username.clone(),
                name: choose(claims.name.clone(), user.name),
                email: choose(claims.email.clone(), user.email),
                role: user.role,
            },
        )
        .await
        .map_err(internal)?;

    if let Some(id_token) = token.id_token {
        session
            .insert("sso_id_token", id_token)
            .await
            .map_err(internal)?;
    }

    Ok(Redirect::to(&safe_return_path(return_to.as_deref())))
}

async fn logout(session: Session) -> Result<Redirect, AppError> {
    session.flush().await.map_err(internal)?;
    Ok(Redirect::to("/login"))
}

async fn dashboard(session: Session) -> Result<Html<String>, Redirect> {
    let user: Option<SessionUser> = session
        .get("user")
        .await
        .map_err(|_| Redirect::to("/login"))?;

    let Some(user) = user else {
        return Err(Redirect::to("/login"));
    };

    Ok(Html(format!(
        "<h1>Dashboard</h1><p>Login sebagai {}</p>\
         <form method=\"POST\" action=\"/logout\">\
         <button type=\"submit\">Logout</button></form>",
        html_escape(&user.username)
    )))
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

// ============================================================
// Main
// ============================================================

#[tokio::main]
async fn main() {
    let cfg = Arc::new(Config::from_env());
    let app_state = AppState {
        cfg: cfg.clone(),
        http: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .expect("gagal membuat HTTP client"),
    };

    let session_layer = SessionManagerLayer::new(MemoryStore::default())
        .with_secure(cfg.secure_cookie)
        .with_same_site(SameSite::Lax)
        .with_http_only(true);

    let app = Router::new()
        .route("/login", get(login_page))
        .route("/auth/sso", get(start_sso))
        .route("/auth/sso/callback", get(callback))
        .route("/logout", post(logout))
        .route("/dashboard", get(dashboard))
        .layer(session_layer)
        .with_state(app_state);

    let port = env::var("PORT").unwrap_or_else(|_| "8080".to_string());
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}"))
        .await
        .expect("gagal bind port");

    println!("Server berjalan di :{port}");
    axum::serve(listener, app).await.expect("server error");
}
```

Catatan:

- `find_active_user` adalah placeholder. Ganti dengan query `sqlx`/`diesel`.
- `MemoryStore` hanya untuk development. Produksi wajib memakai store
  server-side.
- `session.cycle_id()` mengganti ID sesi setelah login.
- `UserInfo` memakai `Option` untuk klaim yang mungkin tidak tersedia.
- Jangan menganggap `nip`/`jabatan` selalu ada.
- `html_escape` manual dipakai agar contoh tidak menambah dependency; produksi
  boleh memakai template engine (Askama/Maud/Tera).

---

## 4. Integrasi ke aplikasi yang sudah ada

- Jika sudah memakai Axum, tambahkan route di router utama.
- Jika memakai Actix/Rocket, pindahkan pola handler dan session ke framework
  tersebut; protokol SSO tetap sama.
- Jika sudah punya auth/session, gunakan session yang sama.
- Jangan menaruh callback di middleware yang mewajibkan login.
- Pertahankan role/permission lokal.

Untuk route terproteksi, buat helper:

```rust
async fn current_user(session: &Session) -> Option<SessionUser> {
    session.get("user").await.ok().flatten()
}
```

Lalu di handler:

```rust
let Some(user) = current_user(&session).await else {
    return Err(Redirect::to("/login"));
};
```

---

## 5. Sesi produksi

- `MemoryStore` hilang saat restart dan tidak cocok untuk multi-instance.
- Gunakan Redis/Postgres session store.
- Cookie `Secure` di HTTPS, `HttpOnly`, `SameSite=Lax`.
- Jangan menyimpan access token di cookie; simpan hanya identitas minimal.
- `sso_id_token` hanya jika federated logout didukung.
- Logout harus menghapus session di server, bukan hanya cookie.

---

## 6. Logout federated (opsional)

Jika client SSO mendukung `post_logout_redirect_uri`:

1. Simpan `id_token` di session (`sso_id_token`).
2. Saat logout, ambil sebelum `flush`.
3. Redirect ke:

```text
{logout}?id_token_hint={id_token}&post_logout_redirect_uri={registered_uri}
```

Jika belum didaftarkan, cukup logout lokal.

---

## 7. Checklist Rust

- [ ] `SESSION_SECRET` kuat.
- [ ] `SSO_CLIENT_SECRET` hanya server.
- [ ] Start menyimpan state + verifier.
- [ ] Callback membandingkan state.
- [ ] Token exchange mengirim `code_verifier`.
- [ ] Userinfo memakai Bearer token.
- [ ] Hanya user aktif.
- [ ] `cycle_id()` setelah login.
- [ ] Redirect tujuan hanya path internal.
- [ ] Logout `flush` + hapus cookie.
- [ ] Header UA/Accept browser-like.
- [ ] Session store production.
- [ ] Uji state salah, token gagal, user tidak dikenal, logout.

---

## 8. Troubleshooting Rust

| Gejala | Penyebab | Solusi |
|---|---|---|
| `state mismatch` | session/cookie tidak persisten | Cek layer session, secret, `SameSite`, dan HTTPS. |
| Cookie tidak terkirim | `with_secure(true)` di HTTP | Sesuaikan `APP_ENV` atau pakai HTTPS. |
| `invalid_client` | Basic vs POST, secret salah | Cek konfigurasi client SSO. |
| `invalid_grant` | redirect/verifier/code salah | Pastikan URI persis dan callback sekali. |
| 403 `Just a moment...` | WAF Cloudflare | Kirim UA/Accept browser-like; hubungi admin. |
| User tidak ditemukan | `preferred_username` beda | Cek query DB dan status aktif. |
| Session hilang setelah restart | `MemoryStore` | Gunakan Redis/Postgres store. |
| Logout tidak efektif | cookie/store tidak dihapus | Hapus session server + cookie. |
