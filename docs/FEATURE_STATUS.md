# Status Fitur YUKU

**Tanggal baseline dokumentasi: 21 November 2026.** Ini adalah snapshot dari kode repository dan hasil pemeriksaan Production yang tersedia pada tanggal tersebut. Bukan jaminan semua alur telah diuji end-to-end.

| Area | Yang terlihat/terverifikasi | Batas yang harus dipahami |
|---|---|---|
| Aplikasi web | React 19, TypeScript, Vite 8; route utama ada di `src/App.tsx` | Build sukses tidak membuktikan semua halaman berfungsi di browser |
| Auth | Supabase Auth dan AuthContext digunakan oleh aplikasi | Semua role dan skenario sesi tetap perlu diuji dengan akun yang sesuai |
| Marketplace Talent | Katalog, detail Talent, kategori, layanan, dan profil ada di kode | Visibilitas, persetujuan, dan ketersediaan dikendalikan database; jangan hanya mengandalkan UI |
| Booking | Pembuatan booking memakai `create_booking_for_service`; pembatalan dan penyelesaian memakai RPC server-side | Production `payment_checkout` aktif; satu metode pembayaran dikunci per booking; metode yang tersedia mengikuti pengaturan QRIS/transfer bank |
| Pembatalan/refund | Ada RPC dan UI yang mencatat kebijakan serta permintaan refund | Pencatatan refund bukan transfer uang; refund provider/bank tetap memerlukan proses operasional |
| Payout/escrow | Ada fondasi ledger, validasi, dan alur payout manual pada kode/migration | Jangan menganggap payout otomatis atau scheduler aktif tanpa verifikasi database dan layanan terjadwal |
| Komunitas | Production memiliki tabel `community_posts`, `community_comments`, `community_likes`, `community_reports`; migrasi komunitas diterapkan 21 Nov 2026 | Pengujian visual lintas perangkat dan seluruh role masih harus dilakukan terpisah |
| Affiliate | Panel Admin tersedia; pemeriksaan read-only Production 9 Des 2026 menemukan `commission_percent=50.00` (aktif) | Nilai aktual 50% berbeda dari ketentuan bisnis YUKU yang sebelumnya ditetapkan 10% dari komisi platform. Belum diubah; perlu konfirmasi sebelum penyesuaian. Jangan mengubah komisi/ledger secara langsung |
| Admin | Panel Admin utama dan panel khusus tersedia; akses berbasis izin | Role UI tidak menggantikan RLS dan validasi server |
| Notifikasi | Kode notifikasi dan Web Push ada | Status konfigurasi provider, permission browser, dan pengiriman aktual harus diuji |
| Payment provider | Frontend menyediakan alur bukti QRIS dan transfer bank manual | Production saat pemeriksaan 9 Des 2026: QRIS aktif, transfer bank nonaktif; Xendit tidak digunakan untuk checkout baru. Refund provider dan payout tetap memerlukan proses operasional |
| Deployment | Repository digunakan untuk Production Cloudflare Workers | Status deployment terbaru harus diperiksa dari event/log Cloudflare; status GitHub build saja tidak cukup |

## Perbaikan akses publik yang diverifikasi 21 November 2026

- Kategori aktivitas: role anon dan authenticated dapat membaca kategori aktif; akses admin tetap memakai pemeriksaan izin.
- Fungsi helper RLS `public.is_super_admin()` dan `public.has_admin_permission(text)` diberi EXECUTE untuk anon agar policy baca publik yang memanggil helper dapat dievaluasi. Dalam pengujian sebagai anon, kedua helper mengembalikan false; tidak memberi hak admin.
- Tabel publik yang diuji dengan role anon: `hero_slides` (4), `promotions` (2), `talent_profiles` (3), `activity_categories` (6).
- Pengguna kemudian menguji login Admin, logout, dan halaman depan; melaporkan kondisi aman.

Perbaikan tersebut tidak mengubah kebijakan tulis Admin dan tidak membuktikan semua policy di seluruh tabel sudah diaudit.

## Komunitas Production — checkpoint 21 November 2026

Migration yang tercatat diterapkan:
- `20261121105125` — community MVP
- `20261121105216` — helper moderasi privat
- `20261121105232` — indeks foreign key komunitas

PR komunitas dan pemeriksaan build terkait telah digabung/berhasil pada checkpoint tersebut. Ini bukan pengganti uji manual dengan akun Customer, Talent, dan Admin.

## Yang belum boleh diklaim selesai

- Payment gateway, webhook, refund provider, dan payout otomatis end-to-end.
- Visual QA seluruh halaman pada ukuran mobile dan desktop.
- Pengujian seluruh kombinasi role/RLS pada semua tabel.
- Status scheduler/cron escrow saat ini tanpa pemeriksaan database/cron.
- Status seluruh migration hanya dari nama file; gunakan migration history aktual.
- Status deployment Production hanya dari hasil GitHub Actions.

Perbarui dokumen ini setiap kali ada perubahan fitur besar atau verifikasi Production baru. Cantumkan bukti dan tanggalnya.


## Payment route status — verified 9 Dec 2026
Production migration history contains `20261127192200_retire_xendit_booking_checkout`. The live `claim_booking_payment_route` RPC accepts only `manual_qris` and `manual_bank_transfer`; the live `settle_booking_payment` RPC is executable only by `service_role` and rejects other providers. Historical Xendit enum values and records remain for compatibility; do not create new Xendit checkout sessions or reuse old payment links.

Read-only Production settings check on 9 Dec 2026:
- `payment_checkout`: enabled.
- QRIS: active.
- Bank transfer: inactive.
- Current frontend flow: QRIS route claim → QRIS proof submission → Finance review. Bank transfer remains available in code but is not currently enabled by its setting.

This confirms configuration and database guards only; it does not prove a real payment provider callback or an end-to-end refund/payout has been exercised.