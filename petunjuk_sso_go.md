# Petunjuk SSO BPS Baru — Go

> **Baca [`petunjuk_sso.md`](./petunjuk_sso.md) terlebih dahulu.** Dokumen ini
> hanya berisi implementasi Go. Aturan keamanan dan kontrak klaim ada di
> dokumen umum.
>
> Target: Go 1.22+, `net/http`, `github.com/gorilla/sessions`.

## 0. Yang harus dilakukan AI

1. Cari login/auth yang sudah ada.
2. Jika sudah ada, ubah handler/tombol login ke SSO baru.
3. Jika belum ada, buat halaman login minimal dengan tombol SSO.
4. Tambahkan env SSO ke `.env`/environment dan contohnya.
5. Implementasikan start, callback, logout.
6. Gunakan session store server-side (Redis/Postgres) untuk production.
7. Uji state salah, user tidak dikenal, user nonaktif, dan logout.

---

## 1. Dependency

```bash
go mod init example.com/aplikasi
go get github.com/gorilla/sessions
```

Untuk production, gunakan session store server-side, misalnya
`github.com/rbcervilla/redisstore/v9` atau `github.com/alexedwards/scs`.

> `gorilla/sessions` dengan `CookieStore` menyimpan data di cookie bertanda
> tangan. Untuk produksi yang butuh pencabutan sesi dan regenerasi ID, gunakan
> store server-side.

---

## 2. Environment

Gunakan environment process (bukan file `.env` otomatis). Contoh untuk
docker-compose/systemd:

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

Jangan hardcode client secret di source code.

---

## 3. Struktur file

```text
main.go
config.go
sso.go
session.go
users.go
```

Untuk contoh di bawah, semuanya digabung agar mudah dibaca. Pecah sesuai
kebutuhan.

---

## 4. Implementasi lengkap

```go
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/gob"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gorilla/sessions"
)

// ============================================================
// Config
// ============================================================

type Config struct {
	BaseURL          string
	Realm            string
	ClientID         string
	ClientSecret     string
	RedirectURI      string
	Scope            string
	SessionSecret    string
	SecureCookie     bool
	PostLogoutURI    string
}

func loadConfig() Config {
	return Config{
		BaseURL:       envOr("SSO_BASE_URL", "https://accounts.bps.go.id"),
		Realm:         envOr("SSO_REALM", "pegawai"),
		ClientID:      mustEnv("SSO_CLIENT_ID"),
		ClientSecret:  mustEnv("SSO_CLIENT_SECRET"),
		RedirectURI:   mustEnv("SSO_REDIRECT_URI"),
		Scope:         envOr("SSO_SCOPE", "openid profile email"),
		SessionSecret: mustEnv("SESSION_SECRET"),
		SecureCookie:  os.Getenv("APP_ENV") == "production",
		PostLogoutURI: os.Getenv("SSO_POST_LOGOUT_REDIRECT_URI"),
	}
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func mustEnv(key string) string {
	value := os.Getenv(key)
	if value == "" {
		panic(fmt.Sprintf("environment %s wajib diisi", key))
	}
	return value
}

func (c Config) realmURL(suffix string) string {
	return strings.TrimRight(c.BaseURL, "/") +
		"/realms/" + c.Realm + suffix
}

// ============================================================
// User
// ============================================================

type User struct {
	ID       int64
	Username string
	Name     string
	Email    string
	Role     string
	Active   bool
}

type UserStore interface {
	FindActiveByUsername(ctx context.Context, username string) (*User, error)
}

// Implementasi contoh; ganti dengan database.
type MemoryUserStore struct {
	Users map[string]User
}

func (s *MemoryUserStore) FindActiveByUsername(
	ctx context.Context,
	username string,
) (*User, error) {
	user, ok := s.Users[username]
	if !ok || !user.Active {
		return nil, nil
	}
	return &user, nil
}

type SessionUser struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
}

func init() {
	gob.Register(SessionUser{})
}

// ============================================================
// SSO client
// ============================================================

type TokenResponse struct {
	AccessToken  string `json:"access_token"`
	IDToken      string `json:"id_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
}

type UserInfo struct {
	Sub               string `json:"sub"`
	PreferredUsername string `json:"preferred_username"`
	Name              string `json:"name"`
	GivenName         string `json:"given_name"`
	FamilyName        string `json:"family_name"`
	Email             string `json:"email"`
	EmailVerified     bool   `json:"email_verified"`
	NIP               string `json:"nip"`
	NIPLama           string `json:"nip-lama"`
	Foto              string `json:"foto"`
	Jabatan           string `json:"jabatan"`
	Golongan          string `json:"golongan"`
}

const browserUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
	"AppleWebKit/537.36 (KHTML, like Gecko) " +
	"Chrome/142.0.0.0 Safari/537.36"

func randomURLSafe(bytesCount int) (string, error) {
	buf := make([]byte, bytesCount)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func pkceChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func safeReturnPath(value string) string {
	if value == "" || !strings.HasPrefix(value, "/") ||
		strings.HasPrefix(value, "//") ||
		strings.Contains(value, `\`) ||
		strings.ContainsFunc(value, func(r rune) bool { return r < 0x20 }) {
		return "/"
	}
	return value
}

func (s *Server) exchangeCode(
	ctx context.Context,
	code string,
	verifier string,
) (*TokenResponse, error) {
	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("redirect_uri", s.cfg.RedirectURI)
	form.Set("code_verifier", verifier)

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		s.cfg.realmURL("/protocol/openid-connect/token"),
		strings.NewReader(form.Encode()),
	)
	if err != nil {
		return nil, err
	}

	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	req.Header.Set("User-Agent", browserUserAgent)
	req.SetBasicAuth(s.cfg.ClientID, s.cfg.ClientSecret)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf(
			"token exchange gagal: status=%d body=%s",
			resp.StatusCode,
			strings.TrimSpace(string(body)),
		)
	}

	var token TokenResponse
	if err := json.Unmarshal(body, &token); err != nil {
		return nil, fmt.Errorf("response token bukan JSON: %w", err)
	}
	if token.AccessToken == "" {
		return nil, errors.New("access_token tidak ditemukan")
	}

	return &token, nil
}

func (s *Server) fetchUserInfo(
	ctx context.Context,
	accessToken string,
) (*UserInfo, error) {
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodGet,
		s.cfg.realmURL("/protocol/openid-connect/userinfo"),
		nil,
	)
	if err != nil {
		return nil, err
	}

	req.Header.Set("Accept", "application/json, text/plain, */*")
	req.Header.Set("User-Agent", browserUserAgent)
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf(
			"userinfo gagal: status=%d body=%s",
			resp.StatusCode,
			strings.TrimSpace(string(body)),
		)
	}

	var claims UserInfo
	if err := json.Unmarshal(body, &claims); err != nil {
		return nil, fmt.Errorf("response userinfo bukan JSON: %w", err)
	}
	if claims.PreferredUsername == "" {
		return nil, errors.New("preferred_username tidak ditemukan")
	}

	return &claims, nil
}

// ============================================================
// Server
// ============================================================

type Server struct {
	cfg        Config
	store      *sessions.CookieStore
	httpClient *http.Client
	users      UserStore
}

func NewServer(cfg Config, users UserStore) *Server {
	store := sessions.NewCookieStore([]byte(cfg.SessionSecret))
	store.Options = &sessions.Options{
		Path:     "/",
		HttpOnly: true,
		Secure:   cfg.SecureCookie,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   8 * 60 * 60,
	}

	return &Server{
		cfg:   cfg,
		store: store,
		httpClient: &http.Client{
			Timeout: 20 * time.Second,
		},
		users: users,
	}
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")

	errorMessage := ""
	if r.URL.Query().Get("error") != "" {
		errorMessage = `<p style="color:#b00020">Login SSO gagal. Silakan coba lagi.</p>`
	}

	fmt.Fprintf(w, `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>Login</title></head>
<body style="font-family:sans-serif;max-width:420px;margin:10vh auto">
  <h1>Login Aplikasi</h1>
  %s
  <a href="/auth/sso?redirect=/"
     style="display:inline-block;padding:12px 20px;background:#1f6feb;color:#fff;text-decoration:none;border-radius:8px">
    Login SSO BPS
  </a>
</body>
</html>`, errorMessage)
}

func (s *Server) handleStart(w http.ResponseWriter, r *http.Request) {
	session, err := s.store.Get(r, "sso")
	if err != nil {
		log.Printf("SSO start session error: %v", err)
		http.Redirect(w, r, "/login?error=session", http.StatusFound)
		return
	}

	state, err := randomURLSafe(32)
	if err != nil {
		log.Printf("SSO start state error: %v", err)
		http.Redirect(w, r, "/login?error=state", http.StatusFound)
		return
	}

	verifier, err := randomURLSafe(32)
	if err != nil {
		log.Printf("SSO start verifier error: %v", err)
		http.Redirect(w, r, "/login?error=state", http.StatusFound)
		return
	}

	session.Values["sso_state"] = state
	session.Values["sso_verifier"] = verifier
	session.Values["sso_return_to"] = safeReturnPath(
		r.URL.Query().Get("redirect"),
	)

	if err := session.Save(r, w); err != nil {
		log.Printf("SSO start save session error: %v", err)
		http.Redirect(w, r, "/login?error=session", http.StatusFound)
		return
	}

	query := url.Values{}
	query.Set("response_type", "code")
	query.Set("client_id", s.cfg.ClientID)
	query.Set("redirect_uri", s.cfg.RedirectURI)
	query.Set("scope", s.cfg.Scope)
	query.Set("state", state)
	query.Set("code_challenge", pkceChallenge(verifier))
	query.Set("code_challenge_method", "S256")

	authorizeURL := s.cfg.realmURL("/protocol/openid-connect/auth") +
		"?" + query.Encode()

	http.Redirect(w, r, authorizeURL, http.StatusFound)
}

func (s *Server) handleCallback(w http.ResponseWriter, r *http.Request) {
	session, err := s.store.Get(r, "sso")
	if err != nil {
		log.Printf("SSO callback session error: %v", err)
		http.Redirect(w, r, "/login?error=session", http.StatusFound)
		return
	}

	expectedState, _ := session.Values["sso_state"].(string)
	verifier, _ := session.Values["sso_verifier"].(string)
	returnTo, _ := session.Values["sso_return_to"].(string)

	delete(session.Values, "sso_state")
	delete(session.Values, "sso_verifier")
	delete(session.Values, "sso_return_to")

	code := r.URL.Query().Get("code")
	state := r.URL.Query().Get("state")

	if code == "" || state == "" || expectedState == "" ||
		state != expectedState || verifier == "" {
		log.Printf("SSO callback ditolak: code/state/verifier tidak valid")
		http.Redirect(w, r, "/login?error=state", http.StatusFound)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()

	token, err := s.exchangeCode(ctx, code, verifier)
	if err != nil {
		log.Printf("SSO token exchange error: %v", err)
		http.Redirect(w, r, "/login?error=token", http.StatusFound)
		return
	}

	claims, err := s.fetchUserInfo(ctx, token.AccessToken)
	if err != nil {
		log.Printf("SSO userinfo error: %v", err)
		http.Redirect(w, r, "/login?error=userinfo", http.StatusFound)
		return
	}

	user, err := s.users.FindActiveByUsername(ctx, claims.PreferredUsername)
	if err != nil {
		log.Printf("SSO user lookup error: %v", err)
		http.Redirect(w, r, "/login?error=access", http.StatusFound)
		return
	}
	if user == nil {
		log.Printf("SSO user tidak ditemukan/nonaktif: %s", claims.PreferredUsername)
		http.Redirect(w, r, "/login?error=access", http.StatusFound)
		return
	}

	session.Values["user"] = SessionUser{
		ID:       user.ID,
		Username: user.Username,
		Name:     choose(claims.Name, user.Name),
		Email:    choose(claims.Email, user.Email),
		Role:     user.Role,
	}
	// Simpan id_token hanya jika federated logout didukung.
	session.Values["sso_id_token"] = token.IDToken

	if err := session.Save(r, w); err != nil {
		log.Printf("SSO callback save session error: %v", err)
		http.Redirect(w, r, "/login?error=session", http.StatusFound)
		return
	}

	http.Redirect(w, r, safeReturnPath(returnTo), http.StatusFound)
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	session, err := s.store.Get(r, "sso")
	if err == nil {
		session.Options.MaxAge = -1
		delete(session.Values, "user")
		delete(session.Values, "sso_id_token")
		_ = session.Save(r, w)
	}

	http.Redirect(w, r, "/login", http.StatusFound)
}

func (s *Server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		session, err := s.store.Get(r, "sso")
		if err != nil {
			http.Redirect(w, r, "/login", http.StatusFound)
			return
		}

		if _, ok := session.Values["user"]; !ok {
			http.Redirect(w, r, "/login", http.StatusFound)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleDashboard(w http.ResponseWriter, r *http.Request) {
	session, _ := s.store.Get(r, "sso")
	user, _ := session.Values["user"].(SessionUser)

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<h1>Dashboard</h1><p>Login sebagai %s</p>
<form method="POST" action="/logout"><button type="submit">Logout</button></form>`,
		html.EscapeString(user.Username))
}

func choose(primary, fallback string) string {
	if primary != "" {
		return primary
	}
	return fallback
}

func main() {
	cfg := loadConfig()

	// Ganti MemoryUserStore dengan implementasi database.
	users := &MemoryUserStore{Users: map[string]User{
		"demo": {
			ID:       1,
			Username: "demo",
			Name:     "User Demo",
			Email:    "demo@example.go.id",
			Role:     "user",
			Active:   true,
		},
	}}

	server := NewServer(cfg, users)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /login", server.handleLogin)
	mux.HandleFunc("GET /auth/sso", server.handleStart)
	mux.HandleFunc("GET /auth/sso/callback", server.handleCallback)
	mux.HandleFunc("POST /logout", server.handleLogout)
	mux.Handle("GET /dashboard", server.requireAuth(
		http.HandlerFunc(server.handleDashboard),
	))

	addr := envOr("PORT", "8080")
	log.Printf("Server berjalan di :%s", addr)
	log.Fatal(http.ListenAndServe(":"+addr, mux))
}
```

---

## 5. Integrasi ke aplikasi yang sudah ada

- Jika sudah memakai router (chi/gin/echo/fiber), pindahkan handler ke router
  tersebut.
- Jika sudah punya session/middleware auth, gunakan session yang sama; jangan
  membuat dua session.
- Jika sudah punya halaman login, ubah handler login agar redirect ke
  `/auth/sso`.
- Jangan menaruh callback di grup route yang memerlukan auth.

Contoh dengan router chi:

```go
r.Get("/login", server.handleLogin)
r.Get("/auth/sso", server.handleStart)
r.Get("/auth/sso/callback", server.handleCallback)
r.Post("/logout", server.handleLogout)
r.With(server.requireAuth).Get("/dashboard", server.handleDashboard)
```

---

## 6. Sesi produksi

`CookieStore` menyimpan data di cookie bertanda tangan. Untuk produksi:

- Gunakan store server-side (Redis/Postgres) agar sesi bisa dicabut.
- Atur `Secure: true` di HTTPS.
- Pertahankan `HttpOnly` dan `SameSite=Lax`.
- Jika di balik reverse proxy, pastikan `X-Forwarded-*` dan skema HTTPS benar.
- Regenerasi ID sesi setelah login; jika store tidak mendukung, minimal hapus
  cookie lama dan buat sesi baru.
- Jangan menyimpan access token di cookie jika tidak perlu.

---

## 7. Logout federated (opsional)

Jika client SSO mendukung `post_logout_redirect_uri`:

1. Simpan `token.IDToken` di session (`sso_id_token`).
2. Saat logout, ambil sebelum menghapus session.
3. Redirect ke:

```text
{logout}?id_token_hint={id_token}&post_logout_redirect_uri={registered_uri}
```

Jika belum didaftarkan, cukup logout lokal. Jangan membuat loop.

---

## 8. Checklist Go

- [ ] `SESSION_SECRET` kuat dan bukan client secret.
- [ ] `SSO_CLIENT_SECRET` hanya di server.
- [ ] Start menyimpan state + verifier sebelum redirect.
- [ ] Callback membandingkan state.
- [ ] Token exchange mengirim `code_verifier`.
- [ ] Userinfo memakai Bearer token.
- [ ] Hanya user aktif yang diterima.
- [ ] Sesi baru dibuat setelah login.
- [ ] Redirect tujuan hanya path internal.
- [ ] Logout menghapus cookie/sesi.
- [ ] Header UA/Accept browser-like dikirim.
- [ ] Store sesi production, bukan MemoryStore/cookie store default.
- [ ] Uji state salah, token gagal, user tidak dikenal, logout.

---

## 9. Troubleshooting Go

| Gejala | Penyebab | Solusi |
|---|---|---|
| `state mismatch` | cookie session tidak tersimpan | Pastikan `session.Save` sebelum redirect dan secret konsisten. |
| Cookie tidak terkirim | `Secure` di HTTP / domain salah | Sesuaikan `APP_ENV` dan HTTPS. |
| `invalid_client` | Basic vs POST, secret salah | Cek konfigurasi client. |
| `invalid_grant` | redirect/verifier/code salah | Pastikan `SSO_REDIRECT_URI` persis dan callback sekali. |
| 403 `Just a moment...` | WAF Cloudflare | Kirim UA/Accept browser-like; hubungi admin. |
| User tidak ditemukan | `preferred_username` beda | Cek query DB dan status aktif. |
| Session hilang setelah login | cookie store tidak menyimpan | Cek `Save`, path cookie, dan `SameSite`. |
| Logout tidak efektif | store tidak mendukung revoke | Gunakan store server-side. |
