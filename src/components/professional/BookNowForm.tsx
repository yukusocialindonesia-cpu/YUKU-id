import React, { useMemo, useState } from 'react';
import type { Timezone } from '../../lib/professionalOrders';
import { professionalOrders } from '../../lib/professionalOrders';
import { supabase } from '../../lib/supabase';

type Props = {
  serviceId: string;
  pricingUnit: 'per_session' | 'per_hour' | 'per_day';
  rateAmount: number;
  dailyStartTime?: string;
  onCreated: (orderId: string) => void;
  onRequireLogin: () => void;
  onCancel: () => void;
};

const OFFSET: Record<Timezone, string> = {
  'Asia/Jakarta': '+07:00',
  'Asia/Makassar': '+08:00',
  'Asia/Jayapura': '+09:00',
};
const LABEL = { per_session: 'sesi', per_hour: 'jam', per_day: 'hari' } as const;
const api = professionalOrders();

export const BookNowForm: React.FC<Props> = ({
  serviceId, pricingUnit, rateAmount, dailyStartTime, onCreated, onRequireLogin, onCancel,
}) => {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [units, setUnits] = useState(1);
  const [timezone, setTimezone] = useState<Timezone>('Asia/Jakarta');
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const clock = pricingUnit === 'per_day' ? (dailyStartTime ?? '').slice(0, 5) : time;
  const maxUnits = pricingUnit === 'per_hour' ? 12 : pricingUnit === 'per_day' ? 30 : 1;
  const validUnits = Number.isInteger(units) && units >= 1 && units <= maxUnits;
  const validRate = Number.isSafeInteger(rateAmount) && rateAmount > 0;
  const total = validUnits && validRate ? rateAmount * units : 0;
  const ready = Boolean(date && clock && validUnits && validRate && brief.trim().length >= 20 && !busy);
  const minDate = useMemo(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }), []);

  async function submit() {
    if (!ready) return;
    const start = new Date(`${date}T${clock}:00${OFFSET[timezone]}`);
    if (!Number.isFinite(start.getTime()) || start.getTime() < Date.now() + 30 * 60 * 1000) {
      setError('Pilih jadwal minimal 30 menit dari sekarang.');
      return;
    }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      setError('Sesi login belum dapat diverifikasi. Silakan coba lagi.');
      return;
    }
    if (!authData.user) {
      onRequireLogin();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const order = await api.bookNow(serviceId, start, units, brief.trim(), timezone);
      if (!order?.project_order_id) throw new Error('Pesanan belum berhasil dibuat.');
      onCreated(order.project_order_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pesanan gagal dibuat.');
    } finally {
      setBusy(false);
    }
  }

  const field = 'w-full rounded-xl border border-gray-300 bg-white p-3 text-sm';
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="text-base font-extrabold text-slate-900">Pesan Sekarang</h3><p className="text-xs text-slate-500">Harga tetap · pembayaran diverifikasi Admin</p></div>
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg px-3 py-2 text-sm text-slate-500 disabled:opacity-40">Tutup</button>
      </div>
      <label className="block text-xs font-semibold text-slate-700">Tanggal<input type="date" min={minDate} className={field} value={date} onChange={e => setDate(e.target.value)} /></label>
      {pricingUnit === 'per_day'
        ? <p className="text-xs text-slate-600">Mulai pukul {clock || 'mengikuti jam kerja penyedia'}</p>
        : <label className="block text-xs font-semibold text-slate-700">Jam mulai<input type="time" className={field} value={time} onChange={e => setTime(e.target.value)} /></label>}
      <label className="block text-xs font-semibold text-slate-700">Zona waktu
        <select className={field} value={timezone} onChange={e => setTimezone(e.target.value as Timezone)}>
          <option value="Asia/Jakarta">WIB</option><option value="Asia/Makassar">WITA</option><option value="Asia/Jayapura">WIT</option>
        </select>
      </label>
      {pricingUnit !== 'per_session' && <label className="block text-xs font-semibold text-slate-700">Jumlah {LABEL[pricingUnit]}
        <input type="number" className={field} min={1} max={maxUnits} step={1} value={units} onChange={e => setUnits(Number(e.target.value))} />
      </label>}
      <label className="block text-xs font-semibold text-slate-700">Ceritakan kebutuhan
        <textarea className={field} rows={4} maxLength={5000} value={brief} onChange={e => setBrief(e.target.value)} placeholder="Jelaskan kebutuhan Anda (minimal 20 karakter)" />
      </label>
      <p className="font-bold text-slate-900">Total: Rp{total.toLocaleString('id-ID')}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="button" className="w-full rounded-xl bg-[#7928CA] p-3 font-semibold text-white disabled:opacity-50" disabled={!ready} onClick={() => void submit()}>
        {busy ? 'Memproses…' : 'Buat Pesanan'}
      </button>
      <p className="text-[10px] leading-4 text-slate-500">Setelah pesanan berhasil dibuat, kamu bisa melanjutkan pembayaran melalui QRIS di halaman Detail Pesanan.</p>
    </div>
  );
};
