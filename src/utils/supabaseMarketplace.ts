import { supabase } from '../lib/supabase';
import { TalentProfile, ActivityCategory, ActivityCategoryId, TalentGenderType } from '../types/talent';
import { PromotionRow, HeroSlideRow } from '../types/database';
import { getTalentCityFilterPatterns } from './cities';

/**
 * Safely map database row from talent_profiles table to TalentProfile frontend interface.
 * Strictly uses nullish checking (== null) to preserve numeric 0 and NULL values without inventing fake defaults.
 */
export function mapSupabaseTalent(row: any, servicesCategoryIds: string[] = [], serviceOffers: { id: string; categoryId: string; title: string; description: string }[] = []): TalentProfile {
  if (!row) {
    throw new Error('Data baris talent_profiles bernilai null atau tidak valid.');
  }

  return {
    id: row.id,
    name: row.display_name ?? '',
    createdAt: row.created_at ?? undefined,
    city: row.city ?? '',
    gender: ['Pria', 'Wanita', 'Lainnya', 'Pilih tidak menyebutkan'].includes(row.gender) ? row.gender as TalentGenderType : undefined,
    headline: row.headline ?? '',
    bio: row.bio ?? '',
    rating: row.rating_average == null ? undefined : Number(row.rating_average),
    reviewCount: row.review_count == null ? undefined : Number(row.review_count),
    completedHours: row.completed_hours == null ? undefined : Number(row.completed_hours),
    avatarUrl: row.avatar_url ?? '',
    activities: [...new Set(servicesCategoryIds)] as ActivityCategoryId[],
    serviceOffers,
    hourlyRate: row.hourly_rate == null ? undefined : Number(row.hourly_rate),
    minimumBookingHours: row.minimum_booking_hours == null ? 1 : Number(row.minimum_booking_hours),
    languages: Array.isArray(row.languages) ? row.languages : [],
    interests: Array.isArray(row.interests) ? row.interests : [],
    serviceMode: row.service_mode ?? '',
    // is_approved is set by the admin approval flow, which requires verified KTP.
    isVerified: row.is_approved === true,
    isAcceptingBookings: row.is_accepting_bookings !== false,
  };
}

/**
 * Safely map database row from activity_categories table to ActivityCategory frontend interface.
 */
export function mapSupabaseCategory(row: any): ActivityCategory {
  if (!row) {
    throw new Error('Data baris activity_categories bernilai null atau tidak valid.');
  }

  return {
    id: row.id as ActivityCategoryId,
    title: row.title ?? row.id,
    description: row.description ?? '',
    iconName: row.icon_name ?? '',
    examples: Array.isArray(row.examples) ? row.examples : [],
    isOnlineAvailable: Boolean(row.is_online_available),
    isOfflineAvailable: Boolean(row.is_offline_available),
  };
}

/** Keep category order consistent across homepage, marketplace, registration, and Talent dashboard. */
const ACTIVITY_CATEGORY_ORDER = [
  'belajar-produktivitas',
  'belanja-lifestyle',
  'game-online-mabar',
  'jalan-wisata',
  'kreatif-konten',
  'hadir-acara',
  'ngopi-makan',
  'aktivitas-sosial',
  'ngobrol-online',
] as const;

export function sortActivityCategories<T extends { id: string; title: string }>(categories: T[]): T[] {
  const priority = new Map<string, number>(ACTIVITY_CATEGORY_ORDER.map((id, index) => [id, index]));
  return [...categories].sort((a, b) => {
    const aPriority = priority.get(a.id);
    const bPriority = priority.get(b.id);
    if (aPriority !== undefined || bPriority !== undefined) {
      if (aPriority === undefined) return 1;
      if (bPriority === undefined) return -1;
      return aPriority - bPriority;
    }
    return a.title.localeCompare(b.title, 'id');
  });
}

/**
 * Fetch all active activity categories from Supabase activity_categories table via SELECT.
 * Throws errors explicitly on failure without disguising query failures as empty state.
 */
// Share one in-flight category request across homepage/search/page components.
// This prevents parallel duplicate requests from showing conflicting UI states.
async function keepServicesCompatibleWithTalentMode(
  talents: Array<{ id: string; service_mode?: string | null }>,
  services: Array<{ id: string; talent_id: string; activity_category_id: string; approval_status: string; is_active: boolean; custom_title?: string | null; custom_description?: string | null }>
) {
  const categoryIds = [...new Set(services.map((service) => service.activity_category_id))];
  if (categoryIds.length === 0) return [];
  const { data: categoryRows, error } = await supabase
    .from('activity_categories')
    .select('id,title,description,is_online_available,is_offline_available,is_active')
    .in('id', categoryIds);
  if (error) {
    throw new Error(`Gagal memeriksa mode kategori layanan: ${error.message} (${error.code || 'UNKNOWN'})`);
  }
  const categoryMode = new Map((categoryRows || []).map((category) => [
    category.id,
    {
      online: Boolean(category.is_online_available),
      offline: Boolean(category.is_offline_available),
      active: category.is_active === true,
      title: category.title || category.id,
      description: category.description || '',
    },
  ]));
  const talentMode = new Map(talents.map((talent) => [talent.id, talent.service_mode || '']));
  return services
    .filter((service) => {
      if (service.approval_status !== 'approved' || service.is_active !== true) return false;
      const category = categoryMode.get(service.activity_category_id);
      if (!category?.active) return false;
      const mode = talentMode.get(service.talent_id);
      // A Talent offering both modes must still respect the category's own mode flags.
      if (mode === 'Offline & Online') return category.online || category.offline;
      if (mode === 'Online Only') return category.online;
      if (mode === 'Offline Only') return category.offline;
      return false;
    })
    .map((service) => {
      const category = categoryMode.get(service.activity_category_id);
      return {
        ...service,
        categoryTitle: category?.title || service.activity_category_id,
        categoryDescription: category?.description || '',
      };
    });
}

let categoriesRequest: Promise<ActivityCategory[]> | null = null;
let cachedActivityCategories: ActivityCategory[] | null = null;

/** Return the most recently fetched categories for instant rendering on page re-entry. */
export function getCachedActivityCategories(): ActivityCategory[] {
  return cachedActivityCategories || [];
}

export function fetchCategoriesFromSupabase(): Promise<ActivityCategory[]> {
  if (categoriesRequest) return categoriesRequest;

  const operation = (async () => {
    let lastError: unknown;

    // Retry once only for browser-level network failures (for example, "Failed to fetch").
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const { data, error } = await supabase
          .from('activity_categories')
          .select('id, title, description, icon_name, examples, is_online_available, is_offline_available, is_active')
          .eq('is_active', true);

        if (error) {
          const fetchError = new Error(
            `Gagal membaca kategori dari Supabase: ${error.message} (${error.code || 'UNKNOWN'})`
          );
          if (attempt === 0 && /failed to fetch|networkerror|fetch failed/i.test(error.message)) {
            lastError = fetchError;
            await new Promise((resolve) => window.setTimeout(resolve, 500));
            continue;
          }
          throw fetchError;
        }

        const categories = sortActivityCategories((data || []).map(mapSupabaseCategory));
        cachedActivityCategories = categories;
        return categories;
      } catch (err: unknown) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        if (attempt === 0 && /failed to fetch|networkerror|fetch failed/i.test(message)) {
          await new Promise((resolve) => window.setTimeout(resolve, 500));
          continue;
        }
        // Keep infrastructure details in developer logs only; never expose hostnames,
        // Supabase errors, or native network exceptions in the customer-facing UI.
        console.warn('YUKU: kategori aktivitas gagal dimuat dari layanan data.', err);
        throw new Error('Kategori aktivitas belum dapat dimuat. Periksa koneksi internet Anda dan coba lagi.');
      }
    }

    console.warn('YUKU: kategori aktivitas gagal dimuat setelah percobaan ulang.', lastError);
    throw new Error('Kategori aktivitas belum dapat dimuat. Periksa koneksi internet Anda dan coba lagi.');
  })();

  // Do not leave the Android home screen in skeleton state forever when the
  // network stalls. The caller can render its official local category fallback.
  let timeoutId: number | undefined;
  const timeout = new Promise<ActivityCategory[]>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error('Waktu tunggu kategori habis. Periksa koneksi lalu coba lagi.'));
    }, 8000);
  });
  const request = Promise.race([operation, timeout]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  });

  categoriesRequest = request;
  const clearRequest = () => {
    if (categoriesRequest === request) categoriesRequest = null;
  };
  void request.then(clearRequest, clearRequest);

  return request;
}

/**
 * Fetch public talent profiles from Supabase talent_profiles table via SELECT.
 * Explicitly checks errors on both talent_profiles and talent_services queries to prevent masking failures.
 */
/** Fetch every distinct public Talent city for the Jelajah location picker. */
export async function fetchAllPublicTalentCities(): Promise<string[]> {
  const pageSize = 1000;
  let offset = 0;
  const cities = new Set<string>();

  while (true) {
    const { data, error } = await supabase
      .from('talent_profiles')
      .select('id, city, talent_services!inner(id, activity_categories!inner(id))')
      .eq('is_approved', true)
      .eq('is_accepting_bookings', true)
      .eq('talent_services.approval_status', 'approved')
      .eq('talent_services.is_active', true)
      .eq('talent_services.activity_categories.is_active', true)
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Gagal memuat daftar lokasi Talent: ${error.message} (${error.code || 'UNKNOWN'})`);
    }

    (data || []).forEach((row) => {
      const city = typeof row.city === 'string' ? row.city.trim() : '';
      if (city) cities.add(city);
    });

    if (!data || data.length < pageSize) break;
    offset += pageSize;
  }

  return [...cities].sort((a, b) => a.localeCompare(b, 'id'));
}

export interface MarketplaceTalentFilters {
  activity?: string;
  city?: string;
  gender?: 'Semua' | TalentGenderType;
  mode?: 'all' | 'online' | 'offline';
  sortBy?: 'popular' | 'rating' | 'newest' | 'price_asc' | 'price_desc';
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  /** Include every approved profile in Jelajah, even when not currently bookable. */
  includeAllApproved?: boolean;
  /** Restrict results to a precomputed set, used by GPS discovery while retaining all search filters. */
  talentIds?: string[];
}

async function fetchTalentsOnce(limit?: number, offset = 0, searchTerm = '', filters: MarketplaceTalentFilters = {}): Promise<{ talents: TalentProfile[]; rawCount: number }> {
  let activityTalentIds: string[] | null = null;
  let serviceSearchTalentIds: string[] = [];
  const normalizedSearch = searchTerm.trim();
  if (normalizedSearch) {
    // Search approved, active custom offers as well as public profile fields.
    // Paginate so the Supabase 1,000-row response cap cannot hide matches.
    const escapedSearch = normalizedSearch.replace(/["\\]/g, '\\$&');
    const searchPattern = '"%' + escapedSearch + '%"';
    const matchingServiceTalentIds = new Set<string>();
    const servicePageSize = 1000;
    let serviceOffset = 0;
    while (true) {
      const { data: matchingServices, error: serviceSearchError } = await supabase
        .from('talent_services')
        .select('id, talent_id')
        .eq('approval_status', 'approved')
        .eq('is_active', true)
        .or('custom_title.ilike.' + searchPattern + ',custom_description.ilike.' + searchPattern)
        .order('id', { ascending: true })
        .range(serviceOffset, serviceOffset + servicePageSize - 1);
      if (serviceSearchError) {
        throw new Error(`Gagal mencari layanan Talent: ${serviceSearchError.message} (${serviceSearchError.code || 'UNKNOWN'})`);
      }
      (matchingServices || []).forEach((row) => {
        if (row.talent_id) matchingServiceTalentIds.add(row.talent_id);
      });
      if (!matchingServices || matchingServices.length < servicePageSize) break;
      serviceOffset += servicePageSize;
    }
    // Search the complete official category vocabulary, including examples.
    // In Production, phrases such as "Ngopi di kafe" are stored in the
    // examples text[] column rather than the category title/description.
    const { data: matchingCategories, error: categorySearchError } = await supabase
      .from('activity_categories')
      .select('id, title, description, examples')
      .eq('is_active', true);
    if (categorySearchError) {
      throw new Error(`Gagal mencari kategori aktivitas: ${categorySearchError.message} (${categorySearchError.code || 'UNKNOWN'})`);
    }
    const normalizeSearchText = (value: unknown) => String(value ?? '')
      .toLocaleLowerCase('id-ID')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const searchNeedle = normalizeSearchText(normalizedSearch);
    const matchingCategoryIds = (matchingCategories || [])
      .filter((category) => [
        category.title,
        category.description,
        ...(Array.isArray(category.examples) ? category.examples : []),
      ].some((value) => normalizeSearchText(value).includes(searchNeedle)))
      .map((category) => category.id)
      .filter(Boolean);
    if (matchingCategoryIds.length > 0) {
      const categoryServicePageSize = 1000;
      let categoryServiceOffset = 0;
      while (true) {
        const { data: categoryServices, error: categoryServiceError } = await supabase
          .from('talent_services')
          .select('id, talent_id')
          .in('activity_category_id', matchingCategoryIds)
          .eq('approval_status', 'approved')
          .eq('is_active', true)
          .order('id', { ascending: true })
          .range(categoryServiceOffset, categoryServiceOffset + categoryServicePageSize - 1);
        if (categoryServiceError) {
          throw new Error(`Gagal mencari Talent berdasarkan kategori: ${categoryServiceError.message} (${categoryServiceError.code || 'UNKNOWN'})`);
        }
        (categoryServices || []).forEach((row) => {
          if (row.talent_id) matchingServiceTalentIds.add(row.talent_id);
        });
        if (!categoryServices || categoryServices.length < categoryServicePageSize) break;
        categoryServiceOffset += categoryServicePageSize;
      }
    }
    serviceSearchTalentIds = [...matchingServiceTalentIds];
  }
  if (filters.activity && filters.activity !== 'all') {
    // Supabase may cap a response at 1,000 rows. Page through all matching
    // services so activity discovery does not silently omit Talent at scale.
    const matchingTalentIds = new Set<string>();
    const servicePageSize = 1000;
    let serviceOffset = 0;
    while (true) {
      const { data: matchingServices, error: serviceFilterError } = await supabase
        .from('talent_services')
        .select('talent_id')
        .eq('activity_category_id', filters.activity)
        .eq('approval_status', 'approved')
        .eq('is_active', true)
        .order('talent_id', { ascending: true })
        .range(serviceOffset, serviceOffset + servicePageSize - 1);
      if (serviceFilterError) {
        throw new Error(`Gagal memfilter aktivitas Talent: ${serviceFilterError.message} (${serviceFilterError.code || 'UNKNOWN'})`);
      }
      (matchingServices || []).forEach((row) => {
        if (row.talent_id) matchingTalentIds.add(row.talent_id);
      });
      if (!matchingServices || matchingServices.length < servicePageSize) break;
      serviceOffset += servicePageSize;
    }
    activityTalentIds = [...matchingTalentIds];
    if (activityTalentIds.length === 0) return { talents: [], rawCount: 0 };
  }

  let query = supabase
    .from('talent_profiles')
    .select(
      'id, display_name, avatar_url, city, gender, headline, bio, hourly_rate, minimum_booking_hours, service_mode, rating_average, review_count, completed_hours, languages, interests, is_approved, is_accepting_bookings, created_at'
    )
    .eq('is_approved', true)
    .order('is_approved', { ascending: false });

  if (!filters.includeAllApproved) {
    query = query.eq('is_accepting_bookings', true);
  }

  if (filters.talentIds) {
    if (filters.talentIds.length === 0) return { talents: [], rawCount: 0 };
    query = query.in('id', [...new Set(filters.talentIds)]);
  }

  if (filters.minPrice !== undefined) query = query.gte('hourly_rate', filters.minPrice);
  if (filters.maxPrice !== undefined) query = query.lte('hourly_rate', filters.maxPrice);
  // rating_average defaults to 5.00 for new profiles, so only profiles with
  // at least one real review may qualify for rating filters or rating sort.
  if (filters.minRating !== undefined || filters.sortBy === 'rating') {
    query = query.gt('review_count', 0);
  }
  if (filters.minRating !== undefined) query = query.gte('rating_average', filters.minRating);

  if (filters.sortBy === 'price_asc') {
    query = query.order('hourly_rate', { ascending: true, nullsFirst: false });
  } else if (filters.sortBy === 'price_desc') {
    query = query.order('hourly_rate', { ascending: false, nullsFirst: false });
  } else if (filters.sortBy === 'newest') {
    query = query
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('review_count', { ascending: false, nullsFirst: false })
      .order('rating_average', { ascending: false, nullsFirst: false });
  } else if (filters.sortBy === 'rating') {
    query = query
      .order('rating_average', { ascending: false, nullsFirst: false })
      .order('review_count', { ascending: false, nullsFirst: false })
      .order('completed_hours', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false, nullsFirst: false });
  } else {
    query = query
      .order('review_count', { ascending: false, nullsFirst: false })
      .order('rating_average', { ascending: false, nullsFirst: false })
      .order('completed_hours', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false, nullsFirst: false });
  }
  query = query.order('id', { ascending: true });

  if (filters.city && filters.city !== 'Semua Kota') {
    const cityPatterns = getTalentCityFilterPatterns(filters.city)
      .map((city) => city.replace(/[,"%()]/g, ' ').trim())
      .filter(Boolean)
      .map((city) => `city.ilike.%${city}%`);
    if (cityPatterns.length === 1) query = query.ilike('city', `%${filters.city}%`);
    else if (cityPatterns.length > 1) query = query.or(cityPatterns.join(','));
  }
  if (filters.gender && filters.gender !== 'Semua') query = query.eq('gender', filters.gender);
  if (filters.mode === 'online') query = query.in('service_mode', ['Offline & Online', 'Online Only']);
  if (filters.mode === 'offline') query = query.in('service_mode', ['Offline & Online', 'Offline Only']);
  if (activityTalentIds) query = query.in('id', activityTalentIds);

  // Search in profile fields and approved custom service titles/descriptions.
  if (normalizedSearch) {
    const escapedSearch = normalizedSearch.replace(/["\\]/g, '\\\\$&');
    const pattern = '"%' + escapedSearch + '%"';
    const searchConditions = [
      'display_name.ilike.' + pattern,
      'headline.ilike.' + pattern,
      'bio.ilike.' + pattern,
      'city.ilike.' + pattern,
      // Array containment matches complete saved language/interest labels.
      // Values are encoded so punctuation in a search term cannot alter PostgREST syntax.
      'languages.cs.{"' + normalizedSearch.replace(/[,"\\{}()]/g, '') + '"}',
      'interests.cs.{"' + normalizedSearch.replace(/[,"\\{}()]/g, '') + '"}',
    ];
    if (serviceSearchTalentIds.length > 0) {
      searchConditions.push('id.in.(' + serviceSearchTalentIds.join(',') + ')');
    }
    query = query.or(searchConditions.join(','));
  }

  if (limit !== undefined) {
    const safeLimit = Math.max(1, Math.floor(limit));
    const safeOffset = Math.max(0, Math.floor(offset));
    query = query.range(safeOffset, safeOffset + safeLimit - 1);
  }

  const { data: talentsData, error: talentsError } = await query;

  if (talentsError) {
    throw new Error(`Gagal membaca daftar Talent dari Supabase: ${talentsError.message} (${talentsError.code || 'UNKNOWN'})`);
  }

  if (!talentsData || talentsData.length === 0) {
    return { talents: [], rawCount: 0 };
  }

  // Fetch talent_services to map category IDs with explicit error checking
  const talentIds = talentsData.map((t) => t.id);
  const { data: servicesData, error: servicesError } = await supabase
    .from('talent_services')
    .select('id, talent_id, activity_category_id, custom_title, custom_description, approval_status, is_active')
    .in('talent_id', talentIds);

  if (servicesError) {
    throw new Error(`Gagal membaca layanan Talent dari Supabase: ${servicesError.message} (${servicesError.code || 'UNKNOWN'})`);
  }

  const compatibleServices = await keepServicesCompatibleWithTalentMode(talentsData, servicesData || []);
  const servicesMap = new Map<string, string[]>();
  const offersMap = new Map<string, { id: string; categoryId: string; title: string; description: string }[]>();
  compatibleServices.forEach((service) => {
    const existing = servicesMap.get(service.talent_id) || [];
    existing.push(service.activity_category_id);
    servicesMap.set(service.talent_id, existing);
    const offers = offersMap.get(service.talent_id) || [];
    offers.push({
      id: service.id,
      categoryId: service.activity_category_id,
      // Older category-only submissions use the current category label as their offer title.
      title: service.custom_title?.trim() || service.categoryTitle || service.activity_category_id,
      description: service.custom_description?.trim() || service.categoryDescription || '',
    });
    offersMap.set(service.talent_id, offers);
  });

  return {
    // rawCount is intentionally measured before service compatibility filtering so pagination
    // advances by database rows, even when some rows are hidden from the public catalog.
    rawCount: talentsData.length,
    talents: talentsData
      // Jelajah may show every approved profile, including profiles without
      // an active compatible service. Other marketplace callers retain the
      // historical requirement for at least one compatible service.
      .filter((row) => filters.includeAllApproved || (servicesMap.get(row.id) || []).length > 0)
      .map((row) => mapSupabaseTalent(row, servicesMap.get(row.id) || [], offersMap.get(row.id) || [])),
  };
}


/**
 * Share identical in-flight Talent list requests and retry once on transient
 * browser/network failures. This avoids competing requests from homepage,
 * search, and browse components while preserving real query errors.
 */
export interface MarketplaceTalentPage {
  talents: TalentProfile[];
  rawCount: number;
  nextOffset: number;
  hasMore: boolean;
}

/**
 * Fetch a page and preserve the raw Supabase row count before service filtering.
 * This prevents skipped Talent pages when profiles without compatible active services are hidden.
 */
const talentListRequests = new Map<string, Promise<MarketplaceTalentPage>>();

export function fetchTalentPageFromSupabase(limit: number, offset = 0, searchTerm = '', filters: MarketplaceTalentFilters = {}): Promise<MarketplaceTalentPage> {
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeOffset = Math.max(0, Math.floor(offset));
  const requestKey = JSON.stringify([safeLimit, safeOffset, searchTerm.trim(), filters]);
  const existingRequest = talentListRequests.get(requestKey);
  if (existingRequest) return existingRequest;

  const request = (async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const page = await fetchTalentsOnce(safeLimit, safeOffset, searchTerm, filters);
        return {
          ...page,
          nextOffset: safeOffset + page.rawCount,
          hasMore: page.rawCount === safeLimit,
        };
      } catch (err: unknown) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        const isNetworkFailure = /failed to fetch|networkerror|fetch failed|load failed/i.test(message);
        if (attempt === 0 && isNetworkFailure) {
          await new Promise((resolve) => window.setTimeout(resolve, 500));
          continue;
        }
        throw err;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('Gagal membaca daftar Talent dari Supabase: kegagalan jaringan (UNKNOWN)');
  })();

  talentListRequests.set(requestKey, request);
  const clearRequest = () => {
    if (talentListRequests.get(requestKey) === request) {
      talentListRequests.delete(requestKey);
    }
  };
  void request.then(clearRequest, clearRequest);
  return request;
}

export async function fetchTalentsFromSupabase(limit?: number, offset = 0, searchTerm = '', filters: MarketplaceTalentFilters = {}): Promise<TalentProfile[]> {
  if (limit === undefined) {
    const result = await fetchTalentsOnce(undefined, offset, searchTerm, filters);
    return result.talents;
  }
  const page = await fetchTalentPageFromSupabase(limit, offset, searchTerm, filters);
  return page.talents;
}

/**
 * Fetch a targeted set of public Talent profiles by ID.
 * Used by GPS discovery so nearby profiles are not missed by the first catalog page.
 */
export async function fetchTalentsByIdsFromSupabase(talentIds: string[], searchTerm = '', filters: MarketplaceTalentFilters = {}): Promise<TalentProfile[]> {
  const uniqueIds = [...new Set(talentIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (uniqueIds.length === 0) return [];

  let query = supabase
    .from('talent_profiles')
    .select(
      'id, display_name, avatar_url, city, gender, headline, bio, hourly_rate, minimum_booking_hours, service_mode, rating_average, review_count, completed_hours, languages, interests, is_approved, is_accepting_bookings, created_at'
    )
    .eq('is_approved', true)
    .eq('is_accepting_bookings', true)
    .in('id', uniqueIds);

  if (filters.city && filters.city !== 'Semua Kota') {
    const cityPatterns = getTalentCityFilterPatterns(filters.city)
      .map((city) => city.replace(/[,"%()]/g, ' ').trim())
      .filter(Boolean)
      .map((city) => `city.ilike.%${city}%`);
    if (cityPatterns.length === 1) query = query.ilike('city', `%${filters.city}%`);
    else if (cityPatterns.length > 1) query = query.or(cityPatterns.join(','));
  }
  if (filters.gender && filters.gender !== 'Semua') query = query.eq('gender', filters.gender);
  if (filters.mode === 'online') query = query.in('service_mode', ['Offline & Online', 'Online Only']);
  if (filters.mode === 'offline') query = query.in('service_mode', ['Offline & Online', 'Offline Only']);
  if (filters.minPrice !== undefined) query = query.gte('hourly_rate', filters.minPrice);
  if (filters.maxPrice !== undefined) query = query.lte('hourly_rate', filters.maxPrice);
  // rating_average defaults to 5.00 for new profiles, so only profiles with
  // at least one real review may qualify for rating filters or rating sort.
  if (filters.minRating !== undefined || filters.sortBy === 'rating') {
    query = query.gt('review_count', 0);
  }
  if (filters.minRating !== undefined) query = query.gte('rating_average', filters.minRating);

  const normalizedSearch = searchTerm.trim();
  if (normalizedSearch) {
    const escapedSearch = normalizedSearch.replace(/["\\]/g, '\\$&');
    const pattern = '"%' + escapedSearch + '%"';
    query = query.or(
      'display_name.ilike.' + pattern + ',headline.ilike.' + pattern + ',bio.ilike.' + pattern
    );
  }

  const { data: talentsData, error: talentsError } = await query;
  if (talentsError) {
    throw new Error(`Gagal membaca Talent terdekat dari Supabase: ${talentsError.message} (${talentsError.code || 'UNKNOWN'})`);
  }
  if (!talentsData || talentsData.length === 0) return [];

  let servicesQuery = supabase
    .from('talent_services')
    .select('id, talent_id, activity_category_id, custom_title, custom_description, approval_status, is_active')
    .in('talent_id', talentsData.map((talent) => talent.id));
  if (filters.activity && filters.activity !== 'all') {
    servicesQuery = servicesQuery.eq('activity_category_id', filters.activity);
  }
  const { data: servicesData, error: servicesError } = await servicesQuery;

  if (servicesError) {
    throw new Error(`Gagal membaca layanan Talent terdekat: ${servicesError.message} (${servicesError.code || 'UNKNOWN'})`);
  }

  const compatibleServices = await keepServicesCompatibleWithTalentMode(talentsData, servicesData || []);
  const servicesMap = new Map<string, string[]>();
  const offersMap = new Map<string, { id: string; categoryId: string; title: string; description: string }[]>();
  compatibleServices.forEach((service) => {
    const existing = servicesMap.get(service.talent_id) || [];
    existing.push(service.activity_category_id);
    servicesMap.set(service.talent_id, existing);
    const offers = offersMap.get(service.talent_id) || [];
    offers.push({
      id: service.id,
      categoryId: service.activity_category_id,
      // Older category-only submissions use the current category label as their offer title.
      title: service.custom_title?.trim() || service.categoryTitle || service.activity_category_id,
      description: service.custom_description?.trim() || service.categoryDescription || '',
    });
    offersMap.set(service.talent_id, offers);
  });

  const talentById = new Map(talentsData.map((row) => [
    row.id,
    mapSupabaseTalent(row, servicesMap.get(row.id) || [], offersMap.get(row.id) || []),
  ]));
  // Preserve the nearest-first order returned by find_nearest_talents.
  return uniqueIds
    .map((id) => talentById.get(id))
    .filter((talent): talent is TalentProfile => Boolean(talent) && talent!.activities.length > 0);
}

/**
 * Fetch a single talent profile by ID from Supabase talent_profiles table via SELECT.
 * Explicitly checks errors on both talent_profiles and talent_services queries to prevent masking failures.
 */
export async function fetchTalentByIdFromSupabase(talentId: string): Promise<TalentProfile | null> {
  const { data, error } = await supabase
    .from('talent_profiles')
    .select(
      'id, display_name, avatar_url, city, gender, headline, bio, hourly_rate, minimum_booking_hours, service_mode, rating_average, review_count, completed_hours, languages, interests, is_approved, is_accepting_bookings, created_at'
    )
    .eq('is_approved', true)
    .eq('id', talentId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal membaca detail Talent (${talentId}) dari Supabase: ${error.message} (${error.code || 'UNKNOWN'})`);
  }

  if (!data) {
    return null;
  }

  // Fetch services for this talent with explicit error checking
  const { data: servicesData, error: servicesError } = await supabase
    .from('talent_services')
    .select('id, talent_id, activity_category_id, custom_title, custom_description, approval_status, is_active')
    .eq('talent_id', talentId);

  if (servicesError) {
    throw new Error(`Gagal membaca layanan Talent (${talentId}) dari Supabase: ${servicesError.message} (${servicesError.code || 'UNKNOWN'})`);
  }

  const approvedServices = await keepServicesCompatibleWithTalentMode([data], servicesData || []);
  const categoryIds = approvedServices.map((s) => s.activity_category_id);
  const offers = approvedServices.map((service) => ({
    id: service.id,
    categoryId: service.activity_category_id,
    title: service.custom_title?.trim() || service.categoryTitle || service.activity_category_id,
    description: service.custom_description?.trim() || service.categoryDescription || '',
  }));

  return mapSupabaseTalent(data, categoryIds, offers);
}

/**
 * Fetch active promotional slides from Supabase promotions table via SELECT.
 */
export async function fetchPromotionsFromSupabase(): Promise<PromotionRow[]> {
  const { data, error } = await supabase
    .from('promotions')
    .select('id, title, image_url, link_url, storage_path, sort_order, is_active, created_by, created_at, updated_at')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Gagal membaca data promosi dari Supabase: ${error.message} (${error.code || 'UNKNOWN'})`);
  }

  return (data as PromotionRow[]) || [];
}

/**
 * Ambil slide hero Beranda yang aktif (diurutkan sort_order).
 * Jika tabel belum dimigrasi atau kosong, mengembalikan array kosong
 * sehingga Beranda memakai hero bawaan.
 */
export async function fetchHeroSlidesFromSupabase(): Promise<HeroSlideRow[]> {
  const { data, error } = await supabase
    .from('hero_slides')
    .select('id, title, image_url, mobile_image_url, link_url, storage_path, mobile_storage_path, sort_order, is_active, created_by, created_at, updated_at')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as HeroSlideRow[]) || [];
}
