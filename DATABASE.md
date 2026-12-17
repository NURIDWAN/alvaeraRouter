# Database AlvaeraRouter

PostgreSQL menyimpan data bisnis dan state operasi. Semua timestamp adalah `timestamptz` dan diserialisasi dalam UTC. ID aplikasi UUID kecuali kunci alami atau ID pihak ketiga yang diberi nama eksplisit. FK memakai `RESTRICT` untuk riwayat bisnis. Identitas dan katalog yang sudah direferensikan dinonaktifkan melalui state. Versikan migrasi SQL dan jalankan sebelum API menerima trafik. Gunakan GORM untuk query dan transaction scope. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) · [GORM locking](https://gorm.io/docs/advanced_query.html#Locking)

## Entitas

| Tabel | Data dan constraint utama |
| --- | --- |
| `users` | `id`, `name`, `email_normalized` unique, `password_hash`, `role` ∈ `customer, admin`, `created_at`. |
| `sessions` | `id`, FK user, `token_digest` unique, `expires_at`, `revoked_at`. |
| `api_keys` | `id`, FK user, `name`, `prefix` unique, `secret_digest`, `created_at`, `last_used_at`, `revoked_at`. |
| `wallets` | `user_id` PK/FK, `currency='IDR'`, `balance_microidr`, `reserved_microidr`, `updated_at`. Check `0 <= reserved <= balance`. |
| `wallet_entries` | `id`, FK wallet, `kind` ∈ `topup_credit, ai_debit`, `delta_microidr` bertanda sesuai kind, `balance_after_microidr >= 0`, FK `topup_id` atau FK `usage_id`, `created_at`. Check tepat satu FK sesuai kind. Unique pada masing-masing FK. Gunakan FK komposit dengan user untuk memastikan ownership referensi. |
| `topups` | `id` juga dikirim sebagai `order_id`, FK user, `mode`, `idempotency_key`, `amount_idr` integer positif yang juga dipakai membandingkan payload untuk replay, `currency='IDR'`, `status`, `provider_payment_id` nullable dan unique per mode, `checkout_url` nullable, timestamp. Unique `(user_id, idempotency_key)`. |
| `payment_environment` | Satu baris yang mencatat mode payment database pada top up pertama. |
| `payment_events` | `mode`, `message_id`, `body_digest`, `event_type`, order/payment reference, nominal/mata uang terpilih, FK top up nullable, `outcome`, `reason_code`, `received_at`. Primary key `(mode, message_id)`. Simpan metadata yang diperlukan untuk review dari event sah, dengan batas panjang. |
| `ai_providers` | `id`, `name`, `adapter='sumopod_ai'`, `enabled`, timestamp. Alamat dan secret dari konfigurasi deploy. |
| `ai_models` | `id`, FK provider, `alias` unique dan tetap, `upstream_model`, `enabled`, `certification_ref`, `max_input_tokens`, `max_output_tokens`, `active_price_id` nullable, timestamp. FK komposit menjaga harga aktif milik model yang sama. |
| `ai_model_prices` | `id`, FK model, `version`, `input_microidr_per_million_tokens`, `output_microidr_per_million_tokens`, `created_at`, FK admin. Tarif nonnegatif dan minimal satu positif. Unique `(model_id, version)`. Versi immutable. |
| `ai_usage` | `id`, FK user/key/model/price, snapshot alias, adapter, model upstream, tarif dan batas token, `idempotency_key` dan `request_fingerprint` nullable, `status`, token input/output dan `cost_microidr` nullable, `upstream_request_id` nullable, `error_code` dan status HTTP untuk replay kegagalan, timestamp dispatch dan selesai, hasil replay terenkripsi dan waktu kedaluwarsa nullable. Partial unique `(api_key_id, idempotency_key)` saat key non-null. |
| `wallet_holds` | `usage_id` PK/FK, FK wallet, `amount_microidr > 0`, `state` ∈ `active, settled, released`, timestamp. FK komposit mengikat wallet dan usage ke user yang sama. |
| `containers` | `id`, FK user, `name`, `template_id`, snapshot digest image dan profil resource, `docker_id` unique nullable, `state`, `observed_at`, timestamp. Nama dan label Docker diturunkan dari ID internal. Template berasal dari konfigurasi yang dipelihara operator. |
| `container_operations` | `id`, FK user dan container dengan ownership konsisten, `action`, `idempotency_key`, `request_fingerprint`, `status`, error teredaksi, timestamp. Unique `(user_id, idempotency_key)`. Partial unique container untuk `queued, running, unknown` sampai resolusi. |
| `audit_events` | `id`, ID aktor (akun admin atau identitas operator CLI), aksi, tipe dan ID target, metadata terpilih, alasan rekonsiliasi jika ada, `created_at`. |

Tambahkan indeks `(user_id, created_at DESC, id DESC)` untuk daftar top up, ledger, usage, dan container, serta indeks state/timestamp untuk sweep. Kolom FK yang sering di-join diindeks. Daftar menggunakan cursor dari pasangan timestamp dan ID. Pembacaan dibatasi oleh owner sebelum filtering/paginasi.

## Uang dan transaksi

- Uang internal memakai signed `bigint` dalam mikro-IDR, dengan `1 IDR = 1.000.000 mikro-IDR`. API mengirim nilai uang sebagai string desimal integer. Nominal checkout diterjemahkan ke integer IDR untuk SumoPod, lalu dikonversi tepat sekali setelah verifikasi. Kredit memakai nominal order tervalidasi, yaitu nilai kotor yang dibayar untuk top up. Fee gateway tidak mengubah kredit. Mapping nilai kotor ke field provider harus dibuktikan sebelum aktivasi.
- Harga dalam mikro-IDR per sejuta token. Hitung `ceil((input_tokens × input_rate + output_tokens × output_rate) / 1.000.000)` sekali per request dengan aritmetika integer aman overflow dan hasil dalam rentang signed bigint. Terapkan rumus yang sama pada batas input terverifikasi dan batas output efektif untuk menghitung hold. Jika biaya aktual nol, usage diselesaikan tanpa entri debit nol.
- Jalur mutasi memakai `READ COMMITTED`, row lock `FOR UPDATE` pada top up atau usage yang sudah ada sebelum wallet, serta unique constraint sebagai pengaman. Saat membuat usage, klaim kunci idempotensi dengan insert terlebih dahulu, lalu lock wallet untuk reserve dalam transaksi yang sama. Gunakan objek `tx` untuk seluruh query di unit kerja. Panggilan provider dan Docker berlangsung di luar transaksi. Retry lokal terbatas hanya untuk transaksi yang diketahui rollback. Outcome commit ambigu dibaca dari referensi durabel sebelum langkah berikutnya. [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS) · [GORM transactions](https://gorm.io/docs/transactions.html)
- `available = balance - reserved`. Reserve hanya jika available ≥ hold. Reserve dan release mengubah `reserved`, sedangkan settle mengurangi `reserved` sebesar hold penuh serta mengurangi `balance` sebesar biaya aktual. Semua state, usage, hold, dan entri ledger terkait di-commit bersama per transisi. Ledger append-only. Jumlah delta harus sama dengan saldo dan jumlah hold aktif harus sama dengan reserved. Sweep atau pemeriksaan operator membandingkan invariant ini.
- Idempotency fingerprint untuk request diturunkan dari DTO kanonik. Fingerprint AI memakai HMAC agar prompt tidak disimpan dalam bentuk terbaca atau hash polos. Payload berbeda pada key yang sama menghasilkan konflik. Receipt key disimpan selama record bisnis tersedia, termasuk saat replay body sudah dihapus.

## State dan rekonsiliasi

### Top up

| Dari | Transisi |
| --- | --- |
| `creating` | `pending` setelah create valid, `create_unknown` setelah kegagalan ambigu atau deadline lewat, atau status webhook valid. |
| `create_unknown`, `pending` | `completed`, `failed` atau `expired` dari event valid. Hasil create terlambat boleh melengkapi data konsisten. |
| `failed`, `expired` | Completion valid hanya otomatis jika urutan dan semantik sudah terverifikasi. Jika belum, simpan untuk review. |
| `completed` | Terminal. Pertahankan saldo dan satu entri kredit. |

Proses lock record, bind atau cocokkan payment ID sandbox yang unique, cek order ID dan nominal kotor, serta validasi IDR. Jika webhook tidak berisi currency, adapter hanya boleh menormalkan IDR jika kontrak sandbox membuktikan mata uang yang berlaku untuk order tersebut. Jika referensi atau metadata mismatch, simpan event dengan `needs_review` dan tanpa mutasi saldo. Jika terjadi benturan unique payment ID, tandai konflik secara durabel tanpa menggagalkan pencatatan event. Duplikat pesan dengan digest berbeda memicu alert. Resend dengan ID berbeda tetap tidak dapat mengkredit dua kali. Operator memakai dashboard dan resend resmi, lalu dapat memproses ulang metadata event terverifikasi melalui use case yang sama setelah validasi. Order tanpa konfirmasi terverifikasi tetap tanpa kredit. Operator hanya dapat menutup `create_unknown` sebagai gagal bila ada bukti otoritatif bahwa pembayaran dibatalkan atau tidak dibuat. Jika belum ada bukti, pertahankan state dan kuotanya.

### AI usage

- `reserved → dispatched → succeeded` melalui settle. `reserved → failed` bila dispatch belum tercatat dan pekerjaan kedaluwarsa. `dispatched → failed` hanya jika ada penolakan definitif yang terverifikasi. Keduanya melepas hold jika gagal.
- `dispatched → needs_review` bila hasil ambigu. Sweep menandai hanya setelah deadline upstream dan jendela penyimpanan hasil lewat, lalu lock dan cek state. Hold aktif tetap tercatat. Operator dapat menyelesaikan dengan bukti usage otoritatif dan biaya ≤ hold, atau melepas hold tanpa menagih bila bukti tidak tersedia. Aksi diaudit, tanpa panggilan ulang upstream. Penyelesaian manual yang tidak memiliki response body hanya terlihat sebagai status di riwayat, lalu replay mengembalikan `409 replay_unavailable`.
- API hanya memberi hasil sukses setelah commit settle. Jika biaya melampaui hold, alihkan ke review dan nonaktifkan model bermasalah sampai kontrak diverifikasi. Ciphertext response replay dihapus setelah 24 jam. Metadata serta dedup tetap tersedia. Prompt tidak disimpan.

### Container

- Resource memakai `provisioning, running, stopped, missing, error, deleted`. State hanya diperbarui dari hasil yang terverifikasi atau kegagalan yang diketahui. `deleted` berarti daemon telah mengonfirmasi ketiadaan objek untuk delete. `missing` menandai objek yang tidak ditemukan di luar delete terkonfirmasi.
- Operasi memakai `queued → running → succeeded | failed | unknown`. Operator meresolusi `unknown` dari bukti atau inspect yang sesuai jenis tindakan, dengan audit. Rekonsiliasi otomatis memakai aturan di [ARCHITECTURE.md](ARCHITECTURE.md).
- Klaim kuota dalam transaksi deploy dengan lock row user. Untuk batas global, gunakan transaction-level advisory lock khusus deploy sebelum lock user. Hitung seluruh container selain `deleted`. Ini membatasi resource yang gagal maupun ambigu sampai dihapus. Batasi pending order dengan lock user sebelum membuat top up.

## Urutan migrasi

Migrasi `0001` membuat identity dan wallet, lalu `0002` menambah payment dan ledger kredit. `0003` membuat katalog AI, API key, dan audit. `0004` menambah usage dan hold serta memperluas ledger untuk debit AI. `0005` membuat resource dan antrean operasi container. Stub container menyelesaikan klaim dan perubahan state dalam transaksi yang sama karena tidak ada efek eksternal. Adapter VM tetap memerlukan klaim durabel sebelum panggilan runtime.
