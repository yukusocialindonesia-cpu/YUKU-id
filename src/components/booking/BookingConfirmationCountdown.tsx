import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface BookingConfirmationCountdownProps {
  bookingId: string;
}

export const BookingConfirmationCountdown: React.FC<BookingConfirmationCountdownProps> = ({ bookingId }) => {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let intervalId: ReturnType<typeof setInterval> | undefined;
    setDeadline(null);
    setRemainingMs(null);
    setLoadFailed(false);

    const loadDeadline = async () => {
      const { data, error } = await (supabase as any).rpc('get_booking_confirmation_deadline', {
        p_booking_id: bookingId,
      });
      if (!alive) return;
      if (error || !data) {
        setLoadFailed(true);
        return;
      }
      const timestamp = new Date(data).getTime();
      if (!Number.isFinite(timestamp)) {
        setLoadFailed(true);
        return;
      }
      setDeadline(timestamp);
      setRemainingMs(Math.max(0, timestamp - Date.now()));
      intervalId = setInterval(() => {
        if (!alive) return;
        const nextRemainingMs = Math.max(0, timestamp - Date.now());
        setRemainingMs(nextRemainingMs);
        if (nextRemainingMs === 0 && intervalId) {
          clearInterval(intervalId);
          intervalId = undefined;
        }
      }, 1000);
    };

    void loadDeadline();
    return () => {
      alive = false;
      if (intervalId) clearInterval(intervalId);
    };
  }, [bookingId]);

  if (loadFailed) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>Batas konfirmasi belum dapat dimuat. Muat ulang riwayat booking untuk memeriksa status terbaru.</span>
      </div>
    );
  }

  if (deadline === null || remainingMs === null) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        Memuat batas waktu konfirmasi Talent…
      </div>
    );
  }

  if (remainingMs <= 0) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span><strong>Batas konfirmasi 30 menit telah habis.</strong> Sistem sedang menjalankan proses kedaluwarsa dan pengajuan refund otomatis. Dana tetap ditahan sampai Finance menyelesaikan pengembalian.</span>
      </div>
    );
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return (
    <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span>Menunggu Talent mengonfirmasi booking. Batas waktu: <strong className="tabular-nums">{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}</strong>. Jika tidak dikonfirmasi dalam 30 menit setelah pembayaran, booking kedaluwarsa dan refund penuh diajukan otomatis.</span>
    </div>
  );
};
