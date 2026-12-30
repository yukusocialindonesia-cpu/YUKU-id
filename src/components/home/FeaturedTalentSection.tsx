import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, AlertCircle, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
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
  refreshKey?: number;
  onRefreshComplete?: (task: string, key: number) => void;
}

export const FeaturedTalentSection: React.FC<FeaturedTalentSectionProps> = ({
  onSelectTalent,
  onViewAllClick,
  refreshKey = 0,
  onRefreshComplete,
}) => {
  const cachedAtMount = featuredTalentCache && Date.now() - featuredTalentCache.updatedAt < FEATURED_TALENT_CACHE_TTL_MS
    ? featuredTalentCache
    : null;
  const [talents, setTalents] = useState<TalentProfile[]>(() => cachedAtMount?.talents ?? []);
  const [mediaTypesByTalent, setMediaTypesByTalent] = useState<Record<string, string[]>>(() => cachedAtMount?.mediaTypesByTalent ?? {});
  const [loading, setLoading] = useState(!cachedAtMount);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [mediaReloadKey, setMediaReloadKey] = useState(0);
  const reduceMotion = useReducedMotion();
  // Preserve the already-approved compact action treatment on mobile Beranda.
  // Platform-specific sizing is handled on Jelajah; do not change Beranda in this pass.
  const isMobileExperience = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
  const useAndroidMobileCards = isMobileExperience || document.querySelector('.native-app') !== null;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollByCards = (dir: 1 | -1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 240), behavior: 'smooth' });
  };
  const { availableTodayIds, todayReady } = useAvailableTodayIds(talents);

  const loadFeaturedTalents = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setErrorMsg(null);
    try {
      // Web HP memuat seluruh halaman kandidat agar filter tidak terbatas pada 10 profil awal.
      // Android dan desktop tetap memakai pengambilan 10 profil seperti sebelumnya.
      const isMobileWeb = typeof window !== 'undefined'
        && window.matchMedia('(max-width: 767px)').matches
        && !document.querySelector('.native-app');
      let data: TalentProfile[];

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

        data = allTalents;
      } else {
        data = await fetchTalentsFromSupabase(10);
      }
      setTalents(data);

      // Media hanya dibutuhkan oleh empat kartu yang benar-benar tampil di Beranda.
      // Query indikator media dilakukan terpisah setelah filter menghasilkan kartu terlihat.
      setMediaTypesByTalent({});
      setMediaReloadKey((key) => key + 1);
      featuredTalentCache = { talents: data, mediaTypesByTalent: {}, updatedAt: Date.now() };
    } catch (err: any) {
      setErrorMsg('Daftar Talent belum dapat dimuat. Silakan coba lagi.');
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

  // Pull-to-refresh Beranda must also refresh this lazily loaded section.
  // Keep existing cards visible while the fresh result is being fetched.
  useEffect(() => {
    if (refreshKey > 0) {
      void loadFeaturedTalents(false).finally(() => onRefreshComplete?.('talents', refreshKey));
    }
  }, [refreshKey, onRefreshComplete]);

  // Beranda menampilkan maksimal empat Talent; daftar lengkap tetap tersedia melalui tombol Lihat Semua.
  const visibleTalents = talents.filter((t) => matchesQuickFilter(t, quickFilter, availableTodayIds)).slice(0, 4);
  const visibleTalentIdsKey = visibleTalents.map((talent) => talent.id).join(',');

  // Ambil indikator media hanya untuk kartu yang sedang terlihat (maksimal empat ID).
  // Perubahan filter akan memuat indikator untuk empat hasil baru tanpa mengubah kandidat/filter.
  useEffect(() => {
    let active = true;
    const talentIds = visibleTalentIdsKey ? visibleTalentIdsKey.split(',') : [];

    if (talentIds.length === 0) return () => { active = false; };

    const loadVisibleMedia = async () => {
      try {
        const { data: mediaRows, error } = await supabase
          .from('talent_media')
          .select('talent_id, media_type')
          .in('talent_id', talentIds);
        if (error) throw error;
        if (!active) return;

        const grouped: Record<string, string[]> = {};
        (mediaRows ?? []).forEach((media: { talent_id: string; media_type: string }) => {
          const types = grouped[media.talent_id] ?? [];
          if (!types.includes(String(media.media_type))) types.push(String(media.media_type));
          grouped[media.talent_id] = types;
        });

        setMediaTypesByTalent((current) => {
          const next = { ...current };
          talentIds.forEach((id) => delete next[id]);
          Object.assign(next, grouped);
          return next;
        });
      } catch {
        // Indikator media bersifat tambahan; kartu tetap tampil bila query gagal.
      }
    };

    void loadVisibleMedia();
    return () => { active = false; };
  }, [visibleTalentIdsKey, mediaReloadKey]);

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
              <div key={i} className={`aspect-[4/5] shrink-0 overflow-hidden border border-[#E7E1ED] bg-white shadow-[0_4px_13px_rgba(42,24,61,0.045)] animate-pulse sm:h-80 sm:aspect-auto sm:w-[260px] sm:rounded-[28px] w-[48vw] min-w-[156px] max-w-[184px] rounded-[18px]`}><div className="h-[72%] bg-[#F1F1F3]" /><div className="space-y-2 p-3"><div className="h-3 w-3/5 rounded-full bg-[#F1F1F3]" /><div className="h-2.5 w-2/5 rounded-full bg-[#E7E7EB]" /></div></div>
            ))}
          </div>
        ) : errorMsg ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E1ED] bg-white p-4 text-xs text-[#51465D] shadow-[0_4px_13px_rgba(42,24,61,0.045)]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#6819C8] ring-1 ring-[#E7E7EB]">
                <AlertCircle className="h-4 w-4" />
              </span>
              <span className="min-w-0 leading-relaxed">{errorMsg}</span>
            </div>
            <button
              onClick={() => void loadFeaturedTalents()}
              className="flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[#6819C8] px-3 py-2 font-bold text-white transition hover:bg-[#53169D] active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : talents.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E1ED] bg-white p-7 text-center text-xs text-[#6B6872] shadow-[0_4px_13px_rgba(42,24,61,0.04)]">
            <YukuIcon name="friends" className="mx-auto mb-2 h-8 w-8 text-[#8A93A6]" variant="plain" />
            <p>Belum ada Talent tersedia saat ini.</p>
          </div>
        ) : visibleTalents.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500">
            <p className="mb-3">Belum ada talent yang cocok dengan filter ini.</p>
            <button
              type="button"
              onClick={() => setQuickFilter('all')}
              className="rounded-full bg-[#6819C8] px-4 py-2 font-semibold text-white transition-colors hover:bg-[#53169D] cursor-pointer"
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
            className={`flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain scroll-smooth px-3 pb-3 pt-0 -mx-3 sm:mx-0 sm:gap-4 sm:px-1 sm:pb-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${visibleTalents.length <= 2 ? 'yuku-home-featured-track--sparse' : ''}`}
          >
            {visibleTalents.map((talent, i) => (
              <m.div
                key={talent.id}
                className={`flex shrink-0 snap-start p-0.5 [&>article]:w-full sm:w-[244px] sm:max-w-none sm:min-w-0 sm:rounded-[28px] lg:w-[calc((100%-3rem)/4)] w-[48vw] min-w-[156px] max-w-[184px] rounded-[18px]`}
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
                  compactCta={useAndroidMobileCards}
                  showAvailabilityBadge={useAndroidMobileCards}
                />
              </m.div>
            ))}
          </div>
          </div>
        )}
      </div>
    </section>
  );
};
