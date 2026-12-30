import { VerifiedBadge } from '../components/talent/VerifiedBadge';
import React, { useEffect, useMemo, useState } from 'react';
import '../styles/merchant-partner-android.css';
import { ArrowLeft, Building2, MapPin, Search, Store, Phone, Globe2, RefreshCw, AlertCircle, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { AppRoute } from '../types/navigation';
import { normalizeMerchantCategory } from '../constants/merchantCategories';

interface Props { onNavigate: (path: AppRoute, params?: Record<string, string>) => void; initialBusinessId?: string; }
interface MerchantBusiness {
  id: string;
  business_name: string;
  description: string | null;
  business_category: string | null;
  public_phone: string | null;
  website_url: string | null;
  review_status: string;
}
interface MerchantLocation {
  id: string;
  business_id: string;
  location_name: string;
  address_text: string;
  city: string | null;
  province: string | null;
  public_phone: string | null;
  opening_hours: Record<string,unknown>;
}
interface MerchantOffer {
  id: string;
  business_id: string;
  title: string;
  description: string;
  offer_type: string;
  starts_at: string;
  ends_at: string | null;
  eligibility: string | null;
  quota: number | null;
  funded_by: 'merchant';
  terms: string | null;
  redemption_instructions: string | null;
}
interface MerchantMedia { id: string; business_id: string; location_id: string | null; media_type: 'logo' | 'cover' | 'gallery'; storage_path: string; alt_text: string | null; sort_order: number; signedUrl?: string; }
interface MerchantCard extends MerchantBusiness { locations: MerchantLocation[]; offers: MerchantOffer[]; media: MerchantMedia[]; }

export const MerchantPartnerPage: React.FC<Props> = ({ onNavigate, initialBusinessId = '' }) => {
  const [businesses,setBusinesses]=useState<MerchantCard[]>([]);
  const [selectedId,setSelectedId]=useState(initialBusinessId);
  const [mobileDetailOpen,setMobileDetailOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('');
  const [cityFilter,setCityFilter]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [reloadKey,setReloadKey]=useState(0);
  const [usingOffer,setUsingOffer]=useState<MerchantOffer|null>(null);
  useEffect(()=>{
    let mounted=true;
    const load=async()=>{
      try {
      setLoading(true);setError('');
      const {data,error:businessError}=await supabase.from('merchant_businesses')
        .select('id,business_name,description,business_category,public_phone,website_url,review_status')
        .eq('review_status','approved').order('business_name',{ascending:true}).limit(100);
      if(businessError){if(mounted){setError('Direktori Mitra YUKU belum aktif. Data bisnis akan tampil setelah fondasi Mitra YUKU diterapkan dan bisnis pertama disetujui.');setBusinesses([]);setLoading(false);}return;}
      const rows=(data||[]) as MerchantBusiness[];
      const candidateIds=rows.map((item)=>item.id);
      const {data:locationRows,error:locationError}=candidateIds.length
        ? await supabase.from('merchant_locations').select('id,business_id,location_name,address_text,city,province,public_phone,opening_hours').in('business_id',candidateIds).eq('is_active',true).order('location_name',{ascending:true})
        : {data:[] as any[],error:null};
      if(!mounted)return;
      if(locationError){setError('Lokasi mitra belum dapat dimuat. Coba muat ulang.');setBusinesses([]);setLoading(false);return;}
      const activeLocationRows=(locationRows||[]) as MerchantLocation[];
      const eligibleRows=rows.filter((business)=>activeLocationRows.some((location)=>location.business_id===business.id));
      const ids=eligibleRows.map((business)=>business.id);
      const {data:offerRows,error:offerError}=ids.length
        ? await supabase.from('merchant_offers').select('id,business_id,title,description,offer_type,starts_at,ends_at,eligibility,quota,funded_by,terms,redemption_instructions').in('business_id',ids).eq('status','approved')
            // Hanya tampilkan promo yang sudah mulai dan belum berakhir.
            .lte('starts_at',new Date().toISOString())
            .or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`)
            .order('starts_at',{ascending:true}).limit(300)
        : {data:[] as any[],error:null};
      if(!mounted)return;
      if(offerError)setError('Bisnis berhasil dimuat, tetapi promo mitra belum dapat ditampilkan. Coba muat ulang.');
      const {data:mediaRows,error:mediaError}=ids.length
        ? await supabase.from('merchant_media').select('id,business_id,location_id,media_type,storage_path,alt_text,sort_order').in('business_id',ids).order('sort_order',{ascending:true}).order('created_at',{ascending:true})
        : {data:[] as any[],error:null};
      if(!mounted)return;
      if(mediaError)console.warn('Foto Mitra YUKU belum dapat dimuat:',mediaError);
      const mediaWithUrls=await Promise.all(((mediaRows||[]) as MerchantMedia[]).map(async(item)=>{
        const {data,error}=await supabase.storage.from('merchant-media').createSignedUrl(item.storage_path,3600);
        if(error)console.warn('URL foto Mitra YUKU gagal dibuat:',item.storage_path,error);
        return {...item,signedUrl:data?.signedUrl};
      }));
      if(!mounted)return;
      const groupedMedia=new Map<string,MerchantMedia[]>();
      mediaWithUrls.filter((item)=>item.signedUrl).forEach((item)=>groupedMedia.set(item.business_id,[...(groupedMedia.get(item.business_id)||[]),item]));
      const grouped=new Map<string,MerchantLocation[]>();
      activeLocationRows.forEach((location)=>grouped.set(location.business_id,[...(grouped.get(location.business_id)||[]),location]));
      const groupedOffers=new Map<string,MerchantOffer[]>();
      (offerRows||[]).forEach((offer:MerchantOffer)=>groupedOffers.set(offer.business_id,[...(groupedOffers.get(offer.business_id)||[]),offer]));
      const cards=eligibleRows.map((business)=>({...business,locations:grouped.get(business.id)||[],offers:groupedOffers.get(business.id)||[],media:groupedMedia.get(business.id)||[]}));
      setBusinesses(cards);
      setSelectedId((current)=>cards.some((item)=>item.id===current)?current:(cards.some((item)=>item.id===initialBusinessId)?initialBusinessId:''));
      setMobileDetailOpen(Boolean(initialBusinessId && cards.some((item)=>item.id===initialBusinessId)));
      setLoading(false);
      } catch (cause) {
        if(mounted){
          setError(cause instanceof Error ? `Direktori Mitra YUKU gagal dimuat: ${cause.message}` : 'Direktori Mitra YUKU gagal dimuat. Silakan coba lagi.');
          setBusinesses([]);
        }
      } finally {
        if(mounted) setLoading(false);
      }
    };
    void load();
    return()=>{mounted=false;};
  },[reloadKey,initialBusinessId]);

  useEffect(()=>{
    if(initialBusinessId && businesses.some((item)=>item.id===initialBusinessId)){
      setSelectedId(initialBusinessId);
      setMobileDetailOpen(true);
    }
  },[initialBusinessId,businesses]);

  const categories=useMemo(()=>Array.from(new Set(businesses.map((item)=>normalizeMerchantCategory(item.business_category)))).sort((a,b)=>a.localeCompare(b,'id')),[businesses]);
  const cities=useMemo(()=>Array.from(new Set(businesses.flatMap((item)=>item.locations.map((location)=>location.city?.trim()).filter((value):value is string=>Boolean(value))))).sort((a,b)=>a.localeCompare(b,'id')),[businesses]);
  const visible=useMemo(()=>{
    const normalized=query.trim().toLocaleLowerCase('id');
    return businesses.filter((business)=>{
      const matchesCategory=!categoryFilter||normalizeMerchantCategory(business.business_category)===categoryFilter;
      const matchesCity=!cityFilter||business.locations.some((location)=>location.city===cityFilter);
      const matchesQuery=!normalized||[
        business.business_name,business.business_category||'',business.description||'',
        ...business.locations.flatMap((location)=>[location.location_name,location.city||'',location.province||'',location.address_text]),
      ].join(' ').toLocaleLowerCase('id').includes(normalized);
      return matchesCategory&&matchesCity&&matchesQuery;
    });
  },[businesses,query,categoryFilter,cityFilter]);

  const selected=visible.find((item)=>item.id===selectedId)||null;

  useEffect(()=>{
    if(loading)return;
    if(selectedId && !visible.some((item)=>item.id===selectedId)){
      setSelectedId('');
      setMobileDetailOpen(false);
    }
  },[visible,selectedId,loading]);

  const redemptionInstructions=(value:string|null)=>{
    const instruction=value?.trim()||'';
    if(!instruction || /voucher|kode\s*promo|kode\s*kupon/i.test(instruction)){
      return 'Tunjukkan halaman promo ini kepada petugas sebelum melakukan pembayaran.';
    }
    return instruction;
  };

  const safeWebsite=(url:string|null)=>{
    if(!url)return null;
    try{const parsed=new URL(url);return parsed.protocol==='https:'||parsed.protocol==='http:'?parsed.toString():null;}catch{return null;}
  };

  return <main className="yuku-merchant-partner w-full min-w-0 bg-white px-3 py-4 sm:px-5 sm:py-6">
    <div className="mx-auto max-w-6xl">
      <header className={`${mobileDetailOpen?'hidden md:block':''} relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[#200650] via-[#351078] to-[#6819C8] p-5 text-white shadow-sm sm:mb-5 sm:p-7`}>
        <div className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full border-[24px] border-white/5"/>
        <div className="relative flex items-start gap-3">
          <span className="rounded-xl bg-white/15 p-2.5 ring-1 ring-white/15"><Store className="h-6 w-6 text-white"/></span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-purple-200">Direktori bisnis terverifikasi</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Mitra YUKU</h1>
            <p className="mt-2 max-w-xl text-xs leading-5 text-purple-100 sm:text-sm">Temukan tempat menarik, kuliner, dan penawaran dari bisnis mitra YUKU.</p>
          </div>
        </div>
      </header>
      <label className={`${mobileDetailOpen?'hidden md:flex':''} mb-3 flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 shadow-sm transition focus-within:border-[#7928CA] focus-within:ring-2 focus-within:ring-purple-100 sm:mb-4`}><Search className="h-4 w-4 shrink-0 text-[#53169D]"/><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Cari nama bisnis, kategori, atau kota..." className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"/></label>
      <div className={`${mobileDetailOpen?'hidden md:grid':''} mb-4 grid grid-cols-2 gap-2`}>
        <label className="text-[10px] font-semibold text-slate-600">Kategori
          <select value={categoryFilter} onChange={(event)=>setCategoryFilter(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800"><option value="">Semua kategori</option>{categories.map((item)=><option key={item} value={item}>{item}</option>)}</select>
        </label>
        <label className="text-[10px] font-semibold text-slate-600">Kota
          <select value={cityFilter} onChange={(event)=>setCityFilter(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800"><option value="">Semua kota</option>{cities.map((item)=><option key={item} value={item}>{item}</option>)}</select>
        </label>
      </div>
      {!mobileDetailOpen&&(categoryFilter||cityFilter||query)&&<button type="button" onClick={()=>{setQuery('');setCategoryFilter('');setCityFilter('');}} className="mb-4 text-[11px] font-bold text-purple-800">Hapus semua filter</button>}
      {error&&<div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><span className="flex min-w-0 items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>{error}</span><button type="button" onClick={()=>setReloadKey((value)=>value+1)} disabled={loading} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-[10px] font-bold text-amber-900 disabled:opacity-50"><RefreshCw className="h-3 w-3"/> Coba lagi</button></div>}
      {loading?<div className="py-14 text-center text-sm text-slate-500"><RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin"/>Memuat Mitra YUKU...</div>:visible.length===0?<div className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center"><Building2 className="mx-auto h-9 w-9 text-slate-300"/><h2 className="mt-3 text-base font-extrabold text-slate-800">{businesses.length===0?'Mitra YUKU segera hadir':'Mitra tidak ditemukan'}</h2><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">{businesses.length===0?'Saat ini belum ada mitra yang disetujui dengan lokasi aktif. Kembali lagi setelah mitra siap dikunjungi.':'Coba kata kunci lain atau nama kota yang berbeda.'}</p><button onClick={()=>onNavigate('/merchant-center')} className="mt-5 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white">Daftarkan mitra Anda</button></div>:<div className="grid gap-4 md:grid-cols-[minmax(260px,0.82fr)_minmax(0,1.18fr)]">
        <section className={`space-y-3 ${mobileDetailOpen?'hidden md:block':'block'}`}>
          <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold text-slate-900">Mitra terverifikasi</h2><span className="text-[10px] font-semibold text-slate-500">{visible.length} mitra</span></div>
          {visible.map((business)=><button key={business.id} onClick={()=>{setSelectedId(business.id);setMobileDetailOpen(true);}} className={`group w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-[0_2px_12px_rgba(32,6,80,0.04)] transition hover:border-violet-200 hover:shadow-[0_5px_18px_rgba(32,6,80,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${selectedId===business.id?'border-[#6819C8] bg-[#FAF7FE] ring-1 ring-[#6819C8]/15':''}`}>
            <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3">{(business.media.find((item)=>item.media_type==='cover')||business.media.find((item)=>item.media_type==='gallery')||business.media.find((item)=>item.media_type==='logo'))?.signedUrl ? <img src={(business.media.find((item)=>item.media_type==='cover')||business.media.find((item)=>item.media_type==='gallery')||business.media.find((item)=>item.media_type==='logo'))?.signedUrl} alt={`Foto ${business.business_name}`} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 object-cover sm:h-[72px] sm:w-[72px]"/> : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFA] text-[#6819C8] sm:h-[72px] sm:w-[72px]"><Store className="h-5 w-5"/></span>}<div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#6819C8]">{normalizeMerchantCategory(business.business_category)}</p><div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5"><h3 className="truncate text-sm font-extrabold text-slate-900">{business.business_name}</h3><VerifiedBadge /></div><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{business.description||'Mitra YUKU'}</p></div></div><ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400"/></div>
            <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2.5 text-[10px] font-medium text-slate-500"><MapPin className="h-3.5 w-3.5 text-[#53169D]"/>{business.locations.length ? `${business.locations.length} lokasi · ${Array.from(new Set(business.locations.map((location)=>location.city).filter(Boolean))).slice(0,2).join(', ')||'Lokasi terdaftar'}` : 'Informasi lokasi segera tersedia'}</div>
          </button>)}
        </section>
        <aside className={`h-fit rounded-2xl border border-purple-100 bg-white p-4 shadow-sm sm:p-5 md:sticky md:top-24 ${mobileDetailOpen?'block':'hidden md:block'}`}>
          <button type="button" onClick={()=>setMobileDetailOpen(false)} className="mb-4 inline-flex min-h-10 items-center gap-2 text-xs font-bold text-purple-800 md:hidden"><ArrowLeft className="h-4 w-4"/> Kembali ke daftar mitra</button>
          {selected?<><p className="text-[10px] font-bold uppercase tracking-wider text-[#53169D]">{normalizeMerchantCategory(selected.business_category)} · Mitra YUKU terverifikasi</p>{selected.media.length>0&&<div className="mb-5 grid grid-cols-2 gap-2 sm:gap-3">{selected.media.map((photo)=><img key={photo.id} src={photo.signedUrl} alt={photo.alt_text||`Foto ${selected.business_name}`} loading="lazy" className={`w-full rounded-xl border border-slate-100 bg-slate-50 object-cover ${photo.media_type==='cover'?'col-span-2 aspect-[16/9] max-h-56':'aspect-[4/3]'}`}/>)}</div>}<div className="mt-1 flex flex-wrap items-center gap-2"><h2 className="text-2xl font-black tracking-tight text-slate-950">{selected.business_name}</h2><VerifiedBadge /></div><p className="mt-2 text-sm leading-6 text-slate-600">{selected.description||'Informasi mitra belum ditambahkan.'}</p>
            <section className="mt-5 border-t border-slate-100 pt-4"><h3 className="mb-3 text-sm font-extrabold text-slate-900">Informasi bisnis</h3><div className="space-y-3">{selected.locations.length===0?<p className="rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">Informasi lokasi mitra sedang dilengkapi. Silakan hubungi mitra untuk informasi lebih lanjut.</p>:selected.locations.map((location)=><div key={location.id} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-extrabold text-slate-800">{location.location_name}</p><p className="mt-1 text-[11px] leading-5 text-slate-600">{location.address_text}{location.city?`, ${location.city}`:''}{location.province?`, ${location.province}`:''}</p>{typeof location.opening_hours?.display === 'string' && <p className="mt-1 text-[10px] text-slate-500">Jam operasional: {location.opening_hours.display}</p>}<a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([location.address_text,location.city,location.province].filter(Boolean).join(', '))}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-800"><MapPin className="h-3 w-3"/> Lihat rute</a>{location.public_phone&&<a href={`tel:${location.public_phone}`} className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-800"><Phone className="h-3 w-3"/> {location.public_phone}</a>}</div>)}</div></section>
            {selected.offers.length > 0 && <section className="mt-5 border-t border-slate-100 pt-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-extrabold text-slate-900">Promo & penawaran</h3><span className="text-[10px] text-slate-500">{selected.offers.length} promo aktif</span></div><div className="space-y-3">{selected.offers.map((offer)=><article key={offer.id} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-fuchsia-700">{offer.offer_type === 'discount' ? 'Diskon' : offer.offer_type === 'bundle' ? 'Paket spesial' : offer.offer_type === 'event' ? 'Event' : offer.offer_type === 'benefit' ? 'Benefit' : 'Penawaran'}</p><h4 className="mt-1 text-xs font-extrabold text-slate-900">{offer.title}</h4><p className="mt-1 text-[11px] leading-5 text-slate-600">{offer.description}</p>{offer.eligibility && <p className="mt-2 text-[10px] text-slate-500">Syarat peserta: {offer.eligibility}</p>}<p className="mt-1 text-[10px] text-slate-500">{offer.quota ? 'Kuota: '+offer.quota : 'Kuota: tidak dibatasi'} · Ditanggung penyedia</p><p className="mt-2 text-[10px] text-slate-500">Mulai {new Date(offer.starts_at).toLocaleDateString('id-ID')}{offer.ends_at ? ' · sampai '+new Date(offer.ends_at).toLocaleDateString('id-ID') : ' · tanpa tanggal akhir'}</p>{offer.terms && <p className="mt-2 text-[10px] leading-5 text-slate-500">Syarat: {offer.terms}</p>}<p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] leading-5 text-slate-700">Cara menggunakan: {redemptionInstructions(offer.redemption_instructions)}</p><button type="button" onClick={()=>setUsingOffer(offer)} className="mt-3 w-full rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white">Cara pakai promo</button></article>)}</div></section>}
            <div className="sticky bottom-2 z-10 -mx-1 mt-5 flex flex-wrap gap-2 rounded-2xl border border-slate-100 bg-white/95 p-2 shadow-lg backdrop-blur-sm sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">{(selected.public_phone||selected.locations.find((location)=>location.public_phone)?.public_phone)&&<a href={`tel:${selected.public_phone||selected.locations.find((location)=>location.public_phone)?.public_phone}`} className="inline-flex items-center gap-2 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white"><Phone className="h-3.5 w-3.5"/> Hubungi mitra</a>}{safeWebsite(selected.website_url)&&<a href={safeWebsite(selected.website_url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-violet-200 px-4 py-2.5 text-xs font-bold text-purple-800"><Globe2 className="h-3.5 w-3.5"/> Website</a>}</div>
            <p className="mt-4 rounded-xl border border-amber-100 bg-amber-50 p-3 text-[10px] leading-5 text-amber-900">Pembayaran dan penukaran dilakukan langsung dengan penyedia. Kuota promo adalah informasi dari mitra dan tidak dikurangi otomatis oleh YUKU; konfirmasi ketersediaan sebelum datang. YUKU tidak memproses checkout promo di YUKU.</p>
          </>:<div className="py-8 text-center"><Store className="mx-auto h-8 w-8 text-purple-200"/><p className="mt-3 text-xs font-semibold text-slate-600">Pilih mitra untuk melihat detail dan lokasi</p></div>}
        </aside>
      </div>}
    </div>
    {usingOffer && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={()=>setUsingOffer(null)}>
      <section role="dialog" aria-modal="true" aria-labelledby="merchant-promo-use-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(event)=>event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-wide text-purple-700">Cara menggunakan promo</p><h2 id="merchant-promo-use-title" className="mt-1 text-lg font-extrabold text-slate-900">{usingOffer.title}</h2></div>
          <button type="button" onClick={()=>setUsingOffer(null)} aria-label="Tutup" className="rounded-lg px-3 py-1 text-lg font-bold text-slate-500">×</button>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">{redemptionInstructions(usingOffer.redemption_instructions)}</p>
        {usingOffer.eligibility && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600"><b>Syarat peserta:</b> {usingOffer.eligibility}</p>}
        {usingOffer.terms && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600"><b>Syarat & ketentuan:</b> {usingOffer.terms}</p>}
        <p className="mt-3 text-[11px] leading-5 text-amber-800">Promo digunakan langsung di lokasi mitra. Tidak ada kode voucher atau klaim digital YUKU. Pastikan ketersediaan promo kepada mitra sebelum digunakan.</p>
        <button type="button" onClick={()=>setUsingOffer(null)} className="mt-4 w-full rounded-xl bg-purple-800 px-4 py-3 text-sm font-bold text-white">Mengerti</button>
      </section>
    </div>}
  </main>;
};
