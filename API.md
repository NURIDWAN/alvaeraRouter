# Kontrak API AlvaeraRouter

Status **rancangan MVP**. Path relatif di bawah milik aplikasi ini, kecuali URL lengkap yang ditandai sebagai upstream. Dashboard dan admin berada di `/api/v1`. Gateway SDK memakai `/v1`. Semua auth key dan sesi membutuhkan HTTPS di luar dev lokal.

Host API produksi adalah `https://api.alvaerarouter.biz.id`. Browser pada origin yang dikonfigurasi lewat `AUTH_ORIGIN` dapat mengirim cookie sesi ke `/api/v1` dan membaca respons. Request mutasi tetap mengikuti kontrak Origin dan CSRF di bawah.

## Format dashboard

Sukses memakai `{"data":{...}}` atau `{"data":[...],"next_cursor":null}` untuk daftar yang dipaginasi. Timestamp ISO 8601 UTC. Field uang `*_idr` (misalnya `amount_idr`) dan `*_microidr` adalah string integer desimal. Token count adalah integer JSON. Path ID internal berupa UUID. Semua request JSON menggunakan `application/json` dengan skema eksplisit dan menolak field asing. Batas ukuran dan rate ada di [SECURITY.md](SECURITY.md).

Error dashboard memakai `{"error":{"code":"validation_error","message":"Data tidak valid","request_id":"...","fields":{"amount_idr":"..."}}}`. `fields` opsional. Kembalikan `X-Request-Id` pada respons. Kode umum mencakup `400` body malformed, `401` auth gagal, `403` role/CSRF salah, `404` objek tidak ada atau bukan milik pemanggil, `409` konflik state/idempotensi, `413` body terlalu besar, `415` media type salah, `422` validasi semantik, `429` limit dengan `Retry-After`, dan `503` integrasi/limiter tidak tersedia. Semua daftar dengan cursor menggunakan `limit` default 20 dan maksimum 100. Cursor invalid menghasilkan `400`.

## Sesi dan dashboard

Browser menggunakan cookie sesi opaque dan origin yang sama. Profil dapat dibaca semua akun yang memiliki sesi. Rute produk memakai role customer, sedangkan rute admin memakai role admin. `POST`, `PATCH` dan `DELETE` bersesi memerlukan `X-CSRF-Token` dari login atau `GET /me`. Register dan login memerlukan origin yang cocok. `POST /webhooks/sumopod` memakai auth Svix sendiri.

| Method dan path di bawah `/api/v1` | Input utama | Sukses |
| --- | --- | --- |
| `POST /auth/register` | `name, email, password` | `201` profil `id, name, email, role`. Login dilakukan terpisah. |
| `POST /auth/login` | `email, password` | `200` profil dan `csrf_token`, serta Set-Cookie. |
| `POST /auth/logout` | Cookie dan CSRF | `204`, revoke dan hapus cookie. |
| `GET /me` | Cookie | `200` profil dan `csrf_token`. |
| `GET /dashboard` | Sesi customer | `200` wallet, hitung container per state, ringkasan usage 7 hari UTC, dan lima entri ledger terbaru. |
| `GET /payment-config` | Sesi customer | `200` `mode, minimum_idr, maximum_idr`. |
| `GET /wallet` | Sesi customer | `200` `currency, balance_microidr, reserved_microidr, available_microidr`. |
| `GET /wallet/transactions` | Cursor | `200` `id, kind, delta_microidr, balance_after_microidr, topup_id, usage_id, created_at`. |
| `POST /topups` | `amount_idr` dan `Idempotency-Key` | `201` jika checkout tercatat, `202` saat `creating` atau `create_unknown`, `200` jika replay sudah memiliki hasil final/pending. |
| `GET /topups`, `GET /topups/{id}` | Cursor pada daftar | `200` `id, amount_idr, currency, status, checkout_url, created_at, updated_at`. |
| `POST /topups/{id}/simulate` | Sesi customer, CSRF, order milik akun | `204` khusus mode lokal `stub`. |
| `POST /webhooks/sumopod` | Raw body dan header Svix | `204` setelah commit, termasuk duplikat dan event yang tersimpan untuk review. Signature invalid `401`, payload malformed `400`, DB sementara gagal `503`. |
| `POST /api-keys` | `name` | `201` metadata dan `secret` sekali, dengan `Cache-Control: no-store`. |
| `GET /api-keys` | Cursor | `200` `id, name, prefix, created_at, last_used_at, revoked_at`. |
| `DELETE /api-keys/{id}` | Sesi customer dan CSRF | `204` revoke idempoten. |
| `GET /usage`, `GET /usage/{id}` | Cursor pada daftar | `200` `id, model, status, input_tokens, output_tokens, cost_microidr, error_code, created_at`. Field hasil nullable sebelum selesai. |

Top up memakai DTO yang sama pada create dan read. Gunakan `409 topup_quota_exceeded` ketika batas order belum final tercapai. Respons create upstream yang belum bisa diklasifikasikan dicatat sebagai `create_unknown` dan mengembalikan `202` beserta ID order. Status `failed` hanya berasal dari webhook terverifikasi pada implementasi ini. Retry pembuatan pembayaran oleh klien hanya memakai key yang sama. Nominal min/max berasal dari konfigurasi server dan divalidasi backend. Checkout URL hanya diberikan pada order pending setelah verifikasi origin. Mode `disabled` menyediakan pembacaan wallet dan riwayat. Mode `stub` menyelesaikan pembayaran lewat event internal yang dilabeli simulasi. Mode `sandbox` memproses event ke database. Mode `disabled` dengan signing secret terisi memverifikasi delivery dan mengembalikan `204` untuk signature valid tanpa memproses transaksi. POST pada rute tanpa konfigurasi verifier membalas `503 webhook_not_configured`. GET membalas `405`. Status wallet ditentukan dari ledger dan webhook, sehingga UI membaca ulang dari backend setelah checkout.

Nama registrasi memakai 1–100 karakter setelah trim. Email dinormalisasi dengan trim dan lowercase. Email yang sudah terdaftar mengembalikan `409 email_taken`. Respons login gagal memakai pesan generik. Cookie sesi berlaku 24 jam.

## Container

| Method dan path di bawah `/api/v1` | Input utama | Sukses |
| --- | --- | --- |
| `GET /container-templates` | Sesi customer | `200` daftar kecil `id, name, cpu_millis, memory_mib, pids_limit`. |
| `POST /containers` | `name, template_id` dan `Idempotency-Key` | `202` dengan operation dan `Location` ke detail operasi. |
| `GET /containers`, `GET /containers/{id}` | Cursor pada daftar | `200` `id, name, template_id, state, observed_at, active_operation_id, created_at`. Daftar menyembunyikan tombstone. Detail milik user dapat menampilkan `deleted`. |
| `POST /containers/{id}/actions` | `action` ∈ `start, stop, restart` dan `Idempotency-Key` | `202` dengan operation. |
| `DELETE /containers/{id}` | `Idempotency-Key` | `202` dengan operation. |
| `GET /container-operations/{id}` | Sesi customer | `200` `id, container_id, action, status, error_code, created_at, updated_at`. |
| `GET /containers/{id}/logs?tail=100` | `tail` ∈ 1–200 | `200` `text, truncated`, snapshot maksimal 64 KiB. |

Deploy mengantrekan aksi `deploy`. Delete mengantrekan aksi `delete`. Replay dengan key yang sama mengembalikan resource operasi yang sama dengan `202` bila aktif dan `200` bila sudah resolved atau `unknown`. Start dan stop mengarah ke state `running` dan `stopped`. Keduanya boleh selesai langsung di worker jika inspect sudah menunjukkan target. Restart hanya untuk container `running`. Aksi yang tidak sesuai state, atau resource yang masih terkunci oleh operasi lain, menghasilkan `409`. Delete dapat menyelesaikan container tanpa objek jika ketiadaan objek telah dipastikan. Klien tidak mengirim parameter Docker mentah. Gunakan `409 container_quota_exceeded` saat kuota habis.

## Admin katalog

| Method dan path di bawah `/api/v1/admin` | Input utama | Sukses |
| --- | --- | --- |
| `GET /providers`, `POST /providers` | Cursor atau `name, adapter, enabled` | `200` daftar atau `201` provider `id, name, adapter, enabled`. |
| `PATCH /providers/{id}` | `name, enabled` yang berubah | `200` provider. |
| `GET /models`, `POST /models` | Cursor atau `provider_id, alias, upstream_model` | `200` daftar atau `201` model nonaktif. |
| `PATCH /models/{id}` | `provider_id, upstream_model, enabled` yang berubah | `200` model dengan field create, ID, status, price ID aktif dan batas token yang disertifikasi bila ada. |
| `GET /models/{id}/prices`, `POST /models/{id}/prices` | Cursor atau tarif input/output sesuai DATABASE.md | `200` daftar atau `201` harga baru dan aktif. |

`adapter` saat ini hanya `sumopod_ai`. Admin dapat mengaktifkan model yang mapping-nya cocok dengan sertifikasi operator dan memiliki harga. Ubah mapping hanya saat nonaktif, dan evaluasi ulang sertifikasi sebelum aktivasi. Harga baru dan audit disimpan atomik dengan perubahan harga aktif. Nonaktifkan model atau provider untuk menghentikan request baru. Model dan harga lama tetap bisa dirujuk oleh usage. UI tidak menerima URL upstream, secret, atau batas token tak tersertifikasi.

## Gateway OpenAI-compatible

Endpoint memakai `Authorization: Bearer <customer_key>`. `GET /v1/models` mengembalikan `{"object":"list","data":[{"id":"<alias>","object":"model","created":0,"owned_by":"alvaerarouter"}]}` dengan `created` dari Unix timestamp pembuatan model. Ini daftar lokal dari provider dan model aktif yang punya harga. [OpenAI Models list](https://developers.openai.com/api/reference/resources/models/methods/list)

`POST /v1/chat/completions` menerima `model`, `messages` berisi `role` ∈ `system,user,assistant` dan `content` string, `stream` opsional bernilai `false`, serta salah satu `max_completion_tokens` atau `max_tokens` sebagai batas output. Jika keduanya absen, gunakan minimum antara 256 dan batas output model. Parameter yang tidak didukung menghasilkan `400 unsupported_parameter`. Sukses `200` berisi object `chat.completion` langsung, dengan `id, object, created, model, choices, usage`. Model kembali sebagai alias lokal. Usage memuat `prompt_tokens, completion_tokens, total_tokens`. Error berbentuk `{"error":{"message":"...","type":"invalid_request_error","param":null,"code":"..."}}`. Rujukan kompatibilitas hanya subset yang dinyatakan. [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)

| Status | Makna |
| --- | --- |
| `401` | Key invalid atau dicabut. |
| `402` | `insufficient_funds`. |
| `404` | `model_not_found` untuk alias tidak tersedia. |
| `409` | `idempotency_conflict`, `request_in_progress`, `needs_review` atau `replay_unavailable`. |
| `429` | Rate limit lokal. Sertakan `Retry-After`. |
| `502`, `504` | Error/timeout provider. Untuk hasil ambigu, balas kode `needs_review` dan jangan menyarankan retry dengan key baru. |
| `503` | Gateway, Redis, atau DB tidak tersedia pada tahap yang membutuhkannya. |

Respons header `X-Usage-Id` tersedia setelah usage dibuat dan bisa ditelusuri ke `GET /usage/{id}`. `Idempotency-Key` untuk chat bersifat opsional dan dicakup per credential. Request sama yang sukses dapat memutar ulang hasil terenkripsi selama 24 jam tanpa upstream dan debit tambahan. Setelah itu kembalikan `409 replay_unavailable`. Replay kegagalan definitif yang sudah tercatat mengembalikan status/kode kesalahan terdahulu. Bila tak ada key, setiap request baru menghasilkan usage berbeda. Key berlaku 1–128 karakter ASCII `A–Z a–z 0–9 . _ -`. Top up dan operasi container wajib memakainya. Server memvalidasi auth, limit, dan struktur DTO sebelum membaca replay. Replay record yang cocok diproses sebelum resolusi harga atau aktivasi model terkini. Gunakan header key pada request SDK yang dapat diulang dan nonaktifkan retry otomatis selama demo.

`GET /healthz` memeriksa proses dan `GET /readyz` memeriksa kesiapan schema/DB. Penyedia opsional dan Redis dinilai per rute sesuai [ARCHITECTURE.md](ARCHITECTURE.md). Health response sederhana berstatus `200` atau `503` tanpa detail internal.

## Mode demo lokal

`AI_MODE=stub` menggunakan mapping `demo-text` dan sertifikasi `stub:demo-text:v1`. Hasil dan token simulasi deterministik. Gateway mengirim `X-Alvaera-AI-Mode: stub`. Harga dan kuota tetap diproses melalui transaksi wallet. `CONTAINER_MODE=stub` memakai template `demo-logger` dan log tindakan berlabel simulasi. Kedua mode memerlukan loopback serta database `PAYMENT_MODE=stub`. AI dan runtime container default ke `disabled`.

`GET /api/v1/dashboard` menyajikan `wallet`, `containers` (jumlah per state), `usage_7d` (tujuh hari kalender UTC hingga hari ini), serta `recent_transactions` (lima entri ledger terakhir).

## Kontrak provider dan status bukti

| Integrasi | Terverifikasi dari dokumentasi resmi | Bukti sebelum aktivasi |
| --- | --- | --- |
| SumoPod Managed Payment Sandbox | `POST https://api-pay-sandbox.sumopod.com/api/v1/payments` dengan `X-Api-Key`, `order_id`, integer `amount`, `currency: IDR`, `payment_method_type_code: QRIS`. Panduan menyebut `payment_link_url` dan `payment_code`. | Ambil fixture respons dan rejection, letak payment ID dan URL, origin checkout sah, batas nominal, perilaku fee dan order ID, cara menyimulasikan pembayaran. Jangan mengandalkan endpoint lookup, idempotency header, atau replay create sebelum didokumentasikan. [Using Managed Payment](https://docs.sumopod.com/guides/managed-payment/create-managed-payment) |
| Webhook SumoPod | POST ke URL aplikasi, event `payment.completed`, `payment.failed`, `payment.expired`, dan batas respons 2xx dalam 10 detik. Header `svix-id`, `svix-timestamp`, `svix-signature` tersedia. Vendor juga mendokumentasikan token header, sementara aplikasi memakai verifikasi Svix. | Ambil fixture signed untuk envelope, ID dan format status, nominal/mata uang, redelivery, dan urutan event. Validasi atas raw bytes. [Managed Payment Integration](https://docs.sumopod.com/guides/managed-payment/integrate-managed-payment) · [Svix Go/Gin](https://docs.svix.com/receiving/verifying-payloads/how) |
| SumoPod AI | Base URL `https://ai.sumopod.com/v1`, upstream `POST /chat/completions`, key akun upstream dalam `Authorization`. | Verifikasi bentuk header auth, alias upstream yang tersedia, pemetaan batas output yang benar-benar dipatuhi, batas input keras dan usage pada setiap model. Verifikasi error definitif dan korelasi ID bila tersedia. `GET /v1/models` AlvaeraRouter menggunakan katalog internal. [SumoPod OpenAI-Compatible API](https://docs.sumopod.com/guides/ai/openai-compatible-api) |

Uji terautentikasi pada 11 Desember 2026 membuat checkout QRIS Sandbox Rp10.000 dengan HTTP `201`. Respons memuat `payment_id` dan `payment_link_url` di root. Origin checkout yang teramati adalah `https://sumo.sandbox.pymnt.global`. Respons uji memuat `status=pending`, `amount=10000`, `currency=IDR`, `fee=370`, dan `net_amount=9630`. Angka fee ini adalah observasi satu transaksi. Uji negatif tanpa mengubah metode QRIS mengirim `currency=USD` dan menerima HTTP `400 INVALID_INPUT` dengan pesan mata uang tidak didukung yang menyebut IDR.

Pada 18 Desember 2026, uji ulang terautentikasi menerima HTTP `201` untuk QRIS Sandbox Rp10.000 dengan `status=pending`, `currency=IDR`, dan origin baru `https://pay-sandbox.sumopod.com`. Adapter dengan konfigurasi origin lama menolak tautan dan menyimpan order sebagai `create_unknown`. Atur origin yang terverifikasi untuk proyek sandbox melalui `SUMOPOD_CHECKOUT_ORIGIN`. [Panduan create payment](https://docs.sumopod.com/guides/managed-payment/create-managed-payment)

SumoPod **Save & Test** menerima HTTP `204` dari Railway dan POST tanpa signature menerima `401 invalid_signature`. Payload dashboard untuk order IDR uji yang selesai memiliki `event_type=payment.completed` di root serta `data.status=completed`, `data.payment_method=qris`, `data.amount=10000`, `data.fee=370`, dan `data.net_amount=9630`. Objek `data` tidak mengandung `currency`. Untuk uji project QRIS Sandbox ini, order yang dibuat sebagai IDR dan penolakan USD mendukung penggunaan fallback IDR saat field absen. Kredit juga lolos pengujian fixture sintetis di PostgreSQL.

Pada 18 Desember 2026, Wallet Vercel membuat order QRIS Rp10.000 pada backend demo EC2. Setelah pembayaran disimulasikan di halaman checkout SumoPod, backend mencatat satu event `payment.completed` dengan hasil `applied` dan satu kredit sebesar nilai bruto. Redelivery resmi melalui dashboard masih perlu diuji. [Bukti penerimaan](TASKS.md#matriks-penerimaan)

Endpoint upstream lain belum menjadi dependensi MVP. Lihat [TASKS.md](TASKS.md) untuk cakupan uji integrasi.
