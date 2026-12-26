import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Search, Users, RotateCcw, AlertCircle, RefreshCw, SlidersHorizontal, MapPin, ChevronDown, ChevronRight, Sparkles, Star } from 'lucide-react';
import { TalentProfile, ActivityCategory, GenderType } from '../types/talent';
import { TalentCard } from '../components/talent/TalentCard';
import { TalentQuickFilter, useAvailableTodayIds } from '../components/talent/TalentQuickFilter';
import { LocationFilter } from '../components/talent/LocationFilter';
import { AppRoute } from '../types/navigation';
import { fetchTalentPageFromSupabase, fetchTalentsFromSupabase, fetchCategoriesFromSupabase, getCachedActivityCategories, fetchPromotionsFromSupabase, fetchAllPublicTalentCities } from '../utils/supabaseMarketplace';
import type { MarketplaceTalentFilters } from '../utils/supabaseMarketplace';
import type { PromotionRow } from '../types/database';
import { doesTalentCityMatchFilter } from '../utils/cities';
import { useAuth } from '../contexts/AuthContext';
import { resolveOfficialActivityCategoryKey } from '../utils/activityCategoryIcons';
import { ActivityCategoryIconTile } from '../components/common/ActivityCategoryIconTile';
import { PromotionPosterFrame } from '../components/promo/PromotionPosterFrame';

// Keep the nine official category labels consistent with Beranda while
// retaining the original Supabase category IDs for filtering and booking.
const BROWSE_CATEGORY_LABELS: Record<string, string> = {
  'belajar-produktivitas': 'Belajar & Produktivitas',
  'belanja-lifestyle': 'Belanja & Lifestyle',
  'game-online-mabar': 'Game & Mabar',
  'jalan-wisata': 'Jalan & Wisata',
  'kreatif-konten': 'Kreatif & Konten',
  'menghadiri-acara': 'Hadir Acara',
  'ngopi-makan': 'Ngopi & Makan',
  'olahraga-hobi': 'Olahraga & Hiburan',
  'teman-mengobrol': 'Teman Ngobrol',
};

const getBrowseCategoryLabel = (category: ActivityCategory): string => {
  const key = resolveOfficialActivityCategoryKey(category.id, category.title);
  return (key && BROWSE_CATEGORY_LABELS[key]) || category.title;
};


const PromotionBannerVisual: React.FC<{ imageUrl: string; title: string }> = ({ imageUrl, title }) => {
  const [imageFailed, setImageFailed] = useState(false);

  if (imageFailed || !imageUrl) {
    return (
      <div
        role="img"
        aria-label={`Gambar promosi ${title} tidak tersedia`}
        className="flex h-full min-h-0 w-full items-center justify-center bg-gradient-to-r from-[#3D1174] via-[#53169D] to-[#6819C8] px-5 py-6 text-center text-white"
      >
        <div>
          <p className="text-sm font-extrabold tracking-wide">YUKU</p>
          <p className="mt-1 text-xs text-purple-100">Informasi promosi belum dapat ditampilkan.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0">
      <img
        src={imageUrl}
        alt={title || 'Promosi YUKU'}
        loading="eager"
        decoding="async"
        onError={() => setImageFailed(true)}
        className="absolute inset-0 h-full w-full object-contain"
      />
    </div>
  );
};

interface BrowseTalentPageProps {
  initialActivity?: string;
  initialCity?: string;
  initialMode?: string;
  initialSearch?: string;
  isActive?: boolean;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

export const BrowseTalentPage: React.FC<BrowseTalentPageProps> = ({
  initialActivity = 'all',
  initialCity = 'Semua Kota',
  initialMode = 'all',
  initialSearch = '',
  isActive = true,
  onNavigate,
}) => {
  const { user, accessSnapshot } = useAuth();
  // Platform identity must come from Capacitor, never viewport width.
  // Mobile web mirrors Android's compact layout at phone widths and updates
  // immediately when the browser crosses the phone/tablet breakpoint.
  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const [isMobileWebViewport, setIsMobileWebViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );
  const useAndroidMobileLayout = isAndroidNative || isMobileWebViewport;

  useEffect(() => {
    if (isAndroidNative) return;

    const media = window.matchMedia('(max-width: 767px)');
    const updateViewport = () => setIsMobileWebViewport(media.matches);
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, [isAndroidNative]);
  const [talents, setTalents] = useState<TalentProfile[]>([]);
  const { availableTodayIds } = useAvailableTodayIds(talents);
  const [categories, setCategories] = useState<ActivityCategory[]>(() => getCachedActivityCategories());
  const activityCategoryRailRef = useRef<HTMLDivElement | null>(null);
  const [showActivityScrollHint, setShowActivityScrollHint] = useState(true);
  const [allTalentCities, setAllTalentCities] = useState<string[]>([]);
  const [hasMoreTalents, setHasMoreTalents] = useState(false);
  const [loadingMoreTalents, setLoadingMoreTalents] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [visibleTalentCount, setVisibleTalentCount] = useState(12);
  const nextTalentOffsetRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const searchRequestRef = useRef(0);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const promotionsRequestedRef = useRef(false);
  const citiesRequestedRef = useRef(false);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [activePromotionIndex, setActivePromotionIndex] = useState(0);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const activeSearchQueryRef = useRef(searchQuery);

  useEffect(() => {
    activeSearchQueryRef.current = searchQuery;
  }, [searchQuery]);

  // Keep the search box in sync when Jelajah is opened with a new search
  // term from another page without remounting the route component.
  useEffect(() => {
    setSearchQuery(initialSearch);
  }, [initialSearch]);
  const [selectedActivity, setSelectedActivity] = useState<string>(initialActivity);
  const [selectedCity, setSelectedCity] = useState<string>(initialCity);
  const [selectedGender, setSelectedGender] = useState<GenderType>('Semua');
  const [selectedMode, setSelectedMode] = useState<string>(initialMode);
  const [customerLocation, setCustomerLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [nearestTalentDistances, setNearestTalentDistances] = useState<Record<string, number> | null>(null);
  const [sortBy, setSortBy] = useState<'popular' | 'rating' | 'newest' | 'price_asc' | 'price_desc'>('popular');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [showRatingOptions, setShowRatingOptions] = useState(false);
  const ratingTriggerRef = useRef<HTMLButtonElement | null>(null);
  const ratingMenuRef = useRef<HTMLDivElement | null>(null);
  const [ratingMenuPosition, setRatingMenuPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!showRatingOptions) {
      setRatingMenuPosition(null);
      return;
    }

    const updatePosition = () => {
      const trigger = ratingTriggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(rect.width, Math.max(0, viewportWidth - 16));
      const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportWidth - width - 8));
      const spaceBelow = Math.max(0, viewportHeight - rect.bottom - 8);
      const spaceAbove = Math.max(0, rect.top - 8);
      const openAbove = spaceBelow < 184 && spaceAbove > spaceBelow;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(96, Math.min(224, availableSpace));
      const top = openAbove
        ? Math.max(8, rect.top - Math.min(224, availableSpace) - 6)
        : Math.min(viewportHeight - 8, rect.bottom + 6);
      setRatingMenuPosition({ left, top, width, maxHeight });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !ratingTriggerRef.current?.contains(target) && !ratingMenuRef.current?.contains(target)) {
        setShowRatingOptions(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowRatingOptions(false);
    };

    updatePosition();
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [showRatingOptions]);

  const handleUseMyLocation = () => {
    // GPS discovery is a Customer feature; public keyword/city discovery remains available to guests.
    if (!user || accessSnapshot?.capabilities.customer.available !== true || accessSnapshot.accountStatus !== 'active') {
      setGpsMessage('Masuk sebagai Customer untuk menggunakan pencarian berdasarkan lokasi. Pencarian kota dan aktivitas tetap tersedia tanpa login.');
      return;
    }
    // A failed or denied new GPS attempt must not leave an older location active.
    setCustomerLocation(null);
    setNearestTalentDistances(null);

    if (!window.isSecureContext || !navigator.geolocation) {
      setGpsLoading(false);
      setGpsMessage('Fitur lokasi memerlukan browser yang mendukung lokasi dan koneksi aman (HTTPS).');
      return;
    }

    setGpsLoading(true);
    setGpsMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLocation = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setCustomerLocation(nextLocation);
        setNearestTalentDistances(null);
        void (async () => {
          try {
            const { data, error } = await (await import('../lib/supabase')).supabase.rpc('find_nearest_talents', {
              p_customer_latitude: nextLocation.latitude,
              p_customer_longitude: nextLocation.longitude,
              p_limit: 500,
            });
            if (error) throw error;
            const distances = Object.fromEntries(
              ((data || []) as Array<{ talent_id: string; distance_km: number }>).map((item) => [item.talent_id, Number(item.distance_km)])
            );
            setNearestTalentDistances(distances);

            // The marketplace loader reacts to this distance map and fetches
            // matching profiles by ID together with the current search query.
            const accuracyLabel = Number.isFinite(position.coords.accuracy)
              ? ' Akurasi lokasi perangkat sekitar ±' + Math.round(position.coords.accuracy) + ' m.'
              : '';
            setGpsMessage(Object.keys(distances).length
              ? 'Talent yang cocok di sekitar Anda diurutkan berdasarkan jarak perkiraan.' + accuracyLabel
              : 'Belum ada Talent aktif dalam radius layanan. Anda tetap bisa mencari berdasarkan kota.' + accuracyLabel);
          } catch (error: any) {
            setNearestTalentDistances(null);
            setGpsMessage(error?.message || 'Pencarian jarak belum tersedia. Anda tetap bisa mencari berdasarkan kota.');
          } finally {
            setGpsLoading(false);
          }
        })();
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Izin lokasi ditolak. Kamu tetap bisa memilih kota secara manual.'
          : error.code === error.POSITION_UNAVAILABLE
            ? 'Lokasi belum dapat ditemukan. Coba lagi atau pilih kota secara manual.'
            : 'Permintaan lokasi terlalu lama. Coba lagi.';
        setGpsMessage(message);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 }
    );
  };

  const TALENT_BATCH_SIZE = 24;
  const TALENT_DISPLAY_STEP = 12;

  const getMarketplaceFilters = (): MarketplaceTalentFilters => ({
    activity: selectedActivity,
    city: selectedCity,
    gender: selectedGender,
    mode: selectedMode as 'all' | 'online' | 'offline',
    // The public catalogue exposes hourly_rate, but online_chat_rate and
    // per-service overrides are intentionally private. Only offer rate
    // filtering when the user explicitly selects Offline mode.
    minPrice: selectedMode === 'offline' && minPrice.trim() && Number.isFinite(Number(minPrice)) ? Math.max(0, Math.floor(Number(minPrice))) : undefined,
    maxPrice: selectedMode === 'offline' && maxPrice.trim() && Number.isFinite(Number(maxPrice)) ? Math.max(0, Math.floor(Number(maxPrice))) : undefined,
    minRating: minRating.trim() && Number.isFinite(Number(minRating)) ? Math.min(5, Math.max(0, Number(minRating))) : undefined,
    sortBy: selectedMode === 'offline' ? sortBy : (sortBy === 'price_asc' || sortBy === 'price_desc' ? 'popular' : sortBy),
    includeAllApproved: true,
  });

  const loadMarketplaceData = async (searchTerm = searchQuery) => {
    const requestId = ++searchRequestRef.current;
    // Keep the last rendered cards on screen during refreshes. Replacing them
    // with skeletons on every request makes Jelajah visibly blink on mobile.
    setLoading(true);
    setErrorMsg(null);
    setLoadMoreError(null);
    // Invalidate any pagination request started for the previous search/filter state.
    loadingMoreRef.current = false;
    setLoadingMoreTalents(false);
    setVisibleTalentCount(TALENT_DISPLAY_STEP);
    setHasMoreTalents(false);
    nextTalentOffsetRef.current = 0;
    try {
      // Reuse the complete marketplace search pipeline for nearby IDs. This keeps
      // category examples (e.g. "Ngopi"), approved custom services, city, mode,
      // price, gender and rating filters consistent with non-GPS discovery.
      const nearbyIds = nearestTalentDistances ? Object.keys(nearestTalentDistances) : [];
      const [talentsResult, categoriesResult, nearbyTalentsResult] = await Promise.allSettled([
        fetchTalentPageFromSupabase(TALENT_BATCH_SIZE, 0, searchTerm, getMarketplaceFilters()),
        fetchCategoriesFromSupabase(),
        nearbyIds.length > 0
          ? fetchTalentsFromSupabase(undefined, 0, searchTerm, { ...getMarketplaceFilters(), talentIds: nearbyIds })
          : Promise.resolve([] as TalentProfile[]),
      ]);

      if (requestId !== searchRequestRef.current) return;
      if (talentsResult.status === 'rejected') {
        throw talentsResult.reason;
      }

      const mergedTalents = new Map(talentsResult.value.talents.map((talent) => [talent.id, talent]));
      if (nearbyTalentsResult.status === 'fulfilled') {
        nearbyTalentsResult.value.forEach((talent) => mergedTalents.set(talent.id, talent));
      } else {
        console.warn('Talent terdekat berdasarkan GPS tidak dapat dimuat ulang:', nearbyTalentsResult.reason);
      }
      setTalents([...mergedTalents.values()]);
      nextTalentOffsetRef.current = talentsResult.value.nextOffset;
      setHasMoreTalents(talentsResult.value.hasMore);
      if (categoriesResult.status === 'fulfilled') {
        setCategories(categoriesResult.value);
      } else {
        console.warn('Kategori aktivitas Jelajah tidak dapat dimuat:', categoriesResult.reason);
        // Keep the last valid category cache visible if a refresh temporarily fails.
      }
    } catch (err: any) {
      if (requestId === searchRequestRef.current) {
        setErrorMsg('Katalog Talent belum dapat dimuat. Silakan coba lagi.');
      }
    } finally {
      if (requestId === searchRequestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    // Hidden Jelajah stays mounted to preserve scroll and filters, but must not
    // continue marketplace requests while another page is active.
    if (!isActive) {
      searchRequestRef.current += 1;
      return;
    }
    // Invalidate in-flight pagination immediately, including during the search debounce.
    searchRequestRef.current += 1;
    const timer = window.setTimeout(() => {
      void loadMarketplaceData(searchQuery);
    }, searchQuery.trim() ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [isActive, searchQuery, nearestTalentDistances, selectedActivity, selectedCity, selectedGender, selectedMode, sortBy, minPrice, maxPrice, minRating]);

  const loadNextTalentBatch = async () => {
    if (loadingMoreRef.current || !hasMoreTalents) return;

    loadingMoreRef.current = true;
    setLoadingMoreTalents(true);
    setLoadMoreError(null);
    const requestId = searchRequestRef.current;
    const requestedSearch = searchQuery;
    try {
      const offset = nextTalentOffsetRef.current;
      const nextPage = await fetchTalentPageFromSupabase(TALENT_BATCH_SIZE, offset, requestedSearch, getMarketplaceFilters());
      const nextBatch = nextPage.talents;
      // Ignore a page response if the user has since started a new search.
      if (requestId !== searchRequestRef.current || requestedSearch !== activeSearchQueryRef.current) return;
      if (nextBatch.length > 0) {
        setTalents((current) => {
          const existingIds = new Set(current.map((talent) => talent.id));
          return [...current, ...nextBatch.filter((talent) => !existingIds.has(talent.id))];
        });
      }
      // Use raw profile-row pagination metadata, not the filtered card count.
      nextTalentOffsetRef.current = nextPage.nextOffset;
      setHasMoreTalents(nextPage.hasMore);
    } catch (error: any) {
      if (requestId !== searchRequestRef.current || requestedSearch !== activeSearchQueryRef.current) return;
      console.warn('Batch Talent berikutnya gagal dimuat:', error);
      setLoadMoreError(error?.message || 'Talent berikutnya gagal dimuat.');
    } finally {
      // An outdated request must not clear the loading state of a newer request.
      if (requestId === searchRequestRef.current) {
        loadingMoreRef.current = false;
        setLoadingMoreTalents(false);
      }
    }
  };

  // Promosi dimuat terpisah agar gangguan tabel promosi tidak menghambat katalog Talent.
  useEffect(() => {
    if (!isActive || promotionsRequestedRef.current) return;
    promotionsRequestedRef.current = true;
    fetchPromotionsFromSupabase()
      .then(setPromotions)
      .catch((error) => {
        console.warn('Promosi Jelajah tidak dapat dimuat:', error);
        setPromotions([]);
      });
  }, [isActive]);

  useEffect(() => {
    if (!isActive || promotions.length < 2) {
      setActivePromotionIndex(0);
      return;
    }
    const timer = setInterval(() => {
      setActivePromotionIndex((current) => (current + 1) % promotions.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [isActive, promotions.length]);

  useEffect(() => {
    setSelectedActivity(initialActivity);
    setSelectedCity(initialCity);
    setSelectedMode(initialMode);
  }, [initialActivity, initialCity, initialMode]);

  // Load the complete public location directory independently from the
  // currently paginated Talent cards, so a city is not hidden just because
  // its Talent appears on a later results page.
  useEffect(() => {
    if (!isActive || citiesRequestedRef.current) return;
    citiesRequestedRef.current = true;
    fetchAllPublicTalentCities()
      .then(setAllTalentCities)
      .catch((error) => {
        console.warn('Daftar lokasi lengkap tidak dapat dimuat:', error);
        setAllTalentCities((current) => current.length
          ? current
          : [...new Set(talents.map((talent) => talent.city).filter((city): city is string => Boolean(city)))]);
      });
  }, [isActive]);

  const talentCities = allTalentCities.length
    ? allTalentCities
    : talents.map((talent) => talent.city);

  useEffect(() => {
    if (selectedMode !== 'offline' && (sortBy === 'price_asc' || sortBy === 'price_desc')) {
      setSortBy('popular');
    }
  }, [selectedMode, sortBy]);

  // Keep this helper at component scope: the catalogue cards also use it.
  const isCategoryModeAvailable = (talent: TalentProfile, categoryId: string, mode: string) => {
    const category = categories.find((item) => item.id === categoryId);
    if (!category) return false;
    const profileAllowsMode = mode === 'online'
      ? talent.serviceMode?.includes('Online')
      : mode === 'offline'
        ? talent.serviceMode?.includes('Offline')
        : false;
    const categoryAllowsMode = mode === 'online'
      ? category.isOnlineAvailable
      : mode === 'offline'
        ? category.isOfflineAvailable
        : false;
    return Boolean(profileAllowsMode && categoryAllowsMode);
  };

  const filteredTalents = useMemo(() => {
    return talents.filter((talent) => {
      // Talent boleh melihat profilnya sendiri di Jelajah untuk mengecek tampilan publik.
      // Pencegahan booking ke profil sendiri sudah ditangani di TalentDetailPage.

      // Jelajah includes every approved profile by default, even if it has no currently bookable service.
      // Explicit activity/mode filters below still require a compatible approved service.
      // Activity filter
      if (selectedActivity !== 'all') {
        const requestedMode = selectedMode === 'all'
          ? (isCategoryModeAvailable(talent, selectedActivity, 'online') || isCategoryModeAvailable(talent, selectedActivity, 'offline'))
          : isCategoryModeAvailable(talent, selectedActivity, selectedMode);
        if (!requestedMode) return false;
      }

      // City filter
      if (!doesTalentCityMatchFilter(talent.city, selectedCity)) {
        return false;
      }

      // Gender filter
      if (selectedGender !== 'Semua' && talent.gender !== selectedGender) {
        return false;
      }

      // Mode filter checks each selected category, not only the Talent's global profile mode.
      if (selectedMode !== 'all' && !talent.activities.some((categoryId) =>
        isCategoryModeAvailable(talent, categoryId, selectedMode)
      )) return false;

      // GPS is a meeting-distance filter only for offline-capable Talent.
      // If no nearby result exists, preserve the normal city-based discovery fallback.
      const hasNearbyResults = Boolean(nearestTalentDistances && Object.keys(nearestTalentDistances).length > 0);
      if (
        customerLocation &&
        hasNearbyResults &&
        selectedMode !== 'online' &&
        talent.serviceMode !== 'Online Only' &&
        nearestTalentDistances?.[talent.id] == null
      ) return false;
      return true;
    }).sort((a, b) => {
      if (!customerLocation || !nearestTalentDistances || selectedMode === 'online' || Object.keys(nearestTalentDistances).length === 0) return 0;
      const distanceA = a.serviceMode === 'Online Only' ? Number.POSITIVE_INFINITY : (nearestTalentDistances[a.id] ?? Number.POSITIVE_INFINITY);
      const distanceB = b.serviceMode === 'Online Only' ? Number.POSITIVE_INFINITY : (nearestTalentDistances[b.id] ?? Number.POSITIVE_INFINITY);
      return distanceA - distanceB;
    }).map((talent) => ({
      ...talent,
      distanceKm: customerLocation && nearestTalentDistances && selectedMode !== 'online' && talent.serviceMode !== 'Online Only'
        ? nearestTalentDistances[talent.id]
        : undefined,
    }));
  }, [talents, categories, user?.id, selectedActivity, selectedCity, selectedGender, selectedMode, searchQuery, customerLocation, nearestTalentDistances]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!isActive || !sentinel || loading || loadingMoreTalents || loadMoreError) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (visibleTalentCount < filteredTalents.length) {
          setVisibleTalentCount((current) => current + TALENT_DISPLAY_STEP);
        } else if (hasMoreTalents) {
          void loadNextTalentBatch();
        }
      },
      { rootMargin: '500px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isActive, loading, loadingMoreTalents, loadMoreError, visibleTalentCount, filteredTalents.length, hasMoreTalents, talents.length]);

  // Setiap perubahan filter memulai kembali tampilan dari 12 kartu pertama.
  useEffect(() => {
    setVisibleTalentCount(TALENT_DISPLAY_STEP);
  }, [selectedActivity, selectedCity, selectedGender, selectedMode, searchQuery]);

  const displayTalents = useMemo(() => {
    const items = [...filteredTalents];
    // When Customer GPS is active, place eligible nearby offline-capable Talent
    // first in exact ascending RPC distance order. Non-nearby/online-only results
    // remain available after nearby results when mode is set to "Semua".
    if (customerLocation && nearestTalentDistances && selectedMode !== 'online' && Object.keys(nearestTalentDistances).length > 0) {
      items.sort((a, b) => {
        const distanceA = nearestTalentDistances[a.id];
        const distanceB = nearestTalentDistances[b.id];
        const hasDistanceA = Number.isFinite(distanceA);
        const hasDistanceB = Number.isFinite(distanceB);
        if (hasDistanceA && hasDistanceB) return distanceA - distanceB;
        if (hasDistanceA) return -1;
        if (hasDistanceB) return 1;
        return 0;
      });
    }
    return items;
  }, [filteredTalents, customerLocation, nearestTalentDistances, selectedMode]);



  const hasAdvancedFilters = selectedActivity !== 'all' || selectedCity !== 'Semua Kota' || selectedGender !== 'Semua' || selectedMode !== 'all' || searchQuery.trim().length > 0 || minPrice.trim().length > 0 || maxPrice.trim().length > 0 || minRating.trim().length > 0;

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedActivity('all');
    setSelectedCity('Semua Kota');
    setSelectedGender('Semua');
    setSelectedMode('all');
    setSortBy('popular');
    setMinPrice('');
    setMaxPrice('');
    setMinRating('');
    setShowRatingOptions(false);
    setCustomerLocation(null);
    setNearestTalentDistances(null);
    setGpsMessage(null);
    setShowMoreFilters(false);
  };

  // Seluruh hasil Jelajah memakai satu pola kartu agar konsisten saat pengguna scroll.

  return (
    <div className="yuku-app-explore yuku-explore-brand-bg w-full min-w-0 min-h-screen pb-0 pt-0 sm:py-8 sm:pb-10">
      <div className={`mx-auto max-w-screen-2xl ${useAndroidMobileLayout ? "px-2.5" : "px-3"} sm:px-6 lg:px-8 2xl:px-10`}>
        <div className={`yuku-explore-filter-surface yuku-explore-filter-sticky sticky top-0 z-40 w-full bg-[var(--yuku-canvas)] lg:static ${useAndroidMobileLayout ? "pb-1.5 pt-1" : "pb-2 pt-1"} sm:pb-0 sm:pt-0`}>
        {/* Filter Bar Controls */}
        <div className="relative mx-0 mb-1 w-full space-y-1.5 border-0 bg-transparent p-0 shadow-none sm:space-y-4 sm:p-0">
          {/* Row 1: Search and filter stay side by side on mobile */}
          <div className={`flex items-center ${useAndroidMobileLayout ? "gap-1" : "gap-2"} sm:block`}>
          <div className="relative min-w-0 flex-1 rounded-xl border border-[#E7E7EB] bg-white shadow-sm sm:w-full sm:flex-none">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 sm:left-4" />
            <input
              type="text"
              placeholder="Cari talent atau aktivitas"
              aria-label="Cari talent berdasarkan nama atau minat"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`${useAndroidMobileLayout ? "h-[40px]" : "h-[42px]"} w-full min-w-0 rounded-xl border-0 bg-transparent py-2 pl-10 pr-2 text-[12px] shadow-none transition-all placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-200 sm:h-12 sm:pl-11 sm:pr-3 sm:text-sm`}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMoreFilters((open) => !open)}
            aria-expanded={showMoreFilters}
            aria-controls="jelajah-advanced-filters"
            aria-label={showMoreFilters ? "Tutup filter lainnya" : hasAdvancedFilters ? "Buka filter lainnya, ada filter aktif" : "Buka filter lainnya"}
            title={showMoreFilters ? "Tutup filter" : "Filter lainnya"}
            className={`relative inline-flex ${useAndroidMobileLayout ? "min-h-10" : "min-h-11"} shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#E4D8F2] bg-white ${useAndroidMobileLayout ? "px-2.5" : "px-3"} text-xs font-semibold text-purple-800 shadow-sm transition-colors active:bg-[#F4F4F6] lg:hidden`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filter</span>
            {hasAdvancedFilters && <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-[#6819C8] ring-2 ring-purple-50" />}
          </button>
          </div>

          {/* Row 2: GPS location and city selector share one line */}
          <div className={`flex items-center ${useAndroidMobileLayout ? "gap-1.5" : "gap-2"}`}>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={gpsLoading}
              aria-label="Cari Talent terdekat"
              className={`inline-flex ${useAndroidMobileLayout ? "min-h-10" : "min-h-11"} shrink-0 items-center justify-center ${useAndroidMobileLayout ? "gap-1 px-2" : "gap-1.5 px-2.5"} rounded-xl border border-[#E7E7EB] bg-white text-[11px] font-semibold text-purple-800 shadow-sm transition-all hover:bg-[#F4F4F6] hover:shadow-md disabled:cursor-wait disabled:opacity-60 sm:hidden`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>{gpsLoading ? 'Mencari...' : 'Terdekat'}</span>
            </button>
            <div className="min-w-0 flex-1">
              <LocationFilter
                isAndroidNative={useAndroidMobileLayout}
                selectedCity={selectedCity}
                talentCities={talentCities}
                onChangeCity={setSelectedCity}
              />
            </div>

            {/* Reset Button */}
            <div className="hidden lg:flex md:col-span-3 items-center justify-end">
              <button
                type="button"
                onClick={handleResetFilters}
                className="w-full md:w-auto min-h-11 sm:min-h-0 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-purple-800 bg-white/80 hover:bg-white border border-[#E7E7EB] shadow-sm hover:shadow rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            </div>
          </div>
          </div>
          {gpsMessage && (
            <p role="status" aria-live="polite" className="px-1 text-[10px] leading-snug text-slate-600">
              {gpsMessage}
            </p>
          )}
        </div>
        {/* Desktop keeps the original standalone location panel; mobile uses the compact inline control above. */}
        <div className="hidden lg:block relative mt-2 rounded-2xl border border-[#E7E7EB] bg-white p-2 shadow-[0_3px_12px_rgba(79,22,157,0.07)] sm:rounded-[22px] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E7EB] bg-white px-2 py-1.5 sm:px-3">
            <button type="button" onClick={handleUseMyLocation} disabled={gpsLoading} aria-label="Cari Talent terdekat" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-purple-800 transition-colors hover:bg-purple-50 disabled:cursor-wait disabled:opacity-60">
              <MapPin className="h-4 w-4 shrink-0" />
              {gpsLoading ? 'Mencari...' : 'Terdekat'}
            </button>
            {gpsMessage && <p role="status" aria-live="polite" className="w-full px-2 text-[10px] leading-snug text-slate-600 sm:w-auto sm:flex-1">{gpsMessage}</p>}
          </div>
        </div>
        <div className={`${showMoreFilters ? "relative z-20 block max-h-[min(60dvh,420px)] w-full overflow-y-auto overscroll-contain shadow-[0_3px_12px_rgba(30,18,45,0.10)]" : "hidden lg:block"} mt-1 rounded-2xl border border-[#E7E7EB] bg-white p-2 sm:mt-2 sm:max-h-none sm:overflow-visible sm:shadow-[0_3px_12px_rgba(79,22,157,0.07)] sm:space-y-4 sm:rounded-[22px] sm:p-5 space-y-1.5 min-[401px]:space-y-2`}>
          <div id="jelajah-advanced-filters" className="space-y-1.5 sm:space-y-4">
          {/* Row 3: Secondary Filters (Gender & Mode) */}
          <div className="pt-1 sm:pt-4 border-t border-[#E7E7EB]/80 flex flex-wrap items-center justify-between gap-1 sm:gap-4 text-xs">
            {/* Gender Segmented */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-start">
              <span className="font-semibold text-slate-500">Gender:</span>
              <div className="inline-flex p-1 bg-white/70 border border-[#E7E7EB]/80 shadow-inner rounded-full">
                {(['Semua', 'Wanita', 'Pria'] as GenderType[]).map((gender) => (
                  <button
                    key={gender}
                    type="button"
                    onClick={() => setSelectedGender(gender)}
                    aria-pressed={selectedGender === gender}
                    className={`min-h-10 sm:min-h-0 px-3 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                      selectedGender === gender
                        ? 'bg-[#6819C8] text-white shadow-sm font-bold'
                        : 'text-slate-600 hover:text-[#53169D]'
                    }`}
                  >
                    {gender}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-slate-500 font-medium tabular-nums">
              Hasil dimuat <strong>{filteredTalents.length}</strong> Talent
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:max-w-md sm:grid-cols-2">
            <label className="min-w-0 text-[10px] font-semibold text-slate-500">
              Harga minimum (Rp/jam)
              <input type="number" min="0" step="1000" inputMode="numeric" disabled={selectedMode === 'online'} value={minPrice} onFocus={() => { if (selectedMode === 'all') setSelectedMode('offline'); }} onChange={(event) => setMinPrice(event.target.value)} placeholder={selectedMode === 'online' ? "Tidak tersedia untuk Online" : "Tanpa batas"} className="mt-1 min-h-10 sm:min-h-9 w-full rounded-xl border border-[#E7E7EB] bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" />
            </label>
            <label className="min-w-0 text-[10px] font-semibold text-slate-500">
              Harga maksimum (Rp/jam)
              <input type="number" min={minPrice || 0} step="1000" inputMode="numeric" disabled={selectedMode === 'online'} value={maxPrice} onFocus={() => { if (selectedMode === 'all') setSelectedMode('offline'); }} onChange={(event) => setMaxPrice(event.target.value)} placeholder={selectedMode === 'online' ? "Tidak tersedia untuk Online" : "Tanpa batas"} className="mt-1 min-h-10 sm:min-h-9 w-full rounded-xl border border-[#E7E7EB] bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" />
            </label>
          </div>
          {selectedMode !== 'offline' && <p className="text-[10px] text-slate-500">Filter harga saat ini tersedia untuk layanan Offline. Harga Online memiliki aturan tarif terpisah.</p>}
          <div className="relative block w-full max-w-[220px] text-[10px] font-semibold text-slate-500">
            <span id="jelajah-rating-label">Rating minimum</span>
            <button
              ref={ratingTriggerRef}
              type="button"
              aria-labelledby="jelajah-rating-label"
              aria-haspopup="listbox"
              aria-expanded={showRatingOptions}
              onClick={() => setShowRatingOptions((open) => !open)}
              className="mt-1 flex min-h-10 sm:min-h-9 w-full items-center justify-between rounded-xl border border-[#D9D9E0] bg-white px-3 text-left text-xs font-semibold text-[#292333] shadow-sm outline-none transition-colors hover:border-[#8B5CF6] focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
            >
              <span>{minRating === '4.5' ? '4,5 ke atas' : minRating === '4' ? '4 ke atas' : minRating === '3' ? '3 ke atas' : 'Semua rating'}</span>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-[#6819C8] transition-transform ${showRatingOptions ? 'rotate-180' : ''}`} />
            </button>
            {showRatingOptions && ratingMenuPosition && createPortal(
              <div
                ref={ratingMenuRef}
                role="listbox"
                aria-labelledby="jelajah-rating-label"
                className="overflow-y-auto rounded-xl border border-[#E7E7EB] bg-white p-1 text-xs text-[#292333] shadow-[0_8px_24px_rgba(30,18,45,0.18)]"
                style={{
                  position: 'fixed',
                  zIndex: 10000,
                  left: ratingMenuPosition.left,
                  top: ratingMenuPosition.top,
                  width: ratingMenuPosition.width,
                  maxHeight: ratingMenuPosition.maxHeight,
                  overscrollBehavior: 'contain',
                }}
              >
                {[
                  { value: '', label: 'Semua rating' },
                  { value: '4.5', label: '4,5 ke atas' },
                  { value: '4', label: '4 ke atas' },
                  { value: '3', label: '3 ke atas' },
                ].map((option) => (
                  <button
                    key={option.value || 'all'}
                    type="button"
                    role="option"
                    aria-selected={minRating === option.value}
                    onClick={() => {
                      setMinRating(option.value);
                      setShowRatingOptions(false);
                    }}
                    className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-left font-semibold transition-colors hover:bg-[#F5EEFC] focus:bg-[#F5EEFC] focus:outline-none ${minRating === option.value ? 'bg-[#F1E8FC] text-[#53169D]' : 'text-[#292333]'}`}
                  >
                    <span>{option.label}</span>
                    {minRating === option.value && <span aria-hidden="true" className="font-extrabold text-[#6819C8]">✓</span>}
                  </button>
                ))}
              </div>,
              document.body
            )}
          </div>
            <div className="lg:hidden flex items-center gap-2 border-t border-[#E7E7EB] bg-white pt-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-10 sm:min-h-9 flex-1 rounded-xl border border-[#E7E7EB] bg-white px-3 text-[11px] font-semibold text-slate-600"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setShowMoreFilters(false)}
                className="min-h-10 sm:min-h-9 flex-1 rounded-xl bg-[#53169D] px-3 text-[11px] font-bold text-white"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
        <div className="mb-1.5 mt-1.5 flex items-center justify-between gap-2 sm:mb-2 sm:mt-2">
          <div className="min-w-0">
            <h1 className="text-base font-extrabold tracking-tight text-[#3D1174] sm:text-xl">Temukan Teman Aktivitasmu</h1>
            <p className="text-[11px] leading-tight text-slate-500 sm:text-xs">Jelajahi Talent sesuai aktivitas dan lokasi.</p>
          </div>
        </div>
        {/* Horizontal Jelajah carousel memakai gaya kartu kategori Beranda. */}
        <section aria-label="Pilih jenis aktivitas" className={`${useAndroidMobileLayout ? "mt-1 pt-0.5" : "mt-2 pt-1"} sm:mt-4 sm:pt-3 ${useAndroidMobileLayout ? "yuku-explore-category-rail" : ""}`}>
          <div className={`${useAndroidMobileLayout ? "mb-1.5" : "mb-2"} flex items-center justify-between`}>
            <p className="shrink-0 text-xs font-bold tracking-wide text-slate-600">Kategori aktivitas</p>
            <span className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px] font-medium text-slate-400">Geser kategori <ChevronRight size={13} strokeWidth={2} /></span>
          </div>
          <div className={useAndroidMobileLayout ? "relative w-full" : "w-full"}>
            <div ref={useAndroidMobileLayout ? activityCategoryRailRef : undefined} onScroll={useAndroidMobileLayout ? (event) => setShowActivityScrollHint(event.currentTarget.scrollLeft + event.currentTarget.clientWidth < event.currentTarget.scrollWidth - 8) : undefined} className={useAndroidMobileLayout ? "flex flex-nowrap items-stretch gap-1.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"}>
              <button
                type="button"
                onClick={() => setSelectedActivity('all')}
                aria-pressed={selectedActivity === 'all'}
                className={`box-border flex ${useAndroidMobileLayout ? "h-[40px] min-h-[40px] max-h-[40px] w-[110px] flex-row items-center justify-start gap-1.5 overflow-hidden rounded-[11px] border-[#E9E6ED] bg-white px-1.5 py-0.5 text-left" : "min-h-[80px] w-[116px] flex-col items-center justify-center gap-1 px-2 py-1.5 text-center"} shrink-0 snap-start border transition-all duration-200 active:scale-[0.97] ${selectedActivity === 'all' ? 'border-[#6819C8] bg-[#6819C8] text-white shadow-[0_3px_10px_rgba(104,25,200,0.18)]' : 'border-[#ECE7F2] bg-white text-[#292333] shadow-[0_2px_7px_rgba(35,20,50,0.07)] hover:border-[#D9C2F0] hover:text-[#4F129B]'}`}
              >
                <ActivityCategoryIconTile
                  categoryKey="semua"
                  iconName="friends"
                  title="Semua"
                  isAndroidNative={useAndroidMobileLayout}
                  variant={useAndroidMobileLayout ? "compact" : "default"}
                />
                <span className={`flex h-4 min-h-0 min-w-0 flex-1 items-center truncate ${useAndroidMobileLayout ? "justify-start text-left" : "justify-center text-center"} text-[10px] font-semibold leading-tight sm:text-[11px]`}>Semua</span>
              </button>
              {categories.map((cat) => {
                const categoryKey = resolveOfficialActivityCategoryKey(cat.id, cat.title);
                const categoryLabel = getBrowseCategoryLabel(cat);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedActivity(cat.id)}
                    aria-pressed={selectedActivity === cat.id}
                    title={categoryLabel}
                    className={`box-border flex ${useAndroidMobileLayout ? "h-[40px] min-h-[40px] max-h-[40px] w-[110px] flex-row items-center justify-start gap-1.5 overflow-hidden rounded-[11px] border-[#E9E6ED] bg-white px-1.5 py-0.5 text-left" : "min-h-[80px] w-[116px] flex-col items-center justify-center gap-1 px-2 py-1.5 text-center"} shrink-0 snap-start border transition-all duration-200 active:scale-[0.97] ${selectedActivity === cat.id ? 'border-[#6819C8] bg-[#6819C8] text-white shadow-[0_3px_10px_rgba(104,25,200,0.18)]' : 'border-[#ECE7F2] bg-white text-[#292333] shadow-[0_2px_7px_rgba(35,20,50,0.07)] hover:border-[#D9C2F0] hover:text-[#4F129B]'}`}
                  >
                    <ActivityCategoryIconTile
                      categoryKey={categoryKey ?? cat.id}
                      iconName={cat.iconName}
                      title={cat.title}
                      isAndroidNative={useAndroidMobileLayout}
                      variant={useAndroidMobileLayout ? "compact" : "default"}
                    />
                    <span
                      className={`${useAndroidMobileLayout ? "relative min-h-0 min-w-0 flex-1 self-center whitespace-normal break-words text-left leading-[1.05]" : "relative flex min-h-8 items-center justify-center text-center"} text-[10px] font-semibold transition-colors duration-200 sm:text-xs`}
                      style={useAndroidMobileLayout ? {
                        display: '-webkit-box',
                        WebkitBoxOrient: 'vertical',
                        WebkitLineClamp: 2,
                        overflow: 'hidden',
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                      } : undefined}
                    >{categoryLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
        <div className={`${useAndroidMobileLayout ? "mt-0.5 gap-2 pt-0.5" : "mt-1 gap-3 pt-1"} flex items-center sm:mt-2 sm:pt-2 sm:block`} aria-label="Filter mode layanan">
          <p className="shrink-0 text-[10px] font-bold text-slate-500 sm:mb-1.5">Mode</p>
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5 rounded-2xl border border-[#E7E7EB] bg-[#F4F4F6] p-1 sm:flex-none">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'offline', label: 'Offline' },
              { id: 'online', label: 'Online' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSelectedMode(mode.id)}
                aria-pressed={selectedMode === mode.id}
                className={`${useAndroidMobileLayout ? "min-h-10" : "min-h-11"} rounded-xl px-2 text-xs font-bold transition-all sm:min-h-10 ${selectedMode === mode.id ? 'bg-[#53169D] text-white shadow-sm' : 'text-slate-600 hover:bg-white'}`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Satu banner promosi tampil bergantian otomatis; katalog tetap aman jika promosi kosong. */}
        {promotions.length > 0 && (
          <section aria-label="Promosi YUKU" className="my-2 sm:mt-4 sm:mb-6">
            {(() => {
              const promotion = promotions[activePromotionIndex] || promotions[0];
              const safeLink = promotion.link_url?.trim() || '';
              const canNavigate = /^(https?:\/\/|\/(?!\/)|#)/i.test(safeLink);
              return (
                <PromotionPosterFrame className="shadow-[0_10px_28px_rgba(76,29,149,0.14)]">
                    <PromotionBannerVisual
                      key={promotion.id}
                      imageUrl={promotion.image_url}
                      title={promotion.title || 'Promosi YUKU'}
                    />
                    {canNavigate && (
                      <a
                        href={safeLink}
                        aria-label={`Lihat promosi: ${promotion.title || 'YUKU'}`}
                        className="absolute inset-0 z-[5] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                      />
                    )}
                    {promotions.length > 1 && (
                      <>
                        <div className="absolute bottom-2 right-3 z-20 flex items-center gap-1.5 sm:bottom-3 sm:right-5">
                          {promotions.map((item, index) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setActivePromotionIndex(index)}
                              aria-label={`Tampilkan promosi ${index + 1}`}
                              aria-current={index === activePromotionIndex ? 'true' : undefined}
                              className={`h-1.5 rounded-full transition-all ${index === activePromotionIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/60 hover:bg-white'}`}
                            />
                          ))}
                        </div>
                      </>
                    )}
                </PromotionPosterFrame>
              );
            })()}
          </section>
        )}

        {/* Judul ringkas khusus mobile, tepat sebelum kartu talent */}
        <div className={`${useAndroidMobileLayout ? "mb-1.5 mt-1.5" : "mb-2 mt-2"} flex items-center justify-between gap-2`}>
          <h2 className="inline-flex items-center gap-1.5 text-[13px] font-extrabold tracking-tight text-[#3D1174] sm:text-base"><Sparkles className="h-4 w-4 text-[#8B5CF6]" />Jelajahi Talent</h2>
          <div
            className="relative z-[80] inline-flex items-center gap-1 text-[10px] font-semibold text-purple-700"
            onBlurCapture={(event) => {
              const nextFocusedElement = event.relatedTarget as Node | null;
              if (!nextFocusedElement || !event.currentTarget.contains(nextFocusedElement)) {
                setShowSortMenu(false);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setShowSortMenu(false);
            }}
          >
            <Star className="h-3.5 w-3.5 fill-purple-600 text-purple-600" />
            <button
              type="button"
              aria-label="Urutkan talent"
              aria-haspopup="listbox"
              aria-expanded={showSortMenu}
              onClick={() => setShowSortMenu((open) => !open)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#E7E7EB] bg-white py-1 pl-2.5 pr-2.5 text-[10px] font-semibold text-purple-700 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-purple-200"
            >
              <span>{({ popular: 'Terpopuler', rating: 'Rating tertinggi', newest: 'Terbaru', price_asc: 'Harga termurah', price_desc: 'Harga termahal' } as const)[sortBy]}</span>
              <ChevronDown className={`h-3 w-3 transition-transform ${showSortMenu ? 'rotate-180' : ''}`} />
            </button>
            {showSortMenu && (
              <>
                <div role="listbox" aria-label="Pilihan urutan Talent" className="absolute right-0 top-full z-[90] mt-1.5 w-[min(168px,calc(100vw-32px))] overflow-hidden rounded-xl border border-[#E7E7EB] bg-white p-1 text-left shadow-[0_8px_20px_rgba(30,18,45,0.16)]">
                  {([
                    { value: 'popular', label: 'Terpopuler' },
                    { value: 'rating', label: 'Rating tertinggi' },
                    { value: 'newest', label: 'Terbaru' },
                    { value: 'price_asc', label: 'Harga termurah', disabled: selectedMode !== 'offline' },
                    { value: 'price_desc', label: 'Harga termahal', disabled: selectedMode !== 'offline' },
                  ] as const).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={sortBy === option.value}
                      disabled={'disabled' in option && option.disabled}
                      onClick={() => {
                        setSortBy(option.value);
                        setShowSortMenu(false);
                      }}
                      className={`flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:text-slate-300 ${sortBy === option.value ? 'bg-[#F1E8FC] text-[#53169D]' : 'text-slate-700 hover:bg-[#F7F4FA]'}`}
                    >
                      <span>{option.label}</span>
                      {sortBy === option.value && <span aria-hidden="true" className="font-extrabold text-[#6819C8]">✓</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Results Grid */}
        {loading && talents.length === 0 ? (
          <div className={`grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-6 ${useAndroidMobileLayout ? "" : "2xl:grid-cols-4 2xl:gap-6"}`}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className={`${useAndroidMobileLayout ? "aspect-[5/6] rounded-2xl" : "aspect-[4/5] rounded-[18px]"} w-full border border-[#DDCCFF] bg-white/80 shadow-[0_8px_24px_rgba(104, 25, 200,0.08)] animate-pulse`} />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="p-4 sm:p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => void loadMarketplaceData(searchQuery)}
              className="min-h-11 px-3 py-2 bg-rose-600 text-white rounded-lg font-bold flex items-center justify-center gap-1 hover:bg-rose-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : filteredTalents.length > 0 ? (
          <section aria-label="Daftar Talent" className={`${useAndroidMobileLayout ? "space-y-1.5 pb-2" : "space-y-2 pb-3"} sm:pb-0`}>
            <div className={`grid ${filteredTalents.length === 1 ? "grid-cols-1 justify-items-center" : "grid-cols-2"} ${useAndroidMobileLayout ? "gap-2" : "gap-3"} sm:gap-5 lg:grid-cols-3 ${useAndroidMobileLayout ? "" : "2xl:grid-cols-4 2xl:gap-6"}`}>
              {displayTalents.slice(0, visibleTalentCount).map((talent) => (
                <div key={talent.id} className={filteredTalents.length === 1 ? "w-full max-w-[320px]" : "w-full"}>
                <TalentCard
                  key={talent.id}
                  talent={talent}
                  availableToday={availableTodayIds.has(talent.id)}
                  showPrice={true}
                  compact
                  browseCompact={useAndroidMobileLayout}
                  showHeadline={false}
                  compactCta
                  servicesAfterName
                  activityLabels={categories.filter((category) =>
                    talent.activities.includes(category.id) &&
                    (selectedMode === 'all'
                      ? isCategoryModeAvailable(talent, category.id, 'online') || isCategoryModeAvailable(talent, category.id, 'offline')
                      : isCategoryModeAvailable(talent, category.id, selectedMode))
                  ).map((category) => category.title)}
                  priceMode={selectedMode === 'online' || selectedMode === 'offline' ? selectedMode : 'all'}
                  onSelect={(id) => onNavigate('/talent/:id', { id })}
                />
                </div>
              ))}
            </div>
            <div ref={loadMoreSentinelRef} aria-hidden="true" className="h-2 w-full" />
            {(loadingMoreTalents || loadMoreError) && (
              <div className="flex flex-col items-center gap-2 py-3 text-center">
                {loadingMoreTalents && <span className="text-xs text-slate-500">Memuat Talent berikutnya...</span>}
                {loadMoreError && (
                  <>
                    <span role="alert" className="text-xs text-rose-600">{loadMoreError}</span>
                    <button type="button" onClick={() => void loadNextTalentBatch()} className="min-h-11 rounded-lg bg-purple-700 px-4 text-xs font-semibold text-white">
                      Coba muat lagi
                    </button>
                  </>
                )}
              </div>
            )}
            {!hasMoreTalents && talents.length > 0 && visibleTalentCount >= filteredTalents.length && (
              <p className="py-3 text-center text-xs text-slate-400">Semua Talent yang tersedia sudah ditampilkan.</p>
            )}
          </section>
        ) : (
          <div className={`mb-4 text-center bg-white/85 border border-white shadow-[0_16px_42px_rgba(76,29,149,0.08)] ring-1 ring-purple-100/70 backdrop-blur-xl ${useAndroidMobileLayout ? "rounded-2xl px-4 py-5" : "rounded-[28px] p-5 py-8 sm:py-16 sm:p-8"}`}>
            <Users className={`${useAndroidMobileLayout ? "h-10 w-10 mb-2" : "h-12 w-12 mb-3"} text-slate-300 mx-auto`} />
            <h3 className={`font-bold text-slate-800 mb-1 ${useAndroidMobileLayout ? "text-sm" : "text-base"}`}>
              Tidak Ada Talent yang Sesuai Filter
            </h3>
            <p className={`text-xs text-slate-500 max-w-sm mx-auto ${useAndroidMobileLayout ? "mb-3" : "mb-4"}`}>
              Coba ganti kategori aktivitas, pilih kota lain, atau reset filter untuk melihat seluruh profil.
            </p>
            <div className="flex flex-col items-center gap-2">
              <button
                onClick={handleResetFilters}
                className="min-h-11 px-4 py-2 bg-purple-700 text-white text-xs font-semibold rounded-lg hover:bg-purple-800 transition-colors"
              >
                Reset Semua Filter
              </button>
              {hasMoreTalents && (
                <button
                  type="button"
                  onClick={() => void loadNextTalentBatch()}
                  disabled={loadingMoreTalents}
                  className="min-h-11 px-4 text-xs font-semibold text-purple-700 disabled:opacity-50"
                >
                  {loadingMoreTalents ? 'Memuat...' : 'Cari Talent berikutnya'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};