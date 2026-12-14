import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

interface TalentAvailabilityDatePickerProps {
  value: string;
  minDate: string;
  onChange: (value: string) => void;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const monthStartFromKey = (value: string) => {
  const date = parseDateKey(value);
  return new Date(date.getFullYear(), date.getMonth(), 1);
};

const getTodayKey = () => toDateKey(new Date());

export const TalentAvailabilityDatePicker: React.FC<TalentAvailabilityDatePickerProps> = ({
  value,
  minDate,
  onChange,
}) => {
  const getVisibleMonthAnchor = () =>
    value && (!minDate || value >= minDate) ? value : minDate || getTodayKey();

  const [visibleMonth, setVisibleMonth] = useState(() =>
    monthStartFromKey(getVisibleMonthAnchor())
  );

  useEffect(() => {
    // City changes can move the Talent's local minimum date across a month
    // boundary. Keep the calendar on a selectable month after timezone changes.
    setVisibleMonth(monthStartFromKey(getVisibleMonthAnchor()));
  }, [value, minDate]);

  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(visibleMonth),
    [visibleMonth]
  );

  const days = useMemo(() => {
    const firstDay = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: mondayOffset }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) =>
        new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index + 1)
      ),
    ];
  }, [visibleMonth]);

  const minimumMonth = minDate ? monthStartFromKey(minDate) : null;
  const canGoBack = !minimumMonth ||
    visibleMonth.getFullYear() > minimumMonth.getFullYear() ||
    (visibleMonth.getFullYear() === minimumMonth.getFullYear() &&
      visibleMonth.getMonth() > minimumMonth.getMonth());

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-[#7024C9]">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Pilih tanggal</p>
            <p className="truncate text-sm font-bold capitalize text-slate-900">{monthLabel}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Bulan sebelumnya"
            disabled={!canGoBack}
            onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-purple-300 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Bulan berikutnya"
            onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-purple-300 hover:bg-purple-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-2 text-center text-[11px] font-semibold text-slate-500">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {days.map((date, index) => {
          if (!date) return <span key={`empty-${index}`} aria-hidden="true" className="h-10" />;
          const dateKey = toDateKey(date);
          const selected = dateKey === value;
          const disabled = Boolean(minDate && dateKey < minDate);
          return (
            <button
              key={dateKey}
              type="button"
              disabled={disabled}
              aria-label={new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(date)}
              aria-pressed={selected}
              onClick={() => onChange(dateKey)}
              className={`h-10 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-purple-300 ${
                selected
                  ? 'bg-[#7024C9] text-white shadow-sm'
                  : disabled
                    ? 'cursor-not-allowed text-slate-300'
                    : 'text-slate-700 hover:bg-purple-50 hover:text-[#7024C9]'
              }`}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Tanggal dipilih: <strong className="font-semibold text-slate-900">
          {value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(parseDateKey(value)) : 'Belum dipilih'}
        </strong>
      </div>
    </div>
  );
};
