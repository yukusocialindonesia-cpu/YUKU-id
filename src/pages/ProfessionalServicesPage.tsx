import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BriefcaseBusiness, Search, ShieldCheck, MapPin, Monitor, ChevronRight, AlertCircle, RefreshCw, BadgeCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { AppRoute } from '../types/navigation';
import { PROFESSIONAL_SERVICES_CATALOG } from '../data/professionalServicesCatalog';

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
  const [groups, setGroups] = useState<ServiceGroup[]>([]);
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [providerCount, setProviderCount] = useState(0);
  const [loadingMoreProviders, setLoadingMoreProviders] = useState(false);
  const [providerRelation, setProviderRelation] = useState<'professional' | 'talent'>('professional');
  const PROVIDER_PAGE_SIZE = 40;
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [mode, setMode] = useState<'all' | 'online' | 'offline'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [providerError, setProviderError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await supabase
      .from('professional_service_categories')
      .select('id, title, description, icon_name, sort_order, professional_service_subcategories(id, title, description, verification_level, delivery_modes, sort_order)')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('sort_order', { referencedTable: 'professional_service_subcategories', ascending: true })
      .eq('professional_service_subcategories.is_active', true);

    // Always show the complete service taxonomy, even before its database migration exists.
    const liveGroups = !fetchError && data?.length ? data as ServiceGroup[] : PROFESSIONAL_SERVICES_CATALOG as ServiceGroup[];
    setGroups(liveGroups);

    let providerData: any[] | null = null;
    let providerFetchError: any = null;
    let providerTotal: number | null = null;
    const professionalProviders = await supabase
      .from('professional_talent_services')
      .select('id, service_description, rate_amount, pricing_unit, delivery_modes, provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, is_profile_complete), subcategory:professional_service_subcategories!inner(id, title, category_id)', { count: 'exact' })
      .eq('approval_status', 'approved')
      .eq('provider.is_profile_complete', true)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(0, PROVIDER_PAGE_SIZE - 1);

    if (!professionalProviders.error) {
      providerData = professionalProviders.data || [];
      providerTotal = professionalProviders.count;
      setProviderRelation('professional');
    } else if (['PGRST200', 'PGRST201', 'PGRST205'].includes(professionalProviders.error.code || '')) {
      // Production still uses the legacy Talent profile FK until the independent
      // Professional Provider migration stack is reconciled and deployed.
      const legacyProviders = await supabase
        .from('professional_talent_services')
        .select('id, service_description, rate_amount, pricing_unit, delivery_modes, provider:talent_profiles!inner(id, display_name, avatar_url, city, headline, is_approved), subcategory:professional_service_subcategories!inner(id, title, category_id)', { count: 'exact' })
        .eq('approval_status', 'approved')
        .eq('provider.is_approved', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(0, PROVIDER_PAGE_SIZE - 1);
      providerFetchError = legacyProviders.error;
      providerTotal = legacyProviders.count;
      providerData = (legacyProviders.data || []).map((row: any) => {
        const provider = Array.isArray(row.provider) ? row.provider[0] : row.provider;
        return { ...row, provider: provider ? {
          user_id: provider.id,
          display_name: provider.display_name,
          avatar_url: provider.avatar_url,
          city: provider.city,
          headline: provider.headline,
          is_profile_complete: true,
        } : null };
      });
      setProviderRelation('talent');
    } else {
      providerFetchError = professionalProviders.error;
    }

    setProviderError(providerFetchError ? 'Daftar penyedia belum dapat dimuat. Coba lagi sebentar.' : '');
    setProviderCount(providerFetchError ? 0 : (providerTotal || 0));
    const normalized = (providerData || []).map((row: any) => ({
      ...row,
      provider: Array.isArray(row.provider) ? row.provider[0] : row.provider,
      subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
    }));
    setProviders(normalized as ProviderItem[]);
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const loadMoreProviders = async () => {
    if (loadingMoreProviders || providers.length >= providerCount) return;
    setLoadingMoreProviders(true);
    const start = providers.length;
    let data: any[] | null = null;
    let fetchError: any = null;
    if (providerRelation === 'professional') {
      const result = await supabase
        .from('professional_talent_services')
        .select('id, service_description, rate_amount, pricing_unit, delivery_modes, provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, is_profile_complete), subcategory:professional_service_subcategories!inner(id, title, category_id)')
        .eq('approval_status', 'approved')
        .eq('provider.is_profile_complete', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(start, start + PROVIDER_PAGE_SIZE - 1);
      data = result.data;
      fetchError = result.error;
    } else {
      const result = await supabase
        .from('professional_talent_services')
        .select('id, service_description, rate_amount, pricing_unit, delivery_modes, provider:talent_profiles!inner(id, display_name, avatar_url, city, headline, is_approved), subcategory:professional_service_subcategories!inner(id, title, category_id)')
        .eq('approval_status', 'approved')
        .eq('provider.is_approved', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(start, start + PROVIDER_PAGE_SIZE - 1);
      data = (result.data || []).map((row: any) => {
        const provider = Array.isArray(row.provider) ? row.provider[0] : row.provider;
        return { ...row, provider: provider ? {
          user_id: provider.id,
          display_name: provider.display_name,
          avatar_url: provider.avatar_url,
          city: provider.city,
          headline: provider.headline,
          is_profile_complete: true,
        } : null };
      });
      fetchError = result.error;
    }
    if (fetchError) {
      setProviderError('Halaman penyedia berikutnya gagal dimuat. Coba lagi.');
    } else {
      const normalized = (data || []).map((row: any) => ({
        ...row,
        provider: Array.isArray(row.provider) ? row.provider[0] : row.provider,
        subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
      })) as ProviderItem[];
      setProviders((current) => {
        const existing = new Set(current.map((item) => item.id));
        return [...current, ...normalized.filter((item) => !existing.has(item.id))];
      });
      setProviderError('');
    }
    setLoadingMoreProviders(false);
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
    const matchesQuery = !query.trim() || `${item.provider.display_name} ${item.provider.headline || ''} ${item.subcategory.title} ${item.provider.city || ''}`.toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id'));
    const matchesCategory = selectedGroup === 'all' || groups.find((g) => g.id === selectedGroup)?.professional_service_subcategories.some((sub) => sub.id === item.subcategory.id);
    const matchesMode = mode === 'all' || (item.delivery_modes || []).includes(mode);
    return matchesQuery && matchesCategory && matchesMode;
  });

  return (
    <div className="w-full min-w-0 min-h-screen bg-[#F7F7F8] pb-12 sm:pb-24">
      <div className="yuku-professional-services-page bg-gradient-to-br from-[#3D1174] via-[#53169D] to-[#6819C8] px-3 pb-6 pt-[calc(max(var(--yuku-native-safe-top,env(safe-area-inset-top,0px)),_32px)+0.5rem)] text-white sm:px-4 sm:pb-9 sm:pt-7 sm:pb-10 sm:pt-8">
        <div className="mx-auto max-w-6xl">
          <button onClick={() => onNavigate('/talent')} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-violet-100 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Kembali ke Jelajah
          </button>
          <nav aria-label="Pilih katalog YUKU" className="mb-5 grid grid-cols-3 gap-1 rounded-xl border border-white/15 bg-black/10 p-1">
            <button type="button" onClick={() => onNavigate('/talent')} className="min-h-10 rounded-lg px-2 text-[10px] font-bold text-white/90 hover:bg-white/15 sm:text-xs">Teman Aktivitas</button>
            <button type="button" aria-current="page" className="min-h-10 rounded-lg bg-white px-2 text-[10px] font-extrabold text-[#3D1174] shadow-sm sm:text-xs">Jasa Profesional</button>
            <button type="button" onClick={() => onNavigate('/merchant-partner')} className="min-h-10 rounded-lg px-2 text-[10px] font-bold text-white/90 hover:bg-white/15 sm:text-xs">Merchant</button>
          </nav>
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15"><BriefcaseBusiness className="h-5 w-5" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-violet-200">LAYANAN TAMBAHAN YUKU</p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Jasa Profesional</h1>
              <p className="mt-2 max-w-2xl text-xs leading-relaxed text-violet-100 sm:text-sm">Temukan penyedia jasa berdasarkan keahlian. Katalog ini terpisah dari layanan Cari Teman (Paid Companion).</p>
              <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-4 rounded-xl bg-white px-4 py-2.5 text-[11px] font-extrabold text-[#24105F] shadow-sm">Daftarkan jasa Anda</button>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-semibold text-violet-50">
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">{groups.length} kategori layanan</span>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">{totalServices} jenis jasa</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3 py-1.5"><ShieldCheck className="h-3 w-3" /> Standar verifikasi</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-3 sm:px-4">
        <div className="-mt-3 rounded-2xl border border-[#E7E7EB] bg-white p-3 shadow-sm sm:p-4">
          <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari jasa, contoh: tour guide, perawat, driver..." className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 sm:text-sm" />
          </label>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {(['all', 'online', 'offline'] as const).map((value) => (
              <button key={value} onClick={() => setMode(value)} className={`shrink-0 rounded-full px-3 py-2 text-[11px] font-bold transition-colors ${mode === value ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600 hover:bg-[#F4F4F6]'}`}>
                {value === 'all' ? 'Semua layanan' : value === 'online' ? 'Online' : 'Offline'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
          <button onClick={() => setSelectedGroup('all')} className={`shrink-0 rounded-xl border px-3 py-2 text-[11px] font-bold ${selectedGroup === 'all' ? 'border-violet-700 bg-[#F4F4F6] text-violet-800' : 'border-slate-200 bg-white text-slate-600'}`}>Semua kategori</button>
          {groups.map((group) => (
            <button key={group.id} onClick={() => setSelectedGroup(group.id)} className={`shrink-0 rounded-xl border px-3 py-2 text-[11px] font-bold ${selectedGroup === group.id ? 'border-violet-700 bg-[#F4F4F6] text-violet-800' : 'border-slate-200 bg-white text-slate-600'}`}>{group.title}</button>
          ))}
        </div>

        {loading ? (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3,4,5,6].map((item) => <div key={item} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}</div>
        ) : error ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-center gap-2 font-bold"><AlertCircle className="h-4 w-4" /> Data kategori belum bisa dimuat</div>
            <p className="mt-1 text-xs">{error}</p>
            <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-900 px-3 py-2 text-xs font-bold text-white"><RefreshCw className="h-3 w-3" /> Coba lagi</button>
          </div>
         ) : visibleGroups.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Search className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-800">Jasa tidak ditemukan</p>
            <p className="mt-1 text-xs text-slate-500">Coba kata kunci atau filter lainnya.</p>
            <button onClick={() => { setQuery(''); setSelectedGroup('all'); setMode('all'); }} className="mt-3 text-xs font-bold text-violet-700">Reset pencarian</button>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {visibleGroups.map((group) => (
              <section key={group.id}>
                <div className="mb-2">
                  <h2 className="text-sm font-extrabold text-slate-900">{group.title}</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">{group.description}</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.professional_service_subcategories.map((item) => (
                    <article key={item.id} className="rounded-2xl border border-[#E7E7EB] bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-bold text-slate-900">{item.title}</h3>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.description}</p>
                        </div>
                        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(item.delivery_modes || []).map((delivery) => <span key={delivery} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[9px] font-semibold text-slate-600">{delivery === 'online' ? <Monitor className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}{delivery === 'online' ? 'Online' : 'Offline'}</span>)}
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F6] px-2 py-1 text-[9px] font-semibold text-violet-700"><ShieldCheck className="h-3 w-3" />{verificationLabel[item.verification_level] || 'Verifikasi layanan'}</span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {providerError && (
          <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <span>{providerError}</span>
            <button onClick={() => void load()} className="rounded-lg bg-amber-900 px-3 py-2 text-[10px] font-bold text-white">Coba lagi</button>
          </div>
        )}

        {visibleProviders.length === 0 && !loading && !providerError && (
          <div className="mt-6 rounded-2xl border border-dashed border-[#E7E7EB] bg-white p-5 text-center">
            <BriefcaseBusiness className="mx-auto h-7 w-7 text-violet-400" />
            <p className="mt-2 text-sm font-extrabold text-slate-800">
              {providers.length < providerCount
                ? 'Belum ada hasil pada daftar yang dimuat'
                : providerCount === 0
                  ? 'Penyedia jasa segera hadir'
                  : 'Tidak ada penyedia yang cocok'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {providers.length < providerCount
                ? 'Masih ada penyedia lain yang belum dimuat. Lanjutkan memuat daftar untuk melihat hasil berikutnya.'
                : providerCount === 0
                  ? 'Kategori dan jenis layanan sudah bisa dijelajahi. Penyedia jasa aktif yang disetujui belum tersedia saat ini.'
                  : 'Coba ubah kata kunci atau filter kategori dan metode layanan.'}
            </p>
            {providers.length >= providerCount && (
              <button onClick={() => providers.length === 0 ? onNavigate('/daftar-jasa-profesional') : (setQuery(''), setSelectedGroup('all'), setMode('all'))} className="mt-3 rounded-xl bg-violet-700 px-4 py-2.5 text-[11px] font-bold text-white">
                {providerCount === 0 ? 'Daftarkan jasa Anda' : 'Reset pencarian'}
              </button>
            )}
          </div>
        )}

        {visibleProviders.length > 0 && (
          <section className="mt-8">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div><h2 className="text-sm font-extrabold text-slate-900">Penyedia jasa tersedia</h2><p className="mt-1 text-[11px] text-slate-500">Profil yang sudah disetujui dan aktif di YUKU.</p></div>
              <span className="text-[10px] font-semibold text-slate-500">{visibleProviders.length} layanan</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProviders.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('/jasa-profesional/:id', { id: item.provider.user_id })}
                  aria-label={`Lihat layanan ${item.subcategory.title} dari ${item.provider.display_name}`}
                  className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-[#E7E7EB] bg-white p-3 text-left shadow-sm transition hover:border-violet-300 hover:shadow-[0_8px_22px_rgba(36,16,95,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600"
                >
                  {item.provider.avatar_url ? (
                    <img src={item.provider.avatar_url} alt="" loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-xl bg-slate-100 object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3D1174] to-[#7c3aed] text-lg font-black text-white">
                      {item.provider.display_name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'Y'}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1 text-xs font-extrabold text-slate-900">
                      <span className="truncate">{item.provider.display_name}</span>
                      {item.provider.is_profile_complete && <BadgeCheck aria-label="Profil profesional lengkap" className="h-3 w-3 shrink-0 text-violet-600"/>}
                    </span>
                    <span className="mt-1 block truncate text-[10px] font-semibold text-violet-800">{item.subcategory.title}</span>
                    <span className="mt-1 block truncate text-[10px] text-slate-500">{item.provider.city || 'Lokasi belum dicantumkan'}</span>
                    <span className="mt-2 flex flex-wrap gap-1">
                      {(item.delivery_modes || []).map((delivery) => (
                        <span key={delivery} className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-600">
                          {delivery === 'online' ? 'Online' : 'Offline'}
                        </span>
                      ))}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-violet-500 transition-transform group-hover:translate-x-0.5"/>
                </button>
              ))}
            </div>
          </section>
        )}

        {providers.length < providerCount && !providerError && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <p className="text-[10px] text-slate-500">Memuat {providers.length} dari {providerCount} layanan penyedia</p>
            <button type="button" onClick={() => void loadMoreProviders()} disabled={loadingMoreProviders} className="rounded-xl border border-[#E7E7EB] bg-white px-5 py-2.5 text-[11px] font-bold text-violet-800 disabled:opacity-50">
              {loadingMoreProviders ? 'Memuat...' : 'Muat penyedia lainnya'}
            </button>
          </div>
        )}
        {providerError && providers.length > 0 && providers.length < providerCount && (
          <div className="mt-3 text-center"><button type="button" onClick={() => void loadMoreProviders()} disabled={loadingMoreProviders} className="text-[11px] font-bold text-violet-700">Coba muat penyedia lainnya</button></div>
        )}

        <div className="mt-7 rounded-2xl border border-violet-100 bg-[#F4F4F6] p-4 sm:p-5">
          <p className="text-xs font-extrabold text-violet-950">Layanan sedang dipersiapkan dengan standar keamanan YUKU.</p>
          <p className="mt-1 text-[11px] leading-relaxed text-violet-800">Kategori dan profil penyedia yang telah disetujui dapat dilihat. Fitur pemesanan, jadwal, transaksi, dan pembayaran jasa profesional belum dibuka sampai integrasi serta perlindungan pengguna selesai.</p>
        </div>
      </div>
    </div>
  );
};
