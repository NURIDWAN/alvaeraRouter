# Panduan agent AlvaeraRouter

Kerangka Go dan React tersedia pada tahap bootstrap. Mulai pekerjaan fitur saat pengguna meminta tahap berikutnya. Baca tugas aktif dan dependensinya sebelum mengubah kode.

| Dokumen | Rujukan utama |
| --- | --- |
| [PRD.md](PRD.md) | Cakupan produk, aktor, dan kriteria demo |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Batas modul, alur lintas sistem, dan review risiko |
| [DATABASE.md](DATABASE.md) | Skema, satuan uang, state, dan invariant |
| [API.md](API.md) | Kontrak HTTP internal dan bukti integrasi eksternal |
| [SECURITY.md](SECURITY.md) | Kontrol wajib dan syarat pengaktifan integrasi |
| [TASKS.md](TASKS.md) | Dependensi, hasil per tahap, dan pengujian |

## Saat mengerjakan tugas

1. Baca status repositori dan pertahankan perubahan yang sudah ada. Kerjakan unit terkecil yang memenuhi satu tugas dan dependensinya.
2. Bedakan kontrak aplikasi dari kontrak SumoPod. Ikuti dokumentasi resmi untuk dependensi yang dipasang. Catat versi yang dipin, rujukan, dan hasil verifikasi yang relevan. Gunakan stub berlabel ketika kontrak sandbox atau upstream belum tervalidasi.
3. Pertahankan satu proses Go dan satu DB. Dependency flow adalah handler → use case → port milik pemakai → adapter. Gunakan interface sempit di batas eksternal atau akses lintas modul. Hindari wrapper generik tanpa pemakai.
4. Letakkan perubahan skema di migrasi SQL berversi. Gunakan transaksi dan constraint yang didokumentasikan untuk uang. Refaktor kontrak dan tes bersama dokumen yang terdampak.
5. Gunakan DTO eksplisit, pengecekan ownership pada query, error terstruktur, context dengan deadline, dan log teredaksi. Jalankan pengujian yang menargetkan perubahan dan laporkan kondisi yang belum diuji.
6. Jangan menyalin secret, payload sensitif, atau data pengguna ke fixture. Jangan mengarang endpoint, payload, dukungan retry, kemampuan model, atau status pihak ketiga. Setiap perubahan cakupan atau invariant dicatat di dokumen pemiliknya sebelum dipakai.

## Konvensi verifikasi setelah bootstrap

- Backend menggunakan `gofmt`, `go vet ./...`, dan `go test ./...` dari `backend/`. Jalankan tes race dan kontensi untuk alur yang relevan. Uji constraint dan transaksi dengan PostgreSQL.
- Frontend memiliki skrip `lint`, `typecheck`, dan `build` dari `frontend/`. Gunakan lockfile dan instalasi reproducible.
- Infrastruktur diperiksa dengan `docker compose config` dan smoke test healthcheck setelah konfigurasi tersedia.
- Status tugas selesai setelah acceptance check lulus. Laporkan perubahan kontrak, hasil uji, dan blocker sandbox atau host yang masih terbuka.
