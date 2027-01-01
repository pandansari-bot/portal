# Portal Warkop Pandan Sari

Frontend statis ini dirancang untuk GitHub Pages. Data login, transaksi, stok,
menu, dan laporan melewati project Apps Script bridge yang membaca/menulis
spreadsheet master. Frontend tidak terhubung langsung ke project script master.

## 1. Siapkan backend bridge

1. Buat spreadsheet bridge baru dan buka **Extensions → Apps Script**.
2. Salin `Code.gs` dan `Web.gs` dari folder `backend-bridge/` ke project baru.
   Jangan menyalin atau mengubah script project master.
3. Pastikan akun yang menjalankan bridge memiliki akses Editor ke spreadsheet master.
4. Deploy sebagai **Web app**:
   - **Execute as:** akun bridge yang memiliki akses Editor ke master.
   - **Who has access:** Anyone.
5. Otorisasi akses spreadsheet dan `UrlFetchApp` saat diminta, lalu salin URL deployment yang
   berakhiran `/exec`.

Bridge membuka spreadsheet master menggunakan ID yang disetel di
`backend-bridge/Code.gs`. `doPost` bridge khusus API portal, sedangkan handler
bot WhatsApp tetap berada di project master. Portal mengirim form POST melalui
iframe, sehingga browser tidak memerlukan CORS preflight. Sesi login disimpan
di Apps Script Cache dan kedaluwarsa setelah enam jam.

## 2. Hubungkan portal ke bridge

Di `app.js`, ganti `GAS_BRIDGE_WEB_APP_URL` dengan URL deployment bridge yang
berakhiran `/exec`:

```js
const GAS_BRIDGE_WEB_APP_URL = "https://script.google.com/macros/s/BRIDGE_DEPLOYMENT_ID/exec";
```

Jangan masukkan URL deployment project master ke frontend. Jangan memasukkan
password atau token ke source code. Username dan password dikirim melalui HTTPS
saat login; token sesi disimpan di `sessionStorage`.

## 3. Pasang logo dan background

Letakkan aset berikut langsung di folder `portal/`:

- `logo.png` — logo usaha; bila tidak tersedia, portal menampilkan monogram PS.
- `background.jpg` — foto/ilustrasi latar halaman login; bila tidak tersedia,
  gradient tema tetap digunakan.

Semua halaman memakai `style.css` untuk tampilan dan font yang sama. `app.js`
menyediakan koneksi backend, sesi, navigasi, dan komponen bersama. Fitur tiap
halaman berada di modul JavaScript bernama sama, termasuk `pos.js`,
`performance.js`, `budget.js`, dan `closing.js`.

## 4. Terbitkan ke GitHub Pages

Workflow `.github/workflows/pages.yml` menerbitkan isi folder `portal` secara
otomatis saat ada push ke branch `main`.

1. Push project ke GitHub, pastikan branch utamanya bernama `main`.
2. Buka **Settings → Pages** dan pilih **GitHub Actions** sebagai source.
3. Tunggu workflow selesai; alamat website tampil pada pengaturan Pages.

## Fitur portal

- Login menggunakan akun pada sheet `Phonebook`.
- Pemulihan password melalui kode verifikasi WhatsApp, bukan pengiriman
  password lama.
- Ringkasan penjualan, pengeluaran, stok, dan menu terlaris.
- Halaman terpisah untuk ringkasan, kasir, transaksi, persediaan, katalog menu,
  kinerja resep, budget, closing shift, dan laporan.
- POS mendukung pembayaran tunai, open bill, pelunasan, cetak dan cetak ulang
  struk. Harga dan potong resep diproses ulang di backend.
- Lihat dan kelola menu serta persediaan (khusus Owner).
- Lihat laporan keuangan dari sheet `Analisa Keuangan`.
- Riwayat transaksi dapat difilter menurut tanggal dan diekspor ke CSV.
- Cache data per pengguna menampilkan data tersimpan saat offline. Transaksi
  kasir yang belum terkirim disimpan lokal dengan ID unik, lalu dikirim ulang
  ketika jaringan tersedia. Hindari menghapus data browser selama antrean masih
  berisi transaksi tertunda.

Transaksi offline disinkronkan saat aplikasi kembali online/aktif; aplikasi
tidak menjamin sinkronisasi saat browser ditutup atau perangkat dimatikan.
Backend menggunakan ScriptLock dan ID transaksi idempoten untuk mencegah
pengiriman ulang memotong stok dua kali. Pesanan yang tertinggal berstatus
`PROCESSING` atau `SETTLING` setelah kegagalan backend perlu diperiksa Owner
sebelum diproses manual. Terapkan perubahan backend dengan deployment Apps
Script baru sebelum portal digunakan.

Endpoint Apps Script yang disetel sebagai **Anyone** dapat diakses publik.
Gunakan password akun yang kuat dan berikan role Owner hanya kepada pengguna
tepercaya. Jangan commit credential atau data spreadsheet ke GitHub.

URL deployment Apps Script adalah alamat publik, bukan secret. Proteksi harus
ditegakkan di backend: sesi portal berlaku maksimal enam jam, operasi
administratif memerlukan role Owner, dan lima kegagalan login untuk username
yang sama memicu jeda 15 menit. Backend juga menolak teks yang diawali karakter
formula spreadsheet sebelum menyimpannya melalui fungsi portal.

Proteksi tersebut tidak mengubah autentikasi webhook WhatsApp atau alamat
relay bot. Keduanya tetap memerlukan pengamanan dan konfigurasi terpisah.
