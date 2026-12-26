import React, { useEffect, useState } from 'react';
import { BadgeCheck, ChevronRight, MapPin, Store, Tag } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { AppRoute } from '../../types/navigation';

interface Props { onNavigate: (path: AppRoute, params?: Record<string, string>) => void; }
interface Business { id: string; business_name: string; business_category: string | null; }
interface Location { id: string; business_id: string; city: string | null; }
interface Offer { id: string; business_id: string; title: string; }
interface Media { business_id: string; storage_path: string; media_type: 'logo' | 'cover' | 'gallery'; sort_order: number; }
interface Card extends Business { city: string; offer: string | null; image: string | null; }

export const HomeMerchantCarousel: React.FC<Props> = ({ onNavigate }) => {
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data: businessRows, error: businessError } = await supabase
          .from('merchant_businesses')
          .select('id,business_name,business_category')
          .eq('review_status', 'approved')
          .order('business_name', { ascending: true })
          .limit(30);
        if (businessError) throw businessError;
        const businesses = (businessRows || []) as Business[];
        const ids = businesses.map((item) => item.id);
        if (!ids.length) { if (active) setCards([]); return; }

        const [locationResult, offerResult, mediaResult] = await Promise.all([
          supabase.from('merchant_locations')
            .select('id,business_id,city')
            .in('business_id', ids)
            .eq('is_active', true)
            .order('location_name', { ascending: true }),
          supabase.from('merchant_offers')
            .select('id,business_id,title')
            .in('business_id', ids)
            .eq('status', 'approved')
            .lte('starts_at', new Date().toISOString())
            .or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`)
            .order('starts_at', { ascending: true })
            .limit(100),
          supabase.from('merchant_media')
            .select('business_id,storage_path,media_type,sort_order')
            .in('business_id', ids)
            .order('sort_order', { ascending: true }),
        ]);
        if (locationResult.error) throw locationResult.error;
        if (mediaResult.error) throw mediaResult.error;

        const locations = (locationResult.data || []) as Location[];
        const offers = (offerResult.data || []) as Offer[];
        const media = (mediaResult.data || []) as Media[];
        const visibleBusinesses = businesses.filter((business) => locations.some((location) => location.business_id === business.id));
        const imageRows = visibleBusinesses.map((business) => {
          const rows = media.filter((item) => item.business_id === business.id);
          return rows.find((item) => item.media_type === 'cover')
            || rows.find((item) => item.media_type === 'gallery')
            || rows.find((item) => item.media_type === 'logo')
            || null;
        });
        const signedImages = await Promise.all(imageRows.map(async (item) => {
          if (!item) return null;
          const { data } = await supabase.storage.from('merchant-media').createSignedUrl(item.storage_path, 3600);
          return data?.signedUrl || null;
        }));
        const nextCards = visibleBusinesses.map((business, index) => ({
          ...business,
          city: Array.from(new Set(locations.filter((location) => location.business_id === business.id).map((location) => location.city).filter(Boolean))).slice(0, 2).join(', ') || 'Indonesia',
          offer: offers.find((offer) => offer.business_id === business.id)?.title || null,
          image: signedImages[index],
        }));
        if (active) setCards(nextCards);
      } catch (error) {
        console.warn('Mitra YUKU di Beranda belum dapat dimuat:', error);
        if (active) setCards([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  if (!loading && cards.length === 0) return null;

  return (
    <section aria-labelledby="home-merchant-title" className="w-full min-w-0 px-4 py-3 sm:px-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 id="home-merchant-title" className="text-lg font-extrabold text-[#53169D] sm:text-xl">Mitra YUKU</h2>
          <p className="mt-0.5 text-[11px] text-slate-500">Temukan tempat dan penawaran menarik.</p>
        </div>
        <button type="button" onClick={() => onNavigate('/merchant-partner')} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#6819C8]">
          Lihat Semua <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {loading ? (
        <div className="flex gap-3 overflow-hidden" aria-label="Memuat Mitra YUKU">
          {[0, 1, 2].map((item) => <div key={item} className="h-56 w-64 shrink-0 animate-pulse rounded-2xl bg-slate-100" />)}
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2" style={{ scrollbarWidth: 'none' }}>
          {cards.map((card) => (
            <button key={card.id} type="button" onClick={() => onNavigate('/merchant-partner', { businessId: card.id })}
              className="w-[62vw] max-w-[250px] min-w-[210px] shrink-0 snap-start overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm">
              <div className="relative h-28 w-full bg-[#F3EDFA]">
                {card.image ? <img src={card.image} alt={card.business_name} loading="lazy" className="h-full w-full object-cover" /> : (
                  <div className="flex h-full items-center justify-center"><Store className="h-10 w-10 text-[#6819C8]" /></div>
                )}
              </div>
              <div className="p-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5"><h3 className="min-w-0 truncate text-[13px] font-extrabold text-slate-900">{card.business_name}</h3><span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#F3EDFA] px-1.5 py-0.5 text-[8px] font-bold text-[#53169D]" aria-label="Mitra Terverifikasi YUKU"><BadgeCheck className="h-3 w-3" />Terverifikasi</span></div>
                <p className="mt-1 flex items-center gap-1 truncate text-[10px] text-slate-500"><MapPin className="h-3 w-3 shrink-0 text-[#6819C8]" />{card.business_category || 'Mitra YUKU'} · {card.city}</p>
                {card.offer ? <p className="mt-2 flex items-center gap-1 rounded-full bg-[#F3EDFA] px-2 py-1.5 text-[9px] font-bold text-[#6819C8]"><Tag className="h-3 w-3 shrink-0" />{card.offer}</p> : <p className="mt-2 text-[9px] text-slate-400">Lihat informasi mitra</p>}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
