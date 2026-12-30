# Current Production snapshot — 26 December 2026

This section supersedes conflicting older snapshots below. Treat dated sections later in this file as historical evidence, not current configuration.

- Supabase Production project `yukuproduction`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Public schema: 90/90 base tables have RLS enabled; Supabase critical Security/Performance/Health findings: 0.
- Current configured checkout feature flag: enabled. Manual QRIS: active. Xendit is retired from new checkout.
- Affiliate program: enabled; current configured reward rate is 10% of YUKU platform commission (not a percentage of gross booking).
- Cron jobs for stale booking expiry, overdue Professional review routing, and eligible escrow release all succeeded in the last 24-hour inspection window.
- Current deployed Edge Functions: `account-management` v17, `admin-management` v6, `yuku-push` v13.
- The privileged account-management and admin-management functions now restrict browser CORS to approved YUKU/native/local origins. The push webhook secret comparison uses fixed-length digest comparison.
- Main build, TypeScript, OTA publish, Android signed release, and local Supabase migration replay passed in the latest recorded release checks.
- No Production end-to-end Professional order/payment/deliverable/refund/payout transaction has yet been performed. Do not claim the complete Professional lifecycle has passed live E2E.
- Supabase preview branches are disabled in GitHub integration. A disposable staging environment has not been provisioned; do not run test transactions in Production.
- Migration history is **not fully aligned by exact version**: repository has 530 timestamped migration files and Production records 488 versions; 48 timestamped files have no exact version entry. Several effects are present and some files are compatibility duplicates, so do not bulk-replay them. See `docs/audits/PRODUCTION-AUDIT-2026-12-26.md` for the read-only reconciliation findings.
- Leaked Password Protection remains deferred by explicit product decision.

For detailed evidence and limitations, see `docs/audits/PRODUCTION-AUDIT-2026-12-26.md` when present, and the current GitHub Actions / Supabase project state.

---

# Status Fitur YUKU

**Tanggal baseline dokumentasi: 21 November 2026.** Ini adalah snapshot dari kode repository dan hasil pemeriksaan Production yang tersedia pada tanggal tersebut. Bukan jaminan semua alur telah diuji end-to-end.

| Area | Yang terlihat/terverifikasi | Batas yang harus dipahami |
|---|---|---|
| Aplikasi web | React 19, TypeScript, Vite 8; route utama ada di `src/App.tsx` | Build sukses tidak membuktikan semua halaman berfungsi di browser |
| Auth | Supabase Auth dan AuthContext digunakan oleh aplikasi | Semua role dan skenario sesi tetap perlu diuji dengan akun yang sesuai |
| Marketplace Talent | Katalog, detail Talent, kategori, layanan, dan profil ada di kode | Visibilitas, persetujuan, dan ketersediaan dikendalikan database; jangan hanya mengandalkan UI |
| Booking | Frontend memanggil RPC database untuk membuat dan mengelola booking | Checkout frontend default OFF; jangan menganggap pembayaran otomatis aktif |
| Pembatalan/refund | Ada RPC dan UI yang mencatat kebijakan serta permintaan refund | Pencatatan refund bukan transfer uang; refund provider/bank tetap memerlukan proses operasional |
| Payout/escrow | Ada fondasi ledger, validasi, dan alur payout manual pada kode/migration | Jangan menganggap payout otomatis atau scheduler aktif tanpa verifikasi database dan layanan terjadwal |
| Komunitas | Production memiliki tabel `community_posts`, `community_comments`, `community_likes`, `community_reports`; migrasi komunitas diterapkan 21 Nov 2026 | Pengujian visual lintas perangkat dan seluruh role masih harus dilakukan terpisah |
| Affiliate | Panel Admin tersedia untuk mengatur komisi 0–100% dan mengaktifkan/menonaktifkan program; Production diverifikasi 9 Des 2026: `commission_percent=50.00`, `is_enabled=true`. Reward dihitung dari komisi platform YUKU. | Tarif tersimpan di `affiliate_settings`; tarif baru berlaku untuk transaksi berikutnya. Jangan mengubah ledger secara langsung. |
| Admin | Panel Admin utama dan panel khusus tersedia; akses berbasis izin | Role UI tidak menggantikan RLS dan validasi server |
| Notifikasi | Kode notifikasi dan Web Push ada | Status konfigurasi provider, permission browser, dan pengiriman aktual harus diuji |
| Payment provider | Kode memiliki komponen pembayaran Xendit dan QRIS | Keberadaan komponen bukan bukti kredensial, webhook, dan provider live sudah aktif. Jangan mengubah Xendit tanpa persetujuan |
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


## Xendit retirement update — 27 Nov 2026
Xendit is retired from new YUKU checkout. New payment-route claims and server settlement are limited to manual QRIS and bank transfer. Historical provider enum values and booking/payment records remain readable for compatibility. Legacy pending bookings must be handled through YUKU Support; old payment links must not be reused. The guarded migration `20261127190000_retire_xendit_booking_checkout.sql` is prepared in the canonical branch but has not been applied. Staging replay, payment regression tests, operational secret/callback retirement, and explicit release approval remain required. No Production state was changed.

## Affiliate Admin-controlled rate — 9 Desember 2026

- Tarif Affiliate bukan angka tetap 10%. Admin mengatur nilai 0–100% melalui Dashboard Admin dan dapat mengaktifkan/menonaktifkan program.
- Basis perhitungan adalah komisi platform YUKU pada booking, bukan nilai bruto booking.
- Snapshot Production saat audit: 50.00% dan aktif. Nilai tersebut tidak diubah oleh audit.
- Migration `20261209180000_align_affiliate_reward_fallback_with_admin_settings.sql` menghilangkan fallback hard-coded 10% pada trigger ledger. Jika baris pengaturan tidak tersedia atau nilainya NULL, reward baru tidak dibuat sampai pengaturan dikonfigurasi; tidak ada tarif tersembunyi yang menggantikan pilihan Admin.
- Migration ini disiapkan di branch untuk review dan belum diterapkan ke Production.

## Professional project-order Production verification — 31 December 2026

This checkpoint supplements the 26 December snapshot above. It is based on read-only inspection of the current Production schema/functions and the current repository. No Production rows, settings, migrations, or transactions were changed.

- Independent Professional provider identity remains separate from Talent identity. A Professional-only provider profile exists in Production; the read-only listing/profile reconciliation found no listing without its provider profile.
- Project quote acceptance in Production creates a `professional_project_orders` row with status `awaiting_payment_activation` and returns a `project_order_id`. It does **not** create a general `bookings` row.
- The acceptance RPC currently also returns `payment_status: payment_not_enabled`, while a separate authenticated `create_professional_project_order_payment(uuid)` RPC exists and checks the active QRIS configuration. At this checkpoint, QRIS configuration reports active with an image and merchant name. Treat the response field as a contract inconsistency that needs reconciliation; do not infer successful payment from the quote-acceptance response.
- The separate project-order payment path is manual QRIS: Customer requests payment setup, submits proof, and Finance must approve it. Finance approval creates a held Professional provider earning and moves the order to `in_progress`. The normal Activity booking/payment guards remain fail-closed for `booking_kind='professional_service'`; do not bypass them to activate fixed/hour/day Professional checkout.
- Project deliverable submission, Customer acceptance/revision, overdue review routing, Finance review, dispute hold, and manual refund-resolution RPCs are present in Production. Their presence is not evidence that a real transaction has passed end-to-end.
- No Professional project orders were returned by the read-only Production status-count query at this checkpoint. No Production project payment, proof upload, Finance approval, deliverable, refund, or payout transaction was executed as part of this audit.
- Authenticated users have EXECUTE on the inspected project-order RPCs; anon does not. These functions are SECURITY DEFINER and must retain explicit ownership, active-account, and Finance-permission checks. Continue auditing the complete RPC and Storage policy set before any release expansion.
- The current application already refreshes the project-order panel after quote acceptance and offers a QRIS setup action when the order is awaiting payment activation. Physical Android/mobile-web/desktop QA and a disposable non-Production end-to-end test environment remain outstanding.

**Release boundary:** Project-priced Professional services have a separate quote → project-order → manual QRIS proof → Finance review → held escrow → deliverable/revision/customer review → Finance/dispute/refund workflow foundation. This is not equivalent to enabling general Professional booking checkout, and it is not a verified live end-to-end launch capability. Do not enable the general Professional booking trigger or claim complete transaction readiness based on these functions alone.
