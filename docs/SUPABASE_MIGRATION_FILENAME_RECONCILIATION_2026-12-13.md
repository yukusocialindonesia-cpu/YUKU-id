# Rekonsiliasi nama migration Supabase — 13 Desember 2026

Target: Supabase Production `sbqvltqzzcsqzijgumld` (`yukuproduction`)  
Source: repository `yukusocialindonesia-cpu/YUKU-id`, branch `main`

## Bukti executor terbaru

Log Supabase tanggal 13 Desember 2026 pukul 12:21:38 UTC menunjukkan:

```
ERROR Remote migration versions not found in local migrations directory.
```

Log mengidentifikasi branch Supabase `main` (UUID `4f3cf733-ee3a-4d11-8960-1efe0a806e3c`). Status project Production tetap `ACTIVE_HEALTHY`; status development branch adalah `MIGRATIONS_FAILED`.

## Perubahan source pada branch audit ini

Dari PR historis #265 ditemukan 61 perubahan path, termasuk 55 rename migration. Setiap rename yang dipilih di sini memenuhi seluruh syarat:

1. File sumber masih ada pada `main`.
2. Blob SHA file sumber pada `main` identik dengan blob SHA file target pada branch rekonsiliasi historis #265.
3. Versi timestamp pada nama target ada di Supabase migration history saat ini.
4. Nama target belum ada di folder migration `main`.

Sebanyak **55 file** dipindah nama tanpa mengubah isi SQL. Tidak ada file SQL yang dibuat ulang atau ditulis ulang.

Enam rename historis tidak dimasukkan:
- Lima file sumber pada `main` sudah berbeda blob dari versi historis yang pernah direkonsiliasi. Isinya perlu ditinjau sebagai perubahan terpisah, bukan dipindah nama secara otomatis.
- Satu file sumber historis sudah tidak ada di `main`; jangan pulihkan tanpa menelusuri penggantinya.

## Status setelah perubahan filename pada branch ini

- Supabase migration history: 258 versi.
- File SQL lokal: 241.
- Versi remote yang sekarang memiliki prefix versi lokal persis: 110.
- Versi remote yang masih belum memiliki prefix lokal persis: **148**.

Angka 148 adalah selisih versi yang harus direkonsiliasi, bukan bukti bahwa 148 SQL hilang. Sebagian dapat memiliki pasangan nama dengan versi berbeda, beberapa migration historis mungkin sudah digabung/digantikan, dan ada file lokal yang belum pernah diterapkan. Pencocokan nama atau blob di GitHub tidak membuktikan isi SQL yang benar-benar dieksekusi pada Production.

## Keputusan

- Perubahan ini hanya rename file pada branch GitHub.
- Tidak menjalankan SQL, migration, db push, migration repair, reset, atau DDL.
- Tidak mengubah Supabase Production, data, RLS, GRANT, function, trigger, atau storage policy.
- PR harus tetap Draft/HOLD sampai semua 258 versi dipetakan, file yang ambigu dipulihkan dari sumber tepercaya, dan replay dilakukan di project disposable yang disetujui.
- Jangan merge perubahan ini sebagai solusi final dan jangan menganggap status Supabase branch sudah pulih.

## Pekerjaan tersisa

1. Rekonsiliasi 148 versi remote yang belum cocok dengan prefix lokal.
2. Pisahkan versi yang punya pasangan nama tetapi timestamp berbeda dari migration yang benar-benar tidak punya SQL lokal.
3. Periksa file duplikat/ambigu, khususnya perubahan Professional Services, booking, KTP, OTA, dan admin.
4. Pulihkan SQL historis dari commit, PR, artefak deploy, atau backup tepercaya; jangan membuat placeholder.
5. Susun satu manifest canonical yang menunjukkan versi, sumber file, bukti kesetaraan, dependensi, dan status verifikasi.
6. Baru lakukan replay penuh di lingkungan disposable. Production tetap tidak disentuh selama rekonsiliasi.
