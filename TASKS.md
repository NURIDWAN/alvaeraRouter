# Tahapan pengembangan AlvaeraRouter

Status **alur demo lokal tersedia dengan simulasi**. Auth customer, bootstrap admin, CI, katalog dan versi harga, API key, wallet dan QRIS stub, billing AI stub, antrean container stub, dan dashboard sudah diimplementasikan. Status integrasi penuh mengikuti bukti V1–V3. P0 membuka alur inti. P1 menyelesaikan penerimaan dan hardening.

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

### Verifikasi UI M6

Frontend mengadaptasi layout, kartu, dan tabel Shadcn Dashboard React/Vite dari revisi `6f99c0b`. Dependensi tambahan terkunci di `frontend/package-lock.json`, yaitu `lucide-react@1.26.0` dan `tailwind-merge@3.6.0`. Lisensi MIT tersedia di `frontend/LICENSE.shadcn-dashboard` dan atribusi tampil di halaman auth dan dashboard. [Revisi template](https://github.com/shadcndashboard/shadcndashboard/commit/6f99c0b04b7169f9ef12dc99946bc4faaeb40b9b)

- Lulus `npm ci`, `npm run lint`, `npm run typecheck`, dan `npm run build`.
- Lulus uji Chromium pada desktop 1280 px dan ponsel 390 px dengan frontend hasil build dan backend Go, PostgreSQL, serta Redis lokal. Uji mencakup navigasi per peran, keyboard dan pemulihan fokus menu, tema gelap dan terang, tabel yang dapat digulir, daftar, login, refresh sesi, dan logout.
- Lulus top up stub dan pemeriksaan saldo/ledger, pembuatan dan pencabutan API key, chat SDK dengan replay, lifecycle dan log container stub, serta pembuatan provider, model, dan versi harga oleh admin. Verifikasi deploy dan integrasi live mengikuti matriks V1–V3.
- Ringkasan menampilkan saldo tersedia, statistik dari API, dan akses cepat. Roadmap customer menjelaskan tahap verifikasi QRIS, SumoPod AI, dan Docker serta menautkan ke layar yang sudah tersedia. Status Roadmap merujuk pada V1–V3 dan bersifat informasional.
- Lulus regresi Chromium pada desktop 1440 px dan ponsel 390 px, termasuk detail Roadmap via keyboard, fokus saat pindah halaman, dan pemuatan modul layar saat pertama dibuka. JavaScript utama hasil build turun dari 88,93 kB menjadi 84,22 kB gzip.

## Sisa pekerjaan menuju demo integrasi

| Prioritas | Tugas yang masih terbuka | Bukti selesai |
| --- | --- | --- |
| P0 | V1 dan M2 sandbox | Checkout dari UI pada lingkungan uji, bayar, webhook asli mengkredit nominal bruto sekali, lalu resend. Rekam referensi dan hasil yang sudah direduksi. |
| P0 | V2 dan M5 upstream | Sertifikasi satu model teks memakai akun operator dan budget terbatas. Implementasikan dan aktifkan adapter SumoPod AI setelah batas input/output serta usage terbukti. Jalankan ulang penerimaan billing dengan adapter tersebut. |
| P0 | V3 dan M3 Docker | Siapkan VM Linux terpisah, verifikasi rootless, mTLS, cgroup, jaringan dan disk, lalu sambungkan adapter Docker dan ulangi lifecycle di VM. Stub saat ini memakai simulasi state persisten dalam PostgreSQL. |
| P1 | M0, M6, dan M7 di host demo | Jalankan workflow CI pada remote, smoke test sesi HTTPS melalui origin Railway dan Vercel, verifikasi forwarding IP berdasarkan CIDR proxy yang diketahui, lalu jalankan seluruh skenario PRD pada host demo. |

## Demo MVP lokal

1. Siapkan PostgreSQL dan Redis sesuai langkah di bawah. Buat database khusus simulasi dan arahkan `DATABASE_URL` atau `POSTGRES_DB` ke sana. Jalankan migrasi. Gunakan origin loopback dan set `PAYMENT_MODE=stub`, `AI_MODE=stub`, dan `CONTAINER_MODE=stub`. Isi `AUTH_CSRF_KEY`, `AI_KEY_DIGEST_KEY`, `AI_FINGERPRINT_KEY`, dan `AI_REPLAY_KEY` dengan hasil terpisah dari `openssl rand -hex 32`. Startup simulasi mengikat database ke mode stub. Satu proses Go dapat menyajikan SPA melalui `STATIC_DIR` atau memakai Vite dengan proxy.
2. Buat admin dari folder `backend/` setelah migrasi. Gunakan input tersembunyi di terminal Bash berikut. Secret diteruskan melalui stdin proses.
   ```bash
   read -r -s -p 'Kata sandi admin: ' alvaera_admin_password
   printf '\n'
   printf '%s\n' "$alvaera_admin_password" | ADMIN_NAME='Admin Demo' ADMIN_EMAIL='admin@example.test' go run ./cmd/api -create-admin
   unset alvaera_admin_password
   ```
3. Masuk sebagai admin, tambah provider, lalu tambah alias model dengan mapping `demo-text`. Buat versi harga, misalnya `1000000` mikro-IDR per satu juta token masing-masing untuk input dan output. Aktifkan model. Harga versi berikutnya hanya berlaku untuk request baru.
4. Masuk sebagai customer, buka Wallet, buat top up dan simulasikan pembayaran. Buka **Akses AI**, buat key, lalu panggil SDK di bawah. Untuk menguji replay, ulangi request yang sama dengan key idempotensi yang sama. Buka kembali riwayat penggunaan dan transaksi, lalu coba setelah mencabut API key.
5. Buka **Container**, pilih template **Demo logger (simulasi)**, lalu deploy, lihat log, stop, start, restart, dan hapus. Gunakan akun customer kedua untuk mengecek bahwa URL detail dan log akun pertama mengembalikan `404`.

Contoh SDK Node memakai `openai@7.72.0` dan key customer dari environment lokal. [OpenAI Node SDK](https://github.com/openai/openai-node/releases/tag/v7.72.0)

```js
import OpenAI from 'openai'

const client = new OpenAI({
  apiKey: process.env.ALVAERA_CUSTOMER_KEY,
  baseURL: 'http://127.0.0.1:8080/v1',
  maxRetries: 0,
})
const models = await client.models.list()
const model = models.data[0].id
const completion = await client.chat.completions.create(
  { model, messages: [{ role: 'user', content: 'Halo' }] },
  { headers: { 'Idempotency-Key': 'demo-chat-01' } },
)
console.log(completion.usage)
```

## Pemeriksaan operator

- Jalankan `go run ./cmd/api -check-wallet` melalui konfigurasi DB yang sesuai. Perintah membandingkan ledger dengan saldo dan hold aktif dengan saldo tertahan. Untuk uji restore, dump database simulasi, pulihkan ke database sementara, arahkan perintah tersebut ke hasil restore, lalu ulangi smoke test readiness.
- Untuk AI `needs_review`, tentukan `OPERATOR_ID` dan `OPERATOR_REASON` yang menjelaskan bukti. Jalankan `OPERATOR_ACTION=release go run ./cmd/api -review-usage <usage-id>` jika bukti biaya tidak tersedia. Gunakan `OPERATOR_ACTION=settle` disertai `USAGE_INPUT_TOKENS` dan `USAGE_OUTPUT_TOKENS` hanya jika usage otoritatif tersedia. Transisi, hold, ledger, dan audit disimpan bersama.
- Untuk payment `needs_review` atau order `create_unknown`, cocokkan order ID, payment ID, status, dan nominal di dashboard sandbox. Minta resend delivery yang sah apabila tersedia. Ketidaksesuaian tetap harus ditinjau operator. Jalur review tidak mengubah saldo lewat SQL.
- CI memakai `actions/checkout@v6`, `actions/setup-go@v6` dari `go.mod`, dan `actions/setup-node@v6` dengan Node `24.16.0`. Tes integrasi lokal dapat dijalankan dengan `PAYMENT_TEST_DATABASE_URL` dan `MVP_TEST_REDIS_ADDR` yang menunjuk layanan pengujian. [GitHub Actions untuk Go](https://docs.github.com/en/actions/tutorials/build-and-test-code/go) · [setup-node v6](https://github.com/actions/setup-node/tree/v6)

Verifikasi lokal mencakup startup dengan database kosong, dua kali migrasi, alur auth dua customer dan admin, pembayaran simulasi, webhook sandbox sintetis, perubahan harga, replay AI, kontensi saldo, pemulihan hold, dan kuota container paralel. Smoke test Chromium dan OpenAI Node SDK memakai binary Go dan SPA hasil build. Backup PostgreSQL simulasi dipulihkan ke database sementara dan diperiksa dengan `-check-wallet`.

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

Verifikasi backend dengan `go vet ./...`, `go test ./...`, dan `go build ./...`. Verifikasi frontend dengan `npm run lint` dan `npm run build`. Lint, typecheck, build frontend, dan konfigurasi Compose diperiksa terpisah. `backend/go.sum` dan `frontend/package-lock.json` sudah tersedia di repo.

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

Konfigurasi Compose telah divalidasi. Tes aplikasi dari database kosong menggunakan PostgreSQL sementara dan migrasi yang sama dengan deployment.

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

1. Impor `NURIDWAN/alvaeraRouter` di Vercel. Pilih root directory `frontend` dan branch yang memuat `frontend/vercel.mjs`. Gunakan `https://www.alvaerarouter.biz.id` sebagai domain produksi kanonis. [Deployment Git di Vercel](https://vercel.com/docs/git)
2. Pada service Go produksi di balik `https://api.alvaerarouter.biz.id`, set `AUTH_ORIGIN=https://www.alvaerarouter.biz.id` dan deploy backend. Pastikan `GET /readyz` membalas HTTP 200 dan preflight `OPTIONS /api/v1/auth/login` dari domain kanonis membalas HTTP 204 dengan origin dan kredensial CORS yang sesuai.
3. Set `VITE_DIRECT_API=true` pada Vercel Production, lalu deploy frontend dan verifikasi request browser ke host API, daftar, login, refresh sesi, lihat saldo wallet, dan logout. Pengguna perlu login ulang agar browser menyimpan cookie pada host API. Secara default frontend memakai URL relatif, dan `API_PROXY_TARGET` dapat mengarahkan rewrite di `frontend/vercel.mjs`. [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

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

Konfigurasi untuk uji project QRIS Sandbox yang diverifikasi ada di bawah. Masukkan di **Railway → alvaeraRouter → Variables** bersama Project API Key dan Signing Secret sandbox yang sudah disimpan. Setelah deploy, buat order baru lewat wallet, selesaikan di checkout sandbox, periksa delivery `204`, dan pastikan saldo bertambah sebesar nominal order sekali. [Bukti uji](API.md#kontrak-provider-dan-status-bukti)

```dotenv
PAYMENT_MODE=sandbox
SUMOPOD_CHECKOUT_ORIGIN=https://pay-sandbox.sumopod.com
SUMOPOD_CREATE_ENVELOPE=.
SUMOPOD_CREATE_PAYMENT_ID_FIELD=payment_id
SUMOPOD_WEBHOOK_EVENT_FIELD=event_type
SUMOPOD_WEBHOOK_ENVELOPE=data
SUMOPOD_WEBHOOK_IMPLICIT_IDR=true
```

Untuk order ambigu, cari ID top up sebagai order ID di dashboard sandbox. Cari juga `sumopod create failed` dengan ID tersebut di log Go. Log mencatat durasi, tahap kegagalan, dan status HTTP jika tersedia, tanpa menyimpan payload atau URL checkout. Gunakan resend dari dashboard bila delivery webhook gagal. Investigasi event dengan `outcome='needs_review'` melalui metadata `payment_events`. Jika nominal, status, currency, atau ID tidak cocok, kredit tertahan. Jalur ini belum menyediakan override saldo melalui API.

Tes kontensi PostgreSQL tersedia melalui `PAYMENT_TEST_DATABASE_URL=<URL database pengujian> go test ./internal/payments` dari folder backend. Tes membuat dan membersihkan skema terpisah serta membutuhkan izin membuat skema. Unit test memakai contoh signature Svix dan checkout mock. Verifikasi E2E SumoPod memerlukan akun sandbox dan fixture autentik.

Pada 13 Desember 2026, Railway `/readyz` mengembalikan `200` dan webhook tanpa signature mengembalikan `401 invalid_signature`. Registrasi dan login akun uji melalui Vercel lulus. Endpoint `/api/v1/payment-config` mengembalikan `mode=disabled`, sehingga checkout sandbox dari aplikasi masih tertunda. Pada PostgreSQL sementara, `go test -race -count=1 -v ./internal/payments` lulus, termasuk kredit gross Rp10.000 tepat sekali dari fixture QRIS bertanda tangan dan pengiriman ulang sintetis.

Pada 18 Desember 2026, Wallet melalui Vercel melaporkan mode `sandbox`, tetapi create checkout Rp10.000 mengembalikan `202 create_unknown`. Uji lokal dengan origin lama menghasilkan penolakan tautan. Setelah origin lokal disesuaikan, Wallet menerima `201 pending` dan Chromium membuka halaman QRIS yang menyediakan kontrol **Click here to simulate your payment**. Gunakan kontrol tersebut pada order sandbox untuk uji delivery dan resend setelah konfigurasi host demo diperbarui. [Progres demo](prd-mvp-demo.md#progres-18-desember-2026)

Pada uji berikutnya, backend demo di EC2 diperbarui ke origin checkout baru. Chromium membuat order Rp10.000 dari Wallet Vercel, membuka checkout SumoPod, dan menyelesaikan simulasi pembayaran. PostgreSQL mencatat satu `payment.completed` dengan hasil `applied` dan satu `topup_credit` sebesar 10.000.000.000 mikro-IDR. Setelah EC2 beralih ke commit `c11d0f6`, `/readyz`, preflight CORS dari origin Vercel, login/logout langsung via browser, dan pemeriksaan wallet pada host lulus. Resend resmi dari dashboard SumoPod masih menunggu akses. [Panduan resend](https://docs.sumopod.com/guides/managed-payment/integrate-managed-payment)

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
