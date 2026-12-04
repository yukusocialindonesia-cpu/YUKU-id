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
  if (/jalan(?:-jalan)?\s*&?\s*wisata/.test(title.toLowerCase())) return <MapPin className={className} strokeWidth={2} />;
  if (/ngopi\s*&?\s*makan(?:\s+bersama)?/.test(title.toLowerCase())) return <Coffee className={className} strokeWidth={2} />;
  if (/kreatif\s*&?\s*konten/.test(title.toLowerCase())) return <Camera className={className} strokeWidth={2} />;
  if (/food|makan|kuliner|coffee|cafe|resto|restaurant|utensil/.test(key)) return <Utensils className={className} strokeWidth={2} />;
  if (/shop|belanja|shopping/.test(key)) return <ShoppingBag className={className} strokeWidth={2} />;
  if (/film|movie|bioskop|nonton|cinema/.test(key)) return <Film className={className} strokeWidth={2} />;
  if (/game|gaming|esport/.test(key)) return <Gamepad2 className={className} strokeWidth={2} />;
  if (/music|musik|karaoke|konser/.test(key)) return <Music2 className={className} strokeWidth={2} />;
  if (/sport|olahraga|fitness|gym|workout/.test(key)) return <Dumbbell className={className} strokeWidth={2} />;
  if (/travel|jalan|wisata|liburan|trip/.test(key)) return <Plane className={className} strokeWidth={2} />;
  if (/photo|foto|kamera|photography/.test(key)) return <Camera className={className} strokeWidth={2} />;
  if (/book|buku|belajar|study|diskusi/.test(key)) return <BookOpen className={className} strokeWidth={2} />;
  if (/chat|curhat|ngobrol|conversation/.test(key)) return <MessageCircle className={className} strokeWidth={2} />;
  if (/friend|teman|komunitas|community|social/.test(key)) return <Users className={className} strokeWidth={2} />;
  if (/date|romantic|love|pasangan/.test(key)) return <Heart className={className} strokeWidth={2} />;
  if (/art|seni|craft|kreatif|design/.test(key)) return <Palette className={className} strokeWidth={2} />;
  if (/walk|jalan kaki|hiking|outdoor/.test(key)) return <Footprints className={className} strokeWidth={2} />;
  if (/online|virtual|stream|digital/.test(key)) return <Monitor className={className} strokeWidth={2} />;
  if (/work|profesional|career|bisnis/.test(key)) return <BriefcaseBusiness className={className} strokeWidth={2} />;
  if (/gift|hadiah|surprise/.test(key)) return <Gift className={className} strokeWidth={2} />;
  if (/pet|hewan|anjing|kucing/.test(key)) return <PawPrint className={className} strokeWidth={2} />;
  if (/bike|sepeda|cycling/.test(key)) return <Bike className={className} strokeWidth={2} />;
  if (/party|pesta|event|acara/.test(key)) return <PartyPopper className={className} strokeWidth={2} />;
  if (/sing|nyanyi|vocal|podcast/.test(key)) return <MicVocal className={className} strokeWidth={2} />;
  if (/headphone|audio/.test(key)) return <Headphones className={className} strokeWidth={2} />;
  if (/coffee|kopi/.test(key)) return <Coffee className={className} strokeWidth={2} />;
  if (/sparkle|beauty|cantik|makeup|salon/.test(key)) return <Sparkles className={className} strokeWidth={2} />;
  if (/location|map|lokasi/.test(key)) return <MapPin className={className} strokeWidth={2} />;
  return <Sparkles className={className} strokeWidth={2} />;
};
