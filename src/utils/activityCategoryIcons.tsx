import type { ReactNode } from 'react';
import { YukuIcon, type YukuIconName } from '../components/common/YukuIcon';

/** Shared original YUKU activity pictograms for Home and Explore. */
export const renderActivityCategoryIcon = (
  iconName: string,
  title: string,
  className: string,
): ReactNode => {
  const key = `${iconName} ${title}`.toLowerCase();
  let name: YukuIconName = 'friends';
  if (/jalan(?:-jalan)?\s*&?\s*wisata/.test(title.toLowerCase()) || /travel|jalan|wisata|liburan|trip|location|map|lokasi/.test(key)) name = 'travel';
  else if (/ngopi\s*&?\s*makan(?:\s+bersama)?/.test(title.toLowerCase()) || /food|makan|kuliner|coffee|cafe|resto|restaurant|utensil/.test(key)) name = 'food';
  else if (/kreatif\s*&?\s*konten/.test(title.toLowerCase()) || /photo|foto|kamera|photography|film|movie|bioskop|nonton|cinema/.test(key)) name = 'camera';
  else if (/game|gaming|esport/.test(key)) name = 'game';
  else if (/music|musik|karaoke|konser|sing|nyanyi|vocal|podcast|headphone|audio/.test(key)) name = 'music';
  else if (/sport|olahraga|fitness|gym|workout/.test(key)) name = 'sports';
  else if (/art|seni|craft|kreatif|design/.test(key)) name = 'art';
  else if (/online|virtual|stream|digital|friend|teman|komunitas|community|social|chat|curhat|ngobrol|conversation/.test(key)) name = 'friends';
  else if (/book|buku|belajar|study|diskusi|work|profesional|career|bisnis/.test(key)) name = 'professional';
  else if (/shop|belanja|shopping|gift|hadiah|surprise/.test(key)) name = 'payment';
  else if (/date|romantic|love|pasangan/.test(key)) name = 'favorite';
  else if (/pet|hewan|anjing|kucing|bike|sepeda|cycling|party|pesta|event|acara|sparkle|beauty|cantik|makeup|salon/.test(key)) name = 'activity';
  return <YukuIcon name={name} className={className} variant="plain" />;
};
