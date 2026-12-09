import { BusinessRulesSpec } from '../types/business';

/**
 * ATURAN BISNIS RESMI YUKU
 * Nilai inti yang tetap dipisahkan dari pengaturan yang dapat diubah Admin.
 */
export const YUKU_BUSINESS_RULES: BusinessRulesSpec = {
  platformCommissionRate: 0.20, // 20% komisi platform
  talentShareRate: 0.80, // 80% bagian Talent
  referralCommissionRate: 'ADMIN_CONFIGURED', // Persentase diambil dari affiliate_settings
  referralDuration: 'LIFETIME', // Selama syarat referral terpenuhi
  referralLevels: 1, // Satu tingkat
  minPayoutAmount: 100000, // Rp100.000
  primaryPaymentMethod: 'ADMIN_CONFIGURED_MANUAL', // Metode manual aktif sesuai pengaturan Admin
  minUserAge: 18,
  strictlySocialOnly: true,
  phasedRollout: true,
};

export const CORE_VALUES = [
  {
    title: 'Komitmen Keamanan & Verifikasi KTP 18+',
    desc: 'YUKU mensyaratkan verifikasi identitas resmi dan batas usia minimal 18 tahun bagi Customer maupun Talent demi keamanan interaksi.',
  },
  {
    title: 'Bukan Kencan, Murni Sosial',
    desc: 'YUKU berfokus pada pertemanan sehat, eksplorasi hobi, networking, dan teman berkegiatan positif.',
  },
  {
    title: 'Transparansi Finansial & Affiliate',
    desc: 'Talent menerima 80% dari nilai booking sebelum potongan yang berlaku. Persentase reward Affiliate ditentukan Admin dari komisi platform YUKU, berlaku satu tingkat dan seumur masa hubungan referral untuk transaksi valid yang memenuhi syarat. Reward tidak berlaku untuk transaksi palsu, pembatalan, refund, atau self-referral.',
  },
  {
    title: 'Perlindungan Pembayaran',
    desc: 'Metode pembayaran manual mengikuti opsi yang diaktifkan Admin. Bukti pembayaran diverifikasi sebelum booking diproses, dan dana Talent ditahan sesuai alur penyelesaian sesi serta penanganan sengketa.',
  },
];
