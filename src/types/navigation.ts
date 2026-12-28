/**
 * YUKU Navigation & Route Types
 */

export type AppRoute =
  | '/'
  | '/talent'
  | '/komunitas'
  | '/talent/:id'
  | '/jasa-profesional'
  | '/jasa-profesional/:id'
  | '/daftar-jasa-profesional'
  | '/dashboard-jasa-profesional'
  | '/cara-kerja'
  | '/daftar-talent'
  | '/merchant-center'
  | '/merchant-partner'
  | '/admin/merchant-partners'
  | '/dashboard-talent'
  | '/profil-talent'
  | '/status-pendaftaran-talent'
  | '/riwayat-booking'
  | '/profil-saya'
  | '/admin'
  | '/admin/pesanan'
  | '/admin/jasa-profesional'
  | '/admin/inventaris-dokumen-profesional'
  | '/download'
  | '/tentang'
  | '/faq'
  | '/bantuan'
  | '/login'
  | '/register'
  | '/ganti-sandi'
  | '/lupa-sandi'
  | '/reset-sandi'
  | '/aktivasi-admin'
  | '/verifikasi-ktp'
  | '/syarat-ketentuan'
  | '/kebijakan-privasi';

export interface NavItem {
  label: string;
  href: AppRoute;
  isAction?: boolean;
}

export interface BreadcrumbItem {
  label: string;
  href?: AppRoute | string;
}
