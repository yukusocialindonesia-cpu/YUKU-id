# Catatan Audit Migration Supabase YUKU

Tanggal pemeriksaan: 13 Desember 2026  
Repository: `yukusocialindonesia-cpu/YUKU-id`  
Supabase project ref: `sbqvltqzzcsqzijgumld`

## Hasil pembacaan

- Migration history pada Supabase mengembalikan 258 entri.
- Folder `supabase/migrations/` pada branch `main` berisi 241 file SQL.
- Sebanyak 107 nama migration cocok persis antara nama di history dan basename file lokal setelah prefix nomor file dihilangkan.
- Sebanyak 151 entri history dan 129 file lokal tidak memiliki pasangan nama persis.

Angka tersebut **bukan bukti 151 migration hilang atau 129 file tidak diterapkan**. Repository menggunakan file baseline bernomor (misalnya `01_...` sampai `19_...`) dan sejumlah file replay/consolidation. Sebagian nama history juga memakai prefix `yuku_...` atau timestamp yang berbeda dari nama file. Karena itu pencocokan nama saja tidak cukup untuk menyimpulkan kesetaraan SQL.

## Status dan batasan

- Status project Supabase terakhir yang diperiksa: `ACTIVE_HEALTHY`.
- Status branch `main` pada Supabase: `MIGRATIONS_FAILED`. Status branch ini harus dibedakan dari kesehatan project/database.
- Tidak ada migration, DDL, GRANT, RLS policy, atau data Production yang diubah dalam audit ini.
- Tidak dibuat development branch berbayar.
- Belum dilakukan replay penuh migration lokal dan belum ada pembuktian bahwa seluruh 258 entri history dapat direkonstruksi dari 241 file.

## Langkah rekonsiliasi yang aman

1. Buat inventaris pasangan migration berdasarkan struktur SQL, objek yang dibuat/diubah, dan urutan dependensi; jangan hanya berdasarkan nama.
2. Tandai setiap entri sebagai: cocok, digabung ke baseline/replay, sudah digantikan, production-only, atau belum ditemukan.
3. Periksa skema aktual (tabel, kolom, enum, index, function, trigger, grants, RLS, storage policies) terhadap hasil yang seharusnya.
4. Tinjau migration yang gagal pada branch dan cari error pertama yang menjadi akar masalah.
5. Uji replay hanya di lingkungan disposable/non-production yang telah disetujui dan tanpa data pelanggan Production.
6. Setelah hasil rekonsiliasi direview, baru buat rencana perbaikan migration history. Jangan menjalankan `db reset`, `migration repair`, atau migration massal pada Production.

## Security Advisor yang masih perlu ditindaklanjuti

- Leaked password protection masih nonaktif; aktifkan melalui pengaturan Auth setelah review dan persetujuan pemilik.
- Peringatan 87 fungsi `SECURITY DEFINER` yang dapat dipanggil authenticated perlu review per fungsi. Tidak boleh mencabut EXECUTE secara massal karena beberapa fungsi memang merupakan RPC user/admin yang divalidasi.
- Empat fungsi yang dapat dipanggil anon sudah ditinjau sebelumnya dan tampak memiliki guard yang sesuai; jangan mengubah akses tanpa bukti kelemahan.
- 33 unused-index adalah sinyal observasi, bukan alasan langsung menghapus index. Perlu statistik workload dan analisis dampak sebelum perubahan.

## Hasil yang belum diverifikasi

- Replay lengkap seluruh migration pada lingkungan terisolasi.
- Pemetaan SQL untuk seluruh 258 entri history terhadap 241 file.
- Audit menyeluruh seluruh 87 fungsi SECURITY DEFINER.
- Pengujian end-to-end dengan akun Customer, Talent, Admin, serta alur booking/pembayaran aktual.
