import React, { useEffect, useState } from 'react';
import { Coffee, ShoppingBag, Film, Sparkles, Users, MessageCircle, Utensils, Gamepad2, Music2, Dumbbell, MapPin, BookOpen, Camera, Heart, Plane, Palette, Footprints, Monitor, BriefcaseBusiness, Gift, PawPrint, Bike, PartyPopper, Headphones, MicVocal, RefreshCw, AlertCircle } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import { fetchCategoriesFromSupabase } from '../../utils/supabaseMarketplace';

interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCategories = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCategoriesFromSupabase();
      setCategories(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat kategori teman.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCategories();
  }, []);

  // Sembunyikan kategori belajar/produktivitas hanya dari beranda.
  // Data kategori di Supabase tetap utuh dan halaman pencarian tidak terpengaruh.
  const homepageCategories = categories.filter((cat) =>
    !/belajar|produktivitas|productivity|study|learning/i.test(`${cat.id} ${cat.title} ${cat.iconName}`)
  );

  const getIcon = (iconName: string, title: string) => {
    const key = `${iconName} ${title}`.toLowerCase();
    const iconClass = "h-4 w-4 stroke-[2.2] sm:h-6 sm:w-6";
    if (/food|makan|kuliner|coffee|cafe|resto|restaurant|utensil/.test(key)) return <Utensils className={iconClass} />;
    if (/shop|belanja|shopping/.test(key)) return <ShoppingBag className={iconClass} />;
    if (/film|movie|bioskop|nonton|cinema/.test(key)) return <Film className={iconClass} />;
    if (/game|gaming|esport/.test(key)) return <Gamepad2 className={iconClass} />;
    if (/music|musik|karaoke|konser/.test(key)) return <Music2 className={iconClass} />;
    if (/sport|olahraga|fitness|gym|workout/.test(key)) return <Dumbbell className={iconClass} />;
    if (/travel|jalan|wisata|liburan|trip/.test(key)) return <Plane className={iconClass} />;
    if (/photo|foto|kamera|photography/.test(key)) return <Camera className={iconClass} />;
    if (/book|buku|belajar|study|diskusi/.test(key)) return <BookOpen className={iconClass} />;
    if (/chat|curhat|ngobrol|conversation/.test(key)) return <MessageCircle className={iconClass} />;
    if (/friend|teman|komunitas|community|social/.test(key)) return <Users className={iconClass} />;
    if (/date|romantic|love|pasangan/.test(key)) return <Heart className={iconClass} />;
    if (/art|seni|craft|kreatif|design/.test(key)) return <Palette className={iconClass} />;
    if (/walk|jalan kaki|hiking|outdoor/.test(key)) return <Footprints className={iconClass} />;
    if (/online|virtual|stream|digital/.test(key)) return <Monitor className={iconClass} />;
    if (/work|profesional|career|bisnis/.test(key)) return <BriefcaseBusiness className={iconClass} />;
    if (/gift|hadiah|surprise/.test(key)) return <Gift className={iconClass} />;
    if (/pet|hewan|anjing|kucing/.test(key)) return <PawPrint className={iconClass} />;
    if (/bike|sepeda|cycling/.test(key)) return <Bike className={iconClass} />;
    if (/party|pesta|event|acara/.test(key)) return <PartyPopper className={iconClass} />;
    if (/sing|nyanyi|vocal|podcast/.test(key)) return <MicVocal className={iconClass} />;
    if (/headphone|audio/.test(key)) return <Headphones className={iconClass} />;
    if (/coffee|kopi/.test(key)) return <Coffee className={iconClass} />;
    if (/sparkle|beauty|cantik|makeup|salon/.test(key)) return <Sparkles className={iconClass} />;
    if (/location|map|lokasi/.test(key)) return <MapPin className={iconClass} />;
    return <Sparkles className={iconClass} />;
  };

  return (
    <section className="relative w-full bg-transparent py-3 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <span className="mb-0.5 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#6C1DCB]">
              TEMAN AKTIVITAS
            </span>
            <h2 className="text-[18px] font-extrabold tracking-[-0.045em] text-[#28133D] sm:text-2xl">
              Pilihan Aktivitas
            </h2>
            <p className="mt-0.5 hidden text-[13px] leading-relaxed text-[#81758E] sm:block sm:text-sm">
              Pilih aktivitas, temukan teman yang cocok.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6" aria-label="Memuat kategori teman">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-[84px] animate-pulse rounded-2xl border border-[#DCD3EA] bg-white sm:h-[88px]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#661EC8]/15 bg-white p-4 text-xs text-[#661EC8]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadCategories()}
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#661EC8] px-3 py-1.5 font-bold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : homepageCategories.length === 0 ? (
          <div className="rounded-2xl border border-[#661EC8]/15 bg-white px-4 py-5 text-center text-xs text-slate-600">
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div
            className="grid grid-cols-4 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6"
            aria-label="Pilihan aktivitas"
          >
            {homepageCategories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className="group flex min-h-[86px] w-full flex-col items-center justify-between rounded-2xl border border-[#E5D9F2] bg-white px-1 py-2 text-center text-[#48118A] shadow-[0_3px_10px_rgba(72,17,138,0.07)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6C1DCB]/35 hover:shadow-[0_8px_18px_rgba(72,17,138,0.12)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DCB]/35 sm:min-h-[88px] sm:rounded-[20px]"
              >
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6C1DCB] to-[#9B4DE0] text-white shadow-[0_4px_10px_rgba(108,29,203,.18)] ring-1 ring-[#6C1DCB]/15 transition-all duration-200 group-hover:brightness-110 sm:h-9 sm:w-9">
                  {getIcon(cat.iconName, cat.title)}
                </span>
                <span className="flex h-8 w-full items-center justify-center break-words text-[9px] font-bold leading-[1.15] text-[#48118A] sm:h-auto sm:min-h-10 sm:text-xs">
                  {cat.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
