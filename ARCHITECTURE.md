# Arsitektur AlvaeraRouter

## Struktur dan batas proses

Modular Monolith dengan satu binary Go, satu replika aktif, dan PostgreSQL sebagai sumber kebenaran. React SPA dan backend berada di repositori yang sama. Handler Gin menangani autentikasi, parsing, dan respons. Use case menetapkan aturan bisnis dan batas transaksi. Adapter GORM, Redis, Docker SDK, dan client HTTP mengimplementasikan port yang dibutuhkan. [Gin binding](https://gin-gonic.com/en/docs/binding/binding-and-validation/) · [Go transactions](https://go.dev/doc/database/execute-transactions) · [GORM transactions](https://gorm.io/docs/transactions.html)

```text
frontend/src/               halaman, fitur, client API, komponen UI
backend/cmd/api/             composition root, HTTP server dan background loop
backend/internal/
  identity/                  akun, sesi dan API key
  wallet/                    saldo, reservasi dan ledger
  payments/                  checkout, webhook dan rekonsiliasi top up
  containers/                katalog template, operasi dan adapter Docker
  catalog/                   provider, model dan versi harga
  airouter/                  chat, usage dan koordinasi billing
  dashboard/                 komposisi read model
  platform/                  konfigurasi, koneksi dan middleware bersama
backend/migrations/          migrasi SQL berversi
compose.yaml                 aplikasi dan data plane penyimpanan lokal
```

| Pemilik | Dependensi lintas modul |
| --- | --- |
| Identity | Inisialisasi wallet dalam transaksi registrasi melalui layanan Wallet. |
| Payments | Memanggil Wallet untuk kredit, dalam transaksi pemrosesan event yang sama. |
| AI Router | Baca katalog dan autentikasi key, lalu panggil Wallet untuk reserve, settle, atau release. |
| Dashboard | Komposisi layanan baca Wallet, Containers, dan AI Router. |
| Admin HTTP | Use case Catalog dan pencatatan audit perubahan katalog dalam satu transaksi. |
| Containers | Identitas customer dari middleware. Akses daemon melalui adapter yang hanya menerima spesifikasi server. |

Wallet satu-satunya pemilik mutasi saldo. Use case lintas modul dapat meneruskan scope transaksi yang sama ke operasi Wallet. Modul lain mengakses use case atau query port pemilik. DTO HTTP maupun model ORM tetap di lapisan masing-masing. Handlers dan background loop memakai use case yang sama.

## Topologi dan konfigurasi

- Compose menjalankan edge HTTP/TLS dan penyaji build SPA, backend, PostgreSQL dengan volume persisten, Redis, serta proses migrasi satu kali. Edge meneruskan `/api/v1/*`, `/v1/*`, dan rute health ke backend. Dev menggunakan proxy Vite untuk path yang sama. PostgreSQL, Redis, dan backend hanya di jaringan privat Compose. Healthcheck mengatur startup. Backend juga menangani hilangnya koneksi saat runtime. [Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/)
- Untuk uji deploy Railway, edge HTTPS Railway meneruskan trafik ke satu binary Go yang menyajikan SPA dan API pada origin yang sama. Build SPA disalin ke image, dan migrasi dijalankan sebagai pre-deploy command. PostgreSQL dan Redis memakai jaringan privat. Lingkungan ini untuk uji login dan wallet dengan checkout dinonaktifkan. [Railway pre-deploy](https://docs.railway.com/deployments/pre-deploy-command)
- SPA produksi menghubungi `https://api.alvaerarouter.biz.id` langsung setelah build dengan `VITE_DIRECT_API=true`. Backend memakai `AUTH_ORIGIN` untuk validasi origin dan CORS. Cookie sesi berlaku pada host API. Secara default browser memakai URL relatif, dan Vercel meneruskannya melalui `frontend/vercel.mjs`. [Vercel rewrites](https://vercel.com/docs/routing/rewrites)
- Workload pada VM demo Linux terpisah dengan daemon rootless dan kuota host. Backend memakai Docker SDK Go menuju endpoint privat VM dengan mTLS dan client identity khusus. Backend berjalan tanpa mount socket Docker dari host Compose. Infrastruktur dijelaskan di [SECURITY.md](SECURITY.md). [Docker SDK](https://docs.docker.com/reference/api/engine/sdk/) · [Rootless Docker](https://docs.docker.com/engine/security/rootless/) · [Akses ke daemon](https://docs.docker.com/engine/security/protect-access/)
- Redis menyimpan counter rate limit atomik ber-TTL dan cache daftar model publik ber-TTL singkat. Saat Redis gagal, rute berisiko tinggi yang perlu limiter gagal dengan `503`. Webhook bergantung pada autentikasi dan dedup PostgreSQL serta limit edge. Pembacaan katalog dapat fallback ke PostgreSQL. Resolusi harga, status model sebelum dispatch, dan keputusan saldo selalu membaca PostgreSQL. [Redis INCR dan rate limiter](https://redis.io/docs/latest/commands/incr/)
- Konfigurasi saat startup mencakup DB/Redis, origin dan trusted proxy, mode integrasi, secret sesi/key/webhook, batas request, URL checkout yang diizinkan, batas nominal, kredensial AI, alamat daemon dan mTLS. Gunakan mode `disabled`, `stub`, atau adapter terverifikasi per integrasi sesuai kebutuhan lingkungan. Mode sandbox wajib untuk payment sungguhan di demo. Data stub memakai database/volume demo sendiri agar event dan saldo simulasi terpisah dari hasil sandbox. Versi dependency dan image dipin saat bootstrap.
- Gunakan React + TS dengan strict mode, Vite, Tailwind via plugin Vite, dan shadcn/ui sebagai komponen repo. Sediakan satu client HTTP yang memahami respons API dan cookie. [React TypeScript](https://react.dev/learn/typescript) · [TypeScript strict](https://www.typescriptlang.org/tsconfig/strict.html) · [Vite](https://vite.dev/guide/) · [Tailwind dengan Vite](https://tailwindcss.com/docs/installation/using-vite) · [shadcn/ui dengan Vite](https://ui.shadcn.com/docs/installation/vite)

### Implementasi demo lokal

Mode `stub` AI dan container dibatasi ke listener dan browser origin loopback. Startup mengikat database ke mode payment `stub`. Gateway AI memakai katalog dan ledger yang sama dengan dashboard, dengan respons simulasi berlabel di header. Worker simulasi container mengubah operasi dan state dalam satu transaksi PostgreSQL. Klaim dan rekonsiliasi Docker di bawah berlaku saat adapter VM tersedia.

## Alur dengan efek eksternal

### Checkout dan webhook

1. Simpan top up berstatus `creating`, ID order internal, dan key idempotensi sebelum request upstream. Lakukan satu create dengan deadline 8 detik dan tanpa retry otomatis. Respons valid mengisi ID payment dan URL checkout. Browser membuka checkout saat menerima order sandbox `pending` dengan URL terverifikasi. Timeout atau respons tak dapat dipastikan menjadi `create_unknown`. Retry klien dengan key yang sama membaca record yang ada. Untuk order ambigu, operator memeriksa dashboard sandbox dan mengupayakan pengiriman ulang webhook yang sah.
2. Verifikasi signature Svix atas raw body, lalu normalisasi event sesuai fixture resmi sandbox. Dalam satu transaksi, dedup berdasarkan message ID, lock top up, cocokkan referensi dan nominal, bind payment ID bila belum ada, terapkan transisi, dan tulis kredit satu kali. Respons 2xx setelah commit, termasuk untuk duplikat atau event yang disimpan untuk investigasi. Kesalahan DB sementara menghasilkan 5xx. Redirect checkout hanya memicu refresh status lokal.
3. Webhook dapat mendahului respons create. Update hasil create memakai lock yang sama dan hanya melengkapi field yang konsisten. Status `completed` tidak dapat mundur. Event completion diasumsikan berprioritas di atas failed/expired hanya setelah dibuktikan fixture atau dikonfirmasi operator sesuai [DATABASE.md](DATABASE.md). Tinjau mismatch dan order ambigu melalui prosedur rekonsiliasi manual.

### Container

1. Deploy menyimpan resource dan operasi `queued` dalam satu transaksi dengan pengecekan kuota atomik. Aksi lain menyimpan operasi terhadap resource milik customer dan mengembalikan `202`. Satu background loop dalam binary menjalankan pekerjaan. Hanya satu operasi aktif per container. API membaca status terakhir dari DB.
2. Adapter melakukan inspect dan mencocokkan nama internal dan label resource/owner sebelum tindakan. Image dipasang operator dari digest tepercaya. Deploy membuat dan menyalakan container dengan spesifikasi server. Operasi menyimpan status `running` sebelum panggilan Docker. Status aktual diperbarui melalui inspect sesudah tindakan dan rekonsiliasi berkala.
3. Setelah restart atau timeout, inspect nama internal dan label yang deterministik. Deploy melanjutkan objek yang terbukti cocok. Start, stop, dan delete dapat disimpulkan berhasil bila kondisi target terverifikasi. Restart dengan hasil ambigu menjadi `unknown` dan tidak diulang otomatis. Status tidak pasti mengunci operasi berikutnya dan tetap memakai kuota sampai diverifikasi. Deletion merekam tombstone setelah objek dipastikan hilang. Ketiadaan objek setelah timeout ambigu juga perlu dipastikan setelah operasi terdahulu berhenti, sebelum tombstone membebaskan kuota. Rekonsiliasi melaporkan orphan dan ketidakcocokan label kepada operator.
4. Gunakan deadline dan baca paling banyak 200 baris dan 64 KiB log, tanpa follow. Demultiplex stdout/stderr untuk container non-TTY. Hasil berupa teks aman dirender sebagai teks biasa. [Docker SDK dan stdcopy](https://docs.docker.com/reference/api/engine/sdk/)

### AI dan billing

1. Autentikasi key pelanggan, rate limit akun dan key, validasi field serta model aktif. Dalam satu transaksi, buat usage dan reservasi biaya maksimum berbasis harga snapshot dan batas token model yang telah diverifikasi. Perubahan price/model yang berjalan paralel tidak mengubah snapshot request yang sudah diterima.
2. Tandai `dispatched` secara durabel sebelum panggilan upstream. Batas output dari request wajib dipetakan ke parameter upstream yang sudah diverifikasi. Gunakan penyelesaian ber-deadline yang tetap menyimpan hasil saat klien putus. Tanpa retry atau fallback upstream otomatis. Header idempotensi milik aplikasi tidak diteruskan.
3. Respons valid memerlukan shape chat yang didukung serta usage input/output dari upstream yang sesuai batas. Settle debit aktual, lepas sisa hold, simpan usage dan, jika key idempotensi dikirim, hasil replay terenkripsi, dalam satu transaksi sebelum merespons sukses. Bila terjadi penolakan definitif, release hold tanpa debit. Timeout, crash setelah dispatch, usage hilang/tidak valid, harga overflow, atau biaya di atas hold ditandai `needs_review` dan tidak mengirim completion sukses. Rekonsiliasi mengikuti [DATABASE.md](DATABASE.md).
4. Idempotensi penagihan melekat pada usage ID meski klien tak mengirim key. Retry jaringan pada endpoint lokal hanya dedup jika klien menggunakan key yang sama. Dokumentasi SDK demo menunjukkan cara memakai key dan mematikan retry otomatis.

## Operasional

Gunakan structured logs dengan request ID dan identitas/referensi internal yang diperlukan, tanpa secret atau konten chat. Catat latensi/error adapter, event mismatch, usia hold dan status tak pasti, hit limiter, serta pemakaian disk VM. Satu sweep terjadwal di proses yang sama menangani rekonsiliasi, penghapusan respons replay yang kedaluwarsa, dan penutupan sesi kedaluwarsa. Pantau usia order dan hold agar kuota yang tertahan diketahui operator. Saat shutdown, hentikan penerimaan kerja, tunggu pekerjaan aktif hingga deadline, lalu pulihkan state durabel melalui sweep berikutnya. Deploy satu instance dengan stop-before-start. Scaling horizontal memerlukan desain klaim dan fencing baru.

## Review arsitektur sebelum implementasi

| Risiko | Mitigasi yang dipilih | Bukti yang diperlukan |
| --- | --- | --- |
| Kritis · Kontrol Docker dapat menjangkau semua workload pada daemon | VM khusus, rootless, mTLS privat, template allowlist, kuota efektif, profil tertutup | Uji cgroup, disk, jaringan, kepemilikan, dan penolakan konfigurasi berbahaya sebelum menyalakan deploy. |
| Tinggi · Saldo ganda atau minus saat event dan chat paralel | Lock wallet, unique constraint, reservasi dan ledger dalam transaksi | Uji kontensi PostgreSQL dengan banyak request dan delivery. |
| Tinggi · Create payment ambigu atau webhook datang tidak berurutan | Simpan order sebelum call, satu create, verifikasi signature, simpan mismatch, rekonsiliasi dashboard | Fixture nyata lengkap, resend, webhook sebelum respons create, dan skenario timeout. |
| Tinggi · Upstream AI tetap memproses saat koneksi putus | Durable dispatch marker, no retry, hold dibekukan sampai review, uji batas per model | Bukti usage dan batas token per model, uji crash/timeout dan budget key operator. Kehilangan hasil setelah dispatch tetap bisa menimbulkan biaya operator. |
| Tinggi · Hasil operasi Docker hilang setelah crash | State operasi durabel, identitas container deterministik, inspect sebelum tindakan | Uji crash setelah create/start/delete serta restart yang ambigu. |
| Sedang · Cache stale atau Redis gagal | Harga dari DB, fallback terbatas ke DB, mutasi berisiko gagal tertutup | Uji Redis down dan perubahan katalog di tengah request. |
| Sedang · Hold atau order tertahan memerlukan operator | Alert berdasarkan usia, runbook dan audit untuk resolusi manual | Jalankan simulasi rekonsiliasi sebelum demo. |

Arsitektur siap menjadi acuan bootstrap dan implementasi lokal dengan stub. Pengaktifan payment, AI upstream, dan Docker bergantung pada bukti di [TASKS.md](TASKS.md) dan [SECURITY.md](SECURITY.md).
