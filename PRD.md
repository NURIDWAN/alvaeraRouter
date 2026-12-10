# PRD AlvaeraRouter

Status **rancangan MVP untuk seleksi magang SumoPod**. Targetnya adalah demo berulang dari registrasi hingga pemakaian AI berbayar dan pengelolaan container. Saldo demo merupakan kredit aplikasi dalam IDR. Checkout menggunakan mode sandbox.

## Pengguna dan hasil yang diharapkan

| Aktor | Kebutuhan | Kriteria penerimaan |
| --- | --- | --- |
| Pengunjung | Registrasi dan login dengan email dan kata sandi | Registrasi membuat akun customer dan wallet nol. Login membuka dashboard. Logout mencabut sesi. |
| Customer | Dashboard | Menampilkan saldo total dan tersedia, ringkasan container dan penggunaan AI, serta aktivitas terbaru dari akun sendiri. |
| Customer | Top up dan riwayat transaksi | Membuat checkout QRIS sandbox dan melihat statusnya. Saldo bertambah sekali setelah konfirmasi terverifikasi. Riwayat menampilkan kredit top up dan debit AI dengan waktu dan referensi. |
| Customer | Container | Memilih template, memberi nama, deploy, start, stop, restart, delete, dan melihat snapshot log. UI menunjukkan status aktual terakhir, operasi berjalan, dan kegagalan yang bisa ditindaklanjuti. |
| Customer | API key dan AI Router | Membuat, melihat metadata, dan mencabut API key. Secret muncul sekali. SDK OpenAI dapat membaca daftar model dan mengirim chat teks non-streaming dengan key customer. |
| Customer | Usage dan billing | Melihat token input/output, status, model, dan biaya per request. Saldo tersedia menahan biaya maksimum sebelum upstream dipanggil. Respons sukses mencatat usage valid dan maksimal satu debit. Jika biaya aktual nol, riwayat usage menunjukkan biaya nol. |
| Admin | Katalog AI | Mengelola metadata dan status provider, alias model, mapping upstream, dan versi harga. Perubahan harga berlaku untuk request yang diterima setelah aktivasi. |

## Keputusan cakupan

- Container memakai template terkurasi yang dipasang operator dan cocok untuk demo lifecycle dan log. Workload berjalan tanpa jaringan atau port publik. Container gratis dalam kuota. Billing MVP dikenakan pada AI saja.
- AI menggunakan satu adapter SumoPod AI dengan pemetaan satu alias ke satu model upstream. Model dapat diaktifkan setelah kontraknya divalidasi. Harga model dalam IDR ditetapkan admin. Saldo USD pada akun upstream dikelola operator secara terpisah. [Panduan AI Balance SumoPod](https://docs.sumopod.com/guides/ai/top-up-ai-balance)
- Satu wallet per akun, satu mata uang, checkout QRIS sandbox, satu host workload, satu replika backend aktif. Refund, penarikan, pembayaran live, dan reset kata sandi berada di luar MVP. Streaming, embeddings, tool calls, failover provider, upload image privat, volume persisten, dan hosting publik juga di luar MVP.
- UI merender keadaan loading, kosong, sukses, dan gagal. Aksi delete perlu konfirmasi pengguna. Nominal transaksi, status operasi, dan error API memiliki label yang dapat diakses dengan keyboard.

## Skenario penilaian

1. Daftar, login, buat top up sandbox, bayar, dan lihat status serta satu entri kredit. Ulangi delivery dan cocokkan saldo.
2. Buat key, baca daftar model, jalankan satu chat, lihat token dan satu debit. Ulangi request dengan kunci idempotensi yang sama dan verifikasi debit tetap satu. Uji saldo yang terlalu kecil dan key yang dicabut.
3. Deploy template di host demo, baca log, stop, start, restart, dan delete. Akun kedua gagal mengakses container tersebut.
4. Admin mengubah harga lalu menjalankan request baru. History request sebelumnya memakai harga lama. Customer ditolak pada operasi admin.

Target demo bergantung pada kredensial dan kontrak sandbox, akun AI operator, serta host workload yang lolos pemeriksaan. Demo dengan stub dapat menunjukkan perilaku lokal dan diberi label simulasi. Urutan pengerjaan dan kriteria integrasi ada di [TASKS.md](TASKS.md).
