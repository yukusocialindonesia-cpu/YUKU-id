import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { motion, useReducedMotion } from 'motion/react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import {
  hasActivityCategoryMascot,
  renderActivityCategoryIcon,
  renderActivityCategoryMascot,
} from '../../utils/activityCategoryIcons';
import '../../styles/activity-category-animations.css';
import { fetchCategoriesFromSupabase, getCachedActivityCategories } from '../../utils/supabaseMarketplace';
interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>(() => getCachedActivityCategories());
  const [loading, setLoading] = useState(() => getCachedActivityCategories().length === 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  // Mascots are Android-native only; mobile web and iOS retain the existing SVG icons.
  const isAndroidNative = Capacitor.getPlatform() === 'android';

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

  // Category names always come from Supabase so Admin edits are reflected on every surface.
  const getHomepageCategoryTitle = (category: ActivityCategory) => category.title;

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
    { key: 'olahraga-hobi', title: 'Olahraga & Hobi', match: (c: ActivityCategory) => ['olahraga-hobi', 'aktivitas-sosial'].includes(c.id) || /olahraga.*hobi|hobi.*olahraga/i.test(c.title) },
    { key: 'teman-mengobrol', title: 'Teman Mengobrol', match: (c: ActivityCategory) => c.id === 'teman-mengobrol' || /teman mengobrol|teman ngobrol/i.test(c.title) },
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
          isOnlineAvailable: true,
          isOfflineAvailable: true,
          iconCategoryId: official.key,
        };
  });
  // Beranda selalu menampilkan tepat sembilan kategori resmi dalam urutan tetap.
  // Kategori tambahan dari konfigurasi Admin tetap tersedia di halaman Jelajahi.

  return (
    <section className="yuku-home-activity-categories relative w-full bg-transparent pt-2 pb-4 sm:py-8">
      <div className={`mx-auto w-full max-w-7xl ${isAndroidNative ? "mx-3 w-auto rounded-[28px] border border-[#7A2BCF] bg-[#6C1CC9] px-1.5 py-4 shadow-[0_8px_20px_rgba(55,18,94,0.14),inset_0_1px_0_rgba(255,255,255,0.12)]" : "px-3 sm:px-6 lg:px-8"}`}>
        <div className={`mb-3 flex items-center sm:mb-5 ${isAndroidNative ? "px-4 pt-1" : ""}`}>
          <h2 className={`text-[18px] font-extrabold tracking-[-0.035em] sm:text-2xl ${isAndroidNative ? "text-white" : "text-[#24212A]"}`}>
            Pilih Aktivitas
          </h2>
        </div>

        {loading ? (
          <div
            className={isAndroidNative
              ? "grid grid-cols-3 gap-x-1 gap-y-2 px-2 pb-1"
              : "grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 sm:gap-x-3 sm:gap-y-5 lg:grid-cols-6"}
            aria-label="Memuat kategori teman"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
              <div
                key={i}
                className={isAndroidNative
                  ? "flex min-h-[116px] animate-pulse flex-col items-center justify-center gap-2 px-1 py-2"
                  : "h-[100px] animate-pulse rounded-2xl border border-[#E7E7EB] bg-white sm:h-[100px]"}
              >
                {isAndroidNative && (
                  <>
                    <span className="h-[72px] w-[72px] rounded-[22px] bg-white/20" />
                    <span className="h-2 w-3/4 rounded-full bg-white/25" />
                    <span className="h-2 w-1/2 rounded-full bg-white/25" />
                  </>
                )}
              </div>
            ))}
          </div>
        ) : errorMsg ? (
          <div className={`flex items-center justify-between gap-4 rounded-2xl p-4 text-xs ${isAndroidNative ? "bg-white text-[#6C1CC9]" : "border border-[#E7E7EB] bg-white text-[#661EC8]"}`}>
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
          <div className={`rounded-2xl px-4 py-5 text-center text-xs ${isAndroidNative ? "bg-white/10 text-white" : "border border-[#E7E7EB] bg-white text-slate-600"}`}>
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div
            className={`grid grid-cols-3 sm:grid-cols-4 sm:gap-x-3 sm:gap-y-5 lg:grid-cols-6 ${isAndroidNative ? "gap-x-1 gap-y-2 px-2 pb-1" : "gap-x-2 gap-y-4"}`}
            aria-label="Pilihan aktivitas"
          >
            {homepageCategories.map((cat, index) => (
              <motion.button
                type="button"
                key={cat.id}
                onClick={() => { setSelectedCategoryId(cat.id); onSelectCategory(cat.id); }}
                whileTap={reduceMotion ? undefined : { scale: 0.95 }}
                className={`group flex min-h-[116px] w-full flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-1 ${isAndroidNative ? (selectedCategoryId === cat.id ? 'border border-white/50 bg-white/15 text-white' : 'border border-transparent bg-transparent text-white') : (selectedCategoryId === cat.id ? 'text-[#4F129B]' : 'text-[#292333] hover:text-[#4F129B]')}`}
              >
                <motion.span
                  className={`yuku-activity-icon yuku-activity-icon--${cat.iconCategoryId}${(isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId)) ? ' yuku-activity-icon--mascot h-[72px] w-[72px] drop-shadow-[0_4px_5px_rgba(70,25,120,0.24)]' : ' h-10 w-10 rounded-xl border border-[#ECE7F2] bg-white text-[#6819C8]'} relative flex shrink-0 items-center justify-center`}
                  aria-hidden="true"
                  style={{ '--yuku-activity-delay': `${index * 0.42}s` } as React.CSSProperties}
                  whileInView={reduceMotion ? undefined : (
                    isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId)
                      ? { y: [0, -3, 0], rotate: [0, -1.5, 0, 1.5, 0] }
                      : cat.iconCategoryId === 'belajar-produktivitas' ? { rotateY: [0, -16, 0], scale: [1, 1.04, 1] } :
                        cat.iconCategoryId === 'belanja-lifestyle' ? { rotate: [-6, 6, -6] } :
                        cat.iconCategoryId === 'game-online-mabar' ? { rotate: [0, -8, 8, 0], scale: [1, 1.1, 1] } :
                        cat.iconCategoryId === 'jalan-wisata' ? { y: [0, -4, 0] } :
                        cat.iconCategoryId === 'kreatif-konten' ? { rotate: [0, 12, -10, 0] } :
                        cat.iconCategoryId === 'menghadiri-acara' ? { x: [-3, 3, 0] } :
                        cat.iconCategoryId === 'ngopi-makan' ? { y: [0, -2, 0], scale: [1, 1.04, 1] } :
                        cat.iconCategoryId === 'olahraga-hobi' ? { rotate: [0, 180, 360] } :
                        { scale: [1, 1.1, 1], y: [0, -2, 0] }
                  )}
                  viewport={{ once: false, amount: 0.7 }}
                  transition={{
                    // Android mascots float gently with a small stagger; other icons retain their motion.
                    delay: isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId) ? index * 0.16 : index * 0.42,
                    duration: isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId) ? 3.4 : ([1.8, 2.35, 1.65, 2.8, 2.05, 1.9, 2.6, 4.2, 2.25][index] ?? 2.2),
                    ease: 'easeInOut',
                    repeat: Infinity,
                    repeatDelay: isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId) ? 0.45 : ([0.9, 1.35, 0.65, 1.1, 1.55, 0.8, 1.25, 0.7, 1.4][index] ?? 1),
                  }}
                >
                  {isAndroidNative && hasActivityCategoryMascot(cat.iconCategoryId)
                    ? renderActivityCategoryMascot(cat.iconCategoryId, 'h-full w-full object-contain')
                    : renderActivityCategoryIcon(cat.iconName, getHomepageCategoryTitle(cat), 'h-6 w-6', cat.iconCategoryId)}
                </motion.span>
                <span className={`relative line-clamp-2 flex min-h-8 h-auto w-full items-center justify-center break-words text-[11px] font-semibold leading-[1.25] transition-colors duration-200 sm:text-xs ${isAndroidNative ? 'text-white' : selectedCategoryId === cat.id ? 'text-[#4F129B]' : 'text-[#292333]'}`}>
                  {getHomepageCategoryTitle(cat)}
                </span>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
