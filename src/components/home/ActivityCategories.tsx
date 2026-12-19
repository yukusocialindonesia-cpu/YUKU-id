import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { m, useReducedMotion } from 'motion/react';
import { RefreshCw, AlertCircle, ArrowRight, Sparkles } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import { ActivityCategoryIconTile } from '../common/ActivityCategoryIconTile';
import '../../styles/activity-category-animations.css';
import { fetchCategoriesFromSupabase, getCachedActivityCategories } from '../../utils/supabaseMarketplace';
interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
  refreshKey?: number;
  onRefreshComplete?: (task: string, key: number) => void;
  onViewAll?: () => void;
  isActive?: boolean;
  isMobileViewport?: boolean;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory, refreshKey = 0, onRefreshComplete, onViewAll, isActive = true, isMobileViewport = false }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>(() => getCachedActivityCategories());
  const [loading, setLoading] = useState(() => getCachedActivityCategories().length === 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  // Mascots are Android-native only; mobile web and iOS retain the existing SVG icons.
  const isAndroidNative = Capacitor.getPlatform() === 'android';
  const isCompactHomepage = isAndroidNative || isMobileViewport;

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
    if (!isActive) return;
    void loadCategories().finally(() => {
      if (refreshKey > 0) onRefreshComplete?.('categories', refreshKey);
    });
  }, [isActive, refreshKey, onRefreshComplete]);

  // Category names always come from Supabase so Admin edits are reflected on every surface.
  const getHomepageCategoryTitle = (category: ActivityCategory) => category.title;

  // Sembilan kategori resmi Beranda: urutan dan label tidak bergantung pada urutan baris Supabase.
  // Pencocokan memakai ID lama atau judul agar cache perangkat lama tetap kompatibel.
  const officialHomepageCategories = [
    { key: 'belajar-produktivitas', title: 'Belajar & Produktivitas', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => c.id === 'belajar-produktivitas' || /belajar.*produktivitas|produktivitas.*belajar/i.test(c.title) },
    { key: 'belanja-lifestyle', title: 'Belanja & Lifestyle', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => c.id === 'belanja-lifestyle' || /belanja.*lifestyle|lifestyle.*belanja/i.test(c.title) },
    { key: 'game-online-mabar', title: 'Game & Mabar', isOnlineAvailable: true, isOfflineAvailable: false, match: (c: ActivityCategory) => ['game-online-mabar', 'game-mabar'].includes(c.id) || /game.*mabar|mabar.*game/i.test(c.title) },
    { key: 'jalan-wisata', title: 'Jalan & Wisata', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => c.id === 'jalan-wisata' || /jalan.*wisata|wisata.*jalan/i.test(c.title) },
    { key: 'kreatif-konten', title: 'Kreatif & Konten', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => c.id === 'kreatif-konten' || /kreatif.*konten|konten.*kreatif/i.test(c.title) },
    { key: 'menghadiri-acara', title: 'Menghadiri Acara', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => ['menghadiri-acara', 'hadir-acara'].includes(c.id) || /menghadiri acara|hadir acara/i.test(c.title) },
    { key: 'ngopi-makan', title: 'Ngopi & Makan', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => c.id === 'ngopi-makan' || /ngopi.*makan|makan.*ngopi/i.test(c.title) },
    { key: 'olahraga-hobi', title: 'Olahraga & Hobi', isOnlineAvailable: false, isOfflineAvailable: true, match: (c: ActivityCategory) => ['olahraga-hobi', 'aktivitas-sosial'].includes(c.id) || /olahraga.*hobi|hobi.*olahraga/i.test(c.title) },
    { key: 'teman-mengobrol', title: 'Teman Mengobrol', isOnlineAvailable: true, isOfflineAvailable: false, match: (c: ActivityCategory) => c.id === 'teman-mengobrol' || /teman mengobrol|teman ngobrol/i.test(c.title) },
  ];

  const homepageCategories = officialHomepageCategories.map((official) => {
    const category = categories.find(official.match);
    // Gunakan data Admin bila tersedia. Jika satu baris kategori belum termuat
    // (mis. cache lama atau konfigurasi Supabase belum sinkron), tampilkan
    // identitas kategori resmi agar grid Beranda tetap utuh 3x3.
    return category
      ? { ...category, iconCategoryId: official.key }
      : {
          id: official.key,
          title: official.title,
          description: '',
          iconName: official.key,
          examples: [],
          isOnlineAvailable: official.isOnlineAvailable,
          isOfflineAvailable: official.isOfflineAvailable,
          iconCategoryId: official.key,
        };
  });
  // Beranda selalu menampilkan tepat sembilan kategori resmi dalam urutan tetap.
  // Kategori tambahan dari konfigurasi Admin tetap tersedia di halaman Jelajahi.
  // Keep the Android homepage compact: show six primary categories; the full list remains on Jelajahi.
  const visibleHomepageCategories = isCompactHomepage ? homepageCategories.slice(0, 6) : homepageCategories;

  return (
    <section className="yuku-home-activity-categories yuku-home-categories relative w-full bg-transparent pt-2 pb-3 sm:py-5">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className={`yuku-home-activity-panel ${isCompactHomepage ? "yuku-android-activity-panel rounded-[26px] border border-[#EEE5FA] bg-white p-2.5 shadow-[0_6px_20px_rgba(77,35,130,0.07)]" : "rounded-[26px] border border-[#EEE5FA] bg-gradient-to-br from-white via-[#FCFAFF] to-[#F5EEFF] p-3 shadow-[0_8px_26px_rgba(77,35,130,0.09)]"} sm:rounded-[30px] sm:p-5`}>
          <div className={`${isCompactHomepage ? "mb-2.5" : "mb-3"} flex items-center justify-between gap-2 px-1 sm:mb-4 sm:px-2`}>
            <h2 className={`flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.035em] sm:text-2xl ${isAndroidNative ? "text-[#4F159B]" : "text-[#4F159B]"}`}>
              {!isAndroidNative && <Sparkles className="h-5 w-5 shrink-0 fill-[#F7C94B] text-[#F7C94B]" />}
              Pilih Aktivitas
            </h2>
            <button
              type="button"
              onClick={onViewAll}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] sm:px-3 sm:text-sm text-[#6819C8] hover:bg-[#EEE3FC]`}
            >
              Lihat Semua <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {loading && categories.length === 0 ? (
            <div
              className={`yuku-home-activity-skeleton grid grid-cols-3 ${isCompactHomepage ? "gap-1.5" : "gap-2"} sm:grid-cols-4 sm:gap-3 lg:grid-cols-6`}
              aria-label="Memuat kategori teman"
            >
              {Array.from({ length: isCompactHomepage ? 6 : 9 }, (_, index) => index + 1).map((i) => (
                <div key={i} className={`yuku-home-activity-skeleton-card flex ${isCompactHomepage ? "min-h-[53px] flex-row gap-1.5 px-1.5 py-1" : "min-h-[112px] flex-col gap-3 px-2 py-3"} animate-pulse items-center justify-center rounded-2xl border border-[#F0EAF7] bg-white sm:min-h-[124px]`}>
                  <span className={`${isCompactHomepage ? "h-9 w-9" : "h-12 w-12"} rounded-2xl bg-[#F1E8FF]`} />
                  <span className="h-2 w-3/4 rounded-full bg-[#EAE3F2]" />
                  <span className="h-2 w-1/2 rounded-full bg-[#EAE3F2]" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#E6D9F2] bg-[#F8F3FF] p-3 text-xs text-[#4F129B]">
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadCategories()}
                    className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#6819C8] px-3 py-2 font-bold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              )}
              <div className={`yuku-home-activity-grid grid grid-cols-3 ${isCompactHomepage ? "gap-1.5 yuku-android-activity-grid" : "gap-2"} sm:grid-cols-4 sm:gap-3 lg:grid-cols-6`} aria-label="Pilihan aktivitas">
                {visibleHomepageCategories.map((cat) => (
                  <m.button
                    type="button"
                    key={cat.id}
                    onClick={() => { setSelectedCategoryId(cat.id); onSelectCategory(cat.id); }}
                    whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                    className={`yuku-home-activity-card group flex ${isCompactHomepage ? "min-h-[53px] h-[53px] flex-row justify-start gap-1.5 px-1.5 py-1 yuku-android-activity-card" : "min-h-[112px] flex-col gap-2 px-1.5 py-3"} w-full items-center justify-center rounded-2xl border text-center transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-2 sm:min-h-[124px] sm:rounded-[22px] sm:px-2 ${isAndroidNative ? "" : selectedCategoryId === cat.id ? 'border-[#CDAEF2] bg-[#F8F2FF] shadow-[0_4px_14px_rgba(104,25,200,0.10)]' : 'border-[#F0EAF7] bg-white shadow-[0_3px_10px_rgba(40,20,70,0.045)] hover:-translate-y-0.5 hover:border-[#E0CCF7] hover:shadow-[0_7px_18px_rgba(104,25,200,0.09)]'}`}
                  >
                    <ActivityCategoryIconTile
                      categoryKey={cat.iconCategoryId}
                      iconName={cat.iconName}
                      title={getHomepageCategoryTitle(cat)}
                      isAndroidNative={isAndroidNative}
                      variant={isCompactHomepage ? 'compact' : 'home'}
                    />
                    <span className={`line-clamp-2 flex ${isCompactHomepage ? "min-h-7 min-w-0 flex-1 justify-start text-left" : "min-h-8 w-full justify-center"} items-center break-words text-[11px] font-bold leading-[1.25] text-[#30243D] transition-colors duration-200 group-hover:text-[#5B1AA8] sm:text-xs` }>
                      {getHomepageCategoryTitle(cat)}
                    </span>
                  </m.button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
