import React, { useEffect, useRef, useState } from 'react';
import { Coffee, ShoppingBag, Film, Sparkles, Users, MessageCircle, RefreshCw, AlertCircle } from 'lucide-react';
import { ActivityCategory, ActivityCategoryId } from '../../types/talent';
import { fetchCategoriesFromSupabase } from '../../utils/supabaseMarketplace';

interface ActivityCategoriesProps {
  onSelectCategory: (categoryId: ActivityCategoryId) => void;
}

export const ActivityCategories: React.FC<ActivityCategoriesProps> = ({ onSelectCategory }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const resumeTimer = useRef<number | null>(null);
  const [interacting, setInteracting] = useState(false);

  const loadCategories = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCategoriesFromSupabase();
      setCategories(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat kategori teman.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCategories();
  }, []);

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'Coffee':
      case 'utensils':
        return <Coffee className="h-4 w-4" />;
      case 'ShoppingBag':
        return <ShoppingBag className="h-4 w-4" />;
      case 'Film':
        return <Film className="h-4 w-4" />;
      case 'Sparkles':
        return <Sparkles className="h-4 w-4" />;
      case 'Users':
        return <Users className="h-4 w-4" />;
      case 'MessageCircle':
        return <MessageCircle className="h-4 w-4" />;
      default:
        return <Coffee className="h-4 w-4" />;
    }
  };

  const railClass = 'flex gap-2.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-1.5 pr-3 sm:pr-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || loading || errorMsg || categories.length < 2 || interacting) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let previous = 0;
    const tick = (time: number) => {
      if (document.visibilityState === 'visible') {
        const elapsed = previous ? Math.min(time - previous, 32) : 0;
        rail.scrollLeft += elapsed * 0.022;
        const loopPoint = rail.scrollWidth / 2;
        if (loopPoint > 0 && rail.scrollLeft >= loopPoint) rail.scrollLeft -= loopPoint;
      }
      previous = time;
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [categories.length, errorMsg, interacting, loading]);

  const pauseForInteraction = () => {
    if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current);
    setInteracting(true);
  };
  const resumeAfterInteraction = () => {
    if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setInteracting(false), 1400);
  };

  useEffect(() => () => {
    if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current);
  }, []);

  return (
    <section className="relative w-full bg-transparent py-5 sm:py-9">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-end justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#661EC8]">
              TEMAN AKTIVITAS
            </span>
            <h2 className="text-[20px] font-black tracking-[-0.055em] text-[#28133D] sm:text-2xl">
              Pilihan Aktivitas
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#81758E] sm:text-sm">
              Pilih aktivitas, temukan teman yang cocok.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-[#661EC8]/15 bg-white/70 px-3 py-1.5 text-[12px] font-semibold text-[#661EC8] sm:text-xs">
            Geser
          </span>
        </div>

        {loading ? (
          <div className={railClass} aria-label="Memuat kategori teman">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-[78px] w-[90px] shrink-0 animate-pulse rounded-[18px] border border-[#661EC8]/15 bg-white sm:w-[104px]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#661EC8]/15 bg-white p-4 text-xs text-[#661EC8]">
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
        ) : categories.length === 0 ? (
          <div className="rounded-2xl border border-[#661EC8]/15 bg-white px-4 py-5 text-center text-xs text-slate-600">
            Kategori teman belum tersedia.
          </div>
        ) : (
          <div
            ref={railRef}
            className={railClass}
            onMouseEnter={pauseForInteraction}
            onMouseLeave={resumeAfterInteraction}
            onTouchStart={pauseForInteraction}
            onTouchEnd={resumeAfterInteraction}
            onTouchCancel={resumeAfterInteraction}
            onFocus={pauseForInteraction}
            onBlur={resumeAfterInteraction}
            aria-label="Pilihan aktivitas, dapat digeser"
          >
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 gap-2.5" aria-hidden={copy === 1}>
                {categories.map((cat) => (
                  <button
                    type="button"
                    key={`${copy}-${cat.id}`}
                    tabIndex={copy === 1 ? -1 : 0}
                    disabled={copy === 1}
                    onClick={() => onSelectCategory(cat.id)}
                    className="group flex min-h-[82px] w-[90px] shrink-0 flex-col items-center justify-center gap-2 rounded-[17px] border border-white bg-white/85 px-2 py-2 text-center text-[#4F169D] shadow-[0_5px_18px_rgba(79,22,157,0.07)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-[#A978FF] hover:shadow-[0_10px_24px_rgba(79,22,157,0.12)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/30 motion-reduce:transform-none sm:min-h-[90px] sm:w-[104px] sm:gap-2 sm:rounded-[20px] sm:py-3"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-[15px] bg-gradient-to-br from-[#7C35D5] to-[#53169D] text-white shadow-[0_7px_15px_rgba(102,30,200,.24)] ring-1 ring-white transition-transform group-hover:scale-105 sm:h-12 sm:w-12">
                      {getIcon(cat.iconName)}
                    </span>
                    <span className="line-clamp-2 text-[12px] font-extrabold leading-tight text-[#38234B] sm:text-[13px]">
                      {cat.title}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
