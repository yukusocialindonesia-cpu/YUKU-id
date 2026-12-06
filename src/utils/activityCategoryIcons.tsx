import type { ReactNode } from 'react';
import {
  YukuCategoryIcon,
  type YukuCategoryIconName,
} from '../components/common/YukuIcon';

const categoryIdIcons: Record<string, YukuCategoryIconName> = {
  'jalan-wisata': 'travel',
  'belanja-lifestyle': 'shopping',
  'aktivitas-sosial': 'sports',
  'belajar-produktivitas': 'learning',
  'kreatif-konten': 'creative',
  'olahraga-hobi': 'sports',
  'teman-mengobrol': 'conversation',
  'menghadiri-acara': 'event',
  'game-online-mabar': 'gaming',
  'ngobrol-online': 'conversation',
  'ngopi-makan': 'food',
  'hadir-acara': 'event',
  // Legacy IDs retained for cached devices and historical category records.
  'jalan-belanja': 'travel',
  'nonton-film': 'creative',
};

const titlePatterns: Array<[RegExp, YukuCategoryIconName]> = [
  [/\b(belajar|produktivitas|kursus|skill|pendidikan)\b/, 'learning'],
  [/\b(kreatif|konten|content|seni|art|craft|desain|design|nonton|film|bioskop|foto|kamera|photography)\b/, 'creative'],
  [/\b(jalan|wisata|liburan|travel|trip|lokasi)\b/, 'travel'],
  [/\b(belanja|shopping|lifestyle|shop)\b/, 'shopping'],
  [/\b(olahraga|sport|fitness|gym|hobi|badminton|jogging)\b/, 'sports'],
  [/\b(game|gaming|mabar|esport)\b/, 'gaming'],
  [/\b(ngobrol|mengobrol|chat|curhat|voice|diskusi|teman)\b/, 'conversation'],
  [/\b(ngopi|makan|kuliner|kafe|cafe|coffee|resto|restaurant)\b/, 'food'],
  [/\b(acara|event|kondangan|wisuda|gathering|seminar|konser)\b/, 'event'],
];

export const resolveActivityCategoryIcon = (
  iconName: string,
  title: string,
  categoryId?: string,
): YukuCategoryIconName => {
  // Admin's configured icon is authoritative when it maps to the YUKU pictogram set.
  const icon = iconName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (['game', 'gamepad', 'gamepad2'].includes(icon)) return 'gaming';
  if (['shopping', 'shoppingbag', 'shoppingcart'].includes(icon)) return 'shopping';
  if (['map', 'mappin', 'mappinned', 'travel'].includes(icon)) return 'travel';
  if (['coffee', 'food', 'utensils'].includes(icon)) return 'food';
  if (['calendar', 'calendarcheck', 'ticket', 'event', 'sparkles'].includes(icon)) return 'event';
  if (['dumbbell', 'trophy', 'sports', 'users'].includes(icon)) return 'sports';
  if (['graduationcap', 'education', 'book', 'bookopen'].includes(icon)) return 'learning';
  if (['camera', 'image', 'palette', 'brush'].includes(icon)) return 'creative';
  if (['friends', 'messagesquare', 'messagecircle', 'chat'].includes(icon)) return 'conversation';

  const normalized = title.toLowerCase().replace(/[_-]+/g, ' ');
  for (const [pattern, resolvedIcon] of titlePatterns) {
    if (pattern.test(normalized)) return resolvedIcon;
  }

  if (categoryId && categoryIdIcons[categoryId]) return categoryIdIcons[categoryId];
  return 'conversation';
};

// Sembilan kategori resmi Beranda. Keep these keys for cached category compatibility.
const MASCOT_CATEGORY_KEYS = new Set<string>([
  'belajar-produktivitas',
  'belanja-lifestyle',
  'game-online-mabar',
  'jalan-wisata',
  'kreatif-konten',
  'menghadiri-acara',
  'ngopi-makan',
  'olahraga-hobi',
  'teman-mengobrol',
]);

export const hasActivityCategoryMascot = (categoryKey?: string): boolean =>
  !!categoryKey && MASCOT_CATEGORY_KEYS.has(categoryKey);

/** Android Beranda now uses one crisp vector pictogram family for all nine categories.
 * Legacy PNG files remain in place for compatibility with older references.
 */
const mascotIconNames: Record<string, YukuCategoryIconName> = {
  'belajar-produktivitas': 'learning',
  'belanja-lifestyle': 'shopping',
  'game-online-mabar': 'gaming',
  'jalan-wisata': 'travel',
  'kreatif-konten': 'creative',
  'menghadiri-acara': 'event',
  'ngopi-makan': 'food',
  'olahraga-hobi': 'sports',
  'teman-mengobrol': 'conversation',
};

export const renderActivityCategoryMascot = (
  categoryKey: string,
  className: string,
): ReactNode => (
  <YukuCategoryIcon
    name={mascotIconNames[categoryKey] ?? 'conversation'}
    className={className}
  />
);

/** Activity categories use the same solid YUKU pictogram family and purple treatment. */
export const renderActivityCategoryIcon = (
  iconName: string,
  title: string,
  className: string,
  categoryId?: string,
): ReactNode => (
  <YukuCategoryIcon
    name={resolveActivityCategoryIcon(iconName, title, categoryId)}
    className={className}
    title={title}
  />
);
