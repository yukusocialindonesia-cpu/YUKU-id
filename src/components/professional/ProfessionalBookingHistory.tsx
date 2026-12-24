import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, RefreshCw, AlertCircle, BriefcaseBusiness } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { formatRupiah } from '../../utils/formatters';
import { ProfessionalBookingChat } from './ProfessionalBookingChat';

type ProfessionalBooking = {
  id: string;
  booking_code: string;
  customer_id: string;
  professional_provider_user_id_snapshot: string;
  gross_amount: number;
  status: string;
  created_at: string;
  professional_service_title_snapshot: string;
  professional_category_title_snapshot: string;
  professional_subcategory_title_snapshot: string;
  professional_pricing_unit_snapshot: string;
  professional_quantity_snapshot: number;
  professional_unit_rate_snapshot: number;
  professional_delivery_mode_snapshot: string;
  professional_timezone_snapshot: string | null;
  professional_start_at_snapshot: string | null;
  professional_end_at_snapshot: string | null;
  professional_start_date_snapshot: string | null;
  professional_end_date_snapshot: string | null;
  professional_due_at_snapshot: string | null;
};

interface Props {
  roleFilter: 'customer' | 'talent';
}

const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Menunggu pembayaran',
  paid_held_in_escrow: 'Pembayaran diterima · dana ditahan',
  confirmed_by_talent: 'Dikonfirmasi penyedia',
  in_progress: 'Sedang berlangsung',
  completed: 'Selesai',
  disputed_hold: 'Dalam pemeriksaan sengketa · dana ditahan',
  cancelled_by_customer: 'Dibatalkan Customer',
  cancelled_by_talent: 'Dibatalkan penyedia',
  refunded: 'Dana dikembalikan',
  expired: 'Kedaluwarsa',
};

const formatDate = (value: string | null, timeZone?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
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
        .select('id,booking_code,customer_id,professional_provider_user_id_snapshot,gross_amount,status,created_at,professional_service_title_snapshot,professional_category_title_snapshot,professional_subcategory_title_snapshot,professional_pricing_unit_snapshot,professional_quantity_snapshot,professional_unit_rate_snapshot,professional_delivery_mode_snapshot,professional_timezone_snapshot,professional_start_at_snapshot,professional_end_at_snapshot,professional_start_date_snapshot,professional_end_date_snapshot,professional_due_at_snapshot')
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

  if (loading && rows.length === 0) return null;
  if (!loading && rows.length === 0 && !error) return null;

  return (
    <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <BriefcaseBusiness className="h-4 w-4 text-violet-700" />
            Booking Jasa Profesional
          </h2>
          <p className="mt-1 text-[10px] text-slate-500">Riwayat terpisah dari booking Aktivitas. Data harga dan jadwal mengikuti snapshot saat pemesanan.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Perbarui riwayat jasa profesional" className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-800"><AlertCircle className="mr-1 inline h-3.5 w-3.5" />{error}</p>}
      <div className="mt-3 space-y-3">
        {rows.map((booking) => {
          const unit = booking.professional_pricing_unit_snapshot;
          const quantity = Number(booking.professional_quantity_snapshot || 1);
          const schedule = unit === 'per_hour' || unit === 'per_session'
            ? [formatDate(booking.professional_start_at_snapshot, booking.professional_timezone_snapshot), formatDate(booking.professional_end_at_snapshot, booking.professional_timezone_snapshot)].filter(Boolean).join(' – ')
            : unit === 'per_day'
              ? [booking.professional_start_date_snapshot, booking.professional_end_date_snapshot].filter(Boolean).join(' – ')
              : formatDate(booking.professional_due_at_snapshot, booking.professional_timezone_snapshot);
          const unitLabel = unit === 'per_hour' ? 'jam' : unit === 'per_session' ? 'sesi' : unit === 'per_day' ? 'hari' : 'proyek';
          return (
            <article key={booking.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-900">{booking.professional_service_title_snapshot || booking.professional_subcategory_title_snapshot || 'Jasa Profesional'}</p>
                  <p className="mt-1 text-[9px] text-slate-500">{booking.booking_code}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{STATUS_LABEL[booking.status] || booking.status}</span>
              </div>
              <p className="mt-2 text-[10px] text-slate-500">{booking.professional_category_title_snapshot}{booking.professional_subcategory_title_snapshot ? ' · ' + booking.professional_subcategory_title_snapshot : ''}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-black text-violet-900">{formatRupiah(Number(booking.gross_amount || 0))}</p>
                <p className="text-[10px] font-semibold text-slate-600">{quantity} {unitLabel}</p>
              </div>
              {schedule && <p className="mt-2 flex items-start gap-1.5 text-[10px] text-slate-600"><CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />{schedule}</p>}
              <p className="mt-2 text-[9px] text-slate-400">Dibuat {new Date(booking.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · {booking.professional_delivery_mode_snapshot === 'online' ? 'Online' : booking.professional_delivery_mode_snapshot === 'offline' ? 'Offline' : 'Hybrid'}</p>
              <ProfessionalBookingChat bookingId={booking.id} bookingCode={booking.booking_code} partnerLabel={roleFilter === 'customer' ? 'Penyedia jasa' : 'Customer'} status={booking.status} />
            </article>
          );
        })}
      </div>
    </section>
  );
};
