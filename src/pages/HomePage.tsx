import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Users, BriefcaseBusiness, Search, Sparkles, RefreshCw, UsersRound, CalendarDays } from 'lucide-react';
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
import { PromotionRow } from '../types/database';
import { fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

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
  const activitySectionRef = useRef<HTMLDivElement | null>(null);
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

  const handleOpenActivities = () => {
    activitySectionRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const handleSelectCategory = (categoryId: ActivityCategoryId) => {
    onNavigate('/talent', { activity: categoryId });
  };

  const handleSelectTalent = (talentId: string) => {
    onNavigate('/talent/:id', { id: talentId });
  };

  return (
    <div
      className="yuku-home-feed relative isolate flex min-h-screen flex-col gap-1 overflow-hidden bg-[#F6F1FF] text-[#6C1DC9]"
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
      <motion.section key={`mobile-hero-${refreshKey}`} {...reveal(0)} className="px-0 pt-0 pb-1 md:hidden">
        <div className="relative isolate overflow-hidden rounded-b-[28px] bg-[radial-gradient(ellipse_at_85%_0%,rgba(167,123,255,0.38),transparent_42%),linear-gradient(145deg,#21102F_0%,#3D1174_48%,#53169D_100%)] px-5 pb-4 pt-3 text-white shadow-[0_18px_38px_rgba(38,13,61,0.18)]">
          <span aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[22px] border-white/[0.07]" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-[#8B5CF6]/30 blur-2xl" />
          <div className="relative z-10 flex items-center justify-end">
            <button type="button" onClick={() => setShowQuickSearch((open) => !open)} aria-label="Buka pencarian YUKU" aria-expanded={showQuickSearch} className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/[0.08] px-3 text-white/95 backdrop-blur-md transition active:scale-95">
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
          <div className="relative z-10 mt-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9px] font-bold tracking-[0.13em] text-white/85">
              <Sparkles className="h-3 w-3" /> TEMAN AKTIVITAS • YUKU
            </span>
            <h1 className="mt-2.5 max-w-[300px] text-[26px] font-extrabold leading-[1.06] tracking-[-0.055em]">Temukan teman untuk menemani aktivitasmu.</h1>
            <p className="mt-1.5 max-w-[285px] text-[12px] leading-[1.65] text-white/72">Cari teman untuk makan, nongkrong, traveling, olahraga, dan kegiatan lainnya. Temukan juga jasa profesional serta komunitas.</p>
            <button type="button" onClick={() => onNavigate('/talent')} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#E9D8A6] px-5 text-[11px] font-extrabold text-[#2D1746] shadow-[0_8px_24px_rgba(10,4,20,0.22)] transition active:scale-[0.97]">
              Cari Teman Aktivitas <Search className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="relative z-10 mt-4 grid grid-cols-4 gap-1.5">
            <button type="button" onClick={() => onNavigate('/talent')} className="flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[14px] border border-white/15 bg-white/[0.10] px-1 py-2 text-center backdrop-blur-md transition active:scale-[0.97]">
              <Users className="h-[18px] w-[18px] text-[#E9D8A6]" />
              <span className="text-[9px] font-extrabold leading-tight">Teman Aktivitas</span>
            </button>
            <button type="button" onClick={() => onNavigate('/jasa-profesional')} className="flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[14px] border border-white/15 bg-white/[0.10] px-1 py-2 text-center backdrop-blur-md transition active:scale-[0.97]">
              <BriefcaseBusiness className="h-[18px] w-[18px] text-white" />
              <span className="text-[9px] font-extrabold leading-tight">Jasa Ahli</span>
            </button>
            <button type="button" onClick={() => onNavigate('/komunitas')} className="flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[14px] border border-white/15 bg-white/[0.10] px-1 py-2 text-center backdrop-blur-md transition active:scale-[0.97]">
              <UsersRound className="h-[18px] w-[18px] text-white" />
              <span className="text-[9px] font-extrabold leading-tight">Komunitas</span>
            </button>
            <button type="button" onClick={handleOpenActivities} className="flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[14px] border border-white/15 bg-white/[0.10] px-1 py-2 text-center backdrop-blur-md transition active:scale-[0.97]">
              <CalendarDays className="h-[18px] w-[18px] text-[#E9D8A6]" />
              <span className="text-[9px] font-extrabold leading-tight">Aktivitas</span>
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

      <motion.div ref={activitySectionRef} key={`categories-${refreshKey}`} {...reveal(0.04)} className="yuku-home-section yuku-home-categories scroll-mt-4">
        <ActivityCategories onSelectCategory={handleSelectCategory} />
      </motion.div>

      <motion.div key={`services-${refreshKey}`} {...reveal(0.06)} className="yuku-home-section">
        <ProfessionalServicesSection onViewAll={() => onNavigate('/jasa-profesional')} />
      </motion.div>

      <motion.div key={`ecosystem-${refreshKey}`} {...reveal(0.12)} className="yuku-home-section"><EcosystemSection onKomunitasClick={() => onNavigate('/komunitas')} onMerchantClick={() => onNavigate('/merchant-partner')} /></motion.div>

      <motion.div key={`featured-${refreshKey}`} {...reveal(0.10)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
        />
      </motion.div>

      <motion.div key={`mode-${refreshKey}`} {...reveal(0.12)} className="yuku-home-section bg-transparent">
        <ServiceModeSection onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </motion.div>
      <motion.div key={`safety-${refreshKey}`} {...reveal(0.14)} className="yuku-home-section bg-transparent">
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
