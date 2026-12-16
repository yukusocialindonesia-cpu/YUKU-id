import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MapPin, ChevronDown, Search, X, Check } from 'lucide-react';
import {
  buildGroupedCityOptions,
  doesCityOptionMatchQuery,
  DynamicCityGroup,
} from '../../utils/cities';

interface LocationFilterProps {
  isAndroidNative?: boolean;
  selectedCity: string;
  talentCities: Array<string | undefined | null>;
  onChangeCity: (city: string) => void;
}

export const LocationFilter: React.FC<LocationFilterProps> = ({
  isAndroidNative = false,
  selectedCity,
  talentCities,
  onChangeCity,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [dropdownTop, setDropdownTop] = useState(0);
  const [listMaxHeight, setListMaxHeight] = useState(288);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const groupedCities: DynamicCityGroup[] = useMemo(
    () => buildGroupedCityOptions(talentCities),
    [talentCities]
  );

  const filteredGroups = useMemo(() => {
    const q = citySearch.trim();
    if (!q) return groupedCities;

    return groupedCities
      .map((group) => ({
        region: group.region,
        items: group.items.filter((item) =>
          doesCityOptionMatchQuery(item.name, group.region, q)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [groupedCities, citySearch]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const focusTimer = window.setTimeout(() => searchInputRef.current?.focus(), 30);
      return () => window.clearTimeout(focusTimer);
    }

    setCitySearch('');
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;

    const updateDropdownPosition = () => {
      if (triggerRef.current) {
        const top = triggerRef.current.getBoundingClientRect().bottom + 8;
        setDropdownTop(top);
        // Keep the searchable city list inside short phone viewports.
        setListMaxHeight(Math.max(120, Math.min(288, window.innerHeight - top - 112)));
      }
    };

    updateDropdownPosition();
    // Native YUKU scrolls inside MainLayout's <main>, not window.
    // Listen to both scrollports so the fixed dropdown stays attached to
    // the location button on Android and in the regular browser.
    const nativeMain = document.querySelector<HTMLElement>('.native-app .yuku-app-shell > main');
    window.addEventListener('scroll', updateDropdownPosition, { passive: true });
    nativeMain?.addEventListener('scroll', updateDropdownPosition, { passive: true });
    window.addEventListener('resize', updateDropdownPosition);

    return () => {
      window.removeEventListener('scroll', updateDropdownPosition);
      nativeMain?.removeEventListener('scroll', updateDropdownPosition);
      window.removeEventListener('resize', updateDropdownPosition);
    };
  }, [isOpen]);

  const handleSelect = (city: string) => {
    onChangeCity(city);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            if (!isOpen && triggerRef.current) {
              const rect = triggerRef.current.getBoundingClientRect();
              setDropdownTop(rect.bottom + 8);
            }
            setIsOpen((prev) => !prev);
          }}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label="Filter lokasi kota"
          className={`w-full ${isAndroidNative ? 'min-h-10' : 'min-h-11'} sm:min-h-[46px] pl-8 sm:pl-9 pr-8 sm:pr-14 py-1.5 sm:py-2.5 text-[12px] sm:text-sm bg-white border border-[#DDCBEF] rounded-xl text-left shadow-sm transition-all duration-200 cursor-pointer flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600 ${
            isOpen
              ? 'border-purple-400 bg-[#F8F5FC]'
              : selectedCity !== 'Semua Kota'
              ? 'border-purple-300 bg-[#F8F5FC] text-purple-950 font-semibold'
              : 'border-[#E4D8F2] hover:bg-[#F8F5FC] text-slate-700'
          }`}
        >
          <MapPin className="w-4 h-4 text-purple-700 absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <span className="truncate">{selectedCity}</span>
        </button>

        {selectedCity !== 'Semua Kota' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeCity('Semua Kota');
            }}
            aria-label="Hapus filter kota"
            className="absolute right-7 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <ChevronDown
          className={`w-4 h-4 text-slate-400 absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-purple-700' : ''
          }`}
        />
      </div>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Daftar kota di Indonesia"
          style={{ "--dropdown-top": `${dropdownTop}px` } as React.CSSProperties}
          className="fixed top-[var(--dropdown-top)] z-[60] left-4 right-4 w-auto max-w-none bg-white rounded-2xl border border-[#E8DDF8] shadow-[0_12px_32px_-18px_rgba(15,23,42,0.28)] overflow-hidden sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[min(22rem,calc(100vw-2rem))] sm:max-w-[calc(100vw-2rem)] sm:rounded-2xl"
        >
          {/* City Search Bar */}
          <div className="p-3 border-b border-slate-100 bg-white">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={citySearch}
                onChange={(e) => setCitySearch(e.target.value)}
                placeholder="Cari kota (misal: Jaksel, Bandung, Bali)..."
                className="w-full min-h-11 sm:min-h-0 pl-8 pr-7 py-2.5 text-sm sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
              />
              {citySearch && (
                <button
                  type="button"
                  onClick={() => setCitySearch('')}
                  aria-label="Bersihkan pencarian kota"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div style={{ maxHeight: `${listMaxHeight}px` }}
            className="overflow-y-auto overscroll-contain p-2 space-y-1 text-[13px] sm:text-sm">
            {/* All Cities Option */}
            <button
              type="button"
              role="option"
              aria-selected={selectedCity === 'Semua Kota'}
              onClick={() => handleSelect('Semua Kota')}
              className={`w-full min-h-11 px-3 py-2 rounded-lg flex items-center justify-between cursor-pointer transition-colors ${
                selectedCity === 'Semua Kota'
                  ? 'bg-purple-50 text-purple-900 font-bold'
                  : 'text-slate-700 hover:bg-slate-50 font-medium'
              }`}
            >
              <span>Semua Kota di Indonesia</span>
              {selectedCity === 'Semua Kota' && <Check className="w-3.5 h-3.5 text-purple-700" />}
            </button>

            {/* Grouped Indonesian Cities */}
            {filteredGroups.length === 0 ? (
              <div className="py-6 text-center text-slate-500">
                Kota &ldquo;{citySearch}&rdquo; tidak ditemukan.
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.region} className="pt-1 border-t border-slate-100">
                  <div className="px-3 py-1 text-xs font-bold text-slate-500">
                    {group.region}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const isSelected = selectedCity.toLowerCase() === item.name.toLowerCase();
                      return (
                        <button
                          key={`${group.region}-${item.name}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(item.name)}
                          className={`w-full min-h-11 px-3 py-2.5 sm:py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-purple-50 text-purple-900 font-bold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{item.name}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-purple-700" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
