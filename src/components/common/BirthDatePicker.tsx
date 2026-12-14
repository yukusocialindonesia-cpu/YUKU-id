import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

interface BirthDatePickerProps {
  value: string;
  maxDate: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  legacyMonthYearSelects?: boolean;
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const parseLocalDate = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
};

const toDateValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const BirthDatePicker: React.FC<BirthDatePickerProps> = ({
  value,
  maxDate,
  onChange,
  placeholder = 'Pilih tanggal lahir',
  className = '',
  legacyMonthYearSelects = false,
}) => {
  const max = parseLocalDate(maxDate) ?? new Date();
  const selected = parseLocalDate(value);
  const [open, setOpen] = useState(false);
  const [showYearPicker, setShowYearPicker] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [popupPosition, setPopupPosition] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const estimatedHeight = 360;
      const below = window.innerHeight - rect.bottom;
      const top = below >= estimatedHeight + 12
        ? rect.bottom + 8
        : Math.max(12, rect.top - estimatedHeight - 8);
      setPopupPosition({ top, left, width });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initial = selected ?? max;
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let year = max.getFullYear(); year >= 1920; year -= 1) years.push(year);
    return years;
  }, [maxDate]);

  const firstWeekday = (new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: firstWeekday + daysInMonth }, (_, index) =>
    index < firstWeekday ? null : index - firstWeekday + 1,
  );
  const formattedValue = selected
    ? selected.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  const changeMonth = (offset: number) => {
    const next = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + offset, 1);
    if (next <= new Date(max.getFullYear(), max.getMonth(), 1)) setVisibleMonth(next);
  };

  const chooseDay = (day: number) => {
    const chosen = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
    if (chosen > max) return;
    onChange(toDateValue(chosen));
    setShowYearPicker(false);
    setOpen(false);
  };

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            const initial = selected ?? max;
            setVisibleMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
            setShowYearPicker(false);
          }
          setOpen((current) => !current);
        }}
        className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-sm shadow-sm transition-colors hover:border-[#7024C9] focus:outline-none focus:ring-4 focus:ring-[#7024C9]/10 ${className}`}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-[#7024C9]" />
        <span className={formattedValue ? 'font-semibold text-slate-800' : 'text-slate-400'}>
          {formattedValue || placeholder}
        </span>
        <span className="ml-auto text-[10px] font-semibold text-slate-400">Pilih tanggal</span>
      </button>

      {open && popupPosition && createPortal((
        <div
          role="dialog"
          aria-label="Pilih tanggal lahir"
          style={{ position: "fixed", top: popupPosition.top, left: popupPosition.left, width: popupPosition.width, zIndex: 2147483000, maxHeight: "calc(100dvh - 24px)", overflowY: "auto" }}
          className="rounded-2xl border border-violet-100 bg-white p-3 shadow-[0_18px_50px_-18px_rgba(49,16,87,0.35)]"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => changeMonth(-1)}
              disabled={visibleMonth.getFullYear() === 1920 && visibleMonth.getMonth() === 0}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-violet-50 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
              {legacyMonthYearSelects ? (
                <>
                  <select
                    aria-label="Bulan"
                    value={visibleMonth.getMonth()}
                    onChange={(event) => setVisibleMonth(new Date(visibleMonth.getFullYear(), Number(event.target.value), 1))}
                    className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-bold text-slate-800"
                  >
                    {MONTHS.map((month, index) => (
                      <option key={month} value={index}>{month}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Tahun"
                    value={visibleMonth.getFullYear()}
                    onChange={(event) => setVisibleMonth(new Date(Number(event.target.value), visibleMonth.getMonth(), 1))}
                    className="w-[88px] rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-bold text-slate-800"
                  >
                    {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </>
              ) : (
                <>
                  <span className="rounded-lg bg-violet-50 px-2.5 py-2 text-xs font-bold text-slate-800">
                    {MONTHS[visibleMonth.getMonth()]}
                  </span>
                  <button
                    type="button"
                    aria-label="Pilih tahun"
                    aria-expanded={showYearPicker}
                    onClick={() => setShowYearPicker((current) => !current)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {visibleMonth.getFullYear()}
                  </button>
                </>
              )}
            </div>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => changeMonth(1)}
              disabled={visibleMonth.getFullYear() === max.getFullYear() && visibleMonth.getMonth() >= max.getMonth()}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-violet-50 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!legacyMonthYearSelects && showYearPicker && (
            <div className="mb-3 max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2" aria-label="Daftar tahun">
              <div className="grid grid-cols-4 gap-1">
                {yearOptions.map((year) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => {
                      setVisibleMonth(new Date(year, visibleMonth.getMonth(), 1));
                      setShowYearPicker(false);
                    }}
                    className={`rounded-lg px-2 py-2 text-xs font-semibold ${visibleMonth.getFullYear() === year ? 'bg-[#7024C9] text-white' : 'text-slate-700 hover:bg-violet-50'}`}
                  >
                    {year}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mb-1 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((day) => (
              <span key={day} className="py-1 text-center text-[10px] font-bold text-slate-400">{day}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day, index) => {
              if (day === null) return <span key={`blank-${index}`} />;
              const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
              const dateValue = toDateValue(date);
              const isSelected = value === dateValue;
              const isFuture = date > max;
              return (
                <button
                  key={dateValue}
                  type="button"
                  disabled={isFuture}
                  onClick={() => chooseDay(day)}
                  aria-pressed={isSelected}
                  className={`aspect-square rounded-lg text-xs font-semibold transition-colors ${isSelected ? 'bg-[#7024C9] text-white shadow-sm' : isFuture ? 'cursor-not-allowed text-slate-200' : 'text-slate-700 hover:bg-violet-100 hover:text-[#53169D]'}`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
            <p className="text-[10px] leading-4 text-slate-500">Tanggal dibatasi untuk usia minimal 18 tahun.</p>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-[#7024C9] hover:bg-violet-50">Tutup</button>
          </div>
        </div>
      ), document.body)}
    </div>
  );
};
