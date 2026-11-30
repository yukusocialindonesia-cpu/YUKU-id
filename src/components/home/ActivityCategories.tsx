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

  const getIcon = (iconName: string, title: string) => {
    const key = `${iconName} ${title}`.toLowerCase();
    const iconClass = "h-[21px] w-[21px] stroke-[2.1]";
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
    <section className="relative w-full bg-transparent py-4 sm:py-8">\n      <style>{`\n        @keyframes yuku-activity-pulse {\n          0%, 100% { transform: scale(1); box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 3px 8px rgba(102,30,200,.10); }\n          50% { transform: scale(1.055); box-shadow: inset 0 1px 0 rgba(255,255,255,.98), 0 5px 14px rgba(102,30,200,.22), 0 0 0 4px rgba(174,130,239,.10); }\n        }\n        .activity-icon-pulse { animation: yuku-activity-pulse 2.8s ease-in-out infinite; will-change: transform; }\n        @media (prefers-reduced-motion: reduce) { .activity-icon-pulse { animation: none; } }\n      `}</style>
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-end justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#661EC8]">
              TEMAN AKTIVITAS
            </span>
            <h2 className="text-[20px] font-black tracking-[-0.055em] text-[#28133D] sm:text-2xl">
              Pilihan Aktivitas
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#81758E] sm:text-sm">
              Pilih aktivitas, temukan teman yang cocok.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-label="Memuat kategori teman">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-[76px] animate-pulse rounded-2xl border border-[#661EC8]/10 bg-white sm:h-[88px]" />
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
        ) : categories.length === 0 ? (
          <div className="rounded-2xl border border-[#661EC8]/15 bg-white px-4 py-5 text-center text-xs text-slate-600">
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div
            className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6"
            aria-label="Pilihan aktivitas"
          >
            {categories.map((cat, index) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className="group flex min-h-[76px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-[#E9DDF8] bg-white px-2 py-2.5 text-center text-[#4F169D] shadow-[0_3px_12px_rgba(79,22,157,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A978FF] hover:shadow-[0_8px_18px_rgba(79,22,157,0.10)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[88px] sm:rounded-[20px]"
              >
                <span className="activity-icon-pulse relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-gradient-to-br from-[#F5ECFF] via-[#EDE0FF] to-[#E4D2FF] text-[#651BC4] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_3px_8px_rgba(102,30,200,0.10)] ring-1 ring-[#DCC5FA]/70 transition-colors duration-200 group-hover:from-[#EEDFFF] group-hover:to-[#DCC4FF] sm:h-11 sm:w-11" style={{ animationDelay: `${(index % 6) * 180}ms` }}>
                  {getIcon(cat.iconName, cat.title)}
                </span>
                <span className="line-clamp-2 w-full break-words text-[10px] font-bold leading-tight text-[#38234B] sm:text-xs">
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
