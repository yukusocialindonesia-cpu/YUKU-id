import React, { useState, useEffect, useMemo } from 'react';
import { Search, MapPin, Coffee, AlertCircle, RefreshCw } from 'lucide-react';
import { ActivityCategory } from '../../types/talent';
import { fetchCategoriesFromSupabase } from '../../utils/supabaseMarketplace';
import { buildCityFilterOptions } from '../../utils/cities';
import { supabase } from '../../lib/supabase';

interface SearchActivityWidgetProps {
  onSearch: (activity: string, city: string) => void;
}

export const SearchActivityWidget: React.FC<SearchActivityWidgetProps> = ({ onSearch }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [talentCities, setTalentCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedActivity, setSelectedActivity] = useState<string>('all');
  const [selectedCity, setSelectedCity] = useState<string>('Semua Kota');

  const loadSearchData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const catsPromise = fetchCategoriesFromSupabase();
      const citiesPromise = (async () => {
        const allCities: string[] = [];
        const pageSize = 1000;
        let offset = 0;
        while (true) {
          const { data, error } = await supabase
            .from('talent_profiles')
            .select('id, city')
            .eq('is_approved', true)
            .not('city', 'is', null)
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);
          if (error) return { data: null as null, error };
          const page = data ?? [];
          allCities.push(...page.map((row) => row.city).filter((city): city is string => Boolean(city?.trim())));
          if (page.length < pageSize) break;
          offset += pageSize;
        }
        return { data: allCities, error: null };
      })();
      const [catsData, citiesResult] = await Promise.all([catsPromise, citiesPromise]);
      setCategories(catsData);
      if (citiesResult.error) {
        console.info('YUKU: daftar kota Talent tidak tersedia; memakai direktori kota Indonesia.', citiesResult.error.message);
        setTalentCities([]);
      } else {
        setTalentCities(citiesResult.data ?? []);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat pilihan pencarian dari Supabase.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSearchData();
  }, []);

  // Ambil hanya kolom kota, bukan seluruh profil Talent beserta layanan terkait.
  // Direktori statis tetap menjadi fallback dan kota khusus tetap dapat dicari.
  const availableCities = useMemo(() => buildCityFilterOptions(talentCities), [talentCities]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(selectedActivity, selectedCity);
  };

  if (errorMsg) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
        <button
          type="button"
          onClick={loadSearchData}
          className="px-3 py-1 bg-rose-600 text-white rounded-lg font-bold flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-4xl rounded-[18px] border border-white/45 bg-white/65 p-2 shadow-[0_10px_28px_rgba(36,10,66,0.12)] sm:rounded-[22px] sm:p-3 md:p-4"
    >
      <div className="grid grid-cols-2 items-center gap-2 sm:gap-2.5 md:grid-cols-12 md:gap-3">
        {/* Aktivitas Selector */}
        <div className="flex min-h-[54px] min-w-0 items-center gap-2 rounded-xl border border-white/55 bg-white/35 px-2.5 py-2 transition-colors hover:bg-white/55 sm:gap-3 sm:px-3 md:col-span-5 md:min-h-[60px] md:py-3">
          <Coffee className="hidden md:block w-5 h-5 text-[#6819C8] shrink-0" />
          <div className="flex-1 min-w-0 text-left">
            <label htmlFor="search-activity" className="block text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:text-[10px] md:text-xs">
              <span className="md:hidden">Aktivitas</span>
              <span className="hidden md:inline">Pilihan Aktivitas</span>
            </label>
            <select
              id="search-activity"
              value={selectedActivity}
              disabled={loading}
              onChange={(e) => setSelectedActivity(e.target.value)}
              className="w-full min-w-0 cursor-pointer bg-transparent text-[11px] font-bold text-[#3D1174] focus:outline-none disabled:opacity-50 sm:text-xs md:text-sm"
            >
              <option value="all">
                {loading ? 'Memuat Kategori...' : 'Semua Aktivitas'}
              </option>
              {categories.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Kota Selector */}
        <div className="flex min-h-[54px] min-w-0 items-center gap-2 rounded-xl border border-white/55 bg-white/35 px-2.5 py-2 transition-colors hover:bg-white/55 sm:gap-3 sm:px-3 md:col-span-4 md:min-h-[60px] md:py-3">
          <MapPin className="hidden md:block w-5 h-5 text-[#6819C8] shrink-0" />
          <div className="flex-1 min-w-0 text-left">
            <label htmlFor="search-city" className="block text-[11px] md:text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span className="md:hidden">Kota</span>
              <span className="hidden md:inline">Lokasi Kota</span>
            </label>
            <select
              id="search-city"
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="w-full min-w-0 cursor-pointer bg-transparent text-[11px] font-bold text-[#3D1174] focus:outline-none sm:text-xs md:text-sm"
            >
              {availableCities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Submit Button */}
        <div className="col-span-2 md:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-5 py-2 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-[#5F17B7] hover:shadow-md disabled:opacity-50 sm:min-h-11 sm:text-sm md:min-h-12 md:py-3"
          >
            <Search className="w-4 h-4" />
            <span>Cari Talent</span>
          </button>
        </div>
      </div>
    </form>
  );
};
