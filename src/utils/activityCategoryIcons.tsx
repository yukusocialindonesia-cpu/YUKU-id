import type { ReactNode } from 'react';
import { YukuCategoryIcon, type YukuCategoryIconName } from '../components/common/YukuCategoryIcon';
import { YukuIcon, type YukuIconName } from '../components/common/YukuIcon';

const categoryIdIcons: Record<string, YukuIconName> = {
  'jalan-wisata': 'travel',
  'belanja-lifestyle': 'shopping',
  'aktivitas-sosial': 'friends',
  'belajar-produktivitas': 'education',
  'kreatif-konten': 'camera',
  'olahraga-hobi': 'sports',
  'teman-mengobrol': 'friends',
  'menghadiri-acara': 'event',
  'game-online-mabar': 'game',
  'ngobrol-online': 'friends',
  'ngopi-makan': 'food',
  'hadir-acara': 'event',
  // Legacy IDs retained for cached devices and historical category records.
  'jalan-belanja': 'travel',
  'nonton-film': 'camera',
};

const iconNameAliases: Record<string, YukuIconName> = {
  mappin: 'travel',
  mappinned: 'travel',
  map: 'travel',
  shoppingbag: 'shopping',
  shoppingcart: 'shopping',
  users: 'friends',
  userround: 'friends',
  gamepad: 'game',
  gamepad2: 'game',
  messagesquare: 'messages',
  messagecircle: 'messages',
  coffee: 'food',
  utensils: 'food',
  music: 'music',
  camera: 'camera',
  dumbbell: 'sports',
  trophy: 'sports',
  calendar: 'event',
  calendarcheck: 'event',
  ticket: 'event',
  pawprint: 'pets',
  graduationcap: 'education',
  carfront: 'vehicle',
};

const titlePatterns: Array<[RegExp, YukuIconName]> = [
  [/\b(belajar|produktivitas|kursus|skill|pendidikan)\b/, 'education'],
  [/\b(kreatif|konten|content|seni|art|craft|desain|design)\b/, 'art'],
  [/\b(jalan|wisata|liburan|travel|trip|lokasi)\b/, 'travel'],
  [/\b(belanja|shopping|lifestyle|shop)\b/, 'shopping'],
  [/\b(olahraga|sport|fitness|gym|hobi|badminton|jogging)\b/, 'sports'],
  [/\b(game|gaming|mabar|esport)\b/, 'game'],
  [/\b(ngobrol|mengobrol|chat|curhat|voice|diskusi)\b/, 'friends'],
  [/\b(ngopi|makan|kuliner|kafe|cafe|coffee|resto|restaurant)\b/, 'food'],
  [/\b(acara|event|kondangan|wisuda|gathering|seminar|konser)\b/, 'event'],
  [/\b(nonton|film|bioskop|foto|kamera|photography)\b/, 'camera'],
  [/\b(musik|music|karaoke|nyanyi|podcast)\b/, 'music'],
  [/\b(seni|art|craft|desain|design)\b/, 'art'],
  [/\b(hewan|peliharaan|pets|anjing|kucing)\b/, 'pets'],
  [/\b(belajar|pendidikan|education|tutor|sekolah)\b/, 'education'],
  [/\b(kendaraan|mobil|motor|transport|driver)\b/, 'vehicle'],
];

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export const resolveActivityCategoryIcon = (
  iconName: string,
  title: string,
  categoryId?: string,
): YukuIconName => {
  if (categoryId && categoryIdIcons[categoryId]) return categoryIdIcons[categoryId];

  const normalizedIcon = normalize(iconName);
  if (iconNameAliases[normalizedIcon]) return iconNameAliases[normalizedIcon];

  const normalizedTitle = title.toLowerCase().replace(/[_-]+/g, ' ');
  for (const [pattern, icon] of titlePatterns) {
    if (pattern.test(normalizedTitle)) return icon;
  }

  return 'activity';
};

/** One deterministic YUKU pictogram family shared by Home and Explore. */
const toYukuCategoryIcon = (name: YukuIconName): YukuCategoryIconName => {
  switch (name) {
    case 'education': return 'education';
    case 'shopping': return 'shopping';
    case 'game': return 'game';
    case 'travel': return 'travel';
    case 'art':
    case 'camera': return 'creative';
    case 'event': return 'event';
    case 'food': return 'food';
    case 'sports': return 'sports';
    case 'friends':
    case 'messages': return 'friends';
    default: return 'creative';
  }
};

/** The same nine-icon family is used on Home and Explore. */
export const renderActivityCategoryIcon = (
  iconName: string,
  title: string,
  className: string,
  categoryId?: string,
): ReactNode => (
  <YukuCategoryIcon
    name={toYukuCategoryIcon(resolveActivityCategoryIcon(iconName, title, categoryId))}
    className={className}
    title={title}
  />
);
