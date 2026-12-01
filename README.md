# Lintasindo Driver PWA (prototype)

PWA untuk supir PT. Lintasindo Trucking Solution. Dipasang di layar utama HP Android dan dibuka seperti aplikasi biasa.

## Isi folder

| File | Fungsi |
|---|---|
| `index.html` | Login PIN (dari desain Stitch) |
| `beranda.html` | Beranda supir: perjalanan berjalan, kondisi armada (dari desain Stitch) |
| `checkin.html` | Form check-in muat / check-out bongkar: foto, GPS terkunci, antrean offline (dari desain Stitch) |
| `manifest.json` | Membuat aplikasi bisa dipasang (nama, ikon, warna, `display: standalone`) |
| `sw.js` | Service Worker: menyimpan tampilan agar tetap terbuka saat sinyal lemah |
| `js/app.js` | Logika: login, antrean offline, foto terkompres, GPS, kirim ke API GAS |
| `icons/` | Ikon aplikasi 192px dan 512px (placeholder, ganti dengan logo perusahaan) |

## Langkah pemasangan

1. Buat repositori GitHub baru, lalu unggah seluruh isi folder ini.
2. Buka **Settings → Pages**, pilih branch `main` dan folder `/ (root)`. Alamat aplikasi akan berbentuk `https://<username>.github.io/<repo>/`.
3. Setelah backend GAS di-deploy, isi `API_URL` di `js/app.js` dengan URL Web App (berakhiran `/exec`).
4. Buka alamat tersebut di Chrome Android, lalu pilih menu ⋮ → **Tambahkan ke layar utama** / **Install app**.

## Mode demo

Selama `API_URL` belum diisi, aplikasi berjalan dalam mode demo:
- Login menerima PIN **123456**.
- Pengiriman check-in dianggap berhasil tanpa server.

## Catatan teknis

- **Waktu:** jam di layar hanya tampilan perangkat. Saat sudah ada backend, waktu resmi dicatat oleh server saat data diterima, sesuai aturan jam server di PRD.
- **GPS:** koordinat diambil ulang saat tombol kirim ditekan. Supir tidak bisa mengubahnya dari form.
- **Antrean offline:** disimpan di `localStorage` (batas sekitar 5 MB). Dengan foto ±400 KB per catatan, sebaiknya ini dipindah ke IndexedDB sebelum dipakai produksi.
- **Cache:** Service Worker memakai cache-first. Setelah mengubah file tampilan, naikkan versi `CACHE` di `sw.js` agar perangkat supir menerima versi baru.
- **Tailwind dari CDN:** perlu internet saat pertama kali dibuka. Untuk produksi, sebaiknya Tailwind dikompilasi menjadi satu file CSS.
- **Gambar dari Stitch:** foto placeholder berasal dari tautan Google. Ganti dengan aset sendiri sebelum produksi.

## Belum tercakup

- Halaman daftar akun supir (KTP, SIM, selfie), riwayat perjalanan, profil, dan dashboard admin. Desainnya belum ada di Stitch.
- Tombol navigasi bawah masih `href="#"`.
- Backend Google Apps Script (Sheets, Drive, verifikasi PIN, token sesi, dan API `login` / `trip`).
- Tombol "Lapor Kondisi" dan data kendaraan masih statis.
