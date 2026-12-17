# Keamanan AlvaeraRouter

Kontrol ini berlaku untuk demo MVP. Aktor publik tidak dipercaya. Batas utama berada antara edge dan API, akun berbeda, webhook dan sistem internal, AI upstream dan wallet, serta control plane dan VM workload.

## Identitas dan otorisasi

- Kata sandi Argon2id dengan parameter awal OWASP minimal 19 MiB, 2 iterasi, dan paralelisme 1. Gunakan salt acak unik dan benchmark pada host target. Terapkan 15–128 karakter serta batas 512 byte sebelum hashing. Respons login generik untuk kredensial salah. Normalisasi email secara konsisten. Registrasi server menetapkan role customer. Admin dibuat melalui perintah operator tanpa kredensial default. [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- Cookie sesi memakai token acak 256 bit, `HttpOnly`, `SameSite=Lax`, `Secure` di HTTPS, `Path=/` dan tanpa atribut Domain. Simpan digest token dalam PostgreSQL. Sesi kedaluwarsa setelah 24 jam dan dicabut saat logout. Login mengganti sesi yang sedang dipakai. Cookie dan respons auth tidak boleh masuk cache. HTTP dengan cookie non-Secure hanya untuk dev loopback. [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- Untuk mutasi bersesi, validasi origin secara eksplisit dan token CSRF yang diturunkan dengan HMAC ber-key khusus dari ID sesi. Bandingkan token secara constant-time. Origin juga dicek untuk register/login. API hanya mengizinkan CORS dari origin persis di `AUTH_ORIGIN`. Dashboard mengirim cookie ke host API, sedangkan Playground memakai bearer key. Webhook tidak memakai cookie atau CSRF browser.
- Auth pelanggan di gateway memakai prefix publik dan secret acak 256 bit. Simpan HMAC secret dengan key server, periksa constant-time dan cek revoke di PostgreSQL pada tiap request. Jangan menyimpan plaintext atau memasukkannya ke URL. Rotasi customer dilakukan dengan membuat key baru dan mencabut key lama. Kredensial pelanggan berlaku pada gateway saja.
- Seluruh akses customer dibatasi oleh user ID dari auth dan dicek pada query. Scope berlaku pada top up, wallet, API key, usage, container, operasi, dan log. Periksa login dan role admin di server. Audit perubahan katalog dan operasi rekonsiliasi. Hilangkan referensi target eksternal yang sensitif dari respons.

## Edge dan anggaran request

| Permukaan | Default awal yang dapat dikonfigurasi |
| --- | --- |
| JSON dashboard | 16 KiB. Login maksimal 10 percobaan/menit/IP dan 5/menit/identitas email. Register 5/menit/IP. |
| Checkout | Maksimal 5 pembuatan/menit/akun dan 3 order belum final per akun. |
| Gateway AI | Body 64 KiB dan maksimal 32 pesan. Validasi batas input sesuai profil model. Maksimal 20 request/menit/key, 40/menit/akun, dan 2 hold aktif/akun, termasuk hold review. Klaim batas hold di transaksi reserve di bawah lock wallet. |
| Webhook | Raw body 64 KiB, limit burst global di edge, deadline pemrosesan ≤ 5 detik. |
| Container | Maksimal 2 resource/akun dan 10 per host demo. Mutasi 10/menit/akun, log 30/menit/akun. |
| API key dan admin | Maksimal 5 key aktif/akun dengan klaim atomik saat create. Mutasi key dan admin 10/menit/akun. |

Tambahkan batas kasar trafik publik pada edge. Pakai IP forwarding hanya dari reverse proxy tepercaya dan tetapkan trusted proxies eksplisit di Gin. Counter Redis memakai increment dan TTL atomik. Rute login/register, gateway, top up create, mutasi API key, mutasi admin, serta mutasi dan log container gagal tertutup dengan `503` jika limiter tidak tersedia. Webhook tetap diproses dengan limit edge dan constraint PostgreSQL. [Gin trusted proxies](https://gin-gonic.com/en/docs/server-config/trusted-proxies/) · [Redis rate limiter](https://redis.io/docs/latest/commands/incr/)

Pasang batas header, timeout baca/tulis, konfigurasi request ID yang tidak dapat menimpa identitas internal, dan response size limit untuk upstream. Gunakan TLS, kebijakan CSP untuk SPA, `X-Content-Type-Options: nosniff`, dan proteksi framing. Render log sebagai plain text dengan sanitasi karakter kontrol. Jangan echo error upstream atau detail DB ke klien.

## Pembayaran

- Pakai key project sandbox dan signing secret berbeda untuk tiap lingkungan. Verifier Go mengikuti format Svix untuk raw body, timestamp, signature, dan message ID. Atur sinkronisasi waktu host. Tolak payload invalid sebelum mutasi atau pencatatan bisnis. Verifier memakai toleransi waktu lima menit dan pembandingan HMAC secara constant-time. [SumoPod webhook](https://docs.sumopod.com/guides/managed-payment/integrate-managed-payment) · [Svix manual verification](https://docs.svix.com/receiving/verifying-payloads/how-manual)
- Validasi referensi, nominal, mata uang, dan state dengan aturan [DATABASE.md](DATABASE.md). Checkout hanya ke origin tetap yang terbukti dipakai sandbox. Backend membangun redirect return URL jika dibutuhkan dari konfigurasi origin aplikasi. Pengalihan browser tidak memverifikasi pembayaran.
- Log hanya referensi, status, dan sebab kegagalan. Jangan menyimpan raw webhook, token pembayaran, signature, atau informasi sensitif yang tidak diperlukan. Jangan aktifkan adapter payment sampai fixture signed dan sandbox end-to-end teruji.

## Isolasi container

- Gunakan VM workload Linux terpisah tanpa kredensial aplikasi dan daemon khusus rootless. Batasi endpoint daemon ke koneksi privat dari backend dengan firewall dan mTLS. Akses ke daemon memberi kontrol luas terhadap semua workload pada daemon itu. Pertahankan batas jaringan antara VM dan PostgreSQL/Redis/control plane. Cabut akses sertifikat yang bocor dan matikan deploy saat batas isolasi gagal. [Docker rootless](https://docs.docker.com/engine/security/rootless/) · [Docker daemon access](https://docs.docker.com/engine/security/protect-access/)
- Preset server wajib memakai image digest dari allowlist yang dipasang operator, user non-root, read-only root filesystem, tmpfs terukur jika dibutuhkan, drop capabilities, `no-new-privileges`, seccomp standar atau lebih ketat, network `none`, tanpa port publik atau restart policy otomatis. Blokir privileged, host namespaces, device mounts, bind mounts, socket mounts, Docker exec/attach, env/command mentah dari customer, dan anonymous volume dari deklarasi image. Periksa metadata image saat membuat allowlist. [Docker none networking](https://docs.docker.com/engine/network/drivers/none/)
- Default per container 0,25 CPU, 128 MiB memory tanpa tambahan swap, 32 PID, dan tmpfs maksimal 16 MiB jika diperlukan. Gunakan log driver dengan rotasi 5 MiB × 2 file per container, partisi disk VM terpisah dengan batas dan monitor ruang, serta kuota jumlah resource. Worker membatasi paralelisme operasi. Pastikan cgroup v2, systemd, dan delegasi controller yang dibutuhkan untuk CPU, memory, dan PID. Uji limit benar-benar berlaku pada host target. [Docker resource constraints](https://docs.docker.com/engine/containers/resource_constraints/) · [Docker rootless limit troubleshooting](https://docs.docker.com/engine/security/rootless/troubleshoot/) · [Docker log drivers](https://docs.docker.com/engine/logging/configure/)
- Sebelum mengaktifkan deploy, buktikan baris di atas melalui smoke test pada VM target, termasuk isolasi jaringan, pembatasan biaya resource, dan penolakan akses silang akun. Docker rootless dan allowlist membatasi risiko untuk template demo. Desain ini belum disertifikasi untuk eksekusi image arbitrer atau tenant yang saling tidak dipercaya pada satu host publik.

## Upstream AI dan secret

- Host upstream SumoPod AI berasal dari konfigurasi tetap yang diizinkan aplikasi. Admin mengelola mapping, status, dan harga melalui UI. Klien HTTP dedicated tanpa redirect otomatis, dengan TLS tervalidasi dan egress dibatasi ke tujuan yang diizinkan. Kredensial upstream tidak diteruskan ke klien. [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- Batasi budget pada key upstream operator dan jumlah model yang diizinkan. Aktifkan hanya model yang memiliki bukti batas token input/output serta usage. Rekonsiliasi menggunakan metadata otoritatif. Ketika sistem melihat biaya melampaui hold, hentikan request baru ke model tersebut sampai review. [SumoPod key limits](https://docs.sumopod.com/guides/ai/create-api-key)
- Key app, webhook, upstream, dan mTLS disuplai melalui secret yang dipasang saat deploy. Pisahkan key untuk CSRF, digest API key, fingerprint AI, dan enkripsi response. Untuk respons replay, gunakan AEAD dengan nonce acak, versi key, dan ID usage sebagai associated data. Simpan terenkripsi maksimal 24 jam di penyimpanan aktif. Snapshot dan backup memiliki retensi tersendiri dan tetap harus terenkripsi. Prompt tidak disimpan. Respons boleh diteruskan ke pemegang key yang sama setelah auth.
- Pisahkan role DB untuk migrasi dan aplikasi. Batasi akses DB/Redis ke jaringan privat. Jangan sertakan secret dalam build Vite, seed, log, fixture, atau repository. Redaksi cookie, header auth, signature, checkout URL, pesan chat, dan isi log container dari log infrastruktur. Rotasi sesuai tipe secret dan dokumentasikan dampaknya pada sesi, replay, serta key customer.
