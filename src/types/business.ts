/**
 * YUKU Business Rules & Specifications
 * Aturan inti aplikasi. Nilai yang dapat diubah Admin tidak boleh dikunci sebagai angka statis di frontend.
 */

export interface BusinessRulesSpec {
  /** Komisi platform YUKU: 20% dari nilai booking yang memenuhi syarat */
  platformCommissionRate: number;
  /** Bagian Talent: 80% dari nilai booking sebelum potongan yang berlaku */
  talentShareRate: number;
  /** Persentase reward Affiliate diatur Admin dari komisi platform YUKU */
  referralCommissionRate: 'ADMIN_CONFIGURED';
  /** Masa referral: selamanya selama Talent yang diundang memenuhi ketentuan */
  referralDuration: 'LIFETIME';
  /** Referral hanya 1 tingkat */
  referralLevels: number;
  /** Minimum pencairan saldo: Rp 100.000 */
  minPayoutAmount: number;
  /** Metode pembayaran manual mengikuti konfigurasi aktif Admin */
  primaryPaymentMethod: 'ADMIN_CONFIGURED_MANUAL';
  /** Batas usia minimum: 18 tahun untuk semua pengguna */
  minUserAge: number;
  /** Kebijakan etika: YUKU bukan aplikasi kencan dan bukan penyedia layanan seksual */
  strictlySocialOnly: boolean;
  /** Model peluncuran bertahap */
  phasedRollout: boolean;
}
