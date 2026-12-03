import React, { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight, Megaphone } from 'lucide-react';
import { PromotionRow } from '../../types/database';
import { AppRoute } from '../../types/navigation';

interface PromoCarouselProps {
  promotions: PromotionRow[];
  isLoading?: boolean;
  nativeVisual?: boolean;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

// Sama dengan banner Hero di atasnya.
const SLIDE_INTERVAL_MS = 6000;
const DEFAULT_RATIO = 16 / 9;

export const PromoCarousel: React.FC<PromoCarouselProps> = ({
  promotions,
  isLoading = false,
  nativeVisual = false,
  onNavigate,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  // Rasio asli tiap poster (lebar/tinggi), diisi saat gambar selesai dimuat,
  // supaya kotak slide mengikuti poster dan isinya tidak terpotong.
  const [imageRatios, setImageRatios] = useState<Record<string, number>>({});
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      setPrefersReducedMotion(media.matches);
      const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    }
  }, []);

  useEffect(() => {
    if (activeIndex >= promotions.length) {
      setActiveIndex(0);
    }
  }, [promotions.length, activeIndex]);

  const totalSlides = promotions.length;
  const rawRatio = imageRatios[promotions[activeIndex]?.id ?? ''] ?? DEFAULT_RATIO;
  // Native Beranda follows Jelajah's natural poster proportions; web stays unchanged.
  const frameRatio = nativeVisual ? rawRatio : Math.min(3, Math.max(1.5, rawRatio));

  const handleNext = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const handlePrev = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  // Geser otomatis. Dihentikan saat disentuh/di-hover atau jika pengguna meminta mengurangi gerakan.
  useEffect(() => {
    if (totalSlides <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(handleNext, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [totalSlides, isPaused, prefersReducedMotion, handleNext, activeIndex]);

  const handlePosterClick = (promo: PromotionRow) => {
    const rawLink = promo.link_url?.trim();
    if (!rawLink) return;
    if (rawLink.startsWith('/')) {
      onNavigate(rawLink as AppRoute);
    }
  };

  return (
    <section aria-label="Ruang Promosi YUKU" className="relative bg-transparent py-4 sm:py-10">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        {isLoading ? (
          <div className="aspect-[16/9] w-full animate-pulse rounded-[18px] border border-[#6C1DC9]/10 bg-gradient-to-br from-[#F6F1FF] to-slate-100 sm:rounded-3xl md:mx-auto md:max-w-[1000px]" />
        ) : totalSlides === 0 ? (
          <div className="flex min-h-[104px] w-full flex-col items-start justify-between gap-2.5 rounded-[18px] border border-[#6C1DC9]/10 bg-gradient-to-r from-[#F6F1FF] via-white to-[#F6F1FF] px-3 py-3.5 sm:aspect-[21/6] sm:flex-row sm:items-center sm:gap-4 sm:rounded-2xl sm:px-6 sm:py-8">
            <div className="flex max-w-2xl items-start gap-2.5 sm:gap-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#53169D] to-[#8B5CF6] text-white sm:h-11 sm:w-11">
                <Megaphone className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[12px] font-extrabold text-[#3D1174] sm:text-base">
                  Etalase Poster Promosi Resmi
                </h3>
                <p className="text-[10px] leading-relaxed text-slate-600 sm:text-sm">
                  Belum ada poster promosi aktif saat ini. Penawaran spesial, kampanye komunitas, dan pengumuman resmi YUKU akan tampil berjalan otomatis di sini.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/talent')}
              className="min-h-9 w-full shrink-0 cursor-pointer rounded-xl bg-gradient-to-r from-[#53169D] to-[#6C1DC9] px-4 py-2 text-[10px] font-extrabold text-white transition-colors hover:from-[#3D1174] hover:to-[#53169D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9] sm:min-h-11 sm:w-auto sm:text-xs"
            >
              Jelajahi Talent
            </button>
          </div>
        ) : (
          <div
            className="relative md:mx-auto md:max-w-[1000px]"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onFocusCapture={() => setIsPaused(true)}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsPaused(false);
            }}
            onTouchStart={(e) => {
              setTouchStartX(e.touches[0]?.clientX ?? null);
              setIsPaused(true);
            }}
            onTouchEnd={(e) => {
              const endX = e.changedTouches[0]?.clientX ?? null;
              if (touchStartX !== null && endX !== null) {
                const deltaX = endX - touchStartX;
                if (deltaX <= -40) {
                  handleNext();
                } else if (deltaX >= 40) {
                  handlePrev();
                }
              }
              setTouchStartX(null);
              setIsPaused(false);
            }}
          >
            {/* Kotak mengikuti rasio asli poster yang sedang tampil (dibatasi 3:2 sampai 3:1), jadi poster tidak terpotong. */}
            <div
              className={`relative w-full touch-pan-y overflow-hidden ${nativeVisual ? "rounded-2xl border border-purple-100 bg-[#3D1174] shadow-[0_10px_28px_rgba(76,29,149,0.14)]" : "rounded-[18px] border border-white/90 bg-slate-900 shadow-[0_10px_26px_rgba(108,29,201,0.10)] ring-1 ring-[#6C1DC9]/10 sm:rounded-[28px] sm:shadow-[0_20px_48px_rgba(108,29,201,0.14)]"}` }
              style={{ aspectRatio: String(frameRatio) }}
            >
              {promotions.map((promo, index) => {
                const isCurrent = index === activeIndex;
                // Keep only the active poster and its immediate neighbors eligible
                // for image loading; distant slides remain lightweight until needed.
                const isNearActive =
                  isCurrent ||
                  index === (activeIndex + 1) % totalSlides ||
                  index === (activeIndex - 1 + totalSlides) % totalSlides;
                const isBroken = Boolean(brokenImageIds[promo.id]);
                const link = promo.link_url?.trim() || '';
                const isExternal = link.startsWith('http://') || link.startsWith('https://');
                const isInternal = link.startsWith('/');

                const slideBody = (
                  <div className="relative w-full h-full">
                    {isBroken ? (
                      <div className="w-full h-full bg-gradient-to-br from-[#3D1174] via-[#6C1DC9] to-slate-900 flex flex-col items-center justify-center p-6 text-center text-white">
                        <Megaphone className="w-8 h-8 text-purple-200 mb-2" />
                        <p className="text-sm sm:text-base font-bold">{promo.title}</p>
                      </div>
                    ) : (
                      <img
                        src={isNearActive ? promo.image_url : undefined}
                        alt={promo.title || 'Poster promosi YUKU'}
                        referrerPolicy="no-referrer"
                        loading={isCurrent ? 'eager' : 'lazy'}
                        decoding="async"
                        fetchPriority={isCurrent ? 'high' : 'low'}
                        onLoad={(e) => {
                          const { naturalWidth, naturalHeight } = e.currentTarget;
                          if (naturalWidth > 0 && naturalHeight > 0) {
                            setImageRatios((prev) => ({
                              ...prev,
                              [promo.id]: naturalWidth / naturalHeight,
                            }));
                          }
                        }}
                        onError={() => setBrokenImageIds((prev) => ({ ...prev, [promo.id]: true }))}
                        className="w-full h-full object-contain"
                      />
                    )}

                    {(isInternal || isExternal) && (
                      <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl bg-slate-950/80 text-white text-[10px] sm:text-xs font-bold inline-flex items-center gap-1 sm:gap-1.5 backdrop-blur-xs">
                        <span>Lihat Promo</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-purple-200" />
                      </div>
                    )}
                  </div>
                );

                return (
                  <div
                    key={promo.id}
                    aria-hidden={!isCurrent}
                    className={`absolute inset-0 transition-[opacity,transform] duration-700 motion-reduce:transition-none ${
                      isCurrent ? 'opacity-100 scale-100 z-10' : 'opacity-0 scale-[1.015] pointer-events-none'
                    }`}
                  >
                    {isExternal ? (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        tabIndex={isCurrent ? 0 : -1}
                        className="block w-full h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6C1DC9]"
                        aria-label={promo.title}
                      >
                        {slideBody}
                      </a>
                    ) : isInternal ? (
                      <button
                        type="button"
                        onClick={() => handlePosterClick(promo)}
                        tabIndex={isCurrent ? 0 : -1}
                        className="block w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6C1DC9]"
                        aria-label={promo.title}
                      >
                        {slideBody}
                      </button>
                    ) : (
                      slideBody
                    )}
                  </div>
                );
              })}

              {/* Kontrol: titik di atas gambar (seperti Hero), panah hanya di layar lebar */}
              {totalSlides > 1 && (
                <div className="absolute z-20 bottom-2 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:bottom-4 md:right-5 flex items-center gap-2">
                  <div role="tablist" aria-label="Pilih poster promosi" className="flex items-center mr-1">
                    {promotions.map((promo, index) => {
                      const isCurrent = index === activeIndex;
                      return (
                        <button
                          key={promo.id}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={`Tampilkan poster ${index + 1}: ${promo.title}`}
                          onClick={() => setActiveIndex(index)}
                          className="flex min-h-9 min-w-7 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9]"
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
                    onClick={handlePrev}
                    aria-label="Poster sebelumnya"
                    className="hidden md:inline-flex w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#3D1174] shadow items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Poster berikutnya"
                    className="hidden md:inline-flex w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#3D1174] shadow items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
