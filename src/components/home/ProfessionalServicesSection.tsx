import React, { useEffect, useState } from 'react';
import { ArrowRight, BriefcaseBusiness, CalendarDays, CarFront, GraduationCap, HeartHandshake, House, MapPinned, Palette, PawPrint, Sparkles, UserRound, Wrench, ChevronDown } from 'lucide-react';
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

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  MapPinned, HeartHandshake, UserRound, CarFront, House, BriefcaseBusiness,
  Palette, CalendarDays, Sparkles, PawPrint, Wrench, GraduationCap,
};

const verificationLabels: Record<string, string> = {
  identity: 'Verifikasi identitas',
  reference: 'Identitas & referensi',
  credential: 'Pemeriksaan kompetensi',
  license: 'Pemeriksaan izin profesi',
};

export const ProfessionalServicesSection: React.FC<{ onViewAll: () => void }> = ({ onViewAll }) => {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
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

    void load();
    return () => { active = false; };
  }, []);

  return (
    <section className="bg-transparent py-2.5 sm:py-10">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-2 flex items-center justify-between gap-2 sm:mb-4 sm:items-end sm:gap-3">
          <div>
            <span className="mb-0.5 block text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#8B5CF6] sm:text-[10px]">LAYANAN PROFESIONAL</span>
            <h2 className="text-[18px] font-extrabold tracking-[-0.04em] text-[#3D1174] sm:text-2xl">Jasa Profesional</h2>
            <p className="mt-0.5 hidden max-w-xl text-[10px] leading-relaxed text-slate-500 sm:block sm:text-sm">Temukan tenaga ahli dan layanan terpercaya untuk kebutuhan sehari-hari maupun profesional.</p>
          </div>
          <button type="button" onClick={onViewAll} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[#F6F1FF] px-3 py-2 text-[10px] font-extrabold text-[#6C1DC9] transition hover:bg-[#6C1DC9]/10 sm:text-[11px]">Lihat semua <ArrowRight className="h-3 w-3" /></button>
        </div>

        {!loaded ? (
          <div className="flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-4 sm:gap-3 sm:overflow-visible" aria-label="Memuat kategori jasa profesional">
            {[1, 2, 3, 4].map((item) => <div key={item} className="h-[68px] w-[132px] shrink-0 animate-pulse rounded-[14px] border border-[#6C1DC9]/10 bg-white/80 sm:h-[124px] sm:w-auto" />)}
          </div>
        ) : categories.length === 0 ? (
          <button type="button" onClick={onViewAll} className="group flex w-full items-center justify-between gap-3 rounded-[20px] border border-[#6C1DC9]/15 bg-gradient-to-r from-white to-[#F1E8FF] p-4 text-left shadow-[0_8px_24px_rgba(61,17,116,0.06)] transition hover:border-[#6C1DC9]/35 hover:shadow-[0_12px_28px_rgba(61,17,116,0.10)] sm:p-5">
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-[#6C1DC9] to-[#8B5CF6] text-white shadow-md shadow-[#6C1DC9]/20"><BriefcaseBusiness className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block text-sm font-extrabold text-[#3D1174]">Jelajahi layanan profesional</span><span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">Temukan tenaga ahli dan penyedia jasa sesuai kebutuhanmu.</span></span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-[#6C1DC9] transition-transform group-hover:translate-x-1" />
          </button>
        ) : (
        <div className="flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:pb-0 sm:snap-none lg:grid-cols-4">
          {categories.map((category) => {
            const Icon = iconMap[category.icon_name] || BriefcaseBusiness;
            const expanded = expandedId === category.id;
            return (
              <article key={category.id} className={`w-[132px] shrink-0 snap-start overflow-hidden rounded-[14px] border bg-white transition-colors sm:w-auto sm:rounded-[17px] ${expanded ? 'border-[#6C1DC9]/35 shadow-md shadow-[#6C1DC9]/[0.06]' : 'border-[#6C1DC9]/10 shadow-[0_5px_15px_rgba(61,17,116,0.04)]'}`}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : category.id)}
                  className="flex min-h-[72px] w-full flex-col items-start justify-between gap-1.5 p-2.5 text-left sm:min-h-[124px] sm:gap-3 sm:p-4"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#6C1DC9] to-[#8B5CF6] text-white shadow-[0_4px_10px_rgba(108,29,201,0.16)] sm:h-9 sm:w-9 sm:rounded-xl">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold leading-snug text-[#3D1174] sm:text-sm">{category.title}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                {expanded && (
                  <div className="border-t border-[#6C1DC9]/10 bg-[#F6F1FF] px-3 py-3 sm:px-4">
                    <p className="mb-2 text-[11px] leading-relaxed text-slate-600">{category.description}</p>
                    <ul className="space-y-2">
                      {(category.professional_service_subcategories || []).map((service) => (
                        <li key={service.id} className="border-t border-[#6C1DC9]/10 pt-2 first:border-0 first:pt-0">
                          <p className="text-xs font-semibold text-[#6C1DC9]">{service.title}</p>
                          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{service.description}</p>
                          <p className="mt-1 text-[10px] font-medium text-[#6C1DC9]">{verificationLabels[service.verification_level] || 'Verifikasi sesuai layanan'}</p>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      Detail pemesanan segera tersedia <ArrowRight className="h-3 w-3" />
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
