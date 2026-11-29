import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Users, BriefcaseBusiness, Search, Sparkles, RefreshCw } from 'lucide-react';
import { HeroSection } from '../components/home/HeroSection';
import { ServiceModeSection } from '../components/home/ServiceModeSection';
import { PromoCarousel } from '../components/home/PromoCarousel';
import { ActivityCategories } from '../components/home/ActivityCategories';
import { ProfessionalServicesSection } from '../components/home/ProfessionalServicesSection';
import { FeaturedTalentSection } from '../components/home/FeaturedTalentSection';
import { HowItWorksSection } from '../components/home/HowItWorksSection';
import { SafetySection } from '../components/home/SafetySection';
import { TalentCtaSection } from '../components/home/TalentCtaSection';
import { HomeFaqSection } from '../components/home/HomeFaqSection';
import { EcosystemSection } from '../components/home/EcosystemSection';
import { AppRoute } from '../types/navigation';
import { ActivityCategoryId } from '../types/talent';
import { HeroSlideRow, PromotionRow } from '../types/database';
import { fetchHeroSlidesFromSupabase, fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

const MOBILE_HERO_SLIDES_CACHE_KEY = 'yuku_hero_slides_cache_v1';

function readMobileHeroSlidesCache(): HeroSlideRow[] {
  try {
    const raw = window.localStorage.getItem(MOBILE_HERO_SLIDES_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HeroSlideRow[]) : [];
  } catch {
    return [];
  }
}

function writeMobileHeroSlidesCache(rows: HeroSlideRow[]) {
  try {
    if (rows.length > 0) window.localStorage.setItem(MOBILE_HERO_SLIDES_CACHE_KEY, JSON.stringify(rows));
    else window.localStorage.removeItem(MOBILE_HERO_SLIDES_CACHE_KEY);
  } catch {
    // Cache is optional; banner rendering must continue if storage is unavailable.
  }
}

const MobileHeroBanner: React.FC = () => {
  const [slides, setSlides] = useState<HeroSlideRow[]>(() => readMobileHeroSlidesCache());
  const [active, setActive] = useState(0);
  const reduceMotion = useReducedMotion();
  const loadSlides = useCallback(async () => {
    try {
      const rows = await fetchHeroSlidesFromSupabase();
      setSlides(rows);
      setActive(0);
      writeMobileHeroSlidesCache(rows);
    } catch (error) {
      console.warn('YUKU: banner mobile gagal dimuat; memakai cache.', error);
    }
  }, []);

  useEffect(() => {
    void loadSlides();
    window.addEventListener('online', loadSlides);
    return () => window.removeEventListener('online', loadSlides);
  }, [loadSlides]);

  useEffect(() => {
    if (slides.length <= 1 || reduceMotion) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % slides.length), 6000);
    return () => window.clearInterval(timer);
  }, [slides.length, reduceMotion]);

  if (slides.length === 0) return null;
  return <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
    {slides.map((slide, index) => <img key={slide.id} src={slide.mobile_image_url || slide.image_url} alt="" loading={index === 0 ? 'eager' : 'lazy'} decoding="async" style={{ opacity: index === active ? 1 : 0 }} className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700 motion-reduce:transition-none" />)}
    <div className="absolute inset-0 bg-gradient-to-r from-[#1B004D]/82 via-[#330089]/58 to-[#330089]/30" />
    <div className="absolute inset-0 bg-gradient-to-t from-[#1B004D]/38 via-transparent to-[#1B004D]/12" />
  </div>;
};
export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const reduceMotion = useReducedMotion();
  const reveal = (delay = 0) => reduceMotion ? {} : {
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.48, delay, ease: 'easeOut' as const },
  };
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [isLoadingPromotions, setIsLoadingPromotions] = useState(true);
  const promoSectionRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const pullDistance = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [pullOffset, setPullOffset] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY > 0 || refreshing) {
      touchStartY.current = null;
      return;
    }
    touchStartY.current = event.touches[0]?.clientY ?? null;
    pullDistance.current = 0;
  }, [refreshing]);

  const handleTouchMove = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null || window.scrollY > 0 || refreshing) return;
    const distance = (event.touches[0]?.clientY ?? touchStartY.current) - touchStartY.current;
    pullDistance.current = Math.max(0, Math.min(distance, 130));
    setPullOffset(pullDistance.current);
  }, [refreshing]);

  const handleTouchEnd = useCallback(() => {
    const shouldRefresh = touchStartY.current !== null && pullDistance.current >= 85 && window.scrollY <= 0 && !refreshing;
    touchStartY.current = null;
    pullDistance.current = 0;
    setPullOffset(0);
    if (!shouldRefresh) return;
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    window.setTimeout(() => setRefreshing(false), 900);
  }, [refreshing]);

  useEffect(() => {
    setIsLoadingPromotions(true);
    const target = promoSectionRef.current;
    if (!target) return;

    let isMounted = true;
    let hasLoaded = false;
    let observer: IntersectionObserver | null = null;

    const loadPromotions = async () => {
      if (hasLoaded) return;
      hasLoaded = true;
      try {
        const data = await fetchPromotionsFromSupabase();
        if (isMounted) setPromotions(data);
      } catch {
        if (isMounted) setPromotions([]);
      } finally {
        if (isMounted) setIsLoadingPromotions(false);
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      void loadPromotions();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            void loadPromotions();
            observer?.disconnect();
          }
        },
        { rootMargin: '300px 0px' }
      );
      observer.observe(target);
    }

    return () => {
      isMounted = false;
      observer?.disconnect();
    };
  }, [refreshKey]);

  const handleSearch = (activity: string, city: string) => {
    onNavigate('/talent', { activity, city });
  };

  const handleSelectCategory = (categoryId: ActivityCategoryId) => {
    onNavigate('/talent', { activity: categoryId });
  };

  const handleSelectTalent = (talentId: string) => {
    onNavigate('/talent/:id', { id: talentId });
  };

  return (
    <div
      className="yuku-home-feed relative isolate flex min-h-screen flex-col gap-0 md:gap-1 overflow-hidden bg-[radial-gradient(ellipse_at_top,_rgba(139,92,246,0.10),_transparent_38%),#F6F1FF] text-[#6C1DC9]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {(pullOffset > 0 || refreshing) && (
        <div className="pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[11px] font-semibold text-[#6C1DC9] transition-[height] duration-100" style={{ height: `${refreshing ? 42 : Math.min(pullOffset * 0.65, 42)}px` }} role="status" aria-live="polite">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullOffset * 2, 180)}deg)` }} />
          {!refreshing && (pullOffset >= 85 ? 'Lepaskan untuk refresh' : 'Tarik untuk refresh')}
        </div>
      )}
      <motion.section key={`mobile-hero-${refreshKey}`} {...reveal(0)} className="relative isolate overflow-hidden px-0 pt-0 pb-0 md:hidden">
        <div className="relative isolate min-h-[330px] overflow-hidden bg-gradient-to-br from-[#260D3D] via-[#53169D] to-[#6C1DC9] px-4 pt-3.5 pb-9 text-white sm:min-h-[350px]">
          <MobileHeroBanner />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-32 bg-gradient-to-b from-transparent via-[#F6F1FF]/75 to-[#F6F1FF] sm:h-36" />
          <span aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[22px] border-white/[0.07]" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-[#8B5CF6]/30 blur-2xl" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border border-white/20 bg-white/15 text-[15px] font-black tracking-tight shadow-inner">Y</div>
              <div className="min-w-0">
                <p className="text-[17px] font-black leading-none tracking-[-0.04em]">YUKU</p>
                <p className="mt-1 truncate text-[10px] font-medium text-white/70">Teman, aktivitas & layanan</p>
              </div>
            </div>
            <button type="button" onClick={() => setShowQuickSearch((open) => !open)} aria-label="Buka pencarian YUKU" aria-expanded={showQuickSearch} className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/12 px-3 text-white transition active:scale-95">
              <Search className="h-4 w-4" strokeWidth={2.2} /><span className="text-[10px] font-bold">Cari</span>
            </button>
          </div>
          {showQuickSearch && (
            <form className="relative z-20 mt-3 flex items-center gap-2 rounded-2xl border border-white/25 bg-white/95 p-2 shadow-xl" onSubmit={(event) => { event.preventDefault(); const query = quickSearch.trim(); if (query) onNavigate('/talent', { search: query }); else onNavigate('/talent'); }}>
              <Search className="ml-1 h-4 w-4 shrink-0 text-[#6C1DC9]" />
              <input autoFocus value={quickSearch} onChange={(event) => setQuickSearch(event.target.value)} placeholder="Nama teman, aktivitas, atau layanan..." aria-label="Cari nama teman atau aktivitas" className="min-w-0 flex-1 bg-transparent py-2 text-[11px] text-slate-800 outline-none placeholder:text-slate-400" />
              <button type="submit" className="rounded-full bg-[#6C1DC9] px-3 py-2 text-[10px] font-bold text-white">Cari</button>
            </form>
          )}
          <div className="relative z-10 mt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9px] font-bold tracking-[0.13em] text-white/85">
              <Sparkles className="h-3 w-3" /> TEMUKAN PENGALAMAN BARU
            </span>
            <h1 className="mt-2.5 max-w-[290px] text-[24px] font-extrabold leading-[1.12] tracking-[-0.045em]">Cari teman untuk setiap momen.</h1>
            <p className="mt-1.5 max-w-[290px] text-[11px] leading-relaxed text-white/80">Temukan teman aktivitas dan layanan pilihan dalam satu tempat.</p>
            <button type="button" onClick={() => onNavigate('/talent')} className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-full bg-white px-4 text-[10px] font-extrabold text-[#53169D] shadow-[0_8px_22px_rgba(24,8,48,0.24)] ring-1 ring-white/60 transition active:scale-[0.97]">
              Mulai Jelajah <Search className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="relative z-10 mt-3.5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onNavigate('/talent')} className="flex min-h-[54px] items-center gap-2 rounded-[16px] border border-white/25 bg-white/18 px-2.5 text-left shadow-[0_6px_18px_rgba(24,8,48,0.12)] backdrop-blur-md transition active:scale-[0.98]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px] bg-white text-[#6C1DC9]"><Users className="h-[17px] w-[17px]" /></span>
              <span className="min-w-0"><span className="block text-[11px] font-extrabold leading-tight">Teman Aktivitas</span><span className="mt-1 block text-[9px] text-white/65">Cari teman seru</span></span>
            </button>
            <button type="button" onClick={() => onNavigate('/jasa-profesional')} className="flex min-h-[54px] items-center gap-2 rounded-[16px] border border-white/25 bg-white/18 px-2.5 text-left shadow-[0_6px_18px_rgba(24,8,48,0.12)] backdrop-blur-md transition active:scale-[0.98]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px] bg-white text-[#6C1DC9]"><BriefcaseBusiness className="h-[17px] w-[17px]" /></span>
              <span className="min-w-0"><span className="block text-[11px] font-extrabold leading-tight">Jasa Profesional</span><span className="mt-1 block text-[9px] text-white/65">Temukan ahlinya</span></span>
            </button>
          </div>
        </div>
      </motion.section>

      <motion.div key={`hero-${refreshKey}`} {...reveal(0.04)} className="yuku-home-hero hidden md:block">
        <HeroSection
          onExploreClick={() => onNavigate('/talent')}
          onSearch={handleSearch}
          onRegisterCustomerClick={() => onNavigate('/register')}
          onSlideLinkClick={(path) => onNavigate(path as AppRoute)}
        />
      </motion.div>

      <motion.div key={`categories-${refreshKey}`} {...reveal(0.04)} className="yuku-home-section yuku-home-categories relative z-10 bg-[#F0E8FF]">
        <ActivityCategories onSelectCategory={handleSelectCategory} />
      </motion.div>

      <motion.div key={`mode-${refreshKey}`} {...reveal(0.06)} className="yuku-home-section bg-[#F0E8FF] sm:bg-white">
        <ServiceModeSection onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </motion.div>

      <motion.div key={`featured-${refreshKey}`} {...reveal(0.08)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
        />
      </motion.div>

      <motion.div key={`services-${refreshKey}`} {...reveal(0.1)} className="yuku-home-section"><ProfessionalServicesSection onViewAll={() => onNavigate('/jasa-profesional')} /></motion.div>
      <motion.div key={`ecosystem-${refreshKey}`} {...reveal(0.12)} className="yuku-home-section"><EcosystemSection onCommunityClick={() => onNavigate('/komunitas')} onMerchantClick={() => onNavigate('/merchant-partner')} /></motion.div>

      <motion.div key={`safety-${refreshKey}`} {...reveal(0.14)} className="yuku-home-section bg-white">
        <HowItWorksSection onLearnMoreClick={() => onNavigate('/cara-kerja')} />
        <SafetySection />
      </motion.div>

      <motion.div key={`promos-${refreshKey}`} {...reveal(0.16)} ref={promoSectionRef} className="yuku-home-section bg-[#F6F1FF]">
        <PromoCarousel
          promotions={promotions}
          isLoading={isLoadingPromotions}
          onNavigate={onNavigate}
        />
      </motion.div>

      <motion.div key={`cta-${refreshKey}`} {...reveal(0.18)} className="block">
        <TalentCtaSection
          onExploreClick={() => onNavigate('/talent')}
          onRegisterCustomerClick={() => onNavigate('/register')}
          onRegisterClick={() => onNavigate('/daftar-talent')}
          onProfessionalRegisterClick={() => onNavigate('/daftar-jasa-profesional')}
        />
      </motion.div>
      <motion.div key={`faq-${refreshKey}`} {...reveal(0.2)} className="block"><HomeFaqSection onViewAllFaqClick={() => onNavigate('/faq')} /></motion.div>
    </div>
  );
};
