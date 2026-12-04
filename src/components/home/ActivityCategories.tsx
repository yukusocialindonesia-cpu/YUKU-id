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

  // Label beranda tetap memakai nama baru meskipun perangkat masih menyimpan cache kategori lama.
  // ID kategori tidak diubah agar layanan Talent dan riwayat booking tetap terhubung.
  const getHomepageCategoryTitle = (category: ActivityCategory) => {
    if (category.id === 'jalan-wisata') return 'Jalan & Wisata';
    if (category.id === 'ngopi-makan') return 'Ngopi & Makan';
    if (/^game online\\s*&\\s*mabar$/i.test(category.title.trim())) return 'Game & Mabar';
    return category.title;
  };

  // Sembunyikan kategori belajar/produktivitas hanya dari beranda.
  // Data kategori di Supabase tetap utuh dan halaman pencarian tidak terpengaruh.
  const homepageCategories = categories
    .filter((cat) => !/belajar|produktivitas|productivity|study|learning/i.test(`${cat.id} ${getHomepageCategoryTitle(cat)} ${cat.iconName}`))
    .slice(0, 8);



  return (
    <section className="relative w-full bg-transparent pt-4 pb-6 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center sm:mb-5">
          <h2 className="text-[18px] font-extrabold tracking-[-0.035em] text-[#48118A] sm:text-2xl">
            Pilih Aktivitas
          </h2>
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
                  {renderActivityCategoryIcon(cat.iconName, cat.title, 'h-4 w-4 stroke-[2.2] sm:h-6 sm:w-6')}
                </span>
                <span className="flex h-8 w-full items-center justify-center break-words text-[9px] font-bold leading-[1.15] text-[#48118A] sm:h-auto sm:min-h-10 sm:text-xs">
                  {getHomepageCategoryTitle(cat)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
