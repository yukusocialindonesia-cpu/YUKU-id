import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BriefcaseBusiness, Search, Sparkles, RefreshCw } from 'lucide-react';
import { HeroSection } from '../components/home/HeroSection';
import { ServiceModeSection } from '../components/home/ServiceModeSection';
import { PromoCarousel } from '../components/home/PromoCarousel';
import { ActivityCategories } from '../components/home/ActivityCategories';
import { ProfessionalServicesSection } from '../components/home/ProfessionalServicesSection';
import { FeaturedTalentSection } from '../components/home/FeaturedTalentSection';
import { AppRoute } from '../types/navigation';
import { ActivityCategoryId } from '../types/talent';
import { BrandLogo } from '../components/common/BrandLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { useAuth } from '../contexts/AuthContext';
import { HeroSlideRow, PromotionRow } from '../types/database';
import { fetchHeroSlidesFromSupabase, fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';
import { supabase } from '../lib/supabase';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

const MOBILE_HERO_SLIDES_CACHE_KEY = 'yuku_hero_slides_cache_v1';

/** Uploads marked by the admin only when the PNG really contains transparent pixels. */
function isTransparentPopoutUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return /-popout\.png$/i.test(new URL(value, window.location.origin).pathname);
  } catch {
    return /-popout\.png(?:$|[?#])/i.test(value);
  }
}


/**
 * Native Beranda scrolls inside MainLayout's <main>; the regular web page
 * scrolls the document. Read the active scrollport so pull-to-refresh only
 * starts when the actual content area is at its top.
 */
function getHomeScrollTop(): number {
  const nativeMain = document.querySelector<HTMLElement>('.native-app .yuku-app-shell > main');
  if (nativeMain) return nativeMain.scrollTop;

  return document.scrollingElement?.scrollTop ?? window.scrollY;
}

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

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const reduceMotion = useReducedMotion();
  const { user, role } = useAuth();
  // Keep mobile and native-app page transitions immediate; reveal motion is desktop-only.
  const isMobileViewport = typeof window !== 'undefined'
    && window.matchMedia('(max-width: 767px)').matches;
  const reveal = (delay = 0) => reduceMotion || isMobileViewport ? {} : {
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.48, delay, ease: 'easeOut' as const },
  };
  const [heroSlides, setHeroSlides] = useState<HeroSlideRow[]>(() => readMobileHeroSlidesCache());
  const [heroMode, setHeroMode] = useState<'homepage' | 'slide'>('homepage');
  const [heroSlidesLoaded, setHeroSlidesLoaded] = useState(false);
  const [mobileHeroActive, setMobileHeroActive] = useState(0);
  const [mobileHeroBrokenIds, setMobileHeroBrokenIds] = useState<string[]>([]);
  // A cached URL is not proof that the browser has painted the image.
  // Wait for this page view's actual onLoad event before switching web text to white.
  const [mobileHeroLoadedIds, setMobileHeroLoadedIds] = useState<string[]>([]);
  const mobileHeroTouchStartX = useRef<number | null>(null);
  const mobileHeroTotal = heroSlides.length;
  const mobileHeroSlide = heroSlides[mobileHeroActive];
  const mobileHeroImageUrl = mobileHeroSlide?.mobile_image_url || mobileHeroSlide?.image_url || '';
  // The scrim must not cover the cached image while its load event is pending.
  const showMobileHeroImage = Boolean(mobileHeroImageUrl)
    && !mobileHeroBrokenIds.includes(mobileHeroSlide?.id || '');
  // A genuine transparent PNG uploaded from Admin is automatically rendered as a foreground cut-out.
  const isMobileHeroPopout = isTransparentPopoutUrl(mobileHeroImageUrl);
  const isMobileHeroImageReady = !isMobileViewport || (
    Boolean(mobileHeroSlide?.id)
    && mobileHeroLoadedIds.includes(mobileHeroSlide.id)
    && !mobileHeroBrokenIds.includes(mobileHeroSlide.id)
  );
  const mobileHeroTextClass = isMobileHeroImageReady ? 'text-white' : 'text-[#28133D]';
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [isLoadingPromotions, setIsLoadingPromotions] = useState(true);
  const promoSectionRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const pullDistance = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [pullOffset, setPullOffset] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (getHomeScrollTop() > 0 || refreshing) {
      touchStartY.current = null;
      return;
    }
    touchStartY.current = event.touches[0]?.clientY ?? null;
    pullDistance.current = 0;
  }, [refreshing]);

  const handleTouchMove = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null || getHomeScrollTop() > 0 || refreshing) return;
    const distance = (event.touches[0]?.clientY ?? touchStartY.current) - touchStartY.current;
    pullDistance.current = Math.max(0, Math.min(distance, 130));
    setPullOffset(pullDistance.current);
  }, [refreshing]);

  const handleTouchEnd = useCallback(() => {
    const shouldRefresh = touchStartY.current !== null && pullDistance.current >= 85 && getHomeScrollTop() <= 0 && !refreshing;
    touchStartY.current = null;
    pullDistance.current = 0;
    setPullOffset(0);
    if (!shouldRefresh) return;
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    window.setTimeout(() => setRefreshing(false), 900);
  }, [refreshing]);

  useEffect(() => {
    if (mobileHeroActive >= mobileHeroTotal) setMobileHeroActive(0);
  }, [mobileHeroActive, mobileHeroTotal]);

  useEffect(() => {
    if (mobileHeroTotal <= 1 || reduceMotion) return;
    const timer = window.setInterval(() => {
      setMobileHeroActive((current) => (current + 1) % mobileHeroTotal);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [mobileHeroTotal, reduceMotion]);

  useEffect(() => {
    let isMounted = true;
    const loadHeroMode = async () => {
      const { data, error } = await (supabase as any).from('site_branding').select('hero_mode').eq('id', true).maybeSingle();
      if (isMounted && !error && data?.hero_mode) setHeroMode(data.hero_mode === 'slide' ? 'slide' : 'homepage');
    };
    void loadHeroMode();
    return () => { isMounted = false; };
  }, [refreshKey]);

  useEffect(() => {
    let isMounted = true;
    let requestInFlight = false;
    let hasLoaded = false;

    // Load active hero slides on mobile too: the compact mobile hero uses the first
    // admin-managed slide as its background image.
    const loadHeroSlides = async () => {
      if (requestInFlight || hasLoaded) return;
      requestInFlight = true;
      try {
        const rows = await fetchHeroSlidesFromSupabase();
        if (!isMounted) return;
        setHeroSlides(rows);
        writeMobileHeroSlidesCache(rows);
        hasLoaded = true;
      } catch (error) {
        // Keep the last known-good cache if Supabase is temporarily unavailable.
        console.warn('YUKU: gagal memuat banner Beranda; memakai cache.', error);
      } finally {
        requestInFlight = false;
        if (isMounted) setHeroSlidesLoaded(true);
      }
    };

    void loadHeroSlides();
    window.addEventListener('online', loadHeroSlides);
    return () => {
      isMounted = false;
      window.removeEventListener('online', loadHeroSlides);
    };
  }, [refreshKey]);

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
      className="yuku-app-home yuku-home-feed yuku-brand-canvas relative isolate flex min-h-screen flex-col gap-1 overflow-x-clip pb-28 bg-transparent text-[#6C1DC9]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="yuku-native-home-brand hidden items-center justify-between gap-3 px-4 pt-3 pb-1"><BrandLogo size="md" showTagline={false} className="[&>img]:h-[62px]" onClick={() => onNavigate('/')} />{user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}</div>
      <div className="yuku-web-home-brand hidden items-center justify-between gap-3 px-4"><BrandLogo size="md" showTagline={false} className="[&>img]:h-[46px]" onClick={() => onNavigate('/')} />{user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}</div>
      {(pullOffset > 0 || refreshing) && (
        <div className="pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[11px] font-semibold text-[#6C1DC9] transition-[height] duration-100" style={{ height: `${refreshing ? 42 : Math.min(pullOffset * 0.65, 42)}px` }} role="status" aria-live="polite">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullOffset * 2, 180)}deg)` }} />
          {!refreshing && (pullOffset >= 85 ? 'Lepaskan untuk refresh' : 'Tarik untuk refresh')}
        </div>
      )}
      {heroMode === 'homepage' && <motion.section {...reveal(0)} className="px-3 pt-0 pb-2 lg:hidden">
        <div className={`yuku-home-mobile-hero overflow-hidden relative isolate rounded-[26px] ${isMobileHeroPopout ? 'bg-gradient-to-r from-[#35105F] via-[#6C1DC9] to-[#F45B88] text-white' : isMobileHeroImageReady ? 'bg-[#51465F] text-white' : 'bg-[#F1ECF7] text-[#28133D]'} p-4 shadow-[0_10px_24px_rgba(0,0,0,.12)] sm:rounded-[30px] sm:p-5`}>
          {heroSlides.map((slide, index) => {
            const imageUrl = slide.mobile_image_url || slide.image_url || '';
            const isActive = index === mobileHeroActive;
            const isBroken = mobileHeroBrokenIds.includes(slide.id);
            if (!imageUrl || isBroken) return null;
            return (
              <img
                key={slide.id}
                src={imageUrl}
                alt=""
                aria-hidden="true"
                className={`pointer-events-none transition-opacity duration-200 ${isMobileHeroPopout && isActive ? 'absolute -right-[3%] bottom-0 z-30 h-[118%] w-[66%] object-contain object-bottom drop-shadow-[0_16px_22px_rgba(20,5,45,0.35)]' : 'absolute inset-0 z-0 h-full w-full object-cover object-[42%_center]'} ${isActive ? 'opacity-100' : 'opacity-0'}`}
                loading={isActive ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={isActive ? 'high' : 'auto'}
                onLoad={() => setMobileHeroLoadedIds((ids) => ids.includes(slide.id) ? ids : [...ids, slide.id])}
                onError={() => setMobileHeroBrokenIds((ids) => ids.includes(slide.id) ? ids : [...ids, slide.id])}
              />
            );
          })}
          <div aria-hidden="true" className={`yuku-home-mobile-hero-overlay pointer-events-none absolute inset-0 z-[2] ${isMobileHeroPopout ? 'bg-gradient-to-r from-black/10 via-transparent to-black/10' : showMobileHeroImage ? 'bg-gradient-to-b from-black/25 via-black/20 to-black/55' : 'bg-[#51465F]'}`}>
          </div>
          <div className="relative z-30 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-[11px] font-extrabold uppercase tracking-[0.16em] ${isMobileHeroImageReady ? 'text-white/75' : 'text-[#6C1DC9]/75'}`}>Mulai dari sini</p>
              <p className={`mt-1 text-[13px] font-semibold ${mobileHeroTextClass}`}>Mau melakukan apa hari ini?</p>
            </div>
          </div>
          <div className="relative z-30 mt-4">
            <span className={`yuku-home-mobile-hero-eyebrow inline-flex max-w-[62%] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[8px] font-bold tracking-[0.08em] whitespace-nowrap ${isMobileHeroImageReady ? 'border-white/20 bg-white/10 text-white/85' : 'border-[#6C1DC9]/15 bg-white/70 text-[#6C1DC9]'}`}>
              <Sparkles className="h-3 w-3" /> TEMUKAN PENGALAMAN BARU
            </span>
            <h1 className={`mt-2.5 ${isMobileHeroPopout ? 'max-w-[58%]' : 'max-w-[62%]'} text-[24px] font-extrabold leading-[1.08] tracking-[-0.05em] sm:text-3xl ${mobileHeroTextClass}`}>Cari teman untuk setiap momen.</h1>
            <p className={`mt-2 ${isMobileHeroPopout ? 'max-w-[58%]' : 'max-w-[62%]'} text-[13px] leading-[1.55] ${isMobileHeroImageReady ? 'text-white/80' : 'text-[#51465F]/85'}`}>Temukan teman aktivitas dan layanan pilihan dalam satu tempat.</p>
            <button type="button" onClick={() => onNavigate('/talent')} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-extrabold text-[#53169D] shadow-[0_8px_22px_rgba(24,8,48,0.22)] transition hover:-translate-y-0.5 active:scale-[0.97]">
              Mulai Jelajah <Search className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="relative z-30 mt-3">
            <button type="button" onClick={() => onNavigate('/jasa-profesional')} className="yuku-home-mobile-hero-service-link inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-white/30 bg-white/12 px-3.5 text-white backdrop-blur-md transition hover:bg-white/20 active:scale-[0.98]">
              <BriefcaseBusiness className="h-3.5 w-3.5" />
              <span className="text-[10px] font-semibold">Butuh jasa profesional?</span>
              <span className="text-[10px] font-bold text-white">Jelajahi di sini ›</span>
            </button>
          </div>
        </div>
      </motion.section>}

      <motion.div {...reveal(0.04)} className={`yuku-home-hero ${heroMode === 'slide' ? 'block' : 'hidden lg:block'}`}>
        <HeroSection
          onExploreClick={() => onNavigate('/talent')}
          onSearch={handleSearch}
          onRegisterCustomerClick={() => onNavigate('/register')}
          onSlideLinkClick={(path) => onNavigate(path as AppRoute)}
          slides={heroSlides}
          slidesLoaded={heroSlidesLoaded}
        />
      </motion.div>

      <motion.div {...reveal(0.04)} className="yuku-home-section yuku-home-categories">
        <ActivityCategories onSelectCategory={handleSelectCategory} />
      </motion.div>

      <motion.div {...reveal(0.06)} className="yuku-home-section yuku-home-mode pt-4 sm:pt-0">
        <ServiceModeSection onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </motion.div>

      <motion.div {...reveal(0.08)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
        />
      </motion.div>

      <motion.div {...reveal(0.1)} className="yuku-home-section"><ProfessionalServicesSection onViewAll={() => onNavigate('/jasa-profesional')} /></motion.div>

      <motion.div {...reveal(0.12)} ref={promoSectionRef} className="yuku-home-section">
        <PromoCarousel
          promotions={promotions}
          isLoading={isLoadingPromotions}
          onNavigate={onNavigate}
        />
      </motion.div>

      <motion.nav aria-label="Informasi lainnya" className="mx-3 mb-5 mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-[#E8DDF8] bg-white px-3 py-3 text-[10px] font-semibold text-[#765C91]">
        <button type="button" onClick={() => onNavigate('/merchant-partner')} className="transition hover:text-[#6C1DC9]">Mitra</button>
        <button type="button" onClick={() => onNavigate('/cara-kerja')} className="transition hover:text-[#6C1DC9]">Cara Kerja</button>
        <button type="button" onClick={() => onNavigate('/faq')} className="transition hover:text-[#6C1DC9]">Bantuan</button>
        <button type="button" onClick={() => onNavigate('/daftar-talent')} className="transition hover:text-[#6C1DC9]">Jadi Talent</button>
      </motion.nav>
    </div>
  );
};
