import type { ReactNode } from 'react';
import {
  Bike, BookOpen, BriefcaseBusiness, Camera, Coffee, Dumbbell, Film,
  Footprints, Gamepad2, Gift, Headphones, Heart, MapPin, MessageCircle,
  MicVocal, Monitor, Music2, Palette, PartyPopper, PawPrint, Plane,
  ShoppingBag, Sparkles, Utensils, Users,
} from 'lucide-react';

/**
 * Shared activity-category icon mapping for Home and Explore.
 * Keep the category matching rules in one place so both pages stay consistent.
 */
export const renderActivityCategoryIcon = (
  iconName: string,
  title: string,
  className: string,
): ReactNode => {
  const key = `${iconName} ${title}`.toLowerCase();
  // Homepage activity-category icon overrides requested for these exact categories.
  if (/jalan(?:-jalan)?\s*&?\s*wisata/.test(title.toLowerCase())) return <MapPin className={className} />;
  if (/ngopi\s*&?\s*makan(?:\s+bersama)?/.test(title.toLowerCase())) return <Coffee className={className} />;
  if (/kreatif\s*&?\s*konten/.test(title.toLowerCase())) return <Camera className={className} />;
  if (/food|makan|kuliner|coffee|cafe|resto|restaurant|utensil/.test(key)) return <Utensils className={className} />;
  if (/shop|belanja|shopping/.test(key)) return <ShoppingBag className={className} />;
  if (/film|movie|bioskop|nonton|cinema/.test(key)) return <Film className={className} />;
  if (/game|gaming|esport/.test(key)) return <Gamepad2 className={className} />;
  if (/music|musik|karaoke|konser/.test(key)) return <Music2 className={className} />;
  if (/sport|olahraga|fitness|gym|workout/.test(key)) return <Dumbbell className={className} />;
  if (/travel|jalan|wisata|liburan|trip/.test(key)) return <Plane className={className} />;
  if (/photo|foto|kamera|photography/.test(key)) return <Camera className={className} />;
  if (/book|buku|belajar|study|diskusi/.test(key)) return <BookOpen className={className} />;
  if (/chat|curhat|ngobrol|conversation/.test(key)) return <MessageCircle className={className} />;
  if (/friend|teman|komunitas|community|social/.test(key)) return <Users className={className} />;
  if (/date|romantic|love|pasangan/.test(key)) return <Heart className={className} />;
  if (/art|seni|craft|kreatif|design/.test(key)) return <Palette className={className} />;
  if (/walk|jalan kaki|hiking|outdoor/.test(key)) return <Footprints className={className} />;
  if (/online|virtual|stream|digital/.test(key)) return <Monitor className={className} />;
  if (/work|profesional|career|bisnis/.test(key)) return <BriefcaseBusiness className={className} />;
  if (/gift|hadiah|surprise/.test(key)) return <Gift className={className} />;
  if (/pet|hewan|anjing|kucing/.test(key)) return <PawPrint className={className} />;
  if (/bike|sepeda|cycling/.test(key)) return <Bike className={className} />;
  if (/party|pesta|event|acara/.test(key)) return <PartyPopper className={className} />;
  if (/sing|nyanyi|vocal|podcast/.test(key)) return <MicVocal className={className} />;
  if (/headphone|audio/.test(key)) return <Headphones className={className} />;
  if (/coffee|kopi/.test(key)) return <Coffee className={className} />;
  if (/sparkle|beauty|cantik|makeup|salon/.test(key)) return <Sparkles className={className} />;
  if (/location|map|lokasi/.test(key)) return <MapPin className={className} />;
  return <Sparkles className={className} />;
};
