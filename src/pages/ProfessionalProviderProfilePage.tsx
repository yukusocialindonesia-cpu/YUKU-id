import React, { useEffect, useMemo, useState } from 'react';
import '../styles/professional-provider-android.css';
import { ArrowLeft, BadgeCheck, BriefcaseBusiness, CalendarDays, MapPin, Monitor, ShieldCheck, AlertCircle, ChevronRight, Star, Image as ImageIcon, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Capacitor } from '@capacitor/core';
import { AppRoute } from '../types/navigation';
import { formatProfessionalRate } from '../lib/professionalServicePricing';
import { BookNowForm } from '../components/professional/BookNowForm';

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
  daily_start_time: string | null;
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
type ProfileTab = 'about' | 'services' | 'portfolio' | 'reviews';
const verificationLabel: Record<string, string> = { identity: 'Pemeriksaan identitas', reference: 'Pemeriksaan identitas & referensi', credential: 'Pemeriksaan kompetensi', license: 'Pemeriksaan izin profesi' };

export const ProfessionalProviderProfilePage: React.FC<Props> = ({ providerId, onNavigate }) => {
  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<ProfileTab>('about');
  const [quoteService, setQuoteService] = useState<ProviderService | null>(null);
  const [quoteBrief, setQuoteBrief] = useState('');
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteFeedback, setQuoteFeedback] = useState('');
  const [bookingService, setBookingService] = useState<ProviderService | null>(null);
  const [bookingFeedback, setBookingFeedback] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const { data, error: queryError } = await supabase
        .from('professional_talent_services')
        .select('id, service_description, experience_years, service_city, delivery_modes, rate_amount, pricing_unit, daily_start_time, subcategory:professional_service_subcategories!inner(id, title, description, verification_level, is_active, category:professional_service_categories!inner(title, is_active)), provider:professional_provider_profiles!inner(user_id, display_name, avatar_url, city, headline, bio, is_profile_complete, review_status)')
        .eq('provider_id', providerId)
        .eq('provider.is_profile_complete', true)
        .eq('provider.review_status', 'approved')
        .eq('subcategory.is_active', true)
        .eq('subcategory.category.is_active', true)
        .eq('approval_status', 'approved')
        .eq('is_active', true)
        .order('created_at', { ascending: false });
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
          service_description: row.service_description || '',
          experience_years: Number(row.experience_years || 0),
          service_city: row.service_city,
          delivery_modes: row.delivery_modes || [],
          rate_amount: Number(row.rate_amount),
          pricing_unit: row.pricing_unit,
          daily_start_time: row.daily_start_time || null,
          subcategory: Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory,
        })));
      }
      setLoading(false);
    };
    if (providerId) void load();
    else { setError('ID penyedia tidak valid.'); setLoading(false); }
    return () => { mounted = false; };
  }, [providerId]);

  const submitQuoteRequest = async () => {
    if (!quoteService || quoteSubmitting) return;
    if (quoteBrief.trim().length < 20) {
      setQuoteError('Jelaskan kebutuhan minimal 20 karakter.');
      return;
    }
    setQuoteSubmitting(true);
    setQuoteError('');
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setQuoteSubmitting(false);
      onNavigate('/login');
      return;
    }
    const { error: requestError } = await supabase.rpc('create_professional_quote_request', {
      p_service_id: quoteService.id,
      p_customer_brief: quoteBrief.trim(),
    });
    setQuoteSubmitting(false);
    if (requestError) {
      setQuoteError(requestError.message || 'Permintaan penawaran belum berhasil dikirim. Coba lagi.');
      return;
    }
    setQuoteService(null);
    setQuoteBrief('');
    setQuoteFeedback('Permintaan penawaran berhasil dikirim. Penyedia akan meninjau kebutuhanmu.');
  };

  const experienceYears = useMemo(() => Math.max(0, ...services.map((service) => service.experience_years || 0)), [services]);
  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'about', label: 'Tentang' },
    { id: 'services', label: 'Layanan' },
    { id: 'portfolio', label: 'Portofolio' },
    { id: 'reviews', label: 'Ulasan' },
  ];

  if (loading) return <div className="min-h-[60vh] bg-[#FAF8FC] p-3 sm:p-5"><div className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-64 rounded-3xl bg-slate-200"/><div className="h-36 rounded-3xl bg-slate-200"/></div></div>;

  if (error || !profile) return (
    <div className="min-h-[65vh] bg-[#FAF8FC] px-4 py-8">
      <div className="mx-auto max-w-xl rounded-[26px] border border-[#E7E7EB] bg-white p-6 text-center shadow-sm">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-500"/>
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Profil belum tersedia</h1>
        <p className="mt-2 text-sm text-slate-500">{error}</p>
        <button onClick={() => onNavigate('/jasa-profesional')} className="mt-5 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Kembali ke Jelajahi Jasa</button>
      </div>
    </div>
  );

  return (
    <main className={`yuku-professional-provider-profile min-h-screen w-full min-w-0 pb-28 ${isAndroidNative ? 'bg-[#FAF8FC]' : 'bg-[#F8F6FB]'}`}>
      <section className="relative mx-auto max-w-5xl overflow-hidden bg-[#421078] text-white sm:mt-5 sm:rounded-[30px]">
        <div className="absolute inset-0">
          {profile.avatar_url && <img src={profile.avatar_url} alt="" aria-hidden="true" className="h-full w-full object-cover opacity-35"/>}
          <div className="absolute inset-0 bg-gradient-to-r from-[#281044]/95 via-[#481080]/80 to-[#6819C8]/55"/>
        </div>
        <div className="relative px-4 pb-7 pt-4 sm:px-7 sm:pb-9">
          <button onClick={() => onNavigate('/jasa-profesional')} aria-label="Kembali" className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#6819C8] shadow-sm"><ArrowLeft className="h-5 w-5"/></button>
          <div className="mt-7 flex items-end gap-4 sm:mt-10">
            {profile.avatar_url ? <img src={profile.avatar_url} alt={profile.display_name} className="h-24 w-24 shrink-0 rounded-full border-4 border-white object-cover shadow-lg sm:h-32 sm:w-32"/> : <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-4 border-white bg-[#7C3AC2] text-2xl font-black sm:h-32 sm:w-32">{profile.display_name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join('').toUpperCase() || 'Y'}</div>}
            <div className="min-w-0 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{profile.display_name}</h1>
                <BadgeCheck className="h-6 w-6 shrink-0 fill-violet-200 text-violet-200"/>
              </div>
              <p className="mt-1 text-sm font-bold text-violet-100">{profile.headline || services[0]?.subcategory?.title || 'Penyedia jasa profesional'}</p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-white/90"><MapPin className="h-3.5 w-3.5"/>{profile.city || 'Lokasi belum dicantumkan'}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-3 sm:px-6">
        <section className="-mt-3 rounded-[26px] border border-[#EEE7F5] bg-white p-4 shadow-[0_10px_28px_rgba(48,16,83,0.07)] sm:p-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-[#F6F0FC] p-3 text-center">
              <ShieldCheck className="mx-auto h-5 w-5 text-[#6819C8]"/>
              <p className="mt-1 text-xs font-extrabold text-slate-900">Terverifikasi YUKU</p>
              <p className="mt-0.5 text-[10px] text-slate-500">Profil disetujui</p>
            </div>
            <div className="rounded-2xl bg-[#F6F0FC] p-3 text-center">
              <BriefcaseBusiness className="mx-auto h-5 w-5 text-[#6819C8]"/>
              <p className="mt-1 text-xs font-extrabold text-slate-900">{services.length} layanan aktif</p>
              <p className="mt-0.5 text-[10px] text-slate-500">Tercatat di YUKU</p>
            </div>
            <div className="col-span-2 rounded-2xl bg-[#F6F0FC] p-3 text-center sm:col-span-1">
              <CalendarDays className="mx-auto h-5 w-5 text-[#6819C8]"/>
              <p className="mt-1 text-xs font-extrabold text-slate-900">{experienceYears > 0 ? `${experienceYears}+ tahun pengalaman` : 'Pengalaman belum dicantumkan'}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">Berdasarkan data penyedia</p>
            </div>
          </div>
          <div className="mt-4 flex overflow-x-auto border-b border-[#EEE7F5] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={`min-w-0 flex-1 border-b-[3px] px-2 py-3 text-xs font-extrabold transition ${tab === item.id ? 'border-[#6819C8] text-[#6819C8]' : 'border-transparent text-slate-500'}`}>{item.label}</button>)}
          </div>

          {tab === 'about' && <section className="py-5">
            <h2 className="text-lg font-black text-slate-900">Tentang {profile.display_name}</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">{profile.bio || 'Penyedia belum menambahkan deskripsi profil.'}</p>
            <div className="mt-5 rounded-2xl border border-[#EEE7F5] bg-[#FBF9FE] p-4">
              <p className="text-sm font-extrabold text-slate-900">Ringkasan layanan</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">{services.map(service => service.subcategory?.title).filter(Boolean).join(' • ')}</p>
            </div>
          </section>}

          {tab === 'services' && <section className="space-y-3 py-5">
            <div className="flex items-center justify-between"><h2 className="text-lg font-black text-slate-900">Layanan & Tarif</h2><span className="text-xs font-bold text-[#6819C8]">{services.length} layanan</span></div>
            {services.map(service => <article key={service.id} className="flex gap-3 rounded-2xl border border-[#EEE7F5] p-3.5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#F4ECFB] text-[#6819C8]"><BriefcaseBusiness className="h-7 w-7"/></div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold text-[#8B63B2]">{service.subcategory?.category?.title || 'Jasa profesional'}</p>
                <h3 className="mt-0.5 text-sm font-extrabold text-slate-900">{service.subcategory?.title}</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">{service.service_description || service.subcategory?.description || 'Deskripsi belum ditambahkan.'}</p>
                <p className="mt-2 text-sm font-black text-[#6819C8]">{formatProfessionalRate(service.rate_amount, service.pricing_unit)}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-500">
                  {service.service_city && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3"/>{service.service_city}</span>}
                  {service.delivery_modes.map(mode => <span key={mode} className="inline-flex items-center gap-1"><Monitor className="h-3 w-3"/>{mode === 'online' ? 'Online' : mode === 'offline' ? 'Offline' : mode === 'hybrid' ? 'Online & Offline' : mode}</span>)}
                  {service.experience_years > 0 && <span>{service.experience_years} tahun pengalaman</span>}
                </div>
                {service.pricing_unit === 'per_project' ? <button type="button" onClick={() => { setQuoteService(service); setQuoteBrief(''); setQuoteError(''); }} className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-[#6819C8] px-4 text-xs font-extrabold text-white shadow-sm">Minta Penawaran</button> : <div className="mt-3"><button type="button" onClick={() => { setBookingService(service); setBookingFeedback(''); }} className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#6819C8] px-4 text-xs font-extrabold text-white shadow-sm">Pesan Sekarang</button>{bookingService?.id === service.id && <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/40 p-3"><BookNowForm serviceId={service.id} pricingUnit={service.pricing_unit as 'per_session' | 'per_hour' | 'per_day'} rateAmount={service.rate_amount} dailyStartTime={service.daily_start_time || undefined} onCancel={() => setBookingService(null)} onCreated={(orderId) => { setBookingService(null); setBookingFeedback('Pesanan berhasil dibuat. Nomor pesanan: ' + orderId + '. Lanjutkan pembayaran QRIS dari detail pesanan.'); }} /></div>}</div>}
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400"/>
            </article>)}
          </section>}

          {tab === 'portfolio' && <section className="py-8 text-center">
            <ImageIcon className="mx-auto h-9 w-9 text-[#A98AC8]"/>
            <h2 className="mt-3 text-base font-extrabold text-slate-900">Portofolio belum tersedia</h2>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">Data portofolio khusus penyedia jasa belum tersedia pada database saat ini. Kami tidak menampilkan foto contoh sebagai karya asli.</p>
          </section>}

          {tab === 'reviews' && <section className="py-8 text-center">
            <Star className="mx-auto h-9 w-9 text-[#A98AC8]"/>
            <h2 className="mt-3 text-base font-extrabold text-slate-900">Ulasan belum tersedia</h2>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">Rating dan ulasan khusus jasa profesional belum tersedia. Nilai ulasan tidak akan dibuat atau diambil dari kategori lain.</p>
          </section>}
        </section>

        {bookingFeedback && <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{bookingFeedback}</div>}
        {quoteFeedback && <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{quoteFeedback}</div>}
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#E6DDF2] bg-white p-4 text-slate-700">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6819C8]"/>
          <div><p className="text-sm font-extrabold text-slate-900">Informasi pemesanan</p><p className="mt-1 text-xs leading-5 text-slate-600">Layanan per proyek dapat mengirim permintaan penawaran. Layanan dengan harga tetap (per jam, per sesi, atau per hari) belum dapat dibayar atau dipesan langsung sampai perlindungan booking dan pembayaran jasa profesional selesai diaktifkan.</p></div>
        </div>
        <button onClick={() => onNavigate('/jasa-profesional')} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E6DDF2] bg-white px-4 text-xs font-bold text-[#6819C8]"><ArrowLeft className="h-4 w-4"/> Jelajahi penyedia jasa lainnya</button>
      </div>
      {quoteService && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !quoteSubmitting) setQuoteService(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="professional-quote-title" className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="professional-quote-title" className="text-lg font-black text-slate-900">Minta Penawaran</h2><p className="mt-1 text-xs text-slate-500">{quoteService.subcategory?.title} · {profile.display_name}</p></div>
            <button type="button" disabled={quoteSubmitting} onClick={() => setQuoteService(null)} aria-label="Tutup" className="rounded-full px-3 py-1 text-lg text-slate-500 disabled:opacity-50">×</button>
          </div>
          <label htmlFor="professional-quote-brief" className="mt-4 block text-xs font-bold text-slate-700">Ceritakan kebutuhan dan ruang lingkup pekerjaan</label>
          <textarea id="professional-quote-brief" value={quoteBrief} onChange={(event) => setQuoteBrief(event.target.value)} rows={5} maxLength={5000} placeholder="Jelaskan kebutuhan, hasil yang diharapkan, lokasi atau metode layanan, serta perkiraan waktu..." className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-800 outline-none focus:border-[#6819C8] focus:ring-2 focus:ring-[#6819C8]/15" />
          <p className="mt-1 text-right text-[10px] text-slate-400">{quoteBrief.length}/5000 · minimal 20 karakter</p>
          {quoteError && <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">{quoteError}</p>}
          <button type="button" disabled={quoteSubmitting || quoteBrief.trim().length < 20} onClick={() => void submitQuoteRequest()} className="mt-4 min-h-11 w-full rounded-xl bg-[#6819C8] px-4 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50">{quoteSubmitting ? 'Mengirim...' : 'Kirim Permintaan Penawaran'}</button>
          <p className="mt-2 text-[10px] leading-4 text-slate-500">Permintaan ini belum membuat booking atau pembayaran. Kamu akan menyetujui harga terlebih dahulu setelah penyedia mengirim penawaran.</p>
        </section>
      </div>}
    </main>
  );
};
