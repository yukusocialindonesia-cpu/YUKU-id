import type { ReactNode } from 'react';
import { YukuIcon, type YukuIconName } from '../components/common/YukuIcon';

/** One consistent YUKU pictogram family shared by Home, Explore and service discovery. */
export const renderActivityCategoryIcon = (
  iconName: string,
  title: string,
  className: string,
): ReactNode => {
  const key = `${iconName} ${title}`.toLowerCase().replace(/[_-]+/g, ' ');
  let name: YukuIconName = 'activity';

  if (/travel|jalan|wisata|liburan|trip|location|map|lokasi/.test(key)) name = 'travel';
  else if (/food|makan|kuliner|coffee|cafe|resto|restaurant|utensil|ngopi/.test(key)) name = 'food';
  else if (/game|gaming|esport|mabar/.test(key)) name = 'game';
  else if (/music|musik|karaoke|konser|sing|nyanyi|vocal|podcast|headphone|audio/.test(key)) name = 'music';
  else if (/sport|olahraga|fitness|gym|workout/.test(key)) name = 'sports';
  else if (/photo|foto|kamera|photography|film|movie|bioskop|nonton|cinema|konten/.test(key)) name = 'camera';
  else if (/art|seni|craft|kreatif|design|desain/.test(key)) name = 'art';
  else if (/pet|hewan|anjing|kucing/.test(key)) name = 'pets';
  else if (/bike|sepeda|cycling|driver|transport|kendaraan|mobil/.test(key)) name = 'vehicle';
  else if (/book|buku|belajar|study|diskusi|education|pendidikan|tutor|work|profesional|career|bisnis/.test(key)) name = 'education';
  else if (/shop|belanja|shopping|gift|hadiah|surprise/.test(key)) name = 'payment';
  else if (/date|romantic|love|pasangan/.test(key)) name = 'favorite';
  else if (/online|virtual|stream|digital|friend|teman|komunitas|community|social|chat|curhat|ngobrol|conversation/.test(key)) name = 'friends';

  return <YukuIcon name={name} className={className} variant="plain" />;
};
