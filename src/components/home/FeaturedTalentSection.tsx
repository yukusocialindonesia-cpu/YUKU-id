import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, AlertCircle, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { TalentProfile } from '../../types/talent';
import { TalentCard } from '../talent/TalentCard';
import {
  TalentQuickFilter,
  QuickFilter,
  matchesQuickFilter,
  useAvailableTodayIds,
} from '../talent/TalentQuickFilter';
import { fetchTalentPageFromSupabase, fetchTalentsFromSupabase } from '../../utils/supabaseMarketplace';
import { supabase } from '../../lib/supabase';
import { YukuIcon } from '../common/YukuIcon';

type FeaturedTalentCache = { talents: TalentProfile[]; mediaTypesByTalent: Record<string, string[]>; updatedAt: number };

// Keep the last Beranda result briefly so returning from a Talent detail feels instant.
// The normal loader refreshes it after the short freshness window.
let featuredTalentCache: FeaturedTalentCache | null = null;
const FEATURED_TALENT_CACHE_TTL_MS = 60_000;

interface FeaturedTalentSectionProps {
  onSelectTalent: (talentId: string) => void;
  onViewAllClick: () => void;
}

export const FeaturedTalentSection: React.FC<FeaturedTalentSectionProps> = ({
  onSelectTalent,
  onViewAllClick,
}) => {
  const cachedAtMount = featuredTalentCache && Date.now() - featuredTalentCache.updatedAt < FEATURED_TALENT_CACHE_TTL_MS
    ? featuredTalentCache
    : null;
  const [talents, setTalents] = useState<TalentProfile[]>(() => cachedAtMount?.talents ?? []);
  const [mediaTypesByTalent, setMediaTypesByTalent] = useState<Record<string, string[]>>(() => cachedAtMount?.mediaTypesByTalent ?? {});
  const [loading, setLoading] = useState(!cachedAtMount);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollByCards = (dir: 1 | -1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 240), behavior: 'smooth' });
  };
  const { availableTodayIds, todayReady } = useAvailableTodayIds(talents);

  const loadFeaturedTalents = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      // Web HP memuat seluruh halaman kandidat agar filter tidak terbatas pada 10 profil awal.
      // Android dan desktop tetap memakai pengambilan 10 profil seperti sebelumnya.
      const isMobileWeb = typeof window !== 'undefined'
        && window.matchMedia('(max-width: 767px)').matches
        && !document.querySelector('.native-app');
      // Reserve one homepage slot for the newest approved, bookable Talent.
      // Popularity remains the default ranking for the rest of the carousel.
      const newestPage = await fetchTalentPageFromSupabase(1, 0, '', { sortBy: 'newest' });
      const newestTalent = newestPage.talents[0];

      let popularTalents: TalentProfile[];

      if (isMobileWeb) {
        const pageSize = 50;
        let offset = 0;
        const allTalents: TalentProfile[] = [];

        while (true) {
          const page = await fetchTalentPageFromSupabase(pageSize, offset);
          allTalents.push(...page.talents);
          if (!page.hasMore || page.nextOffset <= offset) break;
          offset = page.nextOffset;
        }

        popularTalents = allTalents;
      } else {
        popularTalents = await fetchTalentsFromSupabase(10);
      }

      // De-duplicate by profile ID so a newest Talent already ranked by popularity
      // does not occupy two carousel slots.
      const data = newestTalent
        ? [newestTalent, ...popularTalents.filter((talent) => talent.id !== newestTalent.id)]
        : popularTalents;
      setTalents(data);

      // Ambil indikator media dalam kelompok kecil agar query tetap aman untuk daftar panjang.
      const talentIds = data.map((talent) => talent.id);
      let grouped: Record<string, string[]> = {};
      if (talentIds.length > 0) {
        try {
          for (let i = 0; i < talentIds.length; i += 100) {
            const batchIds = talentIds.slice(i, i + 100);
            const { data: mediaRows, error } = await supabase
              .from('talent_media')
              .select('talent_id, media_type')
              .in('talent_id', batchIds);
            if (error) throw error;

            (mediaRows ?? []).forEach((media: { talent_id: string; media_type: string }) => {
              const types = grouped[media.talent_id] ?? [];
              if (!types.includes(String(media.media_type))) types.push(String(media.media_type));
              grouped[media.talent_id] = types;
            });
          }
        } catch {
          // Informasi media hanya indikator tambahan; kartu tetap tampil jika query gagal.
          grouped = {};
        }
      }
      setMediaTypesByTalent(grouped);
      featuredTalentCache = { talents: data, mediaTypesByTalent: grouped, updatedAt: Date.now() };
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat data Talent dari Supabase.');
    } finally {
      setLoading(false);
    }
  };

  // Muat profil pilihan saat section mendekati layar agar request marketplace
  // tidak membebani proses awal membuka Beranda.
  useEffect(() => {
    // Reuse a fresh result immediately when returning from Talent detail.
    if (featuredTalentCache && Date.now() - featuredTalentCache.updatedAt < FEATURED_TALENT_CACHE_TTL_MS) {
      return;
    }
    let active = true;
    let requested = false;
    let observer: IntersectionObserver | null = null;

    const load = () => {
      if (!active || requested) return;
      requested = true;
      void loadFeaturedTalents();
    };

    const target = scrollRef.current?.closest('section');
    if (!target || typeof IntersectionObserver === 'undefined') {
      load();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            load();
            observer?.disconnect();
          }
        },
        { rootMargin: '400px 0px' }
      );
      observer.observe(target);
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, []);

  // Beranda menampilkan maksimal empat Talent; daftar lengkap tetap tersedia melalui tombol Lihat Semua.
  const visibleTalents = talents.filter((t) => matchesQuickFilter(t, quickFilter, availableTodayIds)).slice(0, 4);

  return (
    <section className="yuku-home-featured relative bg-transparent py-3 sm:py-8">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-3 flex items-end justify-between gap-2 sm:mb-5 sm:gap-4">
          <div>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.16em] text-[#8B6AAE] sm:text-xs">
              TEMAN AKTIVITAS PILIHAN
            </span>
            <h2 className="text-[20px] font-extrabold tracking-[-0.05em] text-[#28133D] sm:text-3xl">
              Talent Pilihan
            </h2>
          </div>
          <button
            onClick={onViewAllClick}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E6D8F3] bg-white px-3 text-[12px] font-bold text-[#6819C8] transition-colors hover:bg-white hover:text-[#53169D] md:text-sm"
          >
            <span className="md:hidden">Lihat Semua</span>
            <span className="hidden md:inline">Lihat Semua</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {!loading && !errorMsg && talents.length > 0 && (
          <div className="mb-2.5 block md:mb-6">
            <TalentQuickFilter value={quickFilter} onChange={setQuickFilter} showToday={todayReady} />
          </div>
        )}

        {loading ? (
          <div className="flex gap-2 overflow-hidden rounded-[20px] p-1 sm:gap-3 sm:rounded-[30px]">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="aspect-[4/5] w-[54vw] min-w-[164px] max-w-[204px] shrink-0 rounded-[18px] bg-white/80 ring-1 ring-[#DDCCFF] animate-pulse sm:h-80 sm:aspect-auto sm:w-[260px] sm:rounded-[28px]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={loadFeaturedTalents}
              className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-bold flex items-center gap-1 hover:bg-rose-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : talents.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500">
            <YukuIcon name="friends" className="mx-auto mb-2 h-8 w-8 text-[#8A93A6]" variant="plain" />
            <p>Belum ada profil Talent aktif yang terdaftar di Supabase.</p>
          </div>
        ) : visibleTalents.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500">
            <p className="mb-3">Belum ada talent yang cocok dengan filter ini.</p>
            <button
              type="button"
              onClick={() => setQuickFilter('all')}
              className="px-4 py-2 bg-purple-700 text-white font-semibold rounded-lg hover:bg-purple-800 transition-colors cursor-pointer"
            >
              Tampilkan semua
            </button>
          </div>
        ) : (
          <div className="relative">
          <button
            type="button"
            aria-label="Geser ke kiri"
            onClick={() => scrollByCards(-1)}
            className="hidden lg:flex absolute -left-4 top-1/3 z-10 w-10 h-10 items-center justify-center rounded-full bg-white shadow-lg border border-purple-100 text-purple-800 hover:bg-purple-50 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Geser ke kanan"
            onClick={() => scrollByCards(1)}
            className="hidden lg:flex absolute -right-4 top-1/3 z-10 w-10 h-10 items-center justify-center rounded-full bg-white shadow-lg border border-purple-100 text-purple-800 hover:bg-purple-50 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <div
            ref={scrollRef}
            className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain scroll-smooth px-3 pb-3 pt-0 -mx-3 sm:mx-0 sm:gap-4 sm:px-1 sm:pb-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleTalents.map((talent, i) => (
              <motion.div
                key={talent.id}
                className="flex w-[54vw] min-w-[164px] max-w-[204px] shrink-0 snap-start rounded-[18px] p-0.5 [&>article]:w-full sm:w-[244px] sm:max-w-none sm:min-w-0 sm:rounded-[28px] lg:w-[calc((100%-3rem)/4)]"
                whileHover={reduceMotion ? undefined : { y: -4, scale: 1.01 }}
                whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: Math.min(i, 5) * 0.06, ease: 'easeOut' }}
              >
                <TalentCard
                  talent={talent}
                  onSelect={onSelectTalent}
                  availableToday={availableTodayIds.has(talent.id)}
                  mediaTypes={mediaTypesByTalent[talent.id] ?? []}
                  showPrice={true}
                  compact={true}
                />
              </motion.div>
            ))}
          </div>
          </div>
        )}
      </div>
    </section>
  );
};
