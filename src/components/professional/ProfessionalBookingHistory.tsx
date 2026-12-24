import React, { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { formatRupiah } from '../../utils/formatters';

type ProfessionalBooking = {
  id: string;
  booking_code: string;
  customer_id: string;
  professional_provider_user_id_snapshot: string;
  gross_amount: number;
  status: string;
  created_at: string;
  professional_service_title_snapshot: string;
  professional_pricing_unit_snapshot: string;
  professional_quantity_snapshot: number;
  professional_delivery_mode_snapshot: string;
};

interface Props { roleFilter: 'customer' | 'talent'; }

const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Menunggu pembayaran',
  paid_held_in_escrow: 'Pembayaran diterima · dana ditahan',
  confirmed_by_talent: 'Dikonfirmasi penyedia',
  in_progress: 'Sedang berlangsung',
  completed: 'Selesai',
  disputed_hold: 'Dalam pemeriksaan · dana ditahan',
  cancelled_by_customer: 'Dibatalkan Customer',
  cancelled_by_talent: 'Dibatalkan penyedia',
  refunded: 'Dana dikembalikan',
  expired: 'Kedaluwarsa',
};

export const ProfessionalBookingHistory: React.FC<Props> = ({ roleFilter }) => {
  const { user } = useAuth();
  const [rows, setRows] = useState<ProfessionalBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) { setRows([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      let query = (supabase as any)
        .from('bookings')
        .select('id,booking_code,customer_id,professional_provider_user_id_snapshot,gross_amount,status,created_at,professional_service_title_snapshot,professional_pricing_unit_snapshot,professional_quantity_snapshot,professional_delivery_mode_snapshot')
        .eq('booking_kind', 'professional_service')
        .order('created_at', { ascending: false })
        .limit(100);
      query = roleFilter === 'customer'
        ? query.eq('customer_id', user.id)
        : query.eq('professional_provider_user_id_snapshot', user.id);
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      setRows((data || []) as ProfessionalBooking[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Riwayat Jasa Profesional belum dapat dimuat.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id, roleFilter]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <BriefcaseBusiness className="h-4 w-4 text-violet-700" />
            Booking Jasa Profesional
          </h2>
          <p className="mt-1 text-[10px] text-slate-500">Terpisah dari booking Aktivitas. Harga dan rincian mengikuti data saat pemesanan.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Perbarui riwayat jasa profesional" className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-800">{error}</p>}
      {loading && rows.length === 0 ? <p className="mt-3 text-[11px] text-slate-500">Memuat riwayat…</p>
        : rows.length === 0 ? <p className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada booking Jasa Profesional.</p>
        : <div className="mt-3 space-y-3">{rows.map((booking) => {
          const unit = booking.professional_pricing_unit_snapshot;
          const quantity = Number(booking.professional_quantity_snapshot || 1);
          const unitLabel = unit === 'per_hour' ? 'jam' : unit === 'per_session' ? 'sesi' : unit === 'per_day' ? 'hari' : 'proyek';
          const delivery = booking.professional_delivery_mode_snapshot === 'online' ? 'Online' : booking.professional_delivery_mode_snapshot === 'offline' ? 'Offline' : 'Hybrid';
          return (
            <article key={booking.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="text-xs font-extrabold text-slate-900">{booking.professional_service_title_snapshot || 'Jasa Profesional'}</p><p className="mt-1 text-[9px] text-slate-500">{booking.booking_code}</p></div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{STATUS_LABEL[booking.status] || booking.status}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-black text-violet-900">{formatRupiah(Number(booking.gross_amount || 0))}</p>
                <p className="text-[10px] font-semibold text-slate-600">{quantity} {unitLabel} · {delivery}</p>
              </div>
              <p className="mt-2 text-[9px] text-slate-400">Dibuat {new Date(booking.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</p>
            </article>
          );
        })}</div>}
    </section>
  );
};
