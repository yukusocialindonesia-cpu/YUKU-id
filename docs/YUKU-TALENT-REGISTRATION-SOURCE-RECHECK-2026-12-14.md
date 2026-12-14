# YUKU Talent Registration & Identity Review — Source Recheck

Tanggal: 14 Desember 2026  
Branch dasar: `main` (commit `fea040e414961b48e460e29e3c53fbdee32a2391`)  
Jenis pemeriksaan: source-level recheck; bukan bukti E2E perangkat atau deployment Production.

## Ringkasan keputusan

Alur pendaftaran Talent pada source saat ini sudah memuat pengantar/promosi, gender Pria/Wanita, pemilih tanggal lahir, pilihan layanan, pengajuan KTP + selfie, serta pemulihan draft setelah konfirmasi email. Tidak ditemukan alasan untuk mengubah susunan tahap atau menambah alur baru dalam pemeriksaan ini.

Beberapa catatan audit lama sudah tidak sesuai dengan source terbaru. Status source dan status Production harus dibedakan: keberadaan migration di repository tidak membuktikan migration tersebut telah diterapkan di Production.

## Pemeriksaan source

| Area | Hasil source saat ini | Batas verifikasi |
|---|---|---|
| Pengantar/promosi Talent | Konten pengantar dan benefit tetap ada pada `BecomeTalentPage.tsx`. | Tampilan aktual Android/Desktop belum diuji langsung. |
| Gender | Form memakai pilihan `Pria` / `Wanita`; submit memvalidasi salah satu pilihan. | Belum E2E. |
| Tanggal lahir | Talent memakai `BirthDatePicker`; validasi tanggal dan usia 18+ ada di submit handler. | Validasi client bukan verifikasi identitas; keputusan usia tetap bergantung pada review KTP server-side. |
| Tahapan | Android memisahkan profil, layanan, identitas; Desktop menggabungkan profil/layanan sebelum identitas. | Jangan menyamakan nomor step internal dengan jumlah layar yang terlihat. |
| Email confirmation | Draft minimum disimpan pada metadata akun dan dipulihkan setelah sesi akun cocok; draft lokal dicocokkan berdasarkan email. | Email delivery, link expired/replay, dan perpindahan perangkat belum E2E. |
| KTP + selfie Customer | `VerifyKtpPage.tsx` membaca dan menyimpan kedua path, melakukan upload privat, dan berusaha membersihkan file yang baru diunggah bila proses simpan gagal. | Gangguan jaringan dan kegagalan parsial perlu uji runtime. |
| Review KTP Customer | `AdminPage.tsx` menampilkan tombol lihat KTP dan selfie; persetujuan UI diblokir jika path/NIK tidak lengkap. | Server tetap harus menjadi batas otorisasi; jangan mengandalkan UI. |
| Review Talent | UI memblokir approval jika akun suspended/banned, status KTP bukan pending_review, atau bukti KTP/selfie/NIK tidak lengkap. RPC tetap wajib memvalidasi ulang. | Deployment migration Production belum dibuktikan dalam pemeriksaan source ini. |
| KTP legacy form | `VerifyKtpPage.tsx` mempertahankan prop `legacyMonthYearSelects` pada pemanggilan BirthDatePicker yang relevan. | Perlu cek visual di perangkat. |

## Temuan dan koreksi catatan audit lama

### 1. Selfie KTP sudah didukung oleh source

Source terbaru:
- `VerifyKtpPage.tsx` memiliki `selfie_storage_path`, memilih kedua bukti, dan menyimpan kedua path pada `user_identities`.
- Migration `20261127170000_persist_customer_ktp_selfie_path.sql` menambah kolom selfie dan kebijakan penghapusan terbatas untuk file yatim yang belum direferensikan.
- `AdminPage.tsx` menyediakan signed URL singkat untuk melihat KTP maupun selfie dan menolak approval dari UI jika bukti tidak lengkap.
- Migration `81_admin_and_financial_guard_hardening.sql` memasukkan keputusan KTP ke `admin_audit_logs`.

Dengan demikian, temuan lama yang menyatakan selfie sama sekali tidak tersimpan/ tidak dapat dilihat Admin adalah **kedaluwarsa untuk source branch ini**. Hal tersebut belum otomatis membuktikan schema dan function Production telah mengikuti migration yang sama.

### 2. Talent approval memiliki guard account status pada source

Migration `89_guard_admin_talent_approval_account_status.sql`:
- mensyaratkan aktor authenticated dengan permission Talent;
- mensyaratkan KTP verified untuk approval dan alasan untuk rejection;
- mengunci baris profil, identitas, dan user;
- menolak approval jika akun suspended/banned;
- hanya mengaktifkan akun bila status saat ini `pending_verification`;
- mencatat perubahan ke `admin_audit_logs`.

Ini memperbaiki kekhawatiran lama pada source. **Jangan menyatakan Production sudah terlindungi sebelum definisi function aktif dan riwayat migration Production diperiksa.**

### 3. Rejection reason Customer masih belum dipaksa oleh RPC pada migration yang diperiksa

Pada definisi `admin_review_ktp()` dalam migration `81_admin_and_financial_guard_hardening.sql`, `p_reason` masih nullable dan rejection menyimpan `NULLIF(TRIM(...))` tanpa guard yang menolak alasan kosong. UI meminta alasan, tetapi direct RPC dapat melewati validasi UI.

Ini adalah temuan source yang nyata. Perbaikan harus berupa forward migration yang mempertahankan permission Talent/Support, row locks, perubahan status yang aman, dan audit log; jangan mengedit migration yang sudah pernah diterapkan. Tambahkan tes SQL yang membuktikan rejection tanpa alasan ditolak.

### 4. Persetujuan Terms/usia belum boleh dianggap bukti legal

Checkbox dan validasi pada form adalah kontrol UI. Pemeriksaan ini tidak menemukan bukti yang cukup untuk menyatakan bahwa penerimaan syarat disimpan sebagai rekaman server-authoritative berisi versi kebijakan, timestamp server, dan identitas pengguna. Tetapkan kebutuhan legal/operasional dan implementasikan pencatatan terpisah sebelum mengandalkannya sebagai bukti persetujuan.

## Gerbang pengujian yang masih terbuka

1. Jalankan build dan pemeriksaan TypeScript pada commit target.
2. Di Staging, uji signup Talent dengan konfirmasi email aktif/nonaktif; pastikan satu akun dan satu profil, draft pulih untuk akun yang sama, dan metadata role tidak dapat membuat Admin.
3. Uji tanggal lahir batas usia 18 tahun, tanggal tidak valid, pergantian bulan/tahun, dan zona waktu lokal.
4. Uji upload KTP berhasil/selfie gagal, KTP gagal/selfie berhasil, DB write gagal setelah upload, jaringan terputus, dan resubmission setelah rejection; pastikan tidak ada objek bukti yatim.
5. Uji akses Storage: owner sendiri, reviewer berizin, Admin tanpa izin, user lain, anon, signed URL kedaluwarsa.
6. Uji direct RPC: Customer tidak dapat review KTP, Talent Admin tidak dapat review KTP Customer, rejection tanpa alasan ditolak, review duplikat ditolak, approval tidak mengaktifkan akun suspended/banned.
7. Uji browser Desktop dan APK Android pada ukuran layar nyata, termasuk kalender, scroll, keyboard, tombol submit, dan perpindahan tahap.
8. Verifikasi migration ledger serta definisi function aktif Production sebelum menyatakan seluruh hardening sudah live.

## Batas validasi

Pemeriksaan ini membaca source repository dan migration SQL. Tidak menjalankan browser/APK, tidak mengirim email, tidak mengunggah dokumen, tidak menjalankan tes terhadap akun nyata, dan tidak mengubah database atau konfigurasi Production. Build terbaru tidak dijalankan dalam sesi audit ini. Status Staging/Production untuk migration yang disebutkan harus diverifikasi secara terpisah.

## Aturan perubahan

Pertahankan seluruh tahap dan fungsi yang sudah benar. Jangan mengubah desain, urutan pendaftaran, kebijakan bisnis, atau schema Production sebagai bagian dari audit dokumentasi ini. Perbaiki temuan hanya melalui perubahan terisolasi, migration forward-only, tes regresi, dan persetujuan rollout.
