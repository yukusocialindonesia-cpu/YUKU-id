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



  return (
    <section className="relative w-full bg-transparent py-4 sm:py-8">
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
            {categories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className="group flex min-h-[76px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-[#E9DDF8] bg-white px-2 py-2.5 text-center text-[#4F169D] shadow-[0_3px_12px_rgba(79,22,157,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A978FF] hover:shadow-[0_8px_18px_rgba(79,22,157,0.10)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[88px] sm:rounded-[20px]"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F2EAFE] text-[#661EC8] transition-colors group-hover:bg-[#E8D9FF] sm:h-9 sm:w-9">
                  {getIcon(cat.iconName)}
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
