import React, { useEffect, useState } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import { fetchCategoriesFromSupabase, getCachedActivityCategories } from '../../utils/supabaseMarketplace';
import { renderActivityCategoryIcon } from '../../utils/activityCategoryIcons';

interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>(() => getCachedActivityCategories());
  const [loading, setLoading] = useState(() => getCachedActivityCategories().length === 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCategories = async () => {
    // Keep cached categories visible while Supabase refreshes in the background.
    if (getCachedActivityCategories().length === 0) setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCategoriesFromSupabase();
      setCategories(data);
    } catch (err: any) {
      if (getCachedActivityCategories().length === 0) setErrorMsg(err.message || 'Gagal memuat kategori teman.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCategories();
  }, []);

  // Sembunyikan kategori belajar/produktivitas hanya dari beranda.
  // Data kategori di Supabase tetap utuh dan halaman pencarian tidak terpengaruh.
  const homepageCategories = categories
    .filter((cat) => !/belajar|produktivitas|productivity|study|learning/i.test(`${cat.id} ${cat.title} ${cat.iconName}`))
    .slice(0, 8);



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
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-4 sm:gap-4" aria-label="Memuat kategori teman">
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
                className="group relative flex min-h-[94px] w-full flex-col items-center justify-center gap-2 rounded-[20px] border border-white/80 bg-gradient-to-br from-white via-[#FBF7FF] to-[#F0E4FF] px-1.5 py-3 text-center text-[#48118A] shadow-[0_5px_0_#D8C3F0,0_8px_16px_rgba(72,17,138,0.12)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_7px_0_#D8C3F0,0_13px_20px_rgba(72,17,138,0.16)] active:translate-y-[3px] active:shadow-[0_2px_0_#D8C3F0,0_4px_8px_rgba(72,17,138,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DCB]/40 sm:min-h-[112px] sm:rounded-[22px]"
              >
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6C1DCB] via-[#8535D5] to-[#F06B9B] text-white shadow-[0_4px_0_#54209A,0_7px_12px_rgba(108,29,203,.22)] ring-1 ring-white/80 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:brightness-110 sm:h-12 sm:w-12">
                  {renderActivityCategoryIcon(cat.iconName, cat.title, 'h-4 w-4 stroke-[2.2] sm:h-6 sm:w-6')}
                </span>
                <span className="flex min-h-8 w-full items-center justify-center break-words text-[10px] font-extrabold leading-tight text-[#48118A] sm:min-h-9 sm:text-xs">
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
