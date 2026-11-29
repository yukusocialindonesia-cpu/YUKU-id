import React, { useEffect, useState } from 'react';
import { Coffee, ShoppingBag, Film, Sparkles, Users, MessageCircle, RefreshCw, AlertCircle } from 'lucide-react';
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

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'Coffee':
      case 'utensils':
        return <Coffee className="h-4 w-4" />;
      case 'ShoppingBag':
        return <ShoppingBag className="h-4 w-4" />;
      case 'Film':
        return <Film className="h-4 w-4" />;
      case 'Sparkles':
        return <Sparkles className="h-4 w-4" />;
      case 'Users':
        return <Users className="h-4 w-4" />;
      case 'MessageCircle':
        return <MessageCircle className="h-4 w-4" />;
      default:
        return <Coffee className="h-4 w-4" />;
    }
  };

  const railClass = 'flex gap-2.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-1.5 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

  return (
    <section className="relative w-full border-y border-[#6C1DC9]/[0.06] bg-white/65 py-3 sm:border-0 sm:bg-transparent sm:py-7">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="mb-0.5 block text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#6C1DC9]">
              TEMAN AKTIVITAS
            </span>
            <h2 className="text-[17px] font-extrabold tracking-[-0.04em] text-[#3D1174] sm:text-2xl">
              Pilihan Aktivitas
            </h2>
            <p className="mt-0.5 text-[10px] text-slate-500 sm:text-sm">
              Pilih aktivitas, temukan teman yang cocok.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[#6C1DC9]/[0.07] px-2.5 py-1 text-[9px] font-bold text-[#6C1DC9] sm:text-xs">
            Geser
          </span>
        </div>

        {loading ? (
          <div className={railClass} aria-label="Memuat kategori teman">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-[78px] w-[90px] shrink-0 animate-pulse rounded-[18px] border border-[#6C1DC9]/10 bg-white sm:w-[104px]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#6C1DC9]/15 bg-white p-4 text-xs text-[#6C1DC9]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadCategories()}
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#6C1DC9] px-3 py-1.5 font-bold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : categories.length === 0 ? (
          <div className="rounded-2xl border border-[#6C1DC9]/10 bg-white px-4 py-5 text-center text-xs text-slate-600">
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div className={railClass}>
            {categories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className="group flex min-h-[80px] w-[90px] shrink-0 snap-start flex-col items-center justify-center gap-1.5 rounded-[18px] border border-[#6C1DC9]/10 bg-white px-2 py-2 text-center text-[#6C1DC9] shadow-[0_6px_16px_rgba(61,17,116,0.06)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-[#6C1DC9]/30 hover:shadow-[0_10px_22px_rgba(108,29,201,0.12)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9]/30 motion-reduce:transform-none sm:min-h-[88px] sm:w-[104px] sm:gap-2 sm:rounded-2xl sm:py-3"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#6C1DC9] to-[#8B5CF6] text-white shadow-[0_5px_12px_rgba(108,29,201,0.2)] sm:h-9 sm:w-9">
                  {getIcon(cat.iconName)}
                </span>
                <span className="line-clamp-2 text-[10px] font-extrabold leading-tight text-[#3D1174] sm:text-[11px]">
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
