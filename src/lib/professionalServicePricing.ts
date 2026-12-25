export type ProfessionalPricingUnit = 'per_hour' | 'per_session' | 'per_day' | 'per_project';

export const professionalPricingUnits: { value: ProfessionalPricingUnit; label: string; shortLabel: string; guidance: string }[] = [
  { value: 'per_hour', label: 'Per jam', shortLabel: '/ jam', guidance: 'Tarif untuk setiap 1 jam layanan. Jumlah jam dan waktu mulai akan disepakati saat pemesanan.' },
  { value: 'per_session', label: 'Per sesi', shortLabel: '/ sesi', guidance: 'Tarif untuk satu sesi. Isi durasi sesi pada kolom khusus dan jelaskan apa saja yang termasuk di deskripsi.' },
  { value: 'per_day', label: 'Per hari', shortLabel: '/ hari', guidance: 'Tarif untuk satu hari kalender. Isi jam layanan pada kolom khusus dan jelaskan waktu istirahat serta biaya tambahan di deskripsi.' },
  { value: 'per_project', label: 'Per proyek', shortLabel: '/ proyek', guidance: 'Tarif tetap untuk satu proyek. Isi hasil kerja, jumlah revisi, dan kriteria penerimaan pada kolom khusus; tenggat disepakati dalam penawaran.' },
];

export const getProfessionalPricingUnit = (value: string) =>
  professionalPricingUnits.find((unit) => unit.value === value);

export const formatProfessionalRate = (amount: number, unit: string) => {
  const suffix = getProfessionalPricingUnit(unit)?.shortLabel;
  const formatted = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
  return suffix ? `${formatted} ${suffix}` : formatted;
};
