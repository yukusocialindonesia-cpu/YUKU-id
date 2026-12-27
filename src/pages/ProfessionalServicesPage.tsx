import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BriefcaseBusiness, Search, ShieldCheck, MapPin, Monitor, ChevronRight, BadgeCheck, MapPinned, HeartHandshake, UserRound, CarFront, House, Palette, CalendarDays, Sparkles, PawPrint, Wrench, GraduationCap, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { AppRoute } from '../types/navigation';
import { PROFESSIONAL_SERVICES_CATALOG } from '../data/professionalServicesCatalog';

import '../styles/professional-services-android.css';
interface ServiceItem {
  id: string;
  title: string;
  description: string;
  verification_level: string;
  delivery_modes: string[];
}
interface ServiceGroup {
  id: string;
  title: string;
  description: string;
  icon_name: string;
  professional_service_subcategories: ServiceItem[];
}
interface ProviderItem {
  id: string;
  service_description: string;
  rate_amount: number;
  pricing_unit: string;
  service_city: string | null;
  delivery_modes: string[];
  provider: { user_id: string; display_name: string; avatar_url: string | null; city: string | null; headline: string | null; is_profile_complete: boolean };
  subcategory: { id: string; title: string; category_id: string };
}
interface Props {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}
const verificationLabel: Record<string, string> = {
  identity: 'Verifikasi identitas',
  reference: 'Identitas & referensi',
  credential: 'Verifikasi kompetensi',
  license: 'Verifikasi izin profesi',
};

export const ProfessionalServicesPage: React.FC<Props> = ({ onNavigate }) => {
  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const [showAllProviders, setShowAllProviders] = useState(false);
  const [groups, setGroups] = useState<ServiceGroup[]>([]);
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [providerCount, setProviderCount] = useState(0);
  const [loadingMoreProviders, setLoadingMoreProviders] = useState(false);
  const PROVIDER_PAGE_SIZE = 40;
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState('');
  const [mode, setMode] = useState<'all' | 'online' | 'offline'>('all');
  const [query, setQuery] = useState('');
  const [cityQuery, setCityQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [providerError, setProviderError] = useState('');
  const providerSectionRef = useRef<HTMLElement>(null);
  const loadRequestRef = useRef(0);

  const load = async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setProviderError('');

    try {
      const { data, error: fetchError } = await supabase
        .from('professional_service_categories')
        .select('id, title, description, icon_name, sort_order, professional_service_subcategories(id, title, description, verification_level, delivery_modes, sort_order)')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('sort_order', { referencedTable: 'professional_service_subcategories', ascending: true })
        .eq('professional_service_subcategories.is_active', true);

      if (requestId !== loadRequestRef.current) return;

      // Keep the local taxonomy as a fallback, but never treat a failed provider
      // query as an empty catalogue.
      const liveGroups = !fetchError && data?.length
        ? data as ServiceGroup[]
        : PROFESSIONAL_SERVICES_CATALOG as ServiceGroup[];
      setGroups(liveGroups);

      const professionalProviders = await supabase
        .from('professional_talent_services')
        .select('id, service_description, rate_amount, pricing_unit, service_city, delivery_modes, provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, is_profile_complete, review_status), subcategory:professional_service_subcategories!inner(id, title, category_id, is_active, category:professional_service_categories!inner(is_active))', { count: 'exact' })
        .eq('approval_status', 'approved')
        .eq('provider.is_profile_complete', true)
        .eq('provider.review_status', 'approved')
        .eq('subcategory.is_active', true)
        .eq('subcategory.category.is_active', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(0, PROVIDER_PAGE_SIZE - 1);

      if (requestId !== loadRequestRef.current) return;

      if (professionalProviders.error) {
        setProviderError('Daftar penyedia belum dapat dimuat. Coba lagi sebentar.');
        setProviderCount(0);
        setProviders([]);
        return;
      }

      const normalized = (professionalProviders.data || []).map((row: any) => ({
        ...row,
        provider: Array.isArray(row.provider) ? row.provider[0] : row.provider,
        subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
      }));
      setProviderCount(professionalProviders.count || 0);
      setProviders(normalized as ProviderItem[]);
    } catch {
      if (requestId === loadRequestRef.current) {
        setProviderError('Daftar penyedia belum dapat dimuat. Periksa koneksi lalu coba lagi.');
        setProviderCount(0);
        setProviders([]);
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => { loadRequestRef.current += 1; };
  }, []);

  useEffect(() => {
    if (!selectedSubcategory) return;
    providerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selectedSubcategory]);

  const loadMoreProviders = async () => {
    if (loadingMoreProviders || providers.length >= providerCount) return;
    setLoadingMoreProviders(true);
    const start = providers.length;

    try {
      const result = await supabase
        .from('professional_talent_services')
        .select('id, service_description, rate_amount, pricing_unit, service_city, delivery_modes, provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, is_profile_complete, review_status), subcategory:professional_service_subcategories!inner(id, title, category_id, is_active, category:professional_service_categories!inner(is_active))')
        .eq('approval_status', 'approved')
        .eq('provider.is_profile_complete', true)
        .eq('provider.review_status', 'approved')
        .eq('subcategory.is_active', true)
        .eq('subcategory.category.is_active', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(start, start + PROVIDER_PAGE_SIZE - 1);

      if (result.error) {
        setProviderError('Halaman penyedia berikutnya gagal dimuat. Coba lagi.');
        return;
      }

      const normalized = (result.data || []).map((row: any) => ({
        ...row,
        provider: Array.isArray(row.provider) ? row.provider[0] : row.provider,
        subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
      })) as ProviderItem[];
      setProviders((current) => {
        const existing = new Set(current.map((item) => item.id));
        return [...current, ...normalized.filter((item) => !existing.has(item.id))];
      });
      if (normalized.length < PROVIDER_PAGE_SIZE) setProviderCount(start + normalized.length);
      setProviderError('');
    } catch {
      setProviderError('Halaman penyedia berikutnya gagal dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoadingMoreProviders(false);
    }
  };

  const visibleGroups = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('id');
    return groups
      .filter((group) => selectedGroup === 'all' || group.id === selectedGroup)
      .map((group) => ({
        ...group,
        professional_service_subcategories: (group.professional_service_subcategories || []).filter((item) => {
          const matchesQuery = !normalized || `${group.title} ${item.title} ${item.description}`.toLocaleLowerCase('id').includes(normalized);
          const matchesMode = mode === 'all' || (item.delivery_modes || []).includes(mode);
          return matchesQuery && matchesMode;
        }),
      }))
      .filter((group) => group.professional_service_subcategories.length > 0);
  }, [groups, selectedGroup, mode, query]);

  const totalServices = groups.reduce((total, group) => total + (group.professional_service_subcategories?.length || 0), 0);
  const visibleProviders = providers.filter((item) => {
    const providerCategory = groups.find((group) => group.id === item.subcategory.category_id);
    const normalizedQuery = query.trim().toLocaleLowerCase('id');
    const searchableText = `${item.provider.display_name} ${item.provider.headline || ''} ${item.service_description || ''} ${item.service_city || ''} ${providerCategory?.title || ''} ${item.subcategory.title} ${item.provider.city || ''}`.toLocaleLowerCase('id');
    const matchesQuery = !normalizedQuery || searchableText.includes(normalizedQuery);
    const normalizedCity = cityQuery.trim().toLocaleLowerCase('id');
    const serviceLocation = `${item.service_city || ''} ${item.provider.city || ''}`.toLocaleLowerCase('id');
    const matchesCity = !normalizedCity || serviceLocation.includes(normalizedCity);
    const matchesCategory = selectedGroup === 'all' || item.subcategory.category_id === selectedGroup;
    const matchesSubcategory = !selectedSubcategory || item.subcategory.id === selectedSubcategory;
    const matchesMode = mode === 'all' || (item.delivery_modes || []).includes(mode);
    return matchesQuery && matchesCity && matchesCategory && matchesSubcategory && matchesMode;
  });

  const displayedProviders = isAndroidNative && !showAllProviders ? visibleProviders.slice(0, 4) : visibleProviders;

  const categoryIconMap: Record<string, React.ElementType> = {
    mappinned: MapPinned,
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
  const formatRate = (amount: number, unit: string) => {
    const formatted = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
    const unitLabel: Record<string, string> = { hour: '/ jam', hourly: '/ jam', per_hour: '/ jam', project: '/ proyek', per_project: '/ proyek', session: '/ sesi', per_session: '/ sesi', day: '/ hari', per_day: '/ hari' };
    return `${formatted} ${unitLabel[unit] || (unit ? `/ ${unit}` : '')}`.trim();
  };

  return (
    <div className={`yuku-professional-services-page min-h-full w-full min-w-0 ${isAndroidNative ? "bg-[#F8F5FC]" : "bg-[#F7F5FA]"}`}>
      {isAndroidNative ? (
        <section className="yuku-professional-hero sticky top-0 z-40 flex min-h-14 items-center justify-between gap-3 bg-white px-4 text-[#4D128D] shadow-[0_2px_10px_rgba(35,10,60,0.08)]">
          <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2EAFE]"><BriefcaseBusiness className="h-[18px] w-[18px]"/></span><span className="truncate text-[15px] font-extrabold tracking-tight">Jasa Profesional</span></div>
          <button onClick={() => onNavigate("/daftar-jasa-profesional")} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#6819C8] px-3.5 text-[11px] font-extrabold text-white active:scale-[0.98]">Daftar jasa <ArrowRight className="h-3.5 w-3.5"/></button>
        </section>
      ) : (
        <>
          <section className="yuku-professional-hero relative isolate overflow-hidden bg-gradient-to-br from-[#351064] via-[#54149B] to-[#6819C8] px-4 pb-7 pt-5 text-white sm:px-6 sm:pb-10 sm:pt-7 md:block hidden">
            <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full border-[36px] border-white/10 sm:h-96 sm:w-96"/>
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-[38%] h-72 w-72 rounded-full bg-fuchsia-400/15 blur-3xl"/>
            <div className="relative mx-auto max-w-6xl"><div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-extrabold tracking-[0.16em]"><BriefcaseBusiness className="h-5 w-5"/>YUKU</div><button onClick={() => onNavigate("/daftar-jasa-profesional")} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20">Jadi penyedia jasa <ArrowRight className="h-4 w-4"/></button></div>
              <div className="mt-5 max-w-3xl sm:mt-7"><span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-violet-100"><Sparkles className="h-3.5 w-3.5"/>Temukan Profesional Terpercaya</span><h1 className="mt-2 text-[1.8rem] font-black leading-[1.08] tracking-tight sm:text-4xl">Jasa Profesional <span className="text-violet-200">untuk kebutuhanmu.</span></h1><p className="mt-2 max-w-2xl text-xs leading-[1.15rem] text-violet-100 sm:text-sm">Temukan penyedia jasa sesuai keahlian, lokasi, dan cara layanan yang kamu butuhkan.</p><div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-white/90"><span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2"><ShieldCheck className="h-3.5 w-3.5"/>Listing disetujui YUKU</span><span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2"><Monitor className="h-3.5 w-3.5"/>Online & offline</span></div></div>
            </div>
          </section>
          <section className="yuku-professional-hero yuku-professional-mobile-header sticky top-0 z-40 flex min-h-14 items-center justify-between gap-3 bg-white px-4 text-[#4D128D] shadow-[0_2px_10px_rgba(35,10,60,0.08)] md:hidden">
            <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2EAFE]"><BriefcaseBusiness className="h-[18px] w-[18px]"/></span><span className="truncate text-[15px] font-extrabold tracking-tight">Jasa Profesional</span></div>
            <button onClick={() => onNavigate("/daftar-jasa-profesional")} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#6819C8] px-3.5 text-[11px] font-extrabold text-white active:scale-[0.98]">Daftar jasa <ArrowRight className="h-3.5 w-3.5"/></button>
          </section>
        </>
      )}

      <div className={`relative ${isAndroidNative ? '' : 'mx-auto max-w-6xl'} sm:-mt-8 sm:px-6 ${isAndroidNative ? 'mt-0' : '-mt-6'}`}>
        <section className={`yuku-professional-search rounded-2xl bg-white sm:border sm:border-violet-100 sm:p-4 sm:shadow-[0_12px_36px_rgba(48,16,83,0.10)] ${isAndroidNative ? 'rounded-none border-x-0 border-t-0 border-b border-[#E9E2F0] bg-[#F8F5FC] shadow-[0_2px_8px_rgba(48,16,83,0.045)]' : 'border border-violet-100 p-3 shadow-[0_12px_36px_rgba(48,16,83,0.10)]'}`}>
          <div className="flex items-center gap-2 rounded-xl border border-[#E6DDF2] bg-[#FBF9FE] px-3">
            <Search className="h-5 w-5 shrink-0 text-[#6819C8]"/>
            <input aria-label="Cari jasa profesional" value={query} onChange={(event) => { setQuery(event.target.value); setShowAllProviders(false); }} placeholder="Cari keahlian atau nama penyedia..." className={`min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 ${isAndroidNative ? 'h-10' : 'h-12'}`}/>
          </div>
          <div className={`mt-2 flex items-center gap-2 rounded-xl border border-[#E6DDF2] bg-white px-3 ${isAndroidNative ? 'h-10' : 'h-11'}`}>
            <MapPin className="h-4 w-4 shrink-0 text-[#6819C8]"/>
            <input aria-label="Cari kota layanan" value={cityQuery} onChange={(event) => { setCityQuery(event.target.value); setShowAllProviders(false); }} placeholder="Cari kota layanan..." className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"/>
            {cityQuery && <button type="button" aria-label="Hapus pencarian kota" onClick={() => setCityQuery('')} className="text-xs font-bold text-[#6819C8]">Hapus</button>}
          </div>
          <div className="mt-2 flex w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button type="button" onClick={() => { setSelectedGroup('all'); setSelectedSubcategory(''); setShowAllProviders(false); }} aria-pressed={selectedGroup === 'all' && !selectedSubcategory} className={`min-h-9 shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${selectedGroup === 'all' && !selectedSubcategory ? 'border-[#6819C8] bg-[#6819C8] text-white shadow-sm' : 'border-[#ECE7F1] bg-white text-slate-600'}`}>Semua kategori</button>
            {(['all', 'online', 'offline'] as const).map((value) => (
              <button key={value} type="button" onClick={() => { setMode(value); setShowAllProviders(false); }} aria-pressed={mode === value} className={`min-h-9 shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold transition ${mode === value ? 'bg-[#6819C8] text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-violet-50'}`}>
                {value === 'all' ? 'Semua metode' : value === 'online' ? 'Online' : 'Offline'}
              </button>
            ))}
          </div>
        </section>

        <section className={`yuku-professional-categories sm:mt-9 ${isAndroidNative ? '' : 'mt-7'}`}>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div><p className={`${isAndroidNative ? "hidden" : "text-[10px] font-bold uppercase tracking-[0.16em] text-[#8B63B2]"}`}>Jelajahi layanan</p><h2 className="mt-1 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">Pilih kategori jasa</h2></div>
            <span className="text-[10px] font-semibold text-slate-500">{totalServices} jenis layanan</span>
          </div>
          <div className={`yuku-professional-category-grid ${isAndroidNative ? 'grid grid-cols-4 max-[359px]:grid-cols-3 gap-1.5 pb-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5'}`}>
            {groups.map((group) => {
              const normalizedIconName = (group.icon_name || '').toLowerCase().replace(/[^a-z]/g, '');
              const Icon = categoryIconMap[normalizedIconName] || BriefcaseBusiness;
              const selected = selectedGroup === group.id;
              return <button key={group.id} type="button" onClick={() => { setSelectedGroup(group.id); setSelectedSubcategory(''); setShowAllProviders(false); }} aria-pressed={selected && !selectedSubcategory} className={`flex ${isAndroidNative ? 'min-h-[76px] w-full min-w-0 flex-col items-center justify-center gap-1 px-1.5 py-1.5' : 'min-h-24 flex-col items-start justify-between'} shrink-0 rounded-2xl border p-3 text-left transition sm:min-h-28 sm:p-4 ${selected ? 'border-[#6819C8] bg-[#F1E8FC] ring-1 ring-[#6819C8]/20' : 'border-[#ECE7F1] bg-white hover:border-violet-200'}`}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${isAndroidNative ? 'h-8 w-8' : ''} ${selected ? 'bg-[#6819C8] text-white' : 'bg-[#F2EAFB] text-[#6819C8]'}`}><Icon className="h-5 w-5"/></span>
                <span className={`${isAndroidNative ? "w-full min-w-0 text-center text-[10px] leading-[0.9rem] break-normal line-clamp-2" : "text-xs"} font-extrabold text-slate-800`}>{group.title}</span>
              </button>;
            })}
          </div>
        </section>

        <section className={`yuku-professional-subcategories sm:mt-10 ${isAndroidNative ? '' : 'mt-8'}`}>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div><p className={`${isAndroidNative ? "hidden" : "text-[10px] font-bold uppercase tracking-[0.16em] text-[#8B63B2]"}`}>Temukan yang tepat</p><h2 className="mt-1 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">Jelajahi jenis layanan</h2></div>
            <span className="text-[10px] font-semibold text-slate-500">{visibleGroups.reduce((n, group) => n + group.professional_service_subcategories.length, 0)} layanan ditampilkan</span>
          </div>
          {loading ? (
            <div className={isAndroidNative ? "flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"}>{[1,2,3,4,5,6].map((item) => <div key={item} className={isAndroidNative ? "h-10 w-28 shrink-0 animate-pulse rounded-full bg-white" : "h-32 animate-pulse rounded-2xl bg-white"}/> )}</div>
          ) : visibleGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 bg-white p-8 text-center"><Search className="mx-auto h-7 w-7 text-violet-300"/><p className="mt-2 text-sm font-bold text-slate-800">Layanan tidak ditemukan</p><p className="mt-1 text-xs text-slate-500">Coba kata kunci atau metode layanan lain.</p><button onClick={() => { setQuery(''); setCityQuery(''); setSelectedGroup('all'); setSelectedSubcategory(''); setMode('all'); }} className="mt-3 text-xs font-bold text-[#6819C8]">Atur ulang pencarian</button></div>
          ) : (
            <div className={isAndroidNative ? "flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
              {visibleGroups.flatMap((group) => group.professional_service_subcategories.map((item) => ({ group, item }))).map(({ group, item }) => (
                <button key={item.id} type="button" onClick={() => { setSelectedGroup(group.id); setSelectedSubcategory(item.id); setShowAllProviders(false); }} aria-pressed={selectedSubcategory === item.id} className={`group ${isAndroidNative ? "min-h-11 w-auto min-w-max rounded-full px-4 py-2 hover:border-violet-200" : "w-full rounded-2xl p-3 hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-[0_12px_28px_rgba(48,16,83,0.08)]"} border bg-white text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 ${selectedSubcategory === item.id ? 'border-[#6819C8] bg-[#F1E8FC] ring-1 ring-[#6819C8]/20' : 'border-[#ECE7F1]'}`}>
                  {isAndroidNative ? <span className="text-xs font-bold text-slate-800">{item.title}</span> : <div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className="text-[10px] font-bold uppercase tracking-wide text-[#8B63B2]">{group.title}</span><h3 className="mt-1 text-sm font-extrabold text-slate-900">{item.title}</h3></div><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2EAFB] text-[#6819C8]"><ChevronRight className="h-4 w-4"/></span></div>}
                  {!isAndroidNative && <p className="mt-1.5 line-clamp-2 text-[11px] leading-[1.4rem] text-slate-500 sm:text-xs">{item.description}</p>}
                  {!isAndroidNative && <div className="mt-2.5 flex flex-wrap gap-1.5">{(item.delivery_modes || []).map((delivery) => <span key={delivery} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{delivery === 'online' ? <Monitor className="h-3 w-3"/> : <MapPin className="h-3 w-3"/>}{delivery === 'online' ? 'Online' : 'Offline'}</span>)}<span className="inline-flex items-center gap-1 rounded-full bg-[#F2EAFB] px-2.5 py-1 text-[10px] font-semibold text-[#6819C8]"><ShieldCheck className="h-3 w-3"/>{verificationLabel[item.verification_level] || 'Standar pemeriksaan'}</span></div>}
                </button>
              ))}
            </div>
          )}
        </section>

        {providerError && <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><span>{providerError}</span><button onClick={() => providers.length > 0 && providers.length < providerCount ? void loadMoreProviders() : void load()} className="rounded-lg bg-amber-900 px-3 py-2 text-[10px] font-bold text-white">Coba lagi</button></div>}

        <section ref={providerSectionRef} className={`yuku-professional-providers scroll-mt-28 sm:mt-11 ${isAndroidNative ? '' : 'mt-8'}`}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className={`${isAndroidNative ? "hidden" : "text-[10px] font-bold uppercase tracking-[0.16em] text-[#8B63B2]"}`}>Temukan tenaga ahli</p><h2 className="mt-1 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">Profesional Pilihan</h2><p className="mt-1 text-xs leading-5 text-slate-500">Lihat spesialisasi, area layanan, dan tarif setiap penyedia.</p></div><span className="rounded-full border border-[#E9E0F2] bg-white px-3 py-1.5 text-[10px] font-bold text-[#6819C8]">{visibleProviders.length} dimuat{providerCount > 0 ? ` dari ${providerCount}` : ""}</span></div>
          {visibleProviders.length > 0 ? (
            <div className="yuku-professional-provider-grid grid grid-cols-1 gap-3 lg:grid-cols-2">
              {displayedProviders.map((item) => (
                <button key={item.id} type="button" onClick={() => onNavigate('/jasa-profesional/:id', { id: item.provider.user_id })} aria-label={`Lihat profil ${item.provider.display_name}, layanan ${item.subcategory.title}`} className="yuku-professional-provider-card group relative flex w-full min-w-0 flex-col overflow-hidden border text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
                  <span className="yuku-professional-provider-main">
                    {item.provider.avatar_url ? <img src={item.provider.avatar_url} alt={item.provider.display_name} loading="lazy" decoding="async" className="yuku-professional-provider-avatar"/> : <span aria-label="Foto profil belum diunggah" className="yuku-professional-provider-avatar yuku-professional-provider-avatar--empty"><UserRound aria-hidden="true" className="h-7 w-7"/><span>Foto belum ada</span></span>}
                    <span className="yuku-professional-provider-info">
                      <span className="yuku-professional-provider-name"><span>{item.provider.display_name}</span>{item.provider.is_profile_complete && <span className="yuku-professional-provider-verified"><BadgeCheck aria-hidden="true" className="h-3 w-3"/> Profil lengkap</span>}</span>
                      <span className="yuku-professional-provider-specialty">{item.subcategory.title}</span>
                      {item.provider.headline && <span className="yuku-professional-provider-headline">{item.provider.headline}</span>}
                      <span className="yuku-professional-provider-location"><MapPin aria-hidden="true" className="h-3 w-3 shrink-0"/><span>{item.service_city || item.provider.city || 'Lokasi belum dicantumkan'}</span></span>
                      <span className="yuku-professional-provider-modes">{(item.delivery_modes || []).map((delivery) => <span key={delivery} className={delivery === 'online' ? 'is-online' : 'is-offline'}>{delivery === 'online' ? 'Online' : 'Offline'}</span>)}</span>
                    </span>
                  </span>
                  <span className="yuku-professional-provider-footer">
                    <span className="yuku-professional-provider-rate">{formatRate(Number(item.rate_amount), item.pricing_unit)}</span>
                    <span className="yuku-professional-provider-cta">Lihat Profil <ArrowRight aria-hidden="true" className="h-3.5 w-3.5"/></span>
                  </span>
                </button>
              ))}
            </div>
          ) : loading ? (
            <div className="yuku-professional-provider-skeleton-grid grid grid-cols-1 gap-3" aria-label="Memuat daftar profesional" aria-busy="true">
              {[1, 2, 3].map((item) => (
                <div key={item} className="yuku-professional-provider-skeleton flex items-center gap-3 rounded-2xl border border-[#E9E2F0] bg-white p-3">
                  <span className="h-16 w-16 shrink-0 animate-pulse rounded-2xl bg-[#F0EAF6]" />
                  <span className="min-w-0 flex-1 space-y-2">
                    <span className="block h-3 w-2/3 animate-pulse rounded bg-[#F0EAF6]" />
                    <span className="block h-2.5 w-1/2 animate-pulse rounded bg-[#F0EAF6]" />
                    <span className="block h-2.5 w-3/4 animate-pulse rounded bg-[#F0EAF6]" />
                    <span className="block h-6 w-24 animate-pulse rounded-lg bg-[#F0EAF6]" />
                  </span>
                </div>
              ))}
            </div>
          ) : <div className="rounded-2xl border border-dashed border-violet-200 bg-white p-6 text-center"><BriefcaseBusiness className="mx-auto h-7 w-7 text-violet-400"/><p className="mt-2 text-sm font-extrabold text-slate-800">{providerCount === 0 ? 'Penyedia jasa segera hadir' : providers.length < providerCount ? 'Belum ada hasil pada daftar yang dimuat' : 'Belum ada penyedia yang cocok'}</p><p className="mt-1 text-xs leading-relaxed text-slate-500">{providerCount === 0 ? 'Katalog layanan sudah dapat dijelajahi. Penyedia yang disetujui akan tampil di sini.' : providers.length < providerCount ? 'Masih ada penyedia lain yang belum dimuat. Muat daftar berikutnya untuk memeriksa hasil pencarian dan filter.' : 'Coba ubah kata kunci atau filter yang dipilih.'}</p>{providerCount > providers.length && <button type="button" onClick={() => void loadMoreProviders()} disabled={loadingMoreProviders} className="mt-3 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{loadingMoreProviders ? 'Memuat...' : 'Muat penyedia berikutnya'}</button>}{providerCount > 0 && <button onClick={() => { setQuery(''); setCityQuery(''); setSelectedGroup('all'); setSelectedSubcategory(''); setMode('all'); setShowAllProviders(false); }} className="mt-3 ml-3 text-xs font-bold text-[#6819C8]">Reset filter</button>}</div>}
          {isAndroidNative && visibleProviders.length > 4 && <button type="button" onClick={() => setShowAllProviders((value) => !value)} className="mt-3 w-full rounded-xl border border-[#E6DDF2] bg-white px-4 py-3 text-xs font-bold text-[#6819C8]">{showAllProviders ? 'Tampilkan lebih sedikit' : `Lihat semua ${visibleProviders.length} layanan`}</button>}
          {providers.length < providerCount && !providerError && <div className="mt-4 flex flex-col items-center gap-2"><p className="text-center text-[11px] leading-5 text-slate-500">{query.trim() || cityQuery.trim() || selectedGroup !== 'all' || selectedSubcategory || mode !== 'all' ? 'Hasil di atas hanya dari layanan yang sudah dimuat. Muat berikutnya untuk memperluas pencarian.' : 'Daftar ditampilkan bertahap agar halaman tetap ringan.'} · {providers.length} dari {providerCount} layanan</p><button type="button" onClick={() => void loadMoreProviders()} disabled={loadingMoreProviders} className="min-h-11 rounded-xl border border-[#E6DDF2] bg-white px-5 py-2.5 text-xs font-bold text-[#6819C8] disabled:opacity-50">{loadingMoreProviders ? 'Memuat...' : query.trim() || cityQuery.trim() || selectedGroup !== 'all' || selectedSubcategory || mode !== 'all' ? 'Muat berikutnya untuk mencari lebih luas' : 'Muat layanan berikutnya'}</button></div>}
        </section>

        {isAndroidNative && <aside className="yuku-professional-trust mt-5 flex items-start gap-3 rounded-2xl border border-[#E9E0F3] bg-[#FBF8FE] p-3.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F0E7FA] text-[#6819C8]"><ShieldCheck className="h-4 w-4"/></span><span className="min-w-0"><span className="block text-xs font-extrabold text-slate-800">Profil Disetujui YUKU</span><span className="mt-1 block text-[11px] leading-relaxed text-slate-500">Profil penyedia telah ditinjau dan disetujui untuk ditampilkan di YUKU.</span></span></aside>}

        {!isAndroidNative && <section className={`flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-[#3D1174] to-[#6819C8] text-white sm:flex-row sm:items-center sm:justify-between sm:p-6 mt-9 p-5`}>
          <div><p className="text-sm font-extrabold">Punya keahlian yang ingin ditawarkan?</p><p className="mt-1 text-xs leading-5 text-violet-100">Daftarkan layanan profesionalmu dan ikuti proses pemeriksaan YUKU.</p></div>
          <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-extrabold text-[#4B148B]">Daftarkan jasa <ArrowRight className="h-4 w-4"/></button>
        </section>}
        {!isAndroidNative && <p className="mt-4 text-center text-[10px] leading-5 text-slate-500">Pemesanan, jadwal, transaksi, dan pembayaran Jasa Profesional belum dibuka. YUKU sedang menyiapkan alur serta perlindungan pengguna.</p>}
      </div>
    </div>
  );
};
