import React, { useEffect, useState } from 'react';
import { ArrowRight, BriefcaseBusiness, CalendarDays, CarFront, GraduationCap, HeartHandshake, House, MapPinned, Palette, PawPrint, Sparkles, UserRound, Wrench, ChevronDown, type LucideIcon } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../../lib/supabase';

interface ServiceSubcategory {
  id: string;
  title: string;
  description: string;
  verification_level: string;
  delivery_modes: string[];
}

interface ServiceCategory {
  id: string;
  title: string;
  description: string;
  icon_name: string;
  professional_service_subcategories: ServiceSubcategory[];
}

const iconMap: Record<string, LucideIcon> = {
  mappinned: MapPinned,
  heartshake: HeartHandshake,
  hearthandshake: HeartHandshake,
  userround: UserRound,
  carfront: CarFront,
  house: House,
  briefcasebusiness: BriefcaseBusiness,
  palette: Palette,
  calendardays: CalendarDays,
  sparkles: Sparkles,
  pawprint: PawPrint,
  wrench: Wrench,
  graduationcap: GraduationCap,
};

const verificationLabels: Record<string, string> = {
  identity: 'Verifikasi identitas',
  reference: 'Identitas & referensi',
  credential: 'Pemeriksaan kompetensi',
  license: 'Pemeriksaan izin profesi',
};

export const ProfessionalServicesSection: React.FC<{ onViewAll: () => void; refreshKey?: number }> = ({ onViewAll, refreshKey = 0 }) => {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Android and phone-sized web use the same compact homepage layout.
  // Keep the breakpoint reactive so orientation and viewport changes do not
  // leave the homepage section in a layout chosen at its first render.
  const isAndroidNative = Capacitor.getPlatform() === 'android';
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    isAndroidNative || (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches)
  );

  useEffect(() => {
    if (isAndroidNative) return;
    const media = window.matchMedia('(max-width: 767px)');
    const updateViewport = () => setIsCompactViewport(media.matches);
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, [isAndroidNative]);

  const useCompactLayout = isCompactViewport;

  const sectionRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    let requested = false;
    let observer: IntersectionObserver | null = null;

    const load = async () => {
      if (requested) return;
      requested = true;

      const { data, error } = await supabase
        .from('professional_service_categories')
        .select('id, title, description, icon_name, professional_service_subcategories(id, title, description, verification_level, delivery_modes)')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (!active) return;
      if (error) {
        // Migration may not have been applied yet. Keep the existing homepage healthy.
        console.info('YUKU Professional Services belum tersedia:', error.message);
        setLoaded(true);
        return;
      }

      setCategories((data || []) as ServiceCategory[]);
      setLoaded(true);
    };

    const target = sectionRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      void load();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            void load();
            observer?.disconnect();
          }
        },
        { rootMargin: '350px 0px' }
      );
      observer.observe(target);
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [refreshKey]);

  return (
    <section ref={sectionRef} className={`yuku-home-professional-services bg-transparent ${useCompactLayout ? "py-2 sm:py-8" : "py-3 sm:py-8"}`}>
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className={`flex items-center justify-between gap-2 sm:mb-5 sm:items-end sm:gap-4 ${useCompactLayout ? "mb-2.5" : "mb-4"}`}>
          <div>
            <span className="mb-1 block text-xs font-extrabold uppercase tracking-[0.14em] text-[#6819C8] sm:text-xs">LAYANAN PROFESIONAL</span>
            <h2 className="text-[18px] font-extrabold tracking-[-0.04em] text-[#24212A] sm:text-2xl">Jasa Profesional</h2>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-slate-600 sm:text-sm">Jelajahi kategori layanan untuk kebutuhan sehari-hari maupun profesional.</p>
          </div>
          <button type="button" onClick={onViewAll} style={{ backgroundColor: "#FFFFFF", color: "#6819C8", border: "1px solid #E7E7EB" }} className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-[12px] font-extrabold leading-none shadow-sm transition active:scale-95 sm:text-sm ${useCompactLayout ? "min-h-8 px-3 py-2" : "min-h-10"}`}><span className="!bg-transparent" style={{ color: "#6819C8" }}>Lihat semua</span><ArrowRight className="h-3 w-3 shrink-0" /></button>
        </div>

        {!loaded ? (
          <div className={`grid grid-cols-2 sm:grid-cols-4 sm:gap-3 ${useCompactLayout ? "gap-1.5" : "gap-2"}`} aria-label="Memuat kategori jasa profesional">
            {[1, 2, 3, 4].map((item) => <div key={item} className={`animate-pulse rounded-[17px] border border-[#E7E7EB] bg-white sm:h-[124px] ${useCompactLayout ? "h-[82px]" : "h-[98px]"}`} />)}
          </div>
        ) : categories.length === 0 ? (
          <button type="button" onClick={onViewAll} className="group flex w-full items-center justify-between gap-3 rounded-[20px] border border-[#E7E7EB] bg-white p-4 text-left shadow-[0_8px_24px_rgba(61,17,116,0.06)] transition hover:border-[#661EC8]/35 hover:shadow-[0_12px_28px_rgba(61,17,116,0.10)] sm:p-5">
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-white text-[#6819C8] ring-1 ring-[#E7E7EB]"><BriefcaseBusiness aria-hidden="true" className="h-6 w-6" strokeWidth={2.1} /></span>
              <span className="min-w-0"><span className="block text-sm font-extrabold text-[#24212A]">Jelajahi layanan profesional</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-500">Lihat kategori layanan yang sedang disiapkan di YUKU.</span></span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-[#6819C8] transition-transform group-hover:translate-x-1" />
          </button>
        ) : (
        <div className={`grid grid-cols-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 ${useCompactLayout ? "gap-2" : "gap-2.5"}`}>
          {(useCompactLayout ? categories.slice(0, 4) : categories).map((category) => {
            const normalizedIconName = category.icon_name.toLowerCase().replace(/[^a-z]/g, '');
            const CategoryIcon = iconMap[normalizedIconName] || BriefcaseBusiness;
            const expanded = expandedId === category.id;
            return (
              <article key={category.id} className={`group h-fit overflow-hidden rounded-[17px] border bg-white transition-all duration-200 active:scale-[0.99] motion-reduce:transition-none ${expanded ? 'border-[#CDB5E5] shadow-md shadow-[#24212A]/[0.06]' : 'border-[#E7E7EB] shadow-[0_4px_14px_rgba(36,33,42,0.045)]'}`}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : category.id)}
                  className={`w-full text-left transition-all duration-200 hover:bg-[#FAFAFB] active:bg-[#F1F1F3] motion-reduce:transition-none ${useCompactLayout ? "flex min-h-[78px] items-center gap-2 p-2.5 sm:min-h-[100px] sm:gap-3 sm:p-3.5" : "flex min-h-[100px] flex-col items-start justify-between gap-3 p-3.5 sm:min-h-[116px] sm:gap-3.5 sm:p-4"}`}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white sm:h-11 sm:w-11"
                    style={{
                      background: 'linear-gradient(145deg, #6819C8 0%, #8528D8 100%)',
                      border: '1px solid #8B45DF',
                      color: '#FFFFFF',
                      boxShadow: '0 4px 10px rgba(65, 20, 110, 0.20)',
                    }}
                  >
                    <CategoryIcon aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" strokeWidth={2.1} />
                  </span>
                  <span className={useCompactLayout ? "min-w-0 flex-1" : "flex w-full items-center justify-between gap-2"}>
                    <span className={useCompactLayout ? "block text-xs font-extrabold leading-snug text-[#24212A] sm:text-sm" : "min-w-0 text-[12px] font-extrabold leading-snug text-[#24212A] sm:text-sm"}>{category.title}</span>
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${useCompactLayout ? "text-[#6819C8]" : "text-slate-400"} ${expanded ? 'rotate-180' : ''}`} />
                </button>
                {expanded && (
                  <div className="border-t border-[#E7E7EB] bg-white px-3 py-3 sm:px-4">
                    <p className="mb-2 text-xs leading-relaxed text-slate-600">{category.description}</p>
                    <ul className="space-y-2">
                      {(category.professional_service_subcategories || []).map((service) => (
                        <li key={service.id} className="border-t border-[#E7E7EB] pt-2 first:border-0 first:pt-0">
                          <p className="text-xs font-semibold text-[#6819C8]">{service.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{service.description}</p>
                          <p className="mt-1 text-xs font-medium text-[#6819C8]">{verificationLabels[service.verification_level] || 'Verifikasi sesuai layanan'}</p>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-slate-500">
                      Penyedia layanan akan tampil setelah tersedia dan lolos verifikasi <ArrowRight className="h-3 w-3" />
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
};
