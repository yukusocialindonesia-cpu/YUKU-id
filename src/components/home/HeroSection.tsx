import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { SearchActivityWidget } from './SearchActivityWidget';
import { HeroSlideRow } from '../../types/database';
import type { NativeHomeHeroSettings } from './NativeHomeHero';

interface HeroSectionProps {
  onExploreClick: () => void;
  onSearch: (activity: string, city: string) => void;
  onRegisterCustomerClick: () => void;
  /** Dipanggil saat slide dengan tautan internal (diawali "/") diklik. */
  onSlideLinkClick?: (path: string) => void;
  slides: HeroSlideRow[];
  slidesLoaded: boolean;
  /** Admin Beranda appearance image/color used when no active Hero Slide exists. */
  fallbackBackground: string;
  fallbackBackgroundPosition?: string;
  appearance: NativeHomeHeroSettings;
}

const SLIDE_INTERVAL_MS = 6000;

function isLightTextColor(value: string): boolean {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return true;
  const channels = [0, 2, 4].map((index) => parseInt(match[1].slice(index, index + 2), 16) / 255);
  const luminance = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2));
  return 0.2126 * luminance[0] + 0.7152 * luminance[1] + 0.0722 * luminance[2] > 0.55;
}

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
 * Hero Beranda berupa slide gambar yang diatur Admin
 * (Admin > "Slide Hero", tabel public.hero_slides).
 * Jika belum ada slide aktif, memakai /hero-home.jpg atau gradasi bermerek.
 */
export const HeroSection: React.FC<HeroSectionProps> = ({
  onExploreClick,
  onSearch,
  onRegisterCustomerClick,
  onSlideLinkClick,
  slides,
  slidesLoaded,
  fallbackBackground,
  fallbackBackgroundPosition = 'center',
  appearance,
}) => {
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  // Hanya satu gambar (HP atau desktop) yang dimuat, supaya HP tidak mengunduh gambar desktop.
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 1024px)');
    const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // Desktop photo height follows the actual headline + description height.
  // This keeps the photo edge directly below the copy, regardless of title wrapping,
  // Admin typography settings, or desktop viewport width. Mobile layout is untouched.
  useEffect(() => {
    if (!isDesktop) return;
    const section = heroSectionRef.current;
    const copy = heroCopyRef.current;
    const imageLayer = section?.firstElementChild as HTMLElement | null;
    if (!section || !copy || !imageLayer) return;

    const updateImageHeight = () => {
      const sectionTop = section.getBoundingClientRect().top;
      const copyBottom = copy.getBoundingClientRect().bottom;
      const height = Math.max(180, Math.ceil(copyBottom - sectionTop + 18));
      imageLayer.style.height = `${height}px`;
    };

    updateImageHeight();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateImageHeight)
      : null;
    observer?.observe(copy);
    window.addEventListener('resize', updateImageHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateImageHeight);
    };
  }, [isDesktop, appearance.home_title, appearance.home_description, appearance.home_eyebrow, appearance.home_title_size, appearance.home_description_size, appearance.home_content_offset_y, appearance.home_text_width]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(media.matches);
    const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  const total = slides.length;
  const useDarkTextScrim = isLightTextColor(appearance.home_text_color);
  const activeImageUrl = total > 0 ? slides[active]?.image_url || '' : '';

  useEffect(() => {
    if (active >= total) setActive(0);
  }, [total, active]);

  const next = useCallback(() => {
    if (total > 1) setActive((i) => (i + 1) % total);
  }, [total]);
  const prev = useCallback(() => {
    if (total > 1) setActive((i) => (i - 1 + total) % total);
  }, [total]);

  useEffect(() => {
    if (total <= 1 || paused || reducedMotion) return;
    const timer = window.setInterval(next, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [total, paused, reducedMotion, next, active]);

  const currentLink = total > 0 ? slides[active]?.link_url?.trim() || '' : '';
  const isExternal = /^https?:\/\//i.test(currentLink);
  const isInternal = currentLink.startsWith('/');

  const handleBackdropClick = () => {
    if (isInternal && onSlideLinkClick) onSlideLinkClick(currentLink);
  };

  return (
    <section
      ref={heroSectionRef}
      aria-roledescription="carousel"
      aria-label="Sorotan YUKU"
      className="relative overflow-visible bg-transparent lg:mx-auto lg:my-0 lg:aspect-[12/5] lg:h-auto lg:max-w-none lg:overflow-hidden lg:rounded-none lg:border-0 lg:shadow-none lg:ring-0"
      style={isDesktop && total === 0 ? ({
        '--yuku-home-background-position': fallbackBackgroundPosition,
        '--yuku-home-background-zoom': String(((appearance as NativeHomeHeroSettings & { home_bg_zoom?: number }).home_bg_zoom ?? 100) / 100),
      } as React.CSSProperties) : undefined}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        setTouchStartX(e.touches[0]?.clientX ?? null);
        setPaused(true);
      }}
      onTouchEnd={(e) => {
        const endX = e.changedTouches[0]?.clientX ?? null;
        if (touchStartX !== null && endX !== null) {
          const dx = endX - touchStartX;
          if (dx <= -50) next();
          else if (dx >= 50) prev();
        }
        setTouchStartX(null);
        setPaused(false);
      }}
    >
      {/* Gambar slide (crossfade): banner rasio tetap di HP, lapisan penuh di layar lebar.
          Rasio 12:5 sama dengan gambar desktop 1920x800, jadi foto tampil utuh di HP. */}
      {/* HP: banner foto di atas (tanpa teks menimpa wajah). md ke atas: lapisan penuh seperti semula. */}
      <div className="relative mx-3 mt-2 h-[280px] sm:mx-6 sm:h-[280px] rounded-[20px] sm:rounded-[26px] overflow-hidden border border-white/80 shadow-[0_14px_34px_rgba(104, 25, 200,0.12)] ring-1 ring-[#6819C8]/15 lg:absolute lg:inset-0 lg:m-0 lg:h-full lg:rounded-[inherit] lg:overflow-hidden lg:border-0 lg:shadow-none lg:ring-0">
        {total > 0 ? (
          slides.map((slide, index) => {
            // Slides share one viewport-sized box; mount only the current slide
            // and neighbors so distant lazy images do not all download on entry.
            const isNearActive = total <= 3
              || index === active
              || index === (active + 1) % total
              || index === (active - 1 + total) % total;
            if (!isNearActive) return null;
            const isCurrent = index === active;
            const mobileImageUrl = slide.mobile_image_url || slide.image_url;
            const isMobilePopout = isTransparentPopoutUrl(mobileImageUrl);
            const isDesktopPopout = isTransparentPopoutUrl(slide.image_url);
            return (
              <div
                key={slide.id}
                aria-hidden={!isCurrent}
                className={`absolute inset-0 transition-[opacity,transform] duration-700 motion-reduce:transition-none ${
                  isCurrent ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.02]'
                }`}
              >
                {broken[slide.id] ? (
                  <div className="w-full h-full bg-[#3D1174]" />
                ) : (
                  <>
                  {isMobilePopout && <div aria-hidden="true" className="absolute inset-0 lg:hidden bg-[#6418B8]" />}
                  {isDesktopPopout && <div aria-hidden="true" className="absolute inset-0 hidden lg:block bg-gradient-to-r from-[#35105F] via-[#6819C8] to-[#F45B88]" />}
                  {!isDesktop && (
                  <img
                    src={mobileImageUrl}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    onError={() => setBroken((p) => ({ ...p, [slide.id]: true }))}
                    className={isMobilePopout ? 'absolute bottom-0 right-0 h-[118%] w-[64%] object-contain object-bottom drop-shadow-[0_18px_24px_rgba(20,5,45,0.35)] lg:hidden' : 'absolute inset-0 h-full w-full object-contain object-center lg:hidden'}
                  />
                  )}
                  {isDesktop && (
                  <img
                    src={slide.image_url}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    onError={() => setBroken((p) => ({ ...p, [slide.id]: true }))}
                    className={isDesktopPopout ? 'absolute bottom-0 right-0 hidden h-[118%] w-[64%] object-contain object-bottom drop-shadow-[0_18px_24px_rgba(20,5,45,0.35)] lg:block' : 'yuku-home-hero-image hidden h-full w-full object-cover object-center lg:block'}
                  />
                  )}
                  </>
                )}
              </div>
            );
          })
        ) : !slidesLoaded ? (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-slate-200/70 animate-pulse motion-reduce:animate-none"
          />
        ) : (
          <div aria-hidden="true" className="yuku-home-admin-background absolute inset-0" style={{ background: fallbackBackground, backgroundSize: 'cover', backgroundPosition: fallbackBackgroundPosition, backgroundRepeat: 'no-repeat' }} />
        )}

        {/* Scrim kiri agar teks tetap terbaca di atas gambar apa pun */}
        {(total > 0 || slidesLoaded) && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 hidden w-[62%] lg:block lg:bg-gradient-to-r ${useDarkTextScrim ? 'lg:from-black/65 lg:via-black/30 lg:to-transparent' : 'lg:from-white/90 lg:via-white/55 lg:to-transparent'}`}
          />
        )}

        {/* Area klik slide (di belakang konten) */}
        {isExternal && (
          <a
            href={currentLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={slides[active]?.title}
            className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6819C8]"
          />
        )}
        {isInternal && (
          <button
            type="button"
            onClick={handleBackdropClick}
            aria-label={slides[active]?.title}
            className="absolute inset-0 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6819C8]"
          />
        )}

        {/* Kontrol slide: panah + titik */}
        {total > 1 && (
          <div className="absolute z-20 bottom-2 left-1/2 -translate-x-1/2 lg:left-auto lg:translate-x-0 lg:bottom-5 lg:right-6 flex items-center gap-2">
            <div role="tablist" aria-label="Pilih slide" className="flex items-center mr-1">
              {slides.map((slide, index) => {
                const isCurrent = index === active;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    aria-label={`Slide ${index + 1}: ${slide.title}`}
                    onClick={() => setActive(index)}
                    className="min-w-[28px] min-h-[40px] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8] rounded-lg"
                  >
                    <span
                      className={`block h-2 rounded-full transition-all duration-200 ${
                        isCurrent ? 'w-6 bg-white shadow' : 'w-2 bg-white/60 hover:bg-white/90'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={prev}
              aria-label="Slide sebelumnya"
              className="hidden lg:inline-flex w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#3D1174] shadow items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Slide berikutnya"
              className="hidden lg:inline-flex w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#3D1174] shadow items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Konten tetap di depan slide */}
      <div
        className="relative z-10 pointer-events-none max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-4 lg:pt-14 lg:pb-14"
      >
        <div
          ref={heroCopyRef}
          className="yuku-home-hero-copy lg:max-w-xl"
          style={{
            maxWidth: appearance.home_text_width,
            marginInline: appearance.home_text_align === 'center' ? 'auto' : undefined,
            textAlign: appearance.home_text_align,
            color: appearance.home_text_color,
            transform: `translateY(${appearance.home_content_offset_y}px)`,
          }}
        >
          {appearance.home_eyebrow.trim() && (
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.16em]" style={{ color: appearance.home_text_color, opacity: 0.82 }}>
              {appearance.home_eyebrow}
            </p>
          )}
          <h1
            className="mb-2 whitespace-pre-line font-black tracking-tight lg:mb-4"
            style={{ color: appearance.home_text_color, fontSize: appearance.home_title_size, lineHeight: 1.06 }}
          >
            {appearance.home_title.trim()}
          </h1>
          <p
            className="max-w-2xl leading-relaxed"
            style={{ color: appearance.home_text_color, opacity: 0.9, fontSize: appearance.home_description_size }}
          >
            {appearance.home_description}
          </p>
        </div>

        <div className="mt-2 lg:mt-6 lg:max-w-3xl pointer-events-auto">
          <SearchActivityWidget onSearch={onSearch} />
          {/* HP: tiga poin keamanan dalam satu baris (huruf kecil), tombol daftar satu baris penuh di bawahnya.
              Layar sangat sempit: poin boleh turun baris. Layar lebar: satu baris seperti semula. */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] leading-snug text-slate-700 lg:justify-start lg:gap-x-5 lg:gap-y-1.5 lg:text-xs">
            <span className="flex items-center gap-1 lg:gap-1.5"><span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#6819C8]/70" />Ruang publik & aman</span>
            <span className="flex items-center gap-1 lg:gap-1.5"><span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#6819C8]/70" />Bukan aplikasi kencan</span>
            <span className="flex items-center gap-1 lg:gap-1.5"><span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#6819C8]/70" />Verifikasi 18+</span>
            <div className="basis-full flex flex-wrap items-center gap-2 lg:basis-auto">
              <button
                type="button"
                onClick={onExploreClick}
                className="w-full lg:w-auto rounded-full bg-[#6819C8] px-5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#53169D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {appearance.home_cta_text || 'Mulai jelajah'}
              </button>
              <button
                type="button"
                onClick={onRegisterCustomerClick}
                className="w-full lg:w-auto rounded-full border border-[#6819C8]/25 bg-white/90 px-4 py-2 text-xs font-bold text-[#3D1174] shadow-sm transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8]"
              >
                Daftar gratis
              </button>
            </div>
          </div>
        </div>
      </div>

    </section>
  );
};
