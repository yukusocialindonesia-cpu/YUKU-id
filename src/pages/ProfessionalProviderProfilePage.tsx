import React, { useEffect, useState } from 'react';
import { ArrowLeft, BadgeCheck, BriefcaseBusiness, CalendarDays, MapPin, Monitor, ShieldCheck, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Capacitor } from '@capacitor/core';
import { AppRoute } from '../types/navigation';
import { formatProfessionalRate } from '../lib/professionalServicePricing';

interface Props {
  providerId: string;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}
interface ProviderService {
  id: string;
  service_description: string;
  experience_years: number;
  service_city: string | null;
  delivery_modes: string[];
  rate_amount: number;
  pricing_unit: string;
  subcategory: { id: string; title: string; description: string; verification_level: string; category: { title: string } };
}
interface ProviderProfile {
  id: string;
  display_name: string;
  avatar_url: string;
  city: string;
  headline: string;
  bio: string;
  is_profile_complete: boolean;
}
const verificationLabel: Record<string, string> = { identity: 'Standar pemeriksaan identitas', reference: 'Standar pemeriksaan referensi', credential: 'Standar pemeriksaan kompetensi', license: 'Wajib pemeriksaan izin profesi' };

export const ProfessionalProviderProfilePage: React.FC<Props> = ({ providerId, onNavigate }) => {
  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const { data, error: queryError } = await supabase
        .from('professional_talent_services')
        .select('id, service_description, experience_years, service_city, delivery_modes, rate_amount, pricing_unit, subcategory:professional_service_subcategories!inner(id, title, description, verification_level, is_active, category:professional_service_categories!inner(title, is_active)), provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, bio, is_profile_complete, review_status)')
        .eq('provider_id', providerId)
        .eq('provider.is_profile_complete', true)
        .eq('provider.review_status', 'approved')
        .eq('subcategory.is_active', true)
        .eq('subcategory.category.is_active', true)
        .eq('approval_status', 'approved')
        .eq('is_active', true);

      if (!mounted) return;
      if (queryError) {
        setError('Profil jasa belum dapat dimuat. Silakan coba lagi nanti.');
        setProfile(null);
        setServices([]);
      } else if (!data || data.length === 0) {
        setError('Profil penyedia tidak ditemukan atau belum lolos persetujuan YUKU.');
        setProfile(null);
        setServices([]);
      } else {
        const first = data[0] as any;
        const provider = Array.isArray(first.provider) ? first.provider[0] : first.provider;
        setProfile(provider ? {
          id: provider.user_id,
          display_name: provider.display_name || '',
          avatar_url: provider.avatar_url || '',
          city: provider.city || '',
          headline: provider.headline || '',
          bio: provider.bio || '',
          is_profile_complete: provider.is_profile_complete === true,
        } : null);
        setServices(data.map((row: any) => ({
          id: row.id,
          service_description: row.service_description,
          experience_years: row.experience_years,
          service_city: row.service_city,
          delivery_modes: row.delivery_modes || [],
          rate_amount: Number(row.rate_amount),
          pricing_unit: row.pricing_unit,
          subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
        })));
      }
      setLoading(false);
    };
    if (providerId) void load();
    else { setError('ID penyedia tidak valid.'); setLoading(false); }
    return () => { mounted = false; };
  }, [providerId]);

  if (loading) return <div className="yuku-professional-provider-state min-h-[60vh] bg-[var(--yuku-canvas)] p-3 sm:p-5"><div className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-8 w-32 rounded bg-slate-200"/><div className="h-52 rounded-3xl bg-slate-200"/><div className="h-36 rounded-3xl bg-slate-200"/></div></div>;

  if (error || !profile) return (
    <div className="yuku-professional-provider-state min-h-[65vh] bg-[var(--yuku-canvas)] px-4 py-8">
      <div className="mx-auto max-w-xl rounded-[26px] border border-[#E7E7EB] bg-white p-6 text-center shadow-[0_16px_40px_rgba(61,17,116,0.08)]">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-500"/>
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Profil belum tersedia</h1>
        <p className="mt-2 text-sm text-slate-500">{error}</p>
        <button onClick={() => onNavigate('/jasa-profesional')} className="mt-5 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Kembali ke Jelajahi Jasa</button>
      </div>
    </div>
  );

  return (
    <main className={`min-h-screen w-full min-w-0 pb-10 ${isAndroidNative ? "bg-white pb-28" : "bg-[#F8F6FB]"}`}>
      <header className={`relative overflow-hidden ${isAndroidNative ? "border-b border-[#EEE7F5] bg-white text-slate-900" : "bg-gradient-to-br from-[#351064] via-[#54149B] to-[#6819C8] text-white"}`}>
        {!isAndroidNative && <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full border-[34px] border-white/[0.08]" />}
        {!isAndroidNative && <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-fuchsia-300/10 blur-3xl" />}
        <div className={`relative mx-auto max-w-5xl px-4 sm:px-6 ${isAndroidNative ? "pb-4 pt-3" : "pb-9 pt-3 sm:pb-11 sm:pt-5"}`}>
          <button onClick={() => onNavigate('/jasa-profesional')} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-xs font-semibold transition ${isAndroidNative ? "border border-[#E9E2F0] bg-white text-[#6819C8]" : "border border-white/20 bg-white/10 text-white hover:bg-white/15"}`}>
            <ArrowLeft className="h-4 w-4"/> Kembali ke Jasa Profesional
          </button>
          <div className={`flex items-center gap-4 rounded-[24px] p-3.5 sm:gap-6 sm:p-5 ${isAndroidNative ? "mt-3 border border-[#E9E2F0] bg-[#FBF8FE]" : "mt-5 border border-white/15 bg-white/[0.08] backdrop-blur-sm sm:mt-6"}`}>
            {profile.avatar_url ? <img src={profile.avatar_url} alt={profile.display_name} className="h-20 w-20 shrink-0 rounded-[22px] border-2 border-white/50 bg-white/10 object-cover shadow-xl sm:h-28 sm:w-28 sm:rounded-[28px]"/> : <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[22px] border-2 border-white/40 bg-white/15 text-2xl font-black text-white shadow-xl sm:h-28 sm:w-28 sm:rounded-[28px] sm:text-3xl">{profile.display_name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "Y"}</span>}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className={`text-xl font-black tracking-tight sm:text-3xl ${isAndroidNative ? "text-slate-900" : ""}`}>{profile.display_name}</h1>
                {profile.is_profile_complete && <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white"><BadgeCheck className="h-3.5 w-3.5"/> Profil lengkap</span>}
              </div>
              <p className={`mt-1.5 max-w-xl text-sm leading-relaxed sm:text-base ${isAndroidNative ? "text-slate-600" : "text-violet-100"}`}>{profile.headline || 'Penyedia jasa profesional'}</p>
              <p className={`mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium ${isAndroidNative ? "text-slate-500" : "text-violet-100"}`}><MapPin className="h-3.5 w-3.5"/>{profile.city || 'Lokasi belum dicantumkan'}</p>
            </div>
          </div>
          <div className={`mt-3 flex flex-wrap gap-2 text-[11px] font-semibold ${isAndroidNative ? "text-[#6819C8]" : "text-white/90"}`}>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 ${isAndroidNative ? "border border-[#E9E2F0] bg-white" : "border border-white/15 bg-white/10"}`}><BriefcaseBusiness className="h-3.5 w-3.5"/> Jasa Profesional</span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 ${isAndroidNative ? "border border-[#E9E2F0] bg-white" : "border border-white/15 bg-white/10"}`}><ShieldCheck className="h-3.5 w-3.5"/> Profil Disetujui YUKU</span>
          </div>
        </div>
      </header>

      <div className={`mx-auto grid max-w-5xl grid-cols-1 items-start gap-4 px-3 sm:gap-5 sm:px-6 ${isAndroidNative ? "mt-4" : "-mt-4 sm:-mt-5 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]"}`}>
        <aside className="space-y-4">
          <section className="rounded-[24px] border border-[#EAE4F0] bg-white p-5 shadow-[0_10px_28px_rgba(48,16,83,0.055)] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">Tentang penyedia</h2>
              <span className="h-1.5 w-8 rounded-full bg-[#6819C8]"/>
            </div>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">{profile.bio || 'Penyedia belum menambahkan deskripsi.'}</p>
          </section>
        </aside>

        <section className="min-w-0 space-y-3">
          <div className="flex items-end justify-between gap-3 px-1">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8B63B2]">Keahlian & tarif</p>
              <h2 className="mt-1 text-lg font-black tracking-tight text-slate-900 sm:text-xl">Layanan yang ditawarkan</h2>
            </div>
            <span className="shrink-0 rounded-full bg-[#F0E7FA] px-3 py-1.5 text-[10px] font-bold text-[#6819C8]">{services.length} layanan</span>
          </div>
          {services.map((service) => (
            <article key={service.id} className="group overflow-hidden rounded-[24px] border border-[#EAE4F0] bg-white shadow-[0_8px_24px_rgba(48,16,83,0.045)] transition duration-200 hover:-translate-y-0.5 hover:border-[#D9C5EE] hover:shadow-[0_14px_32px_rgba(48,16,83,0.08)]">
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#8B63B2]">{service.subcategory?.category?.title || 'Jasa profesional'}</p>
                    <h3 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-900">{service.subcategory?.title}</h3>
                  </div>
                  <div className="rounded-2xl border border-[#EDE3F6] bg-[#F8F3FC] px-3.5 py-2.5 text-right">
                    <p className="text-[9px] font-bold uppercase tracking-wide text-[#8B63B2]">Tarif layanan</p>
                    <p className="mt-0.5 text-sm font-black text-[#58149E]">{formatProfessionalRate(service.rate_amount, service.pricing_unit)}</p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-600">{service.service_description || service.subcategory?.description || 'Deskripsi layanan belum ditambahkan.'}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {service.service_city && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600"><MapPin className="h-3.5 w-3.5"/>{service.service_city}</span>}
                  {service.delivery_modes.map((mode) => <span key={mode} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600">{mode === 'online' ? <Monitor className="h-3.5 w-3.5"/> : <MapPin className="h-3.5 w-3.5"/>}{mode === 'online' ? 'Online' : 'Offline'}</span>)}
                  {service.experience_years > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600"><CalendarDays className="h-3.5 w-3.5"/>{service.experience_years} tahun pengalaman</span>}
                </div>
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#EEE7F5] bg-[#FBF9FE] p-3.5 text-[11px] leading-5 text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6819C8]"/>
                  <span>{verificationLabel[service.subcategory?.verification_level] || 'Persyaratan verifikasi mengikuti jenis layanan.'}.</span>
                </div>
              </div>
            </article>
          ))}
          <div className="flex items-start gap-3 rounded-[22px] border border-amber-200/80 bg-[#FFFBF2] p-4 text-amber-950">
            <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"/>
            <div><p className="text-sm font-extrabold">Pemesanan belum dibuka</p><p className="mt-1 text-xs leading-5 text-amber-900/80">YUKU sedang menyiapkan alur pemeriksaan dokumen, jadwal, transaksi, dan perlindungan pengguna untuk kategori jasa profesional.</p></div>
          </div>
        </section>
      </div>
      <div className="mx-auto mt-6 max-w-5xl px-3 sm:px-6">
        <button onClick={() => onNavigate('/jasa-profesional')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E6DDF2] bg-white px-4 text-xs font-bold text-[#6819C8] transition hover:bg-[#F8F3FC]"><ArrowLeft className="h-4 w-4"/> Jelajahi penyedia jasa lainnya</button>
      </div>
    </main>
  );
};
