export const MERCHANT_CATEGORIES = [
  { value: 'Kuliner', label: 'Kuliner' },
  { value: 'Wisata', label: 'Wisata' },
  { value: 'Hiburan & Rekreasi', label: 'Hiburan & Rekreasi' },
  { value: 'Akomodasi', label: 'Akomodasi' },
  { value: 'Belanja', label: 'Belanja' },
  { value: 'Event', label: 'Event' },
  { value: 'Aktivitas', label: 'Aktivitas' },
  { value: 'Lainnya', label: 'Lainnya' },
] as const;

const CATEGORY_ALIASES: Record<string, string> = {
  restoran: 'Kuliner',
  restaurant: 'Kuliner',
  cafe: 'Kuliner',
  kafe: 'Kuliner',
  makanan: 'Kuliner',
  tourism: 'Wisata',
  travel: 'Wisata',
  wisata: 'Wisata',
  'hiburan': 'Hiburan & Rekreasi',
  entertainment: 'Hiburan & Rekreasi',
  rekreasi: 'Hiburan & Rekreasi',
  hotel: 'Akomodasi',
  penginapan: 'Akomodasi',
  accommodation: 'Akomodasi',
  shopping: 'Belanja',
  toko: 'Belanja',
  'acara': 'Event',
  events: 'Event',
  activity: 'Aktivitas',
  activities: 'Aktivitas',
};

export const normalizeMerchantCategory = (value: string | null | undefined): string => {
  const trimmed = value?.trim().replace(/\\s+/g, ' ') || '';
  if (!trimmed) return 'Lainnya';
  const canonical = MERCHANT_CATEGORIES.find(
    (category) => category.value.toLocaleLowerCase('id') === trimmed.toLocaleLowerCase('id'),
  );
  if (canonical) return canonical.value;
  return CATEGORY_ALIASES[trimmed.toLocaleLowerCase('id')] || trimmed;
};
