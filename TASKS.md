# Tahapan pengembangan AlvaeraRouter

Status **M0, M1, dan M2 sebagian**. Kerangka Go dan React, konfigurasi Compose untuk PostgreSQL dan Redis, serta alur auth customer sudah tersedia. Bootstrap admin dan verifikasi end-to-end masih terbuka. P0 membuka alur inti, P1 menyelesaikan skenario demo dan hardening. Uji kontrak eksternal dapat berjalan segera sesudah bootstrap dan tidak menghambat penggunaan stub selama pengembangan lokal.

| ID | Prioritas | Dependensi | Pekerjaan dan hasil yang dapat diperiksa |
| --- | --- | --- | --- |
| M0 | P0 | Dokumen MVP | Bootstrap frontend, backend, Compose, migrator, config tervalidasi, edge same-origin, health, CI, dan lockfile. Pilih versi kompatibel dari dokumen resmi stack, catat versi dan rujukan. Verifikasi build dan startup dari kondisi DB kosong. |
| V1 | P0 | M0, akses proyek sandbox | Verifikasi create QRIS, envelope webhook signed, nominal/IDR/fee, checkout host, rejection, cara menyimulasikan pembayaran dan resend. Catat perilaku order ID, timeout dan event out-of-order yang dapat dibuktikan. Buat fixture redacted yang tidak menyertakan secret. Kontrak publik yang tersedia ada di [API.md](API.md). |
| V2 | P0 | M0, akun dan key SumoPod AI | Pilih model teks awal. Buktikan format auth, usage pada sukses, batas maksimum input yang dapat diandalkan, batas output aktual termasuk reasoning bila relevan, format error definitif dan budget upstream. Catat sertifikasi untuk setiap mapping. Gunakan stub jika hard bound dan usage belum dapat dibuktikan. |
| V3 | P0 | M0, VM Linux demo terpisah | Verifikasi Docker SDK dengan versi Engine yang dipin, mTLS, rootless, cgroup CPU/memory/PID, batas disk/log, template digest, jaringan none, dan profil hardening. Rekam prosedur penyiapan host dan hasil smoke test. |
| M1 | P0 | M0 | Implementasi register/login/logout, sesi dan CSRF, role, owner scope, bootstrap admin, wallet nol, layout dashboard, rate limiter dasar, health/diagnostik. Tes register atomik, cookie, CSRF, revoke, brute force, dan dua akun. |
| M2 | P0 | M1 | Wallet dan ledger beserta service transaksi, kontrak top up dan webhook, halaman saldo/riwayat, checkout stub, payment event dan prosedur review. Tes konkurensi dengan PostgreSQL. Adapter sandbox hanya diaktifkan setelah V1 dan uji payment berjalan bersama. |
| M3 | P0 | M1 | Runtime container dan worker dalam binary, kuota, operasi durabel, template selector, tampilan status dan log. Tes dengan adapter stub dan simulasi crash. Uji real lifecycle setelah V3 sebelum mengaktifkan Docker. |
| M4 | P0 | M1 | CRUD terbatas katalog/admin, versi harga immutable, seed mapping setempat, sertifikasi operator, audit, serta create/list/revoke API key. Tes role denial, aktivasi mapping, cache invalidation/TTL, dan harga baru dengan snapshot lama. |
| M5 | P0 | M2, M4 | Model list, Chat Completions subset, reserve/settle/release, usage history, idempotensi dan review usage. Uji dengan stub sebelum V2. Setelah V2, buktikan kompatibilitas satu SDK OpenAI dan satu request upstream sungguhan dengan limit biaya. |
| M6 | P1 | M2, M3, M5 | Dashboard ringkasan, refresh redirect dan status operasi, empty/loading/error states, verifikasi keyboard, konfirmasi delete, dan pesan sandbox. Jalankan skenario [PRD.md](PRD.md) dengan dua akun dan admin. |
| M7 | P1 | M6 | Jalankan matriks penerimaan, dokumentasikan cara operator menangani event dan hold tertahan, set fail-closed per fitur, uji restore DB dan cek invariant saldo. Catat mode integrasi dan batas demo yang benar-benar diuji. Demo integrasi penuh juga memerlukan V1, V2, V3 lulus. |

Jalur saldo dan AI berjalan dari M0 → M1 → M2 serta M4 → M5. Container dapat dikerjakan setelah M1 karena kuotanya terpisah dari billing. M6 menggabungkan semua alur pengguna. Jalankan pengujian risiko sesuai tahap, tanpa menunggu hardening akhir.

## Menjalankan kerangka lokal

Go 1.25+ diperlukan untuk Gin 1.12.0. Node yang didukung adalah 20.19+, 22.13+ di seri 22, atau 24+. Frontend memakai React 19.3.1, Vite 8.4.0, TypeScript 6.0.3, dan Tailwind CSS 4.3.5. Versi frontend yang terpasang dikunci di `frontend/package-lock.json`. [Gin v1.12.0](https://pkg.go.dev/github.com/gin-gonic/gin@v1.12.0) · [Vite setup](https://vite.dev/guide/) · [Tailwind Vite](https://tailwindcss.com/docs/installation/using-vite) · [shadcn/ui Vite](https://ui.shadcn.com/docs/installation/vite)

Jalankan PostgreSQL dan Redis dulu dari root repository. Isi `AUTH_CSRF_KEY` di `.env` dengan hasil `openssl rand -hex 32` jika masih kosong. Gunakan key yang sama antarrestart agar token CSRF dari sesi aktif tetap berlaku.

```sh
docker compose up -d --wait postgres redis
```

Terminal backend, mulai dari root repository.

```sh
set -a
. ./.env
set +a
cd backend
go mod tidy
go run ./cmd/api -migrate
go run ./cmd/api
```

Terminal frontend, mulai dari root repository.

```sh
cd frontend
npm ci
npm run dev
```

Buka `http://127.0.0.1:5173`, pilih **Daftar**, isi form, lalu masuk dengan email dan kata sandi yang sama. Refresh untuk menguji sesi dan pilih **Keluar** untuk mencabut sesi. Untuk hostname atau port frontend berbeda, set `AUTH_ORIGIN` ke origin browser yang tepat. Untuk mengganti port backend, set `HTTP_ADDR` di Go dan cocokkan `API_PROXY_TARGET` di Vite. Isi `DATABASE_URL` untuk koneksi PostgreSQL alternatif. `/readyz` mengecek skema dari PostgreSQL. Login dan registrasi juga memerlukan Redis. [Vite server.proxy](https://vite.dev/config/server-options.html#server-proxy)

Urutan baca kode untuk mempelajari alur adalah `frontend/src/App.tsx`, `frontend/src/features/auth/api.ts`, `backend/internal/identity/http.go`, `service.go`, `password.go`, lalu `postgres.go`. Migrasi awal ada di `backend/migrations/0001_identity.sql`. [GORM transactions](https://gorm.io/docs/transactions.html) · [Argon2id Go](https://pkg.go.dev/golang.org/x/crypto/argon2) · [Go Redis](https://redis.io/docs/latest/develop/clients/go/)

Verifikasi backend dengan `go vet ./...`, `go test ./...`, dan `go build ./...`. Verifikasi frontend dengan `npm run lint` dan `npm run build`. Lint, typecheck, build frontend, dan konfigurasi Compose sudah lulus. Pengunduhan modul Go dari sandbox dan akses Docker daemon tertahan. Jalankan `go mod tidy` dari lingkungan dengan akses registry Go untuk mengisi `go.sum`.

## Hot reload saat pengembangan

Air memantau backend dari `backend/.air.toml` dan memakai `.env` di root repositori. Air v1.67.5 memerlukan Go 1.26 atau lebih baru. Untuk instalasi per pengguna, jalankan perintah berikut dari terminal mesin host. [Air installation](https://github.com/air-verse/air#via-go-install-recommended) · [Air v1.67.5 Go module](https://github.com/air-verse/air/blob/v1.67.5/go.mod)

```sh
go install github.com/air-verse/air@v1.67.5
air_bin_dir=$(go env GOBIN)
export PATH="${air_bin_dir:-$(go env GOPATH)/bin}:$PATH"
```

Setelah PostgreSQL, Redis, dan migrasi siap sesuai langkah di atas, gunakan `air` sebagai pengganti `go run ./cmd/api` dari folder `backend/`. Migrasi tetap dijalankan eksplisit dengan `go run ./cmd/api -migrate` saat skema berubah. Pada terminal terpisah, jalankan `npm run dev` dari folder `frontend/` untuk Vite dan buka `http://127.0.0.1:5173`.

## PostgreSQL dan Redis lokal

`compose.yaml` menjalankan PostgreSQL 17.12 dan Redis 8.4.10 dengan password terpisah, healthcheck terautentikasi, dan volume persisten. Redis memakai AOF untuk memulihkan data cache dan limiter saat restart. Port host terikat ke loopback. [PostgreSQL Docker image](https://hub.docker.com/_/postgres) · [Redis Docker image](https://hub.docker.com/_/redis) · [Redis AOF](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) · [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)

Pada checkout baru, salin `.env.example` ke `.env`, isi kedua password dengan nilai acak yang berbeda, lalu lindungi file dengan `chmod 600 .env`. Simpan `.env` yang digunakan saat inisialisasi PostgreSQL. Perubahan password PostgreSQL setelah volume terisi perlu dijalankan di database juga.

```sh
docker compose config -q
docker compose up -d --wait --wait-timeout 90 postgres redis
docker compose ps
```

| Klien di host | Alamat default | Kredensial |
| --- | --- | --- |
| PostgreSQL | `127.0.0.1:5433` | Database dan user `alvaerarouter`, password dari `POSTGRES_PASSWORD` |
| Redis | `127.0.0.1:6380` | User `default`, password dari `REDIS_PASSWORD` |

Jika port host bentrok, ubah `POSTGRES_HOST_PORT` atau `REDIS_HOST_PORT` di `.env`. Service Compose yang berada pada jaringan yang sama dapat memakai `postgres:5432` dan `redis:6379`. Gunakan `docker compose stop postgres redis` untuk menghentikan layanan dan mempertahankan data.

Konfigurasi Compose sudah tervalidasi, termasuk sintaks healthcheck. Uji startup tertahan karena sesi mengembalikan `permission denied` saat mengakses Docker daemon. Koneksi Go dan migrasi aplikasi masih tercatat pada M0.

## Uji deploy di Railway

1. Buat project uji dan tambahkan service PostgreSQL serta Redis. Biarkan kedua service memakai jaringan privat.
2. Buat service aplikasi dari repositori GitHub `NURIDWAN/alvaeraRouter`, pilih branch yang memuat konfigurasi Railway, dan gunakan root repositori `/`. Railway membangun `Dockerfile`, menjalankan `/alvaerarouter -migrate` sebelum startup, dan memeriksa `/readyz`.
3. Buat domain HTTPS untuk service aplikasi pada Public Networking dengan target port `8080`. Isi Variables berikut. Contoh memakai nama service `Postgres` dan `Redis`. Sesuaikan referensi jika namanya berbeda.

```dotenv
PORT=8080
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_HOST=${{Redis.REDISHOST}}
REDIS_HOST_PORT=${{Redis.REDISPORT}}
REDIS_PASSWORD=${{Redis.REDISPASSWORD}}
AUTH_ORIGIN=https://${{RAILWAY_PUBLIC_DOMAIN}}
AUTH_CSRF_KEY=<hasil openssl rand -hex 32 khusus lingkungan uji>
PAYMENT_MODE=disabled
```

Untuk domain kustom, isi `AUTH_ORIGIN` dengan URL HTTPS yang dipakai browser tanpa garis miring penutup. Service mendengarkan `PORT` dari Railway. Setelah deploy aktif, buka `/readyz` dan pastikan status HTTP 200. Dari halaman utama, coba daftar, login, refresh sesi, dan lihat saldo wallet. Untuk uji ini gunakan akun sintetis. Image mematok Node 24.16.0, Go 1.27.4, dan Debian 12.15-slim. [Dockerfile Railway](https://docs.railway.com/builds/dockerfiles) · [PostgreSQL Railway](https://docs.railway.com/databases/postgresql) · [Redis Railway](https://docs.railway.com/databases/redis)

## Frontend di Vercel

1. Impor `NURIDWAN/alvaeraRouter` di Vercel. Pilih root directory `frontend` dan branch yang memuat `frontend/vercel.json`. Gunakan domain production yang stabil untuk uji login. [Deployment Git di Vercel](https://vercel.com/docs/git)
2. Di Railway, buka Variables pada service aplikasi. Isi `AUTH_ORIGIN` dengan origin HTTPS Vercel yang persis dipakai pengguna, misalnya `https://contoh.vercel.app`. Hilangkan garis miring penutup, lalu deploy perubahan Railway. Backend menerima satu origin browser. Sesi dari domain Railway perlu dibuat ulang melalui login di domain Vercel.
3. Buka domain Vercel dan coba daftar, login, refresh sesi, lihat saldo wallet, lalu logout. Request `/api/v1/*` diteruskan ke domain Railway yang tertulis di `frontend/vercel.json`. Saat domain backend berubah, perbarui tujuan rewrite dan deploy ulang frontend. Simpan kredensial PostgreSQL, Redis, dan `AUTH_CSRF_KEY` di Railway. [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

## Mencoba wallet dan payment

Backend dengan `PAYMENT_MODE=disabled` menyajikan saldo dan riwayat bagi customer. Untuk demo top up, mulai PostgreSQL dan Redis, lalu siapkan database simulasi satu kali dari root repo.

```sh
docker compose exec postgres sh -c 'createdb -U "$POSTGRES_USER" alvaera_stub'
set -a
. ./.env
set +a
export PAYMENT_MODE=stub POSTGRES_DB=alvaera_stub
cd backend
go run ./cmd/api -migrate && go run ./cmd/api
```

Jika memakai `DATABASE_URL`, arahkan URL itu ke database simulasi karena URL tersebut mendahului `POSTGRES_DB`. Dari frontend, daftar atau login pada database simulasi, buat top up, lalu klik **Simulasikan pembayaran**. Refresh saldo dan riwayat setelah pembayaran. Mode tersimpan saat top up pertama agar saldo simulasi dan sandbox berada di database berbeda. Untuk Go dengan Air, jalankan migrasi sekali sebelum menyalakan Air.

Untuk mencoba **Save & Test** sebelum checkout siap, isi `SUMOPOD_WEBHOOK_SECRET` di `.env`, lalu jalankan `./backend/run-webhook-test.sh` dari root proyek. Perintah membaca `.env`, membangun backend terbaru, dan membuka server lokal di port `18080` dalam mode `disabled`. Arahkan tunnel ke `http://127.0.0.1:18080`. Rute webhook membalas `204` jika signature Svix valid dan `401` untuk request POST tanpa signature. Membuka URL di browser memberi `405` karena browser mengirim GET. Pada mode ini delivery hanya diverifikasi dan tidak membuat transaksi saldo.

Untuk sandbox, salin project key, signing secret, dan origin checkout yang dikonfirmasi. Tentukan `SUMOPOD_CREATE_ENVELOPE` dan `SUMOPOD_WEBHOOK_ENVELOPE` sebagai nama object pembungkus, atau `.` jika field berada di root. Isi `SUMOPOD_WEBHOOK_EVENT_FIELD` dengan field tipe event di root. Jika respons create memiliki ID payment yang telah diverifikasi, isi juga `SUMOPOD_CREATE_PAYMENT_ID_FIELD`. Konfirmasi dari fixture bahwa `amount` adalah nominal IDR kotor dan status sesuai tipe event. Biarkan `SUMOPOD_WEBHOOK_IMPLICIT_IDR=false` kecuali ada bukti proyek sandbox menjamin IDR saat field currency absen. Daftarkan URL HTTPS aplikasi yang memang dialokasikan untuk demo sandbox pada `/api/v1/webhooks/sumopod`. Aktifkan `PAYMENT_MODE=sandbox` setelah konfigurasi dan kontrak tersebut sesuai. [SumoPod payment create](https://docs.sumopod.com/guides/managed-payment/create-managed-payment) · [SumoPod webhook](https://docs.sumopod.com/guides/managed-payment/integrate-managed-payment)

Untuk order ambigu, cari ID top up sebagai order ID di dashboard sandbox. Gunakan resend dari dashboard bila delivery webhook gagal. Investigasi event dengan `outcome='needs_review'` melalui metadata `payment_events`. Jika nominal, status, currency, atau ID tidak cocok, kredit tertahan. Jalur ini belum menyediakan override saldo melalui API.

Tes kontensi PostgreSQL tersedia melalui `PAYMENT_TEST_DATABASE_URL=<URL database pengujian> go test ./internal/payments` dari folder backend. Tes membuat dan membersihkan skema terpisah serta membutuhkan izin membuat skema. Unit test memakai contoh signature Svix dan checkout mock. Verifikasi E2E SumoPod memerlukan akun sandbox dan fixture autentik.

## Matriks penerimaan

| Area | Bukti minimum |
| --- | --- |
| Identity dan admin | Sesi baru merotasi sesi lama, logout dan revoke efektif, akses silang akun tertutup, customer gagal mengubah katalog, key secret terlihat sekali, rate limit antaridentitas terpisah. |
| Payment | Signed sandbox checkout sampai kredit, signature atau timestamp salah ditolak, duplikat message dan duplikat bisnis aman, nominal/IDR salah masuk review, event sebelum respons create aman, crash/timeout create tidak mengulang POST, event telat tidak menurunkan completed, dan ledger selalu sama dengan wallet. |
| AI | Alias model aktif berfungsi via SDK, saldo kurang gagal sebelum upstream, hasil sukses commit sekali, key sama replay tanpa debit, payload berubah konflik, hasil replay expired tidak dispatch, usage tidak valid masuk review, dua request paralel tidak melewati saldo, rate limit dan budget upstream terbukti, harga berubah tidak mengubah hold lama. |
| Crash dan rekonsiliasi | Berhenti setelah reserve atau dispatch dan periksa hold. Coba kegagalan commit dan restart API. Simulasikan event ID bentrok dengan body berbeda, hasil create telat, dan release/settle manual yang diaudit. |
| Container | Lifecycle dan snapshot log di VM, kuota paralel, timeout pada tiap tahap, crash setelah create dan sebelum status tersimpan, restart ambigu, delete idempoten, label berbeda tidak disentuh, object ownership terlindungi, log terpotong dan aman dirender. |
| Infrastruktur | Compose dari konfigurasi bersih, volume DB persisten, migrasi berulang aman, restore DB tervalidasi, Redis down memberi hasil sesuai routing, DB down memberi status siap `503`, secret tidak muncul di build/log. |

## Batas pengaktifan

- Payment sandbox aktif setelah V1 dan acceptance M2. Jalankan demo dengan fixture atau stub yang diberi label simulasi sampai integrasi tersebut terbukti.
- AI upstream aktif per model setelah V2 dan acceptance M5. Jika model kehilangan jaminan usage atau melanggar batas yang dipakai untuk hold, nonaktifkan sampai diverifikasi ulang.
- Docker deploy aktif setelah V3 dan acceptance M3. Bila pemeriksaan VM atau cgroup gagal, gunakan stub atau nonaktifkan rute deploy.
- Rekonsiliasi menggunakan subcommand dalam binary backend atau akses operator yang setara dengan use case yang sama. Jalankan dengan identitas operator dan alasan tercatat. Prosedur review tidak meminta edit saldo lewat SQL.
