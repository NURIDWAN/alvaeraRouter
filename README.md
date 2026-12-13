# AlvaeraRouter

AlvaeraRouter adalah proyek MVP untuk seleksi magang SumoPod. Pengguna dapat mendaftar, masuk, dan melihat saldo serta riwayat wallet dalam IDR. Top up dapat dicoba dengan simulasi lokal. Integrasi QRIS SumoPod memakai sandbox dan masih memerlukan verifikasi dari checkout hingga kredit wallet. AI Router, katalog admin, dan pengelolaan container ada di roadmap MVP.

Backend menggunakan Go, Gin, dan GORM. Frontend menggunakan React, TypeScript, Vite, dan Tailwind CSS. PostgreSQL menyimpan data aplikasi dan Redis mendukung pembatasan percobaan login dan registrasi.

## Menjalankan secara lokal

Siapkan Go 1.25+, Node.js yang sesuai dengan [`frontend/package.json`](frontend/package.json), npm, Docker dengan Compose, dan OpenSSL.

1. Dari root repositori, buat `.env` dari template.

   ```sh
   cp .env.example .env
   chmod 600 .env
   ```

   Isi `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, dan `AUTH_CSRF_KEY` dengan hasil terpisah dari `openssl rand -hex 32`. Gunakan `PAYMENT_MODE=disabled` untuk menjalankan fitur akun dan wallet tanpa checkout.

2. Dari root repositori, mulai PostgreSQL dan Redis.

   ```sh
   docker compose config -q
   docker compose up -d --wait postgres redis
   ```

3. Di terminal backend, mulai dari root repositori, muat konfigurasi, jalankan migrasi, lalu nyalakan API.

   ```sh
   set -a
   . ./.env
   set +a
   cd backend
   go run ./cmd/api -migrate && go run ./cmd/api
   ```

4. Di terminal terpisah, mulai dari root repositori, jalankan frontend.

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

5. Buka `http://127.0.0.1:5173`, pilih **Daftar**, lalu login untuk melihat wallet. Vite meneruskan request API ke `http://127.0.0.1:8080`. Gunakan URL frontend yang sama persis dengan `AUTH_ORIGIN`. Cek proses API melalui `curl -fsS http://127.0.0.1:8080/healthz` dan kesiapan skema melalui `curl -fsS http://127.0.0.1:8080/readyz`.

Untuk mencoba top up lokal, gunakan `PAYMENT_MODE=stub` dengan database khusus simulasi. Ikuti [panduan wallet dan payment](TASKS.md#mencoba-wallet-dan-payment) untuk membuat database simulasi dan melihat saldo setelah checkout.

## Verifikasi

Jalankan perintah dari root repositori setelah dependensi frontend terpasang.

```sh
(cd backend && go vet ./... && go test ./...)
(cd frontend && npm run lint && npm run typecheck && npm run build)
```

Uji payment dengan PostgreSQL memerlukan `PAYMENT_TEST_DATABASE_URL` yang menunjuk ke database pengujian dengan izin membuat skema. Lihat [matriks penerimaan](TASKS.md#matriks-penerimaan) untuk skenario integrasi.

## Deploy

- **Railway** memakai [`Dockerfile`](Dockerfile) dari root. [`railway.toml`](railway.toml) menjalankan migrasi sebelum startup dan memakai `/readyz` sebagai healthcheck. [Panduan Railway](TASKS.md#uji-deploy-di-railway)
- **Vercel** memakai root `frontend`. [`frontend/vercel.json`](frontend/vercel.json) meneruskan `/api/v1/*` ke Railway. Set `AUTH_ORIGIN` di Railway ke origin HTTPS Vercel yang dipakai browser, tanpa garis miring penutup. [Panduan Vercel](TASKS.md#frontend-di-vercel)

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [PRD.md](PRD.md) | Cakupan MVP dan skenario demo |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Batas modul dan alur sistem |
| [DATABASE.md](DATABASE.md) | Skema, satuan uang, dan aturan transaksi |
| [API.md](API.md) | Kontrak HTTP dan status verifikasi SumoPod |
| [SECURITY.md](SECURITY.md) | Kontrol keamanan dan syarat pengaktifan integrasi |
| [TASKS.md](TASKS.md) | Tahapan pengembangan, panduan operasional, dan kriteria penerimaan |
