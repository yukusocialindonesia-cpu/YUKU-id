# YUKU — audit konsistensi seluruh halaman

Tanggal pembaruan: 29 Desember 2026  
Basis: `main` setelah merge PR #1890; dokumen ini adalah pedoman audit, bukan bukti bahwa seluruh halaman sudah lulus.

## Tujuan dan batas aman

Menjadikan seluruh rute terasa sebagai satu aplikasi YUKU: putih/neutral sebagai permukaan, ungu YUKU sebagai aksen, tipografi terbaca, jarak konsisten, dan nyaman di Android. Jangan meratakan semua halaman menjadi satu layout. Setiap jenis halaman mempertahankan hierarki dan alur kerjanya sendiri.

Perubahan visual tidak boleh mengubah route, query Supabase, RLS/RPC, state, validasi, booking, pembayaran, payout, atau izin role. Android dan web HP harus diuji terpisah; desktop tidak boleh terkena aturan Android.

## Peta halaman yang harus lulus audit

| Area | Rute/halaman | Fokus pemeriksaan |
|---|---|---|
| Publik | Beranda, Cara Kerja, Tentang, FAQ, Bantuan, Kebijakan Privasi, Syarat | Header, hero, section rhythm, footer, CTA |
| Jelajah | Cari Talent, Detail Talent, Mitra | Filter, kartu, media, informasi, CTA, scroll |
| Akun | Masuk, Daftar, Lupa Sandi, Reset/Ganti Sandi, Profil Customer | Form, validasi, keyboard, error state |
| Aktivitas | Riwayat Booking, Chat, pembayaran QRIS/transfer | Status, rincian, aksi, safe-area |
| Talent | Daftar Talent, Status Pengajuan, Verifikasi KTP, Dashboard, Profil Talent | Form panjang, jadwal, saldo, navigasi |
| Profesional | Daftar Jasa, Pengajuan, Profil Provider, Dashboard, pesanan proyek | Penawaran, kalender, konfirmasi hasil |
| Merchant | Direktori Mitra, Pusat Merchant, Review Admin Merchant | Foto, profil usaha, kontak, operasional |
| Komunitas | Komunitas | Feed, kartu, form, moderasi |
| Admin | Dashboard, akun, kategori, audit log, keuangan, promosi, moderasi, pengaturan | Tabel, filter, detail, aksi berisiko, role guard |

## Standar visual yang disepakati

- Latar utama putih/neutral; ungu YUKU untuk identitas dan aksi primer. Warna status sukses/peringatan/bahaya tetap semantik.
- Gutter HP 12–16 px; jarak antarbagian utama 16 px; jarak judul ke isi 8–12 px.
- Kartu umumnya radius 16–20 px; panel padat dapat lebih kecil bila perlu.
- Judul halaman sekitar 20–24 px; judul bagian 16–18 px; isi 14–15 px; metadata tidak boleh terlalu kecil atau terpotong.
- Kontrol sentuh minimal sekitar 44 px; tombol utama 48–52 px bila ruang memungkinkan.
- Foto memakai rasio sesuai konteks, tidak gepeng; materi promosi tidak boleh dipotong tanpa alasan.
- Sticky CTA/navbar harus memberi ruang scroll dan tidak menutupi konten terakhir.
- Safe-area Android hanya ditangani satu lapisan; jangan menambah inset kedua di halaman.
- Tidak menambah gradient, blur/transparansi dekoratif, atau lavender wash.
- Desktop, web HP, dan Android native menggunakan aturan terpisah bila perilakunya berbeda.

## Temuan arsitektur awal

1. Fondasi token sudah ada di `src/styles/foundation.css` (warna, radius kontrol, ukuran font, gutter, tinggi kontrol). Jangan membuat token tandingan.
2. Aturan tampilan tersebar di `foundation.css`, `native-layout.css`, `mobile-web-android-parity.css`, `mobile-legacy-overrides.css`, `app-navigation.css`, serta CSS khusus halaman. Ada potensi aturan tumpang tindih dan penggunaan `!important`; audit selector dan urutan import sebelum menghapus aturan.
3. `MainLayout` adalah titik bersama untuk shell, header, main, bottom navigation, dan safety pledge. Perubahan di sini berisiko memengaruhi banyak rute; jangan ubah tanpa uji rute penuh.
4. Rute native dan web HP memiliki perlakuan header/scroll yang berbeda. Jangan memaksa satu aturan global untuk keduanya.
5. PR #1773 hanya memperbaiki direktori Mitra Android dan tidak otomatis menyelesaikan konsistensi halaman lain.

## Urutan eksekusi aman

1. Fondasi & shell: audit urutan import CSS, token duplikat, safe-area, header, bottom navigation, dan scroll. Hanya hapus override setelah semua pemakai selector diperiksa.
2. Pelanggan: Beranda, Jelajah, Detail Talent, Mitra, Komunitas, Profil, Riwayat Booking.
3. Akun & formulir: login/daftar/reset, pengajuan Talent/Profesional, KTP.
4. Dashboard penyedia: Talent, Profesional, Merchant.
5. Admin: tabel, filter, modal, dan aksi role-sensitive.
6. Uji regresi: Android layar kecil, web HP, tablet, desktop; semua tombol, route, gambar, keyboard, scroll, safe-area, dan alur transaksi.

## Kriteria selesai per halaman

- Tidak ada overflow horizontal, teks terpotong, elemen bertumpuk, atau ruang kosong tak sengaja.
- Jarak, font, warna, radius, ikon, dan tombol sesuai standar.
- Scroll mencapai konten terakhir tanpa tertutup dock/sticky CTA.
- Tidak ada perubahan data atau alur bisnis.
- TypeScript, production build, Android debug APK, dan pemeriksaan route terkait lulus.
- Screenshot sebelum/sesudah diperiksa pada Android dan web HP untuk halaman yang disentuh.

## Kebijakan merge

Kerjakan per kelompok kecil melalui PR terpisah. Jangan melakukan mass override CSS atau mengubah semua rute sekaligus. PR wajib menyebut halaman dan platform yang disentuh, serta halaman yang diuji. Jangan menyatakan seluruh aplikasi rapi sampai setiap kelompok di atas lolos kriteria.
