# Work Monitor — Dashboard Kalibrasi

Dashboard untuk memantau pekerjaan harian: **To-Do**, **Plan**, **Request**, grafik **performa keaktifan**, dan **Monitoring Standar**. Semua data tersimpan di Google Spreadsheet milik Anda.

```
index.html          halaman utama
css/style.css       tampilan
js/config.js        definisi kolom To-Do / Plan / Request (bisa diubah)
js/store.js         koneksi Google (login + Sheets API) & mode demo
js/charts.js        grafik
js/app.js           logika menu, tabel, form, pengaturan
```

## Menu

| Menu | Isi |
|---|---|
| **Dashboard** | Jumlah To-Do, Plan, Request, dan Standar (aktif, selesai, terlambat). Completion rate, grafik request masuk dibanding yang ditangani, agenda deadline 7 hari, progres plan, dan standar yang mendekati jatuh tempo. |
| **To-Do / Plan / Request** | Tabel dengan filter status, pencarian, dan sortir (klik header kolom). Tambah, edit, hapus, dan tombol ✓ untuk menandai selesai. |
| **Monitoring Standar** | Membaca spreadsheet standar Anda apa adanya; kolom diambil dari baris header. Bisa tambah dan edit baris. Status jatuh tempo dihitung otomatis. |
| **Pengaturan** | Mode (Demo atau Google Sheets), Client ID, ID kedua spreadsheet, tab, baris header, kolom jatuh tempo, dan format tanggal. |

### Cara performa dihitung
- **Completion rate** = item To-Do dan Plan yang jatuh tempo (deadline/target) pada periode tersebut dan sudah berstatus *Selesai*, dibagi semua item yang jatuh tempo pada periode itu. Item yang deadline-nya belum lewat dan belum selesai tidak dihitung. Plan *Ditunda* juga tidak dihitung.
- **Request ditangani** = request yang berstatus *Selesai* atau *Ditolak*, dikelompokkan menurut *Tgl Selesai*. Request masuk dikelompokkan menurut *Tgl Masuk*.
- Periode bisa dipilih: 8 minggu, 12 minggu, atau 6 bulan. Angka besar dibandingkan dengan periode sebelumnya yang sama panjang.

---

## 1. Coba dulu (Mode Demo)
Buka `index.html` di browser. Mode Demo langsung jalan dengan data contoh yang disimpan di browser, tanpa login.

## 2. Siapkan spreadsheet
**Spreadsheet A, untuk To-Do, Plan, dan Request.** Buat spreadsheet kosong. Tab `ToDo`, `Plan`, dan `Request` beserta header-nya dibuat otomatis saat pertama kali terhubung.

| Tab | Kolom |
|---|---|
| ToDo | ID, Judul, Deskripsi, Prioritas, Status, Deadline, Tgl Dibuat, Tgl Selesai |
| Plan | ID, Judul, Deskripsi, Periode, Tgl Mulai, Target, Progress (%), Status, Tgl Dibuat, Tgl Selesai |
| Request | ID, Judul, Peminta, Deskripsi, Prioritas, Status, Tgl Masuk, Deadline, Tgl Selesai, Catatan |

Tanggal ditulis dalam format `yyyy-mm-dd`. Urutan kolom boleh Anda ubah, dan Anda boleh menambah kolom sendiri. Dashboard mencocokkan kolom berdasarkan nama header.

**Spreadsheet B, untuk Monitoring Standar.** Pakai spreadsheet Anda yang sudah ada. Di Pengaturan, atur:
- **Nama tab** (kosongkan untuk memakai tab pertama)
- **Baris header** (misalnya `3` kalau baris 1–2 berisi judul)
- **Kolom jatuh tempo** (kosongkan untuk deteksi otomatis dari nama kolom seperti "Jatuh Tempo", "Due Date", "Kalibrasi Berikutnya")
- **Format tanggal** (DD/MM/YYYY untuk locale Indonesia, MM/DD/YYYY untuk locale US)

## 3. Hosting di GitHub Pages
1. Buat repository baru di GitHub, misalnya `work-monitor`. Pilih *Private* kalau akun Anda mendukung Pages untuk repo private; kalau tidak, *Public* juga aman karena tidak ada data atau rahasia di dalam kode.
2. Upload semua file di folder ini (termasuk `.nojekyll`).
3. Buka **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
4. Tunggu 1–2 menit. Dashboard bisa dibuka di `https://<username>.github.io/work-monitor/`.

## 4. Buat OAuth Client ID (sekali saja)
1. Buka https://console.cloud.google.com, lalu buat **project baru**.
2. **APIs & Services → Library**, cari **Google Sheets API**, lalu klik **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**
   - Isi nama aplikasi dan email Anda
   - Di **Test users**, tambahkan email Google Anda
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins**: `https://<username>.github.io` (tanpa nama repo dan tanpa garis miring di akhir). Untuk tes lokal, tambahkan juga `http://localhost:8080`.
5. Salin **Client ID** (berakhiran `.apps.googleusercontent.com`).

## 5. Hubungkan
1. Buka dashboard, lalu masuk ke menu **Pengaturan**.
2. Pilih mode **Google Sheets**.
3. Isi Client ID, lalu ID atau URL spreadsheet A dan B (boleh paste URL lengkap), kemudian klik **Simpan**.
4. Klik **Tes koneksi** atau **Masuk dengan Google**. Saat login pertama, Google menampilkan peringatan "app isn't verified". Klik **Continue**; ini normal untuk aplikasi pribadi dalam mode Testing.

## Catatan
- Pengaturan disimpan di browser (localStorage). Di komputer atau browser lain, isi ulang Pengaturan.
- Login Google berlaku sekitar 1 jam. Setelah itu klik **Masuk dengan Google** lagi.
- Client ID bukan rahasia, jadi aman berada di browser. Tidak ada password atau secret yang disimpan.
- Sebelum edit atau hapus, dashboard memeriksa bahwa ID di baris spreadsheet masih sama, supaya tidak salah menimpa baris.
- Tes lokal tanpa hosting: jalankan `python -m http.server 8080` di folder ini, lalu buka `http://localhost:8080`.
- Untuk mengubah pilihan status, prioritas, atau kolom To-Do/Plan/Request, edit `js/config.js`.
