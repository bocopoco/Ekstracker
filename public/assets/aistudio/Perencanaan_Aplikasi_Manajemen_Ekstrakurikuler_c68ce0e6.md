# PERENCANAAN APLIKASI WEB

## Sistem Manajemen Ekstrakurikuler Terpadu untuk Pembina

**Product Planning • Functional Specification • Versi 1.0**\
**Tanggal:** 30 November 2026

------------------------------------------------------------------------

## Ringkasan

Aplikasi ini dirancang sebagai pusat administrasi dan manajemen
ekstrakurikuler bagi pembina yang menangani beberapa jenis
ekstrakurikuler di beberapa sekolah sekaligus.

Fokus aplikasi mencakup seluruh siklus kegiatan ekstrakurikuler:
perencanaan, pelaksanaan, pemantauan perkembangan peserta, evaluasi,
hingga penyusunan laporan administrasi yang siap dicetak.

### Prinsip desain

-   Multi-sekolah dan multi-ekstrakurikuler.
-   Satu akun pembina dapat mengelola banyak sekolah dan banyak
    ekstrakurikuler.
-   Data setiap sekolah, ekstrakurikuler, dan tahun pelajaran
    terorganisasi secara terpisah.
-   Administrasi dapat dilakukan dengan cepat melalui input tabel, paste
    text, dan import.
-   Dokumen memiliki print preview WYSIWYG.
-   Data kegiatan tersimpan sebagai riwayat dan dapat digunakan untuk
    laporan semesteran maupun tahunan.

------------------------------------------------------------------------

# 1. Konsep dan Struktur Utama

## 1.1 Hierarki pengelolaan

Struktur aplikasi:

``` text
AKUN PEMBINA
│
├── SEKOLAH A
│   ├── Identitas dan profil sekolah
│   ├── Ekstrakurikuler Pramuka
│   │   ├── Tahun Pelajaran 2025/2026
│   │   └── Tahun Pelajaran 2026/2027
│   ├── Ekstrakurikuler Paduan Suara
│   └── Ekstrakurikuler PMR
│
└── SEKOLAH B
    ├── Identitas dan profil sekolah
    ├── Ekstrakurikuler Futsal
    └── Ekstrakurikuler KIR
```

Masing-masing ekstrakurikuler memiliki:

-   Identitas dan pengaturan.
-   Tahun pelajaran dan periode.
-   Program kerja.
-   Daftar anggota.
-   Absensi dan log latihan.
-   Penilaian dan pencapaian.
-   Dokumentasi.
-   Laporan.

**Prinsip penting:** sekolah, ekstrakurikuler, dan tahun pelajaran
merupakan entitas berbeda. Pergantian tahun pelajaran tidak menghapus
riwayat sebelumnya.

Contoh: satu pembina dapat membina Pramuka di Sekolah 1 dan Sekolah 2.
Masing-masing memiliki data anggota, program kerja, absensi, dan
penilaian yang terpisah.

## 1.2 Alur penggunaan

``` text
Login Pembina
    ↓
Dashboard
    ↓
Pilih Sekolah
    ↓
Pilih Ekstrakurikuler
    ↓
Pilih Tahun Pelajaran / Periode
    ↓
Dashboard Ekstrakurikuler
    ├── Program Kerja
    ├── Anggota
    ├── Absensi dan Log Latihan
    ├── Penilaian dan Capaian
    ├── Dokumentasi
    └── Generate Laporan
             ↓
       Preview Dokumen
             ↓
       Word / Excel / PDF / Print
```

------------------------------------------------------------------------

# 2. Struktur Navigasi Aplikasi

## 2.1 Navigasi utama

### Workspace

1.  Dashboard
2.  Sekolah Saya
3.  Semua Ekstrakurikuler
4.  Kalender Kegiatan

### Manajemen Ekstrakurikuler

1.  Program Kerja
2.  Daftar Anggota
3.  Absensi dan Log Latihan
4.  Penilaian dan Capaian
5.  Dokumentasi

### Administrasi

1.  Generate Laporan
2.  Arsip Dokumen
3.  Ekspor Data

### Pengaturan

1.  Profil Pembina
2.  Pengaturan Aplikasi
3.  Arsip Tahun Pelajaran

## 2.2 Navigasi dalam satu ekstrakurikuler

1.  Ringkasan
2.  Identitas dan Pengaturan
3.  Program Kerja
4.  Anggota
5.  Absensi
6.  Log Latihan
7.  Penilaian
8.  Dokumentasi
9.  Laporan

------------------------------------------------------------------------

# 3. Modul dan Spesifikasi Fitur

## Modul 1 --- Manajemen Sekolah dan Ekstrakurikuler

**Prioritas: Fondasi aplikasi**

### A. Manajemen sekolah

Pembina dapat:

-   Menambahkan beberapa sekolah.
-   Mengedit identitas sekolah.
-   Mengarsipkan sekolah.
-   Mengelola logo sekolah.
-   Menyimpan informasi kepala sekolah/madrasah.
-   Menyimpan alamat, email, website, dan nomor telepon.
-   Mengatur identitas sekolah yang digunakan dalam dokumen laporan.

Data sekolah:

  Field            Keterangan
  ---------------- -----------------------------
  Nama sekolah     Nama resmi
  NPSN             Nomor identitas sekolah
  Jenjang          SD/MI, SMP/MTs, SMA/MA, SMK
  Alamat           Alamat lengkap
  Kabupaten/Kota   Wilayah
  Provinsi         Wilayah
  Email            Email resmi
  Website          Situs sekolah
  Logo             File gambar
  Kepala sekolah   Nama dan gelar
  NIP              Opsional
  Jabatan          Kepala sekolah/madrasah

### B. Manajemen ekstrakurikuler

Setiap sekolah dapat memiliki beberapa ekstrakurikuler.

  Field                  Keterangan
  ---------------------- ------------------------------
  Nama ekstrakurikuler   Pramuka, PMR, dan sebagainya
  Kategori               Wajib/pilihan
  Pembina                Identitas pembina
  Pelatih                Jika ada
  Tahun pelajaran        Contoh: 2026/2027
  Semester               Ganjil/genap
  Periode                Tanggal mulai dan selesai
  Hari latihan           Dapat lebih dari satu
  Jam latihan            Jam mulai dan selesai
  Tempat                 Lokasi latihan
  Target peserta         Jumlah peserta
  Status                 Aktif/arsip
  Deskripsi              Keterangan tambahan

### C. Fitur dan aturan

-   Satu ekstrakurikuler dapat memiliki beberapa periode.
-   Pergantian tahun pelajaran menghasilkan ruang administrasi baru.
-   Data tahun sebelumnya tetap dapat dibaca dan diekspor.
-   Pembina dapat menyalin konfigurasi ekstrakurikuler tahun sebelumnya
    ke tahun baru.
-   Penyalinan konfigurasi tidak otomatis menyalin absensi atau nilai
    lama.

------------------------------------------------------------------------

## Modul 2 --- Program Kerja

**Prioritas: Tinggi**

Program kerja menggunakan tampilan tabel timeline horizontal
(*Gantt-style schedule*).

### A. Struktur tabel

Kolom tetap:

-   Nomor.
-   Program/kegiatan.
-   Target/capaian.
-   Penanggung jawab.
-   Keterangan.

Kolom waktu dibuat dinamis di sebelah kanan.

Contoh:

  Kegiatan              Jul   Agu   Sep   Okt   Nov   Des
  -------------------- ----- ----- ----- ----- ----- -----
  Penerimaan anggota     ✓                           
  Latihan rutin          ✓     ✓     ✓     ✓     ✓     ✓
  Persami                            ✓               
  Ujian SKU                                ✓     ✓   
  Evaluasi semester                                    ✓

Setiap tanda centang menunjukkan periode pelaksanaan kegiatan.

### B. Pengaturan timeline

Pembina dapat menentukan:

**Skala waktu** - Mingguan. - Bulanan. - Triwulan. - Semester. - Kustom.

**Rentang waktu** - Tanggal mulai. - Tanggal selesai. - Jumlah kolom
waktu. - Periode awal dan akhir yang dapat diubah.

**Mode pengeditan** - Klik sel untuk menambah atau menghapus tanda
centang. - Edit nama kegiatan. - Menambah atau menghapus baris. -
Mengubah rentang tanggal. - Mengatur ulang urutan kegiatan. - Auto-sort
berdasarkan tanggal paling awal hingga paling akhir.

**Ketentuan teknis:** setiap tanda centang harus menyimpan periode
pelaksanaan sebenarnya, bukan sekadar posisi sel. Dengan demikian,
perubahan skala dari bulanan menjadi mingguan tidak menghilangkan
jadwal.

### C. Import cepat menggunakan Paste Text

Pembina dapat menyalin data dari Excel, Word, atau tabel lain lalu
menempelkannya ke area import.

Contoh:

``` text
Penerimaan Anggota Baru    Agustus    September
Latihan Rutin              Juli       Desember
Persami                    September  September
Ujian SKU                  Oktober    November
Evaluasi                   Desember   Desember
```

Alur import:

1.  Membaca pemisah kolom.
2.  Mendeteksi nama kegiatan.
3.  Membaca periode pelaksanaan.
4.  Memetakan ke timeline.
5.  Menampilkan preview.
6.  Meminta konfirmasi sebelum menyimpan.

### D. Ekspor dan cetak

Format: - Word (.docx). - Excel (.xlsx). - PDF. - Print.

Print Preview WYSIWYG wajib tersedia agar hasil cetak sama dengan
tampilan dokumen.

Pengaturan cetak: - Landscape/portrait. - Ukuran kertas. - Margin. -
Font dan ukuran teks. - Lebar kolom. - Header dan footer. - Pengulangan
header tabel pada halaman berikutnya.

------------------------------------------------------------------------

## Modul 3 --- Daftar Anggota

### A. Pengelolaan anggota

Tabel anggota bersifat fleksibel.

    No. Nama    Kelas    JK   Keterangan
  ----- ------- -------- ---- ------------
      1 Ahmad   VII A    L    Aktif
      2 Siti    VII B    P    Aktif
      3 Budi    VIII A   L    Aktif

### B. Fitur utama

-   Tambah, edit, dan hapus anggota.
-   Pencarian berdasarkan nama.
-   Filter kelas.
-   Filter jenis kelamin.
-   Sortir nama dan kelas.
-   Pemindahan anggota antar kelas.
-   Status aktif/nonaktif.
-   Riwayat anggota per tahun pelajaran.
-   Menambahkan kolom khusus sesuai kebutuhan.

Contoh kolom tambahan: - NIS/NISN. - Nomor HP. - Alamat. - Jabatan dalam
organisasi. - Tingkatan SKU/SKK. - Keterangan khusus.

### C. Import cepat

Metode import: 1. Paste Text dari Excel. 2. Import CSV/Excel. 3. Input
manual.

Alur import:

``` text
Paste Text / Upload Excel
        ↓
Deteksi Kolom
        ↓
Mapping Kolom
        ↓
Preview Data
        ↓
Validasi
   ┌────┴────┐
 Valid     Tidak valid
   ↓           ↓
Simpan      Tampilkan error
```

Sistem perlu mendeteksi anggota duplikat berdasarkan identitas yang
tersedia, bukan hanya nama.

------------------------------------------------------------------------

## Modul 4 --- Absensi dan Log Latihan

**Salah satu fitur unggulan**

Modul ini terdiri dari tiga bagian:

1.  Pengaturan sesi latihan.
2.  Absensi anggota.
3.  Riwayat dan dokumentasi latihan.

### A. Generator lembar absensi

Alur pembuatan:

1.  Pilih sekolah dan ekstrakurikuler.
2.  Pilih tahun pelajaran.
3.  Pilih periode/bulan.
4.  Pilih hari latihan.
5.  Sistem menampilkan tanggal yang sesuai dengan hari latihan.
6.  Pembina memilih tanggal yang ingin dimasukkan.
7.  Sistem membangun tabel absensi secara otomatis.
8.  Pembina mengatur layout dan mencetak.

Pengaturan yang tersedia: - Pilih satu atau beberapa hari latihan. -
Hari dapat disesuaikan dari jadwal ekstrakurikuler. - Pilih tanggal yang
akan dicetak. - Deselect tanggal yang tidak ingin dimasukkan. - Jumlah
kolom tanggal menyesuaikan pilihan. - Pengaturan orientasi kertas. -
Pengaturan area tanda tangan.

### B. Format lembar absensi

    No. Nama    Kelas    07   14   21   28
  ----- ------- -------- ---- ---- ---- ----
      1 Ahmad   VII A    H    H    I    H
      2 Siti    VII B    H    S    H    H
      3 Budi    VIII A   A    H    H    H

Keterangan: - H = Hadir. - S = Sakit. - I = Izin. - A = Alpa.

Fitur: - Keterangan dapat diisi melalui klik sel. - Pengisian massal. -
Rekap otomatis. - Perhitungan persentase kehadiran. - Kolom tanggal
dinamis. - Nomor urut otomatis. - Kolom keterangan opsional. - Baris
tanda tangan di bawah tabel.

### C. Area tanda tangan

Pembina dapat mengatur 3--4 area tanda tangan di bagian bawah dokumen.

Contoh:

  Mengetahui,                                    
  ---------------- ---------------- ------------ ------------
  Kepala Sekolah   Waka Kesiswaan   Pembina      Pelatih
  (........)       (........)       (........)   (........)

Nama, jabatan, NIP, dan posisi tanda tangan dapat diatur.

### D. Fitur scan lembar absensi

Tujuan: pembina mencetak lembar absensi, mengisinya secara manual,
kemudian memfoto atau mengunggah hasil scan agar sistem membaca isinya
secara otomatis.

Alur:

``` text
Generate Lembar Absensi
        ↓
Cetak Lembar
        ↓
Isi Manual
        ↓
Foto / Upload Scan
        ↓
Deteksi QR dan Struktur Tabel
        ↓
Baca Baris Anggota
        ↓
Baca Kolom Tanggal
        ↓
Baca Tanda Kehadiran
        ↓
Preview Hasil Pembacaan
        ↓
Koreksi Manual
        ↓
Simpan ke Database
```

Agar scan dapat dibaca dengan akurat, gunakan lembar terstandar:

1.  QR Code di bagian atas berisi identitas sekolah, ekstrakurikuler,
    periode, dan lembar absensi.
2.  Setiap baris memiliki nomor anggota tetap.
3.  Setiap kolom tanggal memiliki identitas tanggal yang jelas.
4.  Setiap sel memiliki area tanda yang konsisten.
5.  Tanda kehadiran menggunakan pilihan kode atau kotak centang yang
    jelas.

Sistem OCR dan pemrosesan gambar membaca: - Identitas lembar melalui
QR. - Posisi baris anggota. - Kolom tanggal. - Tanda H/S/I/A. - Baris
yang kosong atau tidak terbaca.

**Validasi wajib:** hasil pembacaan harus ditampilkan untuk konfirmasi
manual sebelum penyimpanan. Tulisan tangan yang tidak jelas tidak boleh
langsung dianggap sebagai data valid.

### E. Log latihan

Setiap pertemuan mempunyai satu catatan log.

Informasi: - Tanggal. - Hari. - Materi latihan. - Tujuan latihan. -
Metode. - Jumlah peserta hadir. - Jumlah peserta tidak hadir. - Catatan
pembina. - Hambatan. - Tindak lanjut. - URL Google Drive dokumentasi.

Contoh:

  Field         Isi
  ------------- ---------------------------
  Tanggal       07 November 2026
  Materi        Pioneering
  Metode        Demonstrasi dan praktik
  Peserta       25 orang
  Catatan       Praktik simpul dan ikatan
  Dokumentasi   URL Google Drive

Satu sesi dapat memiliki beberapa URL dokumentasi.

**Riwayat sesi** menampilkan seluruh pertemuan dalam bentuk timeline
atau tabel, lengkap dengan status absensi dan dokumentasi.

------------------------------------------------------------------------

## Modul 5 --- Penilaian dan Pencapaian Anggota

Sistem penilaian harus fleksibel karena karakteristik setiap
ekstrakurikuler berbeda.

Pramuka memiliki SKU/SKK, Paduan Suara memiliki jumlah lagu yang
dikuasai, Futsal memiliki teknik dan kemampuan permainan, sedangkan PMR
memiliki keterampilan pertolongan pertama.

Rekomendasi: gunakan **sistem penilaian berbasis aspek yang dapat dibuat
sendiri oleh pembina.**

### A. Jenis penilaian

#### 1. Penilaian otomatis

Contoh: - Persentase kehadiran. - Jumlah pertemuan diikuti. - Jumlah
sesi latihan. - Persentase ketercapaian program.

#### 2. Penilaian satu kali sesi

Setiap aspek memiliki tanggal penilaian tertentu.

Contoh: - Ujian simpul. - Tes teori. - Ujian praktik. - Penampilan. -
Evaluasi akhir semester.

#### 3. Penilaian berkala/proyek

Aspek dinilai berulang kali dalam rentang waktu tertentu.

Contoh: - Progres SKU setiap minggu. - Jumlah lagu yang dikuasai setiap
bulan. - Progres penguasaan teknik futsal. - Penyelesaian proyek
penelitian KIR.

### B. Struktur tabel penilaian

Satu aspek penilaian = satu kolom.

  Nama      Kehadiran   Simpul   PBB   SKU Predikat
  ------- ----------- -------- ----- ----- -------------
  Ahmad           90%       85    80    75 Baik
  Siti           100%       95    90    90 Sangat Baik
  Budi            70%       65    75    60 Cukup

Pembina dapat menambahkan aspek kapan saja.

### C. Pengaturan aspek penilaian

  Pengaturan    Keterangan
  ------------- ------------------------------
  Nama aspek    Contoh: Pioneering
  Jenis         Otomatis, satu sesi, berkala
  Tanggal       Tanggal penilaian
  Bobot         Persentase kontribusi
  Skala nilai   0--100, 1--4, atau custom
  Target        Target capaian
  Catatan       Catatan pembina
  Periode       Rentang penilaian
  Tingkatan     Jenjang capaian

### D. Penilaian berjenjang

Contoh penilaian SKU Pramuka:

  Jenjang               Progres
  ------------------- ---------
  SKU Tingkat Ramu         100%
  SKU Tingkat Rakit         60%
  SKU Tingkat Terap          0%

Untuk penilaian berkala, sistem menyimpan histori setiap perubahan,
bukan hanya nilai terakhir.

Contoh Paduan Suara:

  Bulan         Target lagu   Dikuasai   Progres
  ----------- ------------- ---------- ---------
  Juli                    2          1       50%
  Agustus                 4          3       75%
  September               6          5       83%
  Oktober                 8          8      100%

### E. Grafik perkembangan

Sistem menyediakan: - Grafik kurva perkembangan per anggota. - Grafik
rata-rata seluruh anggota. - Grafik perkembangan per aspek. - Grafik
perbandingan antarperiode. - Grafik persentase kehadiran. - Grafik
capaian target.

### F. Pengaturan predikat

Contoh:

  Rentang   Predikat
  --------- -----------------
  90--100   Sangat Baik
  80--89    Baik
  70--79    Cukup
  0--69     Perlu Bimbingan

Fitur tambahan: - Pengaturan bobot masing-masing aspek. - Penghitungan
nilai akhir otomatis. - Pengecualian aspek yang belum dinilai. -
Pengaturan nilai minimum. - Catatan deskriptif per anggota. - Riwayat
penilaian.

**Ketentuan penting:** nilai yang belum dinilai harus dibedakan dari
nilai nol agar rata-rata tidak menjadi tidak akurat.

------------------------------------------------------------------------

## Modul 6 --- Generate Laporan

Modul ini menggabungkan data yang sudah dimasukkan sebelumnya menjadi
laporan formal.

Format laporan mengacu pada template laporan kegiatan ekstrakurikuler
yang dilampirkan, dengan struktur bagian awal, Bab I Pendahuluan, Bab II
Pelaksanaan Kegiatan dan Pendanaan, Bab III Hasil dan Evaluasi, Bab IV
Penutup, serta Lampiran.

### A. Struktur laporan otomatis

#### Bagian Awal

1.  Halaman Sampul.
2.  Data Pembina dan Madrasah.
3.  Lembar Pengesahan.
4.  Kata Pengantar.
5.  Daftar Isi.
6.  Daftar Tabel.
7.  Daftar Gambar/Grafik.
8.  Daftar Lampiran.

#### BAB I --- PENDAHULUAN

A. Latar Belakang\
B. Dasar Pelaksanaan\
C. Tujuan Kegiatan\
D. Sasaran\
E. Hasil yang Diharapkan\
F. Manfaat

#### BAB II --- PELAKSANAAN KEGIATAN DAN PENDANAAN

A. Waktu dan Tempat Kegiatan\
B. Peserta Kegiatan\
C. Materi Latihan\
D. Pelaksanaan Kegiatan\
E. Rekapitulasi Kehadiran dan Penilaian\
F. Hambatan dan Solusi\
G. Pendanaan

#### BAB III --- HASIL DAN EVALUASI

A. Capaian Kegiatan\
B. Prestasi\
C. Evaluasi\
D. Rencana Tindak Lanjut

#### BAB IV --- PENUTUP

A. Kesimpulan\
B. Saran\
C. Kalimat Penutup

#### Lampiran

1.  SK Pembina dan Pelatih.
2.  Program Kerja dan Jadwal Kegiatan.
3.  Daftar Nama Peserta.
4.  Daftar Hadir.
5.  Rincian Dana dan Bukti Pendukung.
6.  Foto Dokumentasi.
7.  Sertifikat dan Piagam Prestasi.
8.  Instrumen Penilaian atau Contoh Rapor Ekskul.

### B. Sistem pengisian laporan

Laporan tidak sepenuhnya dibuat otomatis. Pembina tetap memiliki ruang
untuk memberikan informasi, narasi, dan evaluasi.

**Data otomatis dari aplikasi** - Identitas sekolah. - Identitas
pembina. - Identitas ekstrakurikuler. - Tahun pelajaran dan semester. -
Jumlah anggota. - Rekap kehadiran. - Program kerja dan realisasi. -
Materi latihan. - Penilaian. - Grafik capaian. - Dokumentasi. - Prestasi
yang dicatat.

**Data manual dari pembina** - Latar belakang khusus. - Dasar
pelaksanaan. - Tujuan kegiatan. - Hambatan dan solusi. - Faktor
pendukung dan penghambat. - Evaluasi. - Rencana tindak lanjut. -
Kesimpulan dan saran. - Informasi pendanaan. - Uraian tambahan lainnya.

### C. Generator laporan bertahap

``` text
Pilih Sekolah dan Ekskul
        ↓
Pilih Tahun Pelajaran
        ↓
Pilih Semester / Periode
        ↓
Pilih Bagian Laporan
        ↓
Tarik Data Otomatis
        ↓
Form Isian Manual
        ↓
Generate Draft Laporan
        ↓
Editor Dokumen
        ↓
Print Preview
        ↓
Word / PDF / Print
```

### D. Print Preview WYSIWYG

Editor laporan harus memiliki tampilan seperti dokumen Word.

Fitur: - Pengaturan margin. - Ukuran kertas A4/F4. - Font dan ukuran. -
Spasi. - Perataan paragraf. - Header/footer. - Nomor halaman. - Nomor
halaman Romawi untuk bagian awal. - Nomor halaman angka untuk isi. -
Logo sekolah. - Tanda tangan. - Tabel otomatis. - Gambar dokumentasi. -
Daftar isi otomatis. - Daftar tabel dan gambar. - Pengaturan pemisah
halaman.

Tampilan preview harus merepresentasikan hasil final yang akan diekspor,
bukan sekadar simulasi.

### E. Sistem template laporan

Aplikasi menyediakan: 1. Template laporan standar. 2. Template laporan
per sekolah. 3. Template laporan per ekstrakurikuler. 4. Template kustom
yang dapat diedit. 5. Template laporan semester. 6. Template laporan
tahunan.

Pembina dapat memilih bagian mana yang akan dimasukkan. Jika tidak ada
prestasi, bagian prestasi dapat tetap ditampilkan dengan keterangan
tidak ada prestasi atau disembunyikan sesuai pengaturan.

### F. Lampiran otomatis

  Lampiran              Sumber data
  --------------------- ---------------------
  SK Pembina            Dokumen sekolah
  Program Kerja         Modul program kerja
  Daftar Peserta        Modul anggota
  Daftar Hadir          Modul absensi
  Rincian Dana          Input keuangan
  Foto Dokumentasi      Modul log latihan
  Sertifikat            Arsip prestasi
  Instrumen Penilaian   Modul penilaian

------------------------------------------------------------------------

# 4. Modul Tambahan yang Direkomendasikan

## 4.1 Kalender kegiatan terpadu

Karena pembina mengelola banyak ekstrakurikuler dan sekolah, kalender
terpadu sangat membantu.

Fitur: - Melihat seluruh jadwal latihan. - Filter sekolah. - Filter
ekstrakurikuler. - Jadwal kegiatan khusus. - Jadwal lomba. - Pengingat
kegiatan. - Deteksi bentrok jadwal antar sekolah.

## 4.2 Manajemen keuangan

Modul ini bermanfaat karena format laporan memiliki bagian pendanaan dan
realisasi anggaran.

Fitur: - Pemasukan. - Pengeluaran. - Sumber dana. - Kategori
transaksi. - Tanggal transaksi. - Volume dan satuan. - Harga satuan. -
Total otomatis. - Upload bukti transaksi. - Rekap per semester dan tahun
pelajaran.

## 4.3 Manajemen prestasi

Fitur: - Nama lomba. - Tingkat lomba. - Tanggal. - Penyelenggara. -
Peserta. - Hasil/capaian. - Sertifikat. - Dokumentasi.

Data ini otomatis masuk ke bagian prestasi laporan.

## 4.4 Arsip dokumen

Satu tempat untuk menyimpan: - SK pembina. - Surat tugas. - Surat
undangan. - Sertifikat. - Proposal. - Dokumentasi. - Laporan lama.

## 4.5 Backup dan duplikasi data

-   Backup data per sekolah.
-   Backup per ekstrakurikuler.
-   Duplikasi konfigurasi tahun pelajaran.
-   Ekspor seluruh data.
-   Pemulihan arsip.

------------------------------------------------------------------------

# 5. Dashboard Utama Pembina

Dashboard menampilkan gambaran seluruh kegiatan pembina, bukan hanya
satu ekstrakurikuler.

### Informasi utama

-   Jumlah sekolah dikelola.
-   Jumlah ekstrakurikuler.
-   Total anggota.
-   Jumlah sesi bulan ini.
-   Aktivitas terbaru.
-   Jadwal latihan mendatang.
-   Program kerja yang belum terlaksana.
-   Persentase kehadiran.
-   Anggota dengan perkembangan terbaik.
-   Notifikasi laporan belum selesai.
-   Ringkasan setiap sekolah.
-   Ringkasan setiap ekstrakurikuler.

Angka statistik ditampilkan secara dinamis berdasarkan data aktual.

------------------------------------------------------------------------

# 6. Rancangan Database

Untuk mendukung sistem multi-sekolah, struktur database harus relasional
dan tidak mencampur data antar ekstrakurikuler.

  Tabel                     Fungsi
  ------------------------- -----------------------------------
  users                     Akun pembina
  schools                   Identitas sekolah
  school_staff              Kepala sekolah, wakil, dan staf
  extracurriculars          Data ekstrakurikuler
  academic_years            Tahun pelajaran
  extracurricular_periods   Periode/semester
  schedules                 Jadwal latihan
  work_programs             Program kerja
  work_program_items        Item program kerja
  program_timeline          Periode pelaksanaan
  members                   Data anggota
  member_enrollments        Keikutsertaan anggota per periode
  sessions                  Sesi latihan
  attendance                Kehadiran anggota
  session_logs              Catatan latihan
  documentations            URL dan file dokumentasi
  assessment_aspects        Aspek penilaian
  assessment_records        Hasil penilaian
  assessment_levels         Tingkatan capaian
  assessment_history        Riwayat perkembangan
  achievements              Prestasi
  transactions              Keuangan
  reports                   Dokumen laporan
  report_sections           Isi laporan
  report_templates          Template dokumen
  school_documents          Arsip sekolah

### Relasi utama

``` text
USERS
  └── SCHOOLS
        └── EXTRACURRICULARS
              └── PERIODS
                    ├── WORK_PROGRAMS
                    ├── ENROLLMENTS
                    │     └── MEMBERS
                    ├── SESSIONS
                    │     ├── ATTENDANCE
                    │     └── SESSION_LOGS
                    ├── ASSESSMENT_ASPECTS
                    │     └── ASSESSMENT_RECORDS
                    └── REPORTS
```

### Catatan arsitektur data

-   Identitas siswa dipisahkan dari keikutsertaan siswa pada
    ekstrakurikuler.
-   Seorang siswa dapat mengikuti beberapa ekstrakurikuler.
-   Keikutsertaan siswa dicatat per periode.
-   Riwayat keikutsertaan tidak hilang ketika tahun pelajaran berganti.
-   Data penilaian dan absensi terhubung ke keikutsertaan/periode yang
    tepat.

------------------------------------------------------------------------

# 7. Teknologi yang Direkomendasikan

  Komponen           Rekomendasi
  ------------------ -----------------------------
  Frontend           Next.js / React
  UI                 Tailwind CSS
  Backend            Next.js API / NestJS
  Database           PostgreSQL
  Authentication     Auth.js / Supabase Auth
  Penyimpanan file   Supabase Storage
  Ekspor Excel       ExcelJS
  Ekspor Word        DOCX
  Ekspor PDF         HTML-to-PDF
  Grafik             Recharts
  Scan absensi       QR + OCR + image processing

### Alasan pemilihan

-   PostgreSQL cocok untuk relasi sekolah, ekstrakurikuler, periode,
    anggota, dan penilaian.
-   Next.js memungkinkan aplikasi responsif untuk HP maupun komputer.
-   Penyimpanan file dapat dipisahkan dari database.
-   Ekspor dokumen menggunakan template agar format laporan konsisten.
-   OCR dapat dikembangkan sebagai layanan tersendiri agar tidak
    membebani proses utama aplikasi.

### Prinsip teknis wajib

1.  Data setiap sekolah memiliki batas akses yang jelas.
2.  Perubahan data penting memiliki histori.
3.  Penghapusan data penting menggunakan arsip atau soft delete.
4.  Database memiliki backup berkala.
5.  File dokumentasi tidak hanya disimpan sebagai URL Google Drive tanpa
    validasi.
6.  Ekspor dokumen dilakukan berdasarkan snapshot data agar dokumen yang
    sudah dibuat tidak berubah diam-diam ketika data sumber diedit.

------------------------------------------------------------------------

# 8. Prioritas Pengembangan

Pengembangan dilakukan bertahap agar fondasi data dan alur administrasi
matang terlebih dahulu.

## Tahap 1 --- Core Management

**Prioritas utama** - \[ \] Login dan akun pembina. - \[ \]
Multi-sekolah. - \[ \] Multi-ekstrakurikuler. - \[ \] Tahun pelajaran
dan periode. - \[ \] Manajemen anggota. - \[ \] Program kerja dan
timeline. - \[ \] Import Paste Text.

## Tahap 2 --- Operational Management

-   [ ] Generator absensi.
-   [ ] Input kehadiran.
-   [ ] Log latihan.
-   [ ] Dokumentasi Google Drive.
-   [ ] Riwayat sesi.
-   [ ] Rekap kehadiran.

## Tahap 3 --- Assessment

-   [ ] Aspek penilaian dinamis.
-   [ ] Penilaian satu sesi.
-   [ ] Penilaian berkala.
-   [ ] Penilaian berjenjang.
-   [ ] Bobot dan predikat.
-   [ ] Grafik perkembangan.

## Tahap 4 --- Reporting

-   [ ] Generator laporan.
-   [ ] Template laporan.
-   [ ] Editor dokumen.
-   [ ] Print Preview WYSIWYG.
-   [ ] Ekspor Word, Excel, PDF.
-   [ ] Lampiran otomatis.

## Tahap 5 --- Advanced Features

-   [ ] Scan absensi OCR.
-   [ ] Kalender terpadu.
-   [ ] Manajemen keuangan.
-   [ ] Manajemen prestasi.
-   [ ] Arsip dan backup.
-   [ ] Analisis perkembangan lintas periode.

------------------------------------------------------------------------

# 9. Keputusan Desain yang Perlu Dikunci

Berikut rekomendasi awal untuk keputusan mendasar sebelum pembangunan
database dan UI.

  Aspek             Rekomendasi awal
  ----------------- ------------------------------------------
  Pengguna          Pembina sebagai pengguna utama
  Sekolah           Tidak dibatasi jumlahnya
  Ekstrakurikuler   Tidak dibatasi jumlahnya
  Periode           Mendukung banyak tahun pelajaran
  Anggota           Memiliki riwayat lintas tahun
  Absensi           Berbasis sesi latihan
  Penilaian         Aspek dinamis dan bertingkat
  Laporan           Template formal yang dapat dikustomisasi
  Penyimpanan       Database terpusat
  Perangkat         Desktop, tablet, dan HP
  Bahasa            Bahasa Indonesia

## Hal yang harus diputuskan

1.  **Model pengguna**
    -   Hanya pembina yang memiliki akun dan mengelola semuanya.
    -   Pembina, pelatih, dan kepala sekolah memiliki akun dengan hak
        akses berbeda.
2.  **Akses data sekolah**
    -   Setiap sekolah menjadi workspace privat pembina.
    -   Sekolah dapat memiliki beberapa pembina yang mengakses data
        ekstrakurikuler bersama.
3.  **Pengelolaan anggota**
    -   Anggota dicatat terpisah untuk setiap ekstrakurikuler.
    -   Database siswa bersama per sekolah, dapat diikuti beberapa
        ekstrakurikuler.
    -   Database master siswa sekaligus mendukung input anggota secara
        mandiri.
4.  **Sistem laporan**
    -   Template bawaan dan editor dokumen bebas.
    -   Template baku dengan isian yang sudah ditentukan.
    -   Keduanya.
5.  **Platform**
    -   Web responsif.
    -   Web responsif ditambah PWA yang dapat diinstal.
6.  **Scan absensi**
    -   Scan lembar cetak dan scan QR langsung dari HP.
    -   Hanya membaca lembar absensi yang sudah dicetak.
    -   Hanya scan QR untuk input kehadiran digital.

------------------------------------------------------------------------

# 10. Rekomendasi Pengembangan Lanjutan

## A. Pemisahan data master dan data periode

Data identitas anggota tetap satu, tetapi keikutsertaannya pada Pramuka
tahun 2025/2026 dan 2026/2027 menjadi catatan berbeda. Ini penting agar
histori tidak rusak.

## B. Sistem template dokumen universal

Jangan membuat format laporan langsung tertanam dalam kode aplikasi.
Gunakan template yang dapat diedit. Pembina dapat memiliki format
laporan berbeda untuk setiap sekolah tanpa harus mengubah aplikasi.

## C. Sistem penilaian universal

Hindari membuat penilaian SKU khusus Pramuka sebagai satu-satunya
sistem. Buat mesin penilaian universal yang bisa digunakan untuk SKU,
SKK, lagu, teknik olahraga, proyek, maupun keterampilan lainnya.

## D. Input satu kali, gunakan berulang kali

Pembina cukup memasukkan data sekali. Data yang sama dapat digunakan
kembali untuk absensi, penilaian, evaluasi, grafik, dan laporan resmi
tanpa input ulang.

------------------------------------------------------------------------

# 11. Target Dokumen Tahap Berikutnya

Setelah keputusan desain dikunci, tahap berikutnya adalah menyusun
**Software Requirements Specification (SRS)** yang dapat dijadikan acuan
langsung untuk membangun aplikasi.

Dokumen SRS mencakup:

1.  Ruang lingkup dan tujuan sistem.
2.  Aktor dan hak akses.
3.  Kebutuhan fungsional setiap modul.
4.  Kebutuhan nonfungsional.
5.  Struktur tabel database secara detail.
6.  Relasi dan aturan integritas data.
7.  Struktur halaman UI/UX.
8.  Workflow setiap fitur.
9.  Validasi dan penanganan error.
10. Aturan ekspor dan pencetakan.
11. Keamanan, backup, dan audit histori.
12. Prioritas dan kriteria penerimaan fitur.

------------------------------------------------------------------------

## Penutup

Kekuatan utama aplikasi ini harus terletak pada satu hal: **pembina
cukup memasukkan data sekali, kemudian data tersebut dapat digunakan
kembali untuk absensi, penilaian, evaluasi, grafik, dan laporan resmi
tanpa harus menginput ulang.**

Aplikasi harus menjadi pusat administrasi ekstrakurikuler yang praktis,
fleksibel, terstruktur, dan dapat digunakan oleh pembina yang menangani
banyak ekstrakurikuler di banyak sekolah.
