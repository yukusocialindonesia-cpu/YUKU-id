import React, { useEffect, useState } from 'react';
import { YukuIcon } from '../common/YukuIcon';
import { supabase } from '../../lib/supabase';
import { TalentProfile } from '../../types/talent';
import { TalentAvailabilityRow } from '../../types/database';
import { getIndonesiaTimezone, getZonedDateString, getZonedMinutes, getDateStringDayOfWeek } from '../../utils/indonesiaTimezones';

export type QuickFilter = 'all' | 'today' | 'offline' | 'online';

function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function toLocalDateString(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Talent dianggap "tersedia hari ini" jika masih punya jam buka yang belum lewat.
 * Jadwal tanggal khusus menimpa jadwal mingguan. Talent tanpa jadwal tidak dihitung.
 */
export function isAvailableToday(slots: TalentAvailabilityRow[], now: Date = new Date(), city?: string | null): boolean {
  const timezone = getIndonesiaTimezone(city);
  const today = getZonedDateString(now, timezone);
  const nowMin = getZonedMinutes(now, timezone);
  const stillOpen = (s: TalentAvailabilityRow) => s.is_available && toMinutes(s.end_time) > nowMin;

  const specific = slots.filter((s) => s.specific_date === today);
  if (specific.length > 0) return specific.some(stillOpen);

  return slots
    .filter((s) => s.specific_date === null && s.day_of_week === getDateStringDayOfWeek(today))
    .some(stillOpen);
}

/** Mengambil jadwal talent yang tampil, lalu menghitung siapa yang tersedia hari ini. */
export function useAvailableTodayIds(talents: TalentProfile[]) {
  const [availableTodayIds, setAvailableTodayIds] = useState<Set<string>>(new Set());
  const [todayReady, setTodayReady] = useState(false);
  const idsKey = talents.map((t) => t.id).join(',');

  useEffect(() => {
    let alive = true;
    let refreshTimer: ReturnType<typeof setInterval> | undefined;

    // Jangan pertahankan badge dari daftar sebelumnya saat ID Talent berubah atau query gagal.
    setAvailableTodayIds(new Set());
    setTodayReady(false);

    if (talents.length === 0) {
      return () => {
        alive = false;
      };
    }

    (async () => {
      const talentIds = talents.map((t) => t.id);
      const isMobileWeb = typeof window !== 'undefined'
        && window.matchMedia('(max-width: 767px)').matches
        && !document.querySelector('.native-app');
      let availabilityRows: TalentAvailabilityRow[] = [];

      if (isMobileWeb) {
        // Pecah ID menjadi batch agar daftar panjang di web HP tidak membuat query terlalu besar.
        for (let i = 0; i < talentIds.length; i += 100) {
          const batchIds = talentIds.slice(i, i + 100);
          const { data, error } = await supabase
            .from('talent_availability')
            .select('talent_id, day_of_week, specific_date, start_time, end_time, is_available')
            .in('talent_id', batchIds);

          if (!alive) return;
          if (error || !data) {
            setAvailableTodayIds(new Set());
            setTodayReady(false);
            return;
          }
          availabilityRows.push(...(data as unknown as TalentAvailabilityRow[]));
        }
      } else {
        // Pertahankan satu query seperti perilaku Android dan desktop sebelumnya.
        const { data, error } = await supabase
          .from('talent_availability')
          .select('talent_id, day_of_week, specific_date, start_time, end_time, is_available')
          .in('talent_id', talentIds);

        if (!alive) return;
        if (error || !data) {
          setAvailableTodayIds(new Set());
          setTodayReady(false);
          return;
        }
        availabilityRows = data as unknown as TalentAvailabilityRow[];
      }

      if (!alive) return;
      const byTalent = new Map<string, TalentAvailabilityRow[]>();
      const cityByTalent = new Map(talents.map((talent) => [talent.id, talent.city]));
      availabilityRows.forEach((row) => {
        const list = byTalent.get(row.talent_id) ?? [];
        list.push(row);
        byTalent.set(row.talent_id, list);
      });

      const refreshAvailability = () => {
        if (!alive) return;
        const now = new Date();
        const result = new Set<string>();
        byTalent.forEach((slots, talentId) => {
          if (isAvailableToday(slots, now, cityByTalent.get(talentId))) result.add(talentId);
        });
        setAvailableTodayIds(result);
        setTodayReady(true);
      };

      refreshAvailability();
      // Perbarui status saat jam berakhir dan ketika hari berganti tanpa perlu memuat ulang halaman.
      refreshTimer = setInterval(refreshAvailability, 60_000);
    })();

    return () => {
      alive = false;
      if (refreshTimer) clearInterval(refreshTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  return { availableTodayIds, todayReady };
}

export function matchesQuickFilter(
  talent: TalentProfile,
  filter: QuickFilter,
  availableTodayIds: Set<string>
): boolean {
  switch (filter) {
    case 'today':
      return availableTodayIds.has(talent.id);
    case 'offline':
      return Boolean(talent.serviceMode?.includes('Offline'));
    case 'online':
      return Boolean(talent.serviceMode?.includes('Online'));
    default:
      return true;
  }
}

interface TalentQuickFilterProps {
  value: QuickFilter;
  onChange: (value: QuickFilter) => void;
  showToday: boolean;
}

export const TalentQuickFilter: React.FC<TalentQuickFilterProps> = ({ value, onChange, showToday }) => {
  const options: { id: QuickFilter; label: string; icon?: React.ReactNode }[] = [
    { id: 'all', label: 'Semua' },
    ...(showToday
      ? [{ id: 'today' as QuickFilter, label: 'Hari ini', icon: <YukuIcon name="activity" className="w-3.5 h-3.5" variant="plain" /> }]
      : []),
    { id: 'offline', label: 'Tatap muka', icon: <YukuIcon name="location" className="w-3.5 h-3.5" variant="plain" /> },
    { id: 'online', label: 'Online', icon: <YukuIcon name="messages" className="w-3.5 h-3.5" variant="plain" /> },
  ];

  return (
    <div
      className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="group"
      aria-label="Filter talent"
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          aria-pressed={value === opt.id}
          className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors cursor-pointer ${
            value === opt.id
              ? 'bg-purple-100 text-purple-800 border-purple-300'
              : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300'
          }`}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
};
