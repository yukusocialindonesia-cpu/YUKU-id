import React, { useEffect, useState } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import { fetchCategoriesFromSupabase, getCachedActivityCategories } from '../../utils/supabaseMarketplace';
import { YukuCategoryIcon, type YukuCategoryIconName } from '../common/YukuIcon';

interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>(() => getCachedActivityCategories());
  const [loading, setLoading] = useState(() => getCachedActivityCategories().length === 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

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

  // Sembilan kategori resmi Beranda: urutan dan label tidak bergantung pada urutan baris Supabase.
  // Pencocokan memakai ID lama atau judul agar cache perangkat lama tetap kompatibel.
  const officialHomepageCategories = [
    { key: 'belajar-produktivitas', title: 'Belajar & Produktivitas', match: (c: ActivityCategory) => c.id === 'belajar-produktivitas' || /belajar.*produktivitas|produktivitas.*belajar/i.test(c.title) },
    { key: 'belanja-lifestyle', title: 'Belanja & Lifestyle', match: (c: ActivityCategory) => c.id === 'belanja-lifestyle' || /belanja.*lifestyle|lifestyle.*belanja/i.test(c.title) },
    { key: 'game-online-mabar', title: 'Game & Mabar', match: (c: ActivityCategory) => ['game-online-mabar', 'game-mabar'].includes(c.id) || /game.*mabar|mabar.*game/i.test(c.title) },
    { key: 'jalan-wisata', title: 'Jalan & Wisata', match: (c: ActivityCategory) => c.id === 'jalan-wisata' || /jalan.*wisata|wisata.*jalan/i.test(c.title) },
    { key: 'kreatif-konten', title: 'Kreatif & Konten', match: (c: ActivityCategory) => c.id === 'kreatif-konten' || /kreatif.*konten|konten.*kreatif/i.test(c.title) },
    { key: 'menghadiri-acara', title: 'Menghadiri Acara', match: (c: ActivityCategory) => ['menghadiri-acara', 'hadir-acara'].includes(c.id) || /menghadiri acara|hadir acara/i.test(c.title) },
    { key: 'ngopi-makan', title: 'Ngopi & Makan', match: (c: ActivityCategory) => c.id === 'ngopi-makan' || /ngopi.*makan|makan.*ngopi/i.test(c.title) },
    { key: 'olahraga-hobi', title: 'Olahraga & Hobi', match: (c: ActivityCategory) => c.id === 'olahraga-hobi' || /olahraga.*hobi|hobi.*olahraga/i.test(c.title) },
    { key: 'teman-mengobrol', title: 'Teman Mengobrol', match: (c: ActivityCategory) => c.id === 'teman-mengobrol' || /teman mengobrol|teman ngobrol/i.test(c.title) },
  ];

  // Custom category pictograms share the navbar's visual language without reusing its glyphs.
  const getCategoryIconName = (category: ActivityCategory): YukuCategoryIconName => {
    const title = category.title.toLowerCase();
    if (title.startsWith('belajar')) return 'learning';
    if (title.startsWith('belanja')) return 'shopping';
    if (title.startsWith('game')) return 'gaming';
    if (title.startsWith('jalan')) return 'travel';
    if (title.startsWith('kreatif')) return 'creative';
    if (title.startsWith('menghadiri')) return 'event';
    if (title.startsWith('ngopi')) return 'food';
    if (title.startsWith('olahraga')) return 'sports';
    return 'conversation';
  };

  const homepageCategories = officialHomepageCategories
    .map((official) => {
      const category = categories.find(official.match);
      return category ? { ...category, title: official.title } : null;
    })
    .filter((category): category is ActivityCategory => category !== null);

  return (
    <section className="yuku-home-activity-categories relative w-full bg-transparent pt-2 pb-4 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center sm:mb-5">
          <h2 className="text-[18px] font-extrabold tracking-[-0.035em] text-[#24212A] sm:text-2xl">
            Pilih Aktivitas
          </h2>
        </div>

        {loading ? (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6" aria-label="Memuat kategori teman">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
              <div key={i} className="h-[100px] animate-pulse rounded-2xl border border-[#E7E7EB] bg-white sm:h-[100px]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E7E7EB] bg-white p-4 text-xs text-[#661EC8]">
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
          <div className="rounded-2xl border border-[#E7E7EB] bg-white px-4 py-5 text-center text-xs text-slate-600">
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div
            className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6"
            aria-label="Pilihan aktivitas"
          >
            {homepageCategories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => { setSelectedCategoryId(cat.id); onSelectCategory(cat.id); }}
                className={selectedCategoryId === cat.id ? 'group flex min-h-[100px] h-auto w-full flex-col items-center justify-start gap-1.5 rounded-[17px] border border-[#DCC8F4] bg-[#F2EEF7] px-2 py-2 text-center text-[#4F129B] shadow-[0_4px_12px_rgba(79,22,157,0.10)] transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-1 sm:h-[100px] sm:min-h-[100px] sm:rounded-[20px]' : 'group flex min-h-[100px] h-auto w-full flex-col items-center justify-start gap-1.5 rounded-[17px] border border-[#E7E7EB] bg-white px-2 py-2 text-center text-[#292333] shadow-[0_2px_9px_rgba(41,35,51,0.035)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#F7F7F8] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-1 sm:h-[100px] sm:min-h-[100px] sm:rounded-[20px]'}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px] bg-[#F2EEF7] text-[#6819C8] transition-transform duration-200 group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
                  <YukuCategoryIcon name={getCategoryIconName(cat)} className="h-[21px] w-[21px] shrink-0 transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none" title={cat.title} />
                </span>
                <span className={selectedCategoryId === cat.id ? "line-clamp-2 flex min-h-8 h-auto w-full items-center justify-center break-words text-[11px] font-extrabold leading-[1.25] text-[#4F129B] transition-all duration-200 sm:h-10 sm:text-xs" : "line-clamp-2 flex min-h-8 h-auto w-full items-center justify-center break-words text-[11px] font-bold tracking-[-0.02em] leading-[1.25] text-[#292333] transition-all duration-200 group-hover:font-extrabold group-hover:text-[#4F129B] sm:h-10 sm:text-xs"}>
                  {getHomepageCategoryTitle(cat)}
                </span>
                <span aria-hidden="true" className={selectedCategoryId === cat.id ? "mt-auto h-[3px] w-3 rounded-full bg-[#6819C8] transition-all duration-200 motion-reduce:transition-none" : "mt-auto h-[3px] w-0 rounded-full bg-transparent transition-all duration-200 group-hover:w-3 group-active:w-3 motion-reduce:transition-none"} />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
