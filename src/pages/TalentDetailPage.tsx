import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import '../styles/talent-detail-android.css';
import { Share } from '@capacitor/share';
import {
  ArrowLeft,
  Star,
  MapPin,
  Clock,
  ShieldCheck,
  Ban,
  Calendar,
  Sparkles,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Users,
  User as UserIcon,
  Loader2,
  Lock,
  MessageSquare,
  Image as ImageIcon,
  Video,
  Mic,
  Volume2,
  X,
  ChevronLeft,
  ChevronRight,
  Share2,
  Play,
  Pause,
} from 'lucide-react';
import { TalentProfile, ActivityCategory } from '../types/talent';
import { formatRupiah } from '../utils/formatters';
import { acquireBodyScrollLock } from '../utils/bodyScrollLock';
import { AppRoute } from '../types/navigation';
import { Modal } from '../components/common/Modal';
import { PhotoLightbox } from '../components/common/PhotoLightbox';
import { VerifiedBadge } from '../components/talent/VerifiedBadge';
import { SafetyPledgeBanner } from '../components/common/SafetyPledgeBanner';
import { fetchTalentByIdFromSupabase, fetchCategoriesFromSupabase } from '../utils/supabaseMarketplace';
import { supabase } from '../lib/supabase';
import { getIndonesiaTimezone, getIndonesiaTimeLabel, getZonedDateString, zonedDateTimeToIso } from '../utils/indonesiaTimezones';
import { useAuth } from '../contexts/AuthContext';
import { TalentAvailabilityRow, TalentMediaRow } from '../types/database';
import {
  DAY_OF_WEEK_OPTIONS,
  formatTimeShort,
  checkBookingAgainstAvailability,
} from '../utils/availabilityHelpers';

interface TalentDetailPageProps {
  talentId: string;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

interface PublicReviewItem {
  id: string;
  rating: number;
  review_text: string | null;
  created_at: string;
  reviewerName: string;
}

const AVATAR_GRADIENTS = [
  'from-[#6819C8] to-[#A77BFF]',
  'from-[#53169D] to-[#8B5CF6]',
  'from-[#3D1174] to-[#C5A8FF]',
  'from-[#7C3AED] to-[#A77BFF]',
  'from-[#53169D] to-[#6819C8]',
];
function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const r = Math.floor(sec % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function avatarGradient(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
}
function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function avatarInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((w) => w.charAt(0).toUpperCase()).join('') || '?';
}

export const TalentDetailPage: React.FC<TalentDetailPageProps> = ({ talentId, onNavigate }) => {
  const isPaymentCheckoutEnabled = import.meta.env.VITE_PAYMENT_CHECKOUT_ENABLED === 'true';
  const [talent, setTalent] = useState<TalentProfile | null>(null);
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<TalentAvailabilityRow[]>([]);
  const [availabilityStatus, setAvailabilityStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mediaItems, setMediaItems] = useState<TalentMediaRow[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const lightboxTouchStartX = useRef<number | null>(null);
  const lightboxDialogRef = useRef<HTMLDivElement>(null);
  const lightboxCloseButtonRef = useRef<HTMLButtonElement>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');

  // Voice intro (pemutar ringkas versi HP)
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceTime, setVoiceTime] = useState(0);
  const [voiceDur, setVoiceDur] = useState(0);
  const toggleVoice = () => {
    const el = voiceRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => setVoicePlaying(false));
    } else {
      el.pause();
    }
  };
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Prevent a slower request for an older Talent profile from overwriting the active profile.
  const detailRequestRef = useRef(0);

  // Auth state for booking
  const { user: currentUser, role, accountStatus, accessSnapshot, isAuthLoading } = useAuth();
  const canBookAsCustomer = accessSnapshot
    ? accessSnapshot.capabilities.customer.available && accessSnapshot.accountStatus === 'active'
    : role === 'customer' && accountStatus === 'active';

  // Real Booking Form States
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [durationHours, setDurationHours] = useState(1);
  const [selectedBookingMode, setSelectedBookingMode] = useState<'offline' | 'online'>('online');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [meetingAddress, setMeetingAddress] = useState('');
  const [activityNote, setActivityNote] = useState('');
  const selectedServiceOffer = talent?.serviceOffers?.find((offer) => offer.id === selectedServiceId);
  const selectedServiceCategory = categories.find((category) => category.id === selectedServiceOffer?.categoryId);
  const canBookOnline = Boolean(
    selectedServiceCategory?.isOnlineAvailable && talent?.serviceMode !== 'Offline Only'
  );
  const canBookOffline = Boolean(
    selectedServiceCategory?.isOfflineAvailable && talent?.serviceMode !== 'Online Only'
  );
  const bookingMode: 'offline' | 'online' = canBookOnline && canBookOffline
    ? selectedBookingMode
    : canBookOnline
      ? 'online'
      : 'offline';

  // Same-day booking is allowed when the Talent has an open slot and the
  // selected start time is at least 30 minutes ahead in the Talent's timezone.
  const talentTimezone = getIndonesiaTimezone(talent?.city);
  const talentTimeLabel = getIndonesiaTimeLabel(talent?.city) ?? 'Zona waktu belum terverifikasi';
  const todayStr = talentTimezone
    ? getZonedDateString(new Date(), talentTimezone)
    : '';

  const [bookingDate, setBookingDate] = useState(todayStr);
  const [bookingTime, setBookingTime] = useState('');

  // Customer may choose any minute; the selected time must still fit the
  // Talent's configured availability and the existing two-hour lead time.
  const isSelectedBookingTimeAvailable = useMemo(() => {
    if (!talentTimezone || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(bookingTime)) return false;

    try {
      const startTime = new Date(zonedDateTimeToIso(bookingDate, bookingTime, talentTimezone)).getTime();
      return Number.isFinite(startTime)
        && startTime >= Date.now() + 30 * 60 * 1000
        && checkBookingAgainstAvailability(
          availabilitySlots,
          bookingDate,
          bookingTime,
          durationHours,
          talent?.city
        ).isAvailable;
    } catch {
      return false;
    }
  }, [availabilitySlots, bookingDate, bookingTime, durationHours, talent?.city, talentTimezone]);

  useEffect(() => {
    if (talentTimezone) {
      setBookingDate(getZonedDateString(new Date(), talentTimezone));
    }
  }, [talentTimezone]);

  // Submission & Result States
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<{
    id: string;
    booking_code: string;
    start_time: string;
    end_time: string;
    duration_hours: number;
    gross_amount: number;
    status: string;
    payment_expires_at: string;
  } | null>(null);

  const refreshMediaSignedUrl = async (item: TalentMediaRow): Promise<boolean> => {
    if (!item.storage_path) return false;
    const { data, error } = await supabase.storage.from('talent-media').createSignedUrl(item.storage_path, 1800);
    if (error || !data?.signedUrl) return false;
    setMediaItems((current) => current.map((media) => media.id === item.id ? { ...media, media_url: data.signedUrl } : media));
    return true;
  };

  const handleMediaUrlError = (item: TalentMediaRow, element: HTMLImageElement | HTMLMediaElement) => {
    if (element.dataset.urlRefreshAttempted === 'true') {
      if (element instanceof HTMLImageElement) element.style.display = 'none';
      return;
    }
    element.dataset.urlRefreshAttempted = 'true';
    void refreshMediaSignedUrl(item).then((refreshed) => {
      if (!refreshed && element instanceof HTMLImageElement) element.style.display = 'none';
    });
  };

  const loadTalentDetail = async () => {
    const requestId = ++detailRequestRef.current;
    setLoading(true);
    setErrorMsg(null);
    // A route change must never carry the previous provider's booking state
    // into the next profile while its data is loading.
    setTalent(null);
    setSelectedServiceId('');
    setBookingError(null);
    setCreatedBooking(null);
    setIsBookingModalOpen(false);
    setAvatarFailed(false);
    setReviews([]);
    setAvailabilitySlots([]);
    setAvailabilityStatus('loading');
    setMediaItems([]);
    setSelectedServiceId('');
    try {
      const [talentData, categoriesData, reviewsRes, availabilityRes, mediaRes] = await Promise.all([
        fetchTalentByIdFromSupabase(talentId),
        fetchCategoriesFromSupabase().catch((error) => {
          console.warn('Kategori pada Detail Talent gagal dimuat; profil tetap ditampilkan:', error);
          return [];
        }),
        supabase.rpc('get_public_talent_reviews' as any, { p_talent_id: talentId }),
        supabase
          .from('talent_availability')
          .select('id, talent_id, day_of_week, specific_date, start_time, end_time, is_available, created_at')
          .eq('talent_id', talentId)
          .order('day_of_week', { ascending: true, nullsFirst: false })
          .order('specific_date', { ascending: true, nullsFirst: false })
          .order('start_time', { ascending: true }),
        supabase
          .from('talent_media')
          .select('id, talent_id, media_type, media_url, storage_path, caption, sort_order, created_at, moderation_status')
          .eq('talent_id', talentId)
          .eq('moderation_status', 'approved')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
      ]);
      if (requestId !== detailRequestRef.current) return;

      // Profile detail is the primary resource. Optional panels must not hide
      // the entire Talent page when one secondary query is unavailable.
      // Booking remains fail-closed: without readable availability, the page
      // receives an empty schedule and cannot imply that a slot is available.
      const mediaRows = (mediaRes.error ? [] : (mediaRes.data || [])) as any[];
      setTalent(talentData);
      setDurationHours(Math.max(1, Math.min(23, talentData?.minimumBookingHours ?? 1)));
      setCategories(categoriesData);
      setAvailabilitySlots((availabilityRes.error ? [] : availabilityRes.data || []) as TalentAvailabilityRow[]);
      setAvailabilityStatus(availabilityRes.error ? 'error' : 'ready');
      if (talentData?.serviceOffers?.length) setSelectedServiceId(talentData.serviceOffers[0].id);
      const approvedMedia = mediaRows as TalentMediaRow[];
      // Batch signed-URL creation to avoid one Storage API round-trip per gallery item.
      // Keep batches bounded so a large portfolio does not create an oversized request.
      const storagePaths = [...new Set(
        approvedMedia
          .map((item) => item.storage_path)
          .filter((path): path is string => Boolean(path))
      )];
      const signedUrlByPath = new Map<string, string>();
      for (let index = 0; index < storagePaths.length; index += 50) {
        const pathBatch = storagePaths.slice(index, index + 50);
        try {
          const { data: signedRows, error: signedBatchError } = await supabase.storage
            .from('talent-media')
            .createSignedUrls(pathBatch, 1800);
          if (signedBatchError) {
            console.warn('Gagal membuat URL galeri Talent:', signedBatchError.message);
            continue;
          }
          signedRows?.forEach((signedRow) => {
            if (signedRow.path && signedRow.signedUrl && !signedRow.error) {
              signedUrlByPath.set(signedRow.path, signedRow.signedUrl);
            } else if (signedRow.path) {
              console.warn('Gagal membuat URL item galeri Talent:', signedRow.path, signedRow.error);
            }
          });
        } catch (error) {
          // Gallery media is optional; a Storage outage must not hide the core profile.
          console.warn('Storage galeri Talent tidak dapat dijangkau:', error);
        }
      }
      const mediaWithSignedUrls = approvedMedia.map((item) => ({
        ...item,
        media_url: item.storage_path ? signedUrlByPath.get(item.storage_path) || '' : '',
      }));
      if (requestId !== detailRequestRef.current) return;
      setMediaItems(mediaWithSignedUrls.filter((item) => Boolean(item.media_url)) as TalentMediaRow[]);
      if (talentData?.serviceOffers?.length) {
        setSelectedServiceId(talentData.serviceOffers[0].id);
      }

      const rawReviews = reviewsRes.error ? [] : (reviewsRes.data ?? []);
      if (rawReviews.length > 0) {
        setReviews(
          rawReviews.map((r: any) => ({
            id: r.id,
            rating: Number(r.rating),
            review_text: r.review_text ?? null,
            created_at: r.created_at,
            reviewerName: r.reviewer_name || 'Customer YUKU',
          }))
        );
      } else {
        setReviews([]);
      }
    } catch (err: any) {
      if (requestId === detailRequestRef.current) {
        setAvailabilityStatus('error');
        setErrorMsg('Detail Talent belum dapat dimuat. Silakan coba lagi.');
      }
    } finally {
      if (requestId === detailRequestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    // URL /talent/:id can render once before App finishes parsing the ID.
    // Never send an empty or malformed ID to UUID columns in Supabase.
    if (!talentId) return;
    if (!isValidUuid(talentId)) {
      detailRequestRef.current += 1;
      setLoading(false);
      setErrorMsg('Tautan Talent tidak valid. Silakan kembali ke daftar Talent dan pilih profil yang tersedia.');
      return;
    }
    void loadTalentDetail();
    return () => {
      // Invalidate any in-flight work when the active Talent ID changes or the page unmounts.
      detailRequestRef.current += 1;
    };
  }, [talentId]);

  const photoMedia = mediaItems.filter((m) => m.media_type === 'photo');
  const isPhotoLightboxOpen = lightboxIndex !== null;
  const videoMedia = mediaItems.filter((m) => m.media_type === 'video');
  const voiceMedia = mediaItems.filter((m) => m.media_type === 'voice');

  useEffect(() => {
    if (!isPhotoLightboxOpen) return;

    const previouslyFocusedElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const releaseBodyScrollLock = acquireBodyScrollLock();
    const dialog = lightboxDialogRef.current;
    lightboxCloseButtonRef.current?.focus();

    const getFocusableElements = () => dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
        ))
      : [];

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = getFocusableElements();
      if (!focusable.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleTab);
    return () => {
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleTab);
      if (previouslyFocusedElement?.isConnected) previouslyFocusedElement.focus();
    };
  }, [isPhotoLightboxOpen]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight' && photoMedia.length > 1) {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % photoMedia.length));
      } else if (e.key === 'ArrowLeft' && photoMedia.length > 1) {
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + photoMedia.length) % photoMedia.length));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, photoMedia.length]);

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);

    // Keep the submit handler protected even if it is triggered outside the disabled UI.
    if (!isPaymentCheckoutEnabled) {
      setBookingError('Booking berbayar YUKU belum tersedia saat ini.');
      return;
    }
    if (isSubmittingBooking) return;

    if (!talent) return;
    if (availabilityStatus !== 'ready' || !availabilitySlots.some((slot) => slot.is_available)) {
      setBookingError(availabilityStatus === 'error'
        ? 'Jadwal Talent belum dapat dimuat. Silakan coba lagi beberapa saat.'
        : 'Talent belum membuka jadwal ketersediaan. Booking belum dapat diajukan.');
      return;
    }

    // 1. Auth Guard
    if (isAuthLoading) return;
    if (!talentTimezone) {
      setBookingError('Lokasi layanan Talent belum valid. Booking belum dapat diproses.');
      return;
    }

    if (!currentUser) {
      setBookingError('Anda harus masuk (login) terlebih dahulu untuk mengajukan reservasi.');
      return;
    }
    if (!canBookAsCustomer) {
      setBookingError('Akun ini belum memiliki akses Customer untuk membuat booking. Periksa status akun atau hubungi bantuan YUKU.');
      return;
    }

    // A Talent may pause new bookings without removing their public profile.
    if (talent.isAcceptingBookings === false) {
      setBookingError('Talent sedang tidak menerima booking saat ini. Silakan pilih Talent lain atau coba kembali nanti.');
      return;
    }

    // 2. Self-Booking Guard
    if (currentUser.id === talent.id) {
      setBookingError('Pemesanan ditolak: Anda tidak dapat membuat reservasi untuk profil Talent milik Anda sendiri.');
      return;
    }

    // 3. Activity Guard
    const selectedOffer = talent.serviceOffers?.find((offer) => offer.id === selectedServiceId);
    const finalActivity = selectedOffer?.categoryId || '';
    const finalServiceId = selectedOffer?.id || '';
    if (!finalActivity || !finalServiceId) {
      setBookingError('Pilih layanan yang tersedia terlebih dahulu.');
      return;
    }

    if (durationHours < (talent.minimumBookingHours ?? 1)) {
      setBookingError(`Minimal durasi pemesanan Talent ini ${talent.minimumBookingHours ?? 1} jam.`);
      return;
    }

    // 4. Meeting Location / Online Platform Guard
    if (!meetingLocation.trim()) {
      setBookingError(
        bookingMode === 'online'
          ? 'Masukkan platform atau kanal yang akan digunakan untuk sesi online.'
          : 'Tentukan lokasi ruang publik untuk pertemuan.'
      );
      return;
    }

    // 5. Date & Time Validation
    const startDateTime = new Date(zonedDateTimeToIso(bookingDate, bookingTime, talentTimezone));
    if (isNaN(startDateTime.getTime())) {
      setBookingError('Tanggal atau jam pertemuan tidak valid.');
      return;
    }

    const minimumStartTime = Date.now() + 30 * 60 * 1000;
    if (startDateTime.getTime() < minimumStartTime) {
      setBookingError('Pilih jadwal minimal 30 menit dari sekarang.');
      return;
    }

    // 5b. Validate the exact minute selected by the Customer.
    if (!isSelectedBookingTimeAvailable) {
      setBookingError('Pilih jam mulai yang berada dalam jadwal ketersediaan Talent dan minimal 30 menit dari sekarang.');
      return;
    }

    // 5c. Recheck configured talent availability schedule
    const availCheck = checkBookingAgainstAvailability(
      availabilitySlots,
      bookingDate,
      bookingTime,
      durationHours,
      talent?.city
    );
    if (!availCheck.isAvailable) {
      setBookingError(
        availCheck.reason || 'Waktu yang dipilih berada di luar jadwal ketersediaan Talent.'
      );
      return;
    }

    setIsSubmittingBooking(true);

    try {
      // 6. Create booking from the exact approved Social Experience service ID
      const { data: rpcData, error: rpcError } = await supabase.rpc('create_booking_for_service', {
        p_service_id: finalServiceId,
        p_booking_mode: bookingMode,
        p_start_time: startDateTime.toISOString(),
        p_duration_hours: durationHours,
        p_meeting_location_name: meetingLocation.trim(),
        p_meeting_location_address: meetingAddress.trim() || null,
        p_activity_note: activityNote.trim() || null,
      });

      if (rpcError) {
        const rawMessage = rpcError.message || '';
        if (rpcError.code === '23P01') {
          throw new Error('Jadwal tersebut baru saja terisi. Silakan pilih waktu lain.');
        }
        if (rawMessage.includes('Payment gateway YUKU belum aktif')) {
          throw new Error('Pemesanan berbayar YUKU sementara belum tersedia. Silakan coba kembali nanti.');
        }
        if (rawMessage.includes('menunggu pembayaran')) {
          throw new Error('Anda masih memiliki booking yang menunggu pembayaran. Selesaikan atau tunggu sampai batas waktunya berakhir.');
        }
        if (rawMessage.includes('Booking start time must be at least 30 minutes')) {
          throw new Error('Pilih jadwal minimal 30 menit dari sekarang.');
        }
        if (rawMessage.includes('Customer KTP verification required')) {
          throw new Error('KTP Anda belum terverifikasi.');
        }
        if (rawMessage.includes('Customer account is not eligible')) {
          throw new Error('akun belum memenuhi syarat');
        }
        if (rawMessage.includes('Talent sedang tidak menerima booking')) {
          throw new Error('Talent sedang tidak menerima booking saat ini. Silakan pilih Talent lain atau coba kembali nanti.');
        }
        if (rawMessage.includes('Talent is not available')) {
          throw new Error('Talent atau jadwal tersebut sedang tidak tersedia. Silakan pilih waktu lain.');
        }
        if (rawMessage.includes('Talent does not offer online sessions')) {
          throw new Error('Talent ini belum menyediakan sesi online.');
        }
        if (rawMessage.includes('Talent does not offer this booking mode')) {
          throw new Error('Mode layanan yang dipilih tidak tersedia pada profil Talent ini.');
        }
        if (rawMessage.includes('Talent does not offer this category')) {
          throw new Error('Aktivitas ini tidak tersedia pada profil Talent.');
        }
        if (rawMessage.includes('Invalid booking schedule or duration')) {
          throw new Error('Periksa kembali tanggal, jam, dan durasi booking Anda.');
        }
        throw new Error('Booking belum dapat diproses. Silakan periksa data dan coba kembali.');
      }

      const createdRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!createdRow) {
        throw new Error('Data reservasi tidak berhasil dikembalikan oleh sistem.');
      }

      setCreatedBooking(createdRow);
    } catch (err: any) {
      // Tampilkan pesan validasi yang sudah disanitasi di atas; jangan menimpanya
      // dengan pesan generik karena Customer perlu tahu apa yang harus diperbaiki.
      setBookingError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Booking belum dapat diproses. Silakan periksa data dan coba kembali.'
      );
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const handleCloseModal = () => {
    setIsBookingModalOpen(false);
    setCreatedBooking(null);
    setBookingError(null);
    setActivityNote('');
  };

  const selectedHourlyRate = talent?.hourlyRate;
  const canOpenBooking = availabilityStatus === 'ready'
    && availabilitySlots.some((slot) => slot.is_available)
    && talent?.isAcceptingBookings !== false;
  const bookingCtaLabel = talent?.isAcceptingBookings === false
    ? 'Tidak Menerima Booking'
    : availabilityStatus === 'loading'
      ? 'Memuat Jadwal'
      : availabilityStatus === 'error'
        ? 'Jadwal Belum Dapat Dimuat'
        : !availabilitySlots.some((slot) => slot.is_available)
          ? 'Jadwal Belum Tersedia'
          : isPaymentCheckoutEnabled ? 'Ajukan Booking' : 'Lihat Detail Booking';

  if (loading) {
    return (
      <div className="py-8 bg-[#F4F4F6] sm:py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="h-8 w-40 bg-slate-200 animate-pulse rounded-lg" />
          <div className="h-64 bg-slate-200 animate-pulse rounded-2xl" />
          <div className="h-96 bg-slate-200 animate-pulse rounded-2xl" />
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="py-16 bg-[#F4F4F6]">
        <div className="max-w-xl mx-auto px-4 text-center">
          <div className="p-5 rounded-2xl bg-white border border-rose-200 text-rose-900 text-xs space-y-3 shadow-sm">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <p>{errorMsg}</p>
            <button
              onClick={loadTalentDetail}
              className="px-4 py-2.5 bg-[#6819C8] hover:bg-[#5F17B7] text-white rounded-xl font-bold inline-flex items-center gap-1.5 shadow-md shadow-purple-300/30 hover:-translate-y-0.5 hover:shadow-lg transition-all cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!talent) {
    return (
      <div className="py-16 bg-[#F4F4F6]">
        <div className="max-w-md mx-auto px-4 text-center bg-white p-7 rounded-2xl border border-[#E7E7EB] shadow-sm space-y-3">
          <Users className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-800 text-base">Talent Tidak Ditemukan</h3>
          <p className="text-xs text-slate-500">
            Profil Talent yang Anda cari tidak tersedia.
          </p>
          <button
            onClick={() => onNavigate('/talent')}
            className="px-5 py-2.5 bg-[#6819C8] hover:bg-[#5F17B7] text-white text-xs font-bold rounded-xl shadow-md shadow-purple-300/30 hover:-translate-y-0.5 hover:shadow-lg transition-all"
          >
            Kembali ke Katalog Talent
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="yuku-talent-detail w-full min-w-0 pt-[calc(max(var(--yuku-native-safe-top,env(safe-area-inset-top,0px)),_24px)+0.5rem)] sm:pt-8 pb-[calc(max(env(safe-area-inset-bottom),_24px)+6rem)] lg:pb-12 bg-[var(--yuku-canvas)]">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        {/* Back Link: visible on mobile because detail routes hide the bottom navigator. */}
        <button
          type="button"
          onClick={() => onNavigate('/talent')}
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[#6819C8] hover:bg-purple-100/70 lg:hidden"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Jelajah</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/talent')}
          className="hidden lg:inline-flex items-center gap-2 text-xs font-semibold text-[#6819C8] hover:text-purple-900 mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Jelajahi Talent</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column: Photos & Details */}
          <div className="min-w-0 lg:col-span-8 space-y-3 sm:space-y-6">
            {/* Mobile / tablet profile header (layout ala aplikasi) */}
            <div className="lg:hidden">
              {(() => {
                const avatarOk = !!talent.avatarUrl && !talent.avatarUrl.includes('photo-1534528741775-53994a69daeb');
                const heroUrl = avatarOk ? talent.avatarUrl : photoMedia[0]?.media_url;
                const effectiveReviewCount =
                  reviews.length > 0 ? reviews.length : (talent.reviewCount ?? 0);
                const effectiveRating =
                  reviews.length > 0
                    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
                    : (talent.rating ?? 0);
                const handleShare = async () => {
                  const url = new URL(`/talent/${encodeURIComponent(talentId)}`, 'https://yukupriends.my.id').toString();
                  const shareOptions = {
                    title: `Profil ${talent.name} - YUKU SOCIAL`,
                    text: `Lihat profil ${talent.name} di YUKU SOCIAL`,
                    url,
                    dialogTitle: 'Bagikan Profil Talent',
                  };

                  // Prefer the installed app's native share sheet. getPlatform() is
                  // also checked because the bridge can report its platform before
                  // isNativePlatform() has finished initializing in some WebViews.
                  const nativePlatform = Capacitor.getPlatform();
                  const isNativeApp = Capacitor.isNativePlatform()
                    || nativePlatform === 'android'
                    || nativePlatform === 'ios';

                  if (isNativeApp) {
                    try {
                      await Share.share(shareOptions);
                      setShareFeedback('');
                    } catch (error) {
                      const message = error instanceof Error ? error.message : String(error ?? '');
                      const normalizedMessage = message.toLowerCase();
                      const wasShareDismissed = normalizedMessage.includes('share canceled')
                        || normalizedMessage.includes('share cancelled')
                        || normalizedMessage.includes('user canceled')
                        || normalizedMessage.includes('user cancelled');

                      // Android may report RESULT_CANCELED when the chooser activity
                      // returns, including after handing the share to a target app.
                      // Dismissing the chooser is also a normal user action, not an app error.
                      setShareFeedback('');
                      if (wasShareDismissed) return;

                      console.error('Native share gagal:', error);
                      window.alert('Berbagi profil belum berhasil. Silakan coba lagi.');
                    }
                    return;
                  }

                  // Browser fallback is only for the web/PWA version.
                  if (typeof navigator.share === 'function') {
                    try {
                      await navigator.share(shareOptions);
                      return;
                    } catch (error) {
                      if (error instanceof DOMException && error.name === 'AbortError') return;
                    }
                  }

                  try {
                    if (navigator.clipboard?.writeText && window.isSecureContext) {
                      await navigator.clipboard.writeText(url);
                    } else {
                      const input = document.createElement('textarea');
                      input.value = url;
                      input.setAttribute('readonly', '');
                      input.style.position = 'fixed';
                      input.style.opacity = '0';
                      document.body.appendChild(input);
                      input.select();
                      const copied = document.execCommand('copy');
                      document.body.removeChild(input);
                      if (!copied) throw new Error('Clipboard tidak tersedia');
                    }
                    setShareFeedback('Tautan profil berhasil disalin.');
                  } catch {
                    window.prompt('Salin tautan profil Talent ini:', url);
                  }
                };
                return (
                  <>
                    <div className="relative mx-0 sm:mx-0 rounded-[22px] sm:rounded-[28px] overflow-hidden w-full aspect-[4/3.8] max-h-[44vh] sm:aspect-[4/4.4] sm:max-h-none bg-[#6819C8]">
                      {heroUrl && !avatarFailed ? (
                        <PhotoLightbox
                          src={heroUrl}
                          alt={`Foto profil ${talent.name}`}
                          className="h-full w-full"
                          imageClassName="w-full h-full object-cover object-[50%_25%]"
                          lightboxImageClassName="!max-h-[78vh] !max-w-[min(88vw,420px)]"
                          referrerPolicy="no-referrer"
                          loading="eager"
                          fetchPriority="high"
                          onError={() => setAvatarFailed(true)}
                        />
                      ) : (
                        <div className={`w-full h-full bg-gradient-to-br ${avatarGradient(talent.id)} flex items-center justify-center`}>
                          <span className="text-7xl font-black text-white/95">{avatarInitials(talent.name)}</span>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#24133D]/65 via-[#24133D]/15 to-transparent" />
                    </div>

                    <div className="relative z-20 flex justify-end px-2 -mb-2">
                      <button
                        type="button"
                        onClick={handleShare}
                        aria-label="Bagikan"
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E8E4DC] bg-white px-3 text-xs font-semibold text-[#6819C8] shadow-sm"
                      >
                        <Share2 className="h-4 w-4" />
                        {shareFeedback ? 'Tautan Disalin' : 'Bagikan Profil'}
                      </button>
                    </div>
                    <div className="relative z-0 -mt-3 mx-2 rounded-[20px] border border-[#E7E7EB] bg-white px-3.5 pt-4 pb-4 shadow-sm space-y-4 sm:px-5">
                      {/* Nama + rating */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h1 className="text-xl font-extrabold text-[#3D1174] inline-flex items-center gap-1.5">
                          {talent.name}
                          {talent.isVerified === true && <VerifiedBadge />}
                        </h1>
                        <div className="flex items-center gap-1 text-sm font-bold text-slate-800 tabular-nums">
                          <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                          <span>{effectiveReviewCount > 0 ? effectiveRating.toFixed(1) : 'Baru'}</span>
                          <span className="text-xs text-slate-500 font-normal">({effectiveReviewCount} ulasan)</span>
                        </div>
                      </div>

                      {/* Semua info singkat dalam satu kelompok chip yang rapat */}
                      <div className="flex flex-wrap gap-2">
                        {effectiveReviewCount === 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EAF6] px-2.5 py-1 text-xs font-bold text-[#6819C8]">
                            <Star className="w-3.5 h-3.5 fill-purple-700" /> Talent Baru
                          </span>
                        )}
                        {(talent.completedHours ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            <Clock className="w-3.5 h-3.5 text-[#6819C8]" />
                            {talent.completedHours} jam selesai
                          </span>
                        )}
                        {talent.city && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            <MapPin className="w-3.5 h-3.5 text-[#6819C8]" />
                            {talent.city}
                          </span>
                        )}
                        {talent.serviceMode && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            {talent.serviceMode}
                          </span>
                        )}
                        {talent.age && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            <UserIcon className="w-3.5 h-3.5 text-[#6819C8]" />
                            Usia {talent.age} tahun
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          <Calendar className="w-3.5 h-3.5 text-[#6819C8]" />
                          Min. {talent.minimumBookingHours ?? 1} jam
                        </span>
                        {talent.languages && talent.languages.length > 0 && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            <MessageSquare className="w-3.5 h-3.5 text-[#6819C8]" />
                            {talent.languages.join(', ')}
                          </span>
                        )}
                      </div>

                      {talent.headline && (
                        <p className="border-l-4 border-[#8B5CF6] bg-[#F4F4F6] rounded-r-xl px-3 py-2 text-sm text-[#3D1174]">
                          {talent.headline}
                        </p>
                      )}

                      {voiceMedia.length > 0 && (
                        <div className="rounded-2xl bg-[#6819C8] text-white pl-2 pr-4 h-12 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={toggleVoice}
                            aria-label={voicePlaying ? 'Jeda voice intro' : 'Putar voice intro'}
                            className="w-9 h-9 rounded-full bg-white text-purple-900 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {voicePlaying ? <Pause className="w-4 h-4 fill-purple-900" /> : <Play className="w-4 h-4 fill-purple-900" />}
                          </button>
                          <span className="text-[13px] font-bold leading-tight shrink-0">Voice intro</span>
                          <div className="flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden">
                            <div
                              className="h-full bg-white rounded-full"
                              style={{ width: voiceDur > 0 ? `${Math.min(100, (voiceTime / voiceDur) * 100)}%` : '0%' }}
                            />
                          </div>
                          <span className="text-xs font-semibold tabular-nums shrink-0">
                            {formatClock(voiceTime)} / {formatClock(voiceDur)}
                          </span>
                          <audio
                            ref={voiceRef}
                            src={voiceMedia[0].media_url}
                            preload="none"
                            onPlay={() => setVoicePlaying(true)}
                            onPause={() => setVoicePlaying(false)}
                            onEnded={() => { setVoicePlaying(false); setVoiceTime(0); }}
                            onError={(e) => handleMediaUrlError(voiceMedia[0], e.currentTarget)}
                            onTimeUpdate={(e) => setVoiceTime(e.currentTarget.currentTime)}
                            onLoadedMetadata={(e) => setVoiceDur(e.currentTarget.duration)}
                          />
                        </div>
                      )}

                      {talent.activities && talent.activities.length > 0 && (
                        <div>
                          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 mb-1.5">
                            <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Aktivitas Favorit
                          </h2>
                          <div className="flex flex-wrap gap-2">
                            {talent.activities.slice(0, 6).map((actId) => {
                              const cat = categories.find((c) => c.id === actId);
                              if (!cat) return null;
                              return (
                                <span key={actId} className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F3FA] border border-[#E9E2EF] px-3 py-1.5 text-xs font-semibold text-[#6819C8]">
                                  <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                                  {cat.title}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
            {/* Header Card (desktop) */}
            <div className="hidden lg:block bg-white rounded-[26px] border border-[#E7E7EB] p-4 sm:p-6 md:p-8 shadow-sm">
              <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">
                {/* Avatar */}
                <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-[26px] overflow-hidden bg-[#F4F4F6] shrink-0 border-2 border-white shadow-[0_14px_32px_rgba(61,17,116,0.18)] ring-1 ring-[#E7E7EB] relative flex items-center justify-center">
                  {talent.avatarUrl && !avatarFailed && !talent.avatarUrl.includes('photo-1534528741775-53994a69daeb') ? (
                    <PhotoLightbox
                      src={talent.avatarUrl}
                      alt={`Foto profil ${talent.name}`}
                      className="h-full w-full"
                      imageClassName="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <div className={`w-full h-full bg-gradient-to-br ${avatarGradient(talent.id)} flex items-center justify-center`}>
                      <span className="text-4xl sm:text-5xl font-black text-white/95 tracking-tight">{avatarInitials(talent.name)}</span>
                    </div>
                  )}
                </div>

                {/* Identity Info */}
                <div className="flex-1 w-full text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 mb-1">
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 inline-flex items-center gap-2">
                      <span>{talent.name}</span>
                      {talent.isVerified === true && <VerifiedBadge />}
                      {talent.age && <span className="text-lg sm:text-xl font-semibold text-slate-500">, {talent.age} tahun</span>}
                    </h1>
                    {(() => {
                      const effectiveReviewCount =
                        reviews.length > 0 ? reviews.length : (talent.reviewCount ?? 0);
                      const effectiveRating =
                        reviews.length > 0
                          ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
                          : (talent.rating ?? 0);

                      return (
                        <div className="flex items-center gap-1 text-sm font-bold text-slate-700 tabular-nums">
                          <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                          <span>{effectiveReviewCount > 0 ? effectiveRating.toFixed(1) : 'Baru'}</span>
                          <span className="text-xs text-slate-400 font-normal">
                            ({effectiveReviewCount} ulasan)
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-3">
                    {!(reviews.length > 0 || (talent.reviewCount ?? 0) > 0) && (
                      <span className="inline-flex items-center rounded-full bg-[#F4F4F6] border border-[#E7E7EB] px-2.5 py-0.5 text-[11px] font-bold text-[#6819C8]">Talent Baru</span>
                    )}
                  </div>

                  {talent.headline && (
                    <p className="text-sm font-semibold text-[#6819C8] mb-3">
                      {talent.headline}
                    </p>
                  )}

                  {/* Metadata Row */}
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs text-slate-500 mb-4">
                    {talent.city && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-amber-600" />
                        <span>{talent.city}</span>
                      </span>
                    )}
                    {talent.gender && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Gender: {talent.gender}</span>
                      </>
                    )}
                    {talent.serviceMode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Layanan: {talent.serviceMode}</span>
                      </>
                    )}
                    {talent.completedHours !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Total Selesai: {talent.completedHours} jam</span>
                      </>
                    )}
                  </div>

                  {/* Language List */}
                  {talent.languages && talent.languages.length > 0 && (
                    <div className="text-xs text-slate-600 flex items-center justify-center sm:justify-start gap-2">
                      <span className="font-semibold text-slate-700">Bahasa:</span>
                      <span>{talent.languages.join(', ')}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Safety pledge ditempatkan tepat setelah identitas profil agar terlihat sebelum galeri dan jadwal. */}
            {(Capacitor.isNativePlatform() || ['android', 'ios'].includes(Capacitor.getPlatform())) && (
              <div className="yuku-talent-detail-safety-pledge -mx-3 sm:mx-0">
                <SafetyPledgeBanner />
              </div>
            )}

            {/* Voice Intro Card (if available) */}
            {voiceMedia.length > 0 && (
              <div className="hidden lg:block bg-gradient-to-br from-purple-950 via-purple-900 to-[#2D1052] text-white rounded-[26px] border border-purple-800/80 p-5 sm:p-6 shadow-[0_18px_42px_rgba(46,16,82,0.2)] ring-1 ring-white/10 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/30 text-amber-300 flex items-center justify-center shrink-0">
                      <Volume2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5">
                        <span>Voice Intro {talent.name}</span>
                      </h2>
                      <p className="text-[11px] text-purple-200/85">
                        Dengarkan sapaan suara langsung untuk mengenal vibe &amp; gaya komunikasi Talent.
                      </p>
                    </div>
                  </div>
                  <Mic className="w-4 h-4 text-amber-300 shrink-0 hidden sm:block" />
                </div>

                <div className="space-y-2.5">
                  {voiceMedia.map((voice, idx) => (
                    <div
                      key={voice.id}
                      className="bg-white/[0.12] backdrop-blur-xl border border-white/20 shadow-[0_10px_26px_rgba(0,0,0,0.12)] rounded-2xl p-3 space-y-1.5"
                    >
                      <div className="text-xs font-semibold text-amber-200">
                        {voice.caption || `Rekaman Suara #${idx + 1}`}
                      </div>
                      <audio
                        controls
                        preload="none"
                        src={voice.media_url}
                        onError={(e) => handleMediaUrlError(voice, e.currentTarget)}
                        className="w-full h-9 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Galeri Foto & Video Card */}
            {(photoMedia.length > 0 || videoMedia.length > 0) ? (
              <div className="rounded-2xl border border-[#E7E7EB] bg-white p-3 sm:rounded-[24px] sm:p-6 md:p-8 shadow-sm space-y-4 sm:space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-5 h-5 text-[#6819C8]" />
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Galeri Foto &amp; Video
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                    {photoMedia.length > 0 && <span>{photoMedia.length} Foto</span>}
                    {photoMedia.length > 0 && videoMedia.length > 0 && <span aria-hidden="true">·</span>}
                    {videoMedia.length > 0 && <span>{videoMedia.length} Video</span>}
                  </div>
                </div>

                {photoMedia.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                    {photoMedia.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className="group relative w-full aspect-[4/5] rounded-xl overflow-hidden bg-[#F4F4F6] border border-[#E7E7EB] text-left cursor-pointer shadow-sm transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] focus:ring-offset-2"
                      >
                        <img
                          src={photo.media_url}
                          alt={photo.caption || `Foto ${talent.name}`}
                          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        {photo.caption && (
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-2.5 pt-6">
                            <p className="text-[11px] font-medium text-white line-clamp-1">
                              {photo.caption}
                            </p>
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {videoMedia.length > 0 && (
                  <div className="space-y-3">
                    {photoMedia.length > 0 && (
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                        <Video className="w-3.5 h-3.5 text-[#6819C8]" />
                        <span>Video Perkenalan &amp; Aktivitas</span>
                      </h3>
                    )}
                    <div className={`grid gap-3 sm:gap-4 ${videoMedia.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                      {videoMedia.map((vid) => (
                        <div
                          key={vid.id}
                          className="rounded-2xl overflow-hidden border border-white bg-white shadow-[0_12px_28px_rgba(76,29,149,0.09)] ring-1 ring-purple-100/70 flex flex-col"
                        >
                          <video
                            controls
                            playsInline
                            preload="none"
                            src={vid.media_url}
                            onError={(e) => handleMediaUrlError(vid, e.currentTarget)}
                            className="w-full aspect-video bg-slate-950 object-cover"
                          />
                          {vid.caption && (
                            <div className="px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border-t border-slate-100">
                              {vid.caption}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="yuku-talent-gallery-empty rounded-2xl border border-dashed border-[#E7E7EB] bg-[#F7F7F8] px-4 py-5 text-center sm:rounded-[24px]">
                <ImageIcon className="mx-auto mb-2 h-6 w-6 text-purple-500" />
                <p className="text-sm font-semibold text-slate-700">Galeri belum tersedia</p>
                <p className="mt-1 text-xs text-slate-500">Talent ini belum mengunggah foto atau video tambahan.</p>
              </div>
            )}

            {/* About & Bio Card */}
            <div className="rounded-2xl border border-[#E7E7EB] bg-white p-4 shadow-[0_6px_20px_rgba(36,33,42,0.05)] sm:rounded-[24px] sm:p-6">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900 mb-2">
                <UserIcon className="w-5 h-5 text-[#6819C8] lg:hidden" />
                <span className="lg:hidden">Tentang Talent</span>
                <span className="hidden lg:inline">Tentang Saya</span>
              </h2>
              {talent.bio ? (
                <p className="text-[13px] sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line mb-3 sm:mb-6">
                  {talent.bio}
                </p>
              ) : (
                <p className="text-xs text-slate-400 italic mb-6">Belum ada deskripsi profil.</p>
              )}

              {/* Interests */}
              {talent.interests && talent.interests.length > 0 && (
                <>
                  <h3 className="text-sm font-semibold text-slate-800 mb-2">
                    Minat &amp; Hobi
                  </h3>
                  <div className="flex flex-wrap gap-1.5 sm:gap-2 mb-3 sm:mb-6">
                    {talent.interests.map((interest) => (
                      <span
                        key={interest}
                        className="px-3 py-1.5 bg-slate-50 text-slate-700 text-xs font-medium rounded-lg border border-slate-200"
                      >
                        {interest}
                      </span>
                    ))}
                  </div>
                </>
              )}

              {/* Supported Activities */}
              {talent.activities && talent.activities.length > 0 && (
                <div className="yuku-talent-about-activities mt-4">
                  <h3 className="text-sm font-semibold text-slate-800 mb-2">
                    Aktivitas yang Ditawarkan
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {talent.activities.map((actId) => {
                      const cat = categories.find((c) => c.id === actId);
                      if (!cat) return null;
                      return (
                        <div
                          key={actId}
                          className="min-w-0 px-3 py-2.5 rounded-xl bg-[#F4F4F6] border border-[#E7E7EB] text-xs font-semibold text-purple-900"
                        >
                          {cat.title}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {talent.serviceOffers && talent.serviceOffers.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Layanan yang Ditawarkan</h3>
                  <div className="space-y-2">
                    {talent.serviceOffers.map((offer) => {
                      const category = categories.find((item) => item.id === offer.categoryId);
                      return (
                        <div key={offer.id} className="rounded-xl border border-[#E7E7EB] bg-white p-3">
                          <div className="text-xs font-bold text-slate-900">{offer.title}</div>
                          {category?.title && category.title !== offer.title && (
                            <div className="mt-0.5 text-[10px] font-semibold text-[#6819C8]">{category.title}</div>
                          )}
                          {offer.description && <p className="mt-2 text-xs leading-relaxed text-slate-600">{offer.description}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>

            {/* Talent Availability Schedule Card */}
            <div className="rounded-2xl bg-white border border-slate-100 p-4 sm:rounded-[24px] sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#6819C8]" />
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Jadwal Talent
                </h2>
              </div>

              {availabilityStatus === 'error' ? (
                <p className="text-xs text-rose-700 leading-relaxed">
                  Jadwal Talent belum dapat dimuat. Silakan muat ulang halaman untuk mencoba kembali.
                </p>
              ) : availabilityStatus === 'loading' ? (
                <p className="text-xs text-slate-500 leading-relaxed">Memuat jadwal ketersediaan Talent...</p>
              ) : !availabilitySlots.some((slot) => slot.is_available) ? (
                <p className="text-xs text-slate-600 leading-relaxed">
                  Talent belum mengatur jadwal ketersediaan. Booking dapat diajukan setelah Talent membuka jadwal.
                </p>
              ) : (
                <div className="space-y-4 text-xs">
                  {(() => {
                    const weeklyActive = availabilitySlots.filter(
                      (s) => s.day_of_week !== null && s.specific_date === null && s.is_available
                    );
                    const todayIso = talentTimezone ? getZonedDateString(new Date(), talentTimezone) : '9999-12-31';
                    const specificUpcoming = availabilitySlots.filter(
                      (s) => s.specific_date && s.specific_date >= todayIso
                    );

                    return (
                      <>
                        {weeklyActive.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {DAY_OF_WEEK_OPTIONS.map((dayOpt) => {
                              const daySlots = weeklyActive.filter((s) => s.day_of_week === dayOpt.value);
                              if (daySlots.length === 0) return null;
                              return (
                                <div
                                  key={dayOpt.value}
                                  className="px-3 py-2.5 rounded-xl bg-[#F7F7F8] border border-[#E7E7EB] flex items-center justify-between gap-2"
                                >
                                  <span className="font-bold text-slate-800">{dayOpt.label}</span>
                                  <span className="font-mono text-purple-900 font-semibold">
                                    {daySlots
                                      .map((s) => `${formatTimeShort(s.start_time)}–${formatTimeShort(s.end_time)}`)
                                      .join(', ')}{' '}
                                    {talentTimeLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {specificUpcoming.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                              Jadwal / Pengecualian Tanggal Khusus
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {specificUpcoming.map((s) => (
                                <span
                                  key={s.id}
                                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold ${
                                    s.is_available
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {new Date(`${s.specific_date}T00:00:00`).toLocaleDateString('id-ID', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })}{' '}
                                  • {formatTimeShort(s.start_time)}–{formatTimeShort(s.end_time)} {talentTimeLabel}{' '}
                                  {s.is_available ? '(Available)' : '(Unavailable)'}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Customer Reviews: belum ada ulasan = satu baris ringkas, sudah ada = kartu penuh */}
            {reviews.length === 0 ? (
              <div className="flex items-center gap-2 rounded-2xl bg-white/85 border border-white shadow-sm ring-1 ring-purple-100/70 backdrop-blur-xl px-3 py-2.5 text-xs text-slate-600">
                <MessageSquare className="w-4 h-4 text-[#6819C8] shrink-0" />
                <span>
                  <strong className="font-semibold text-slate-800">Belum ada ulasan.</strong>{' '}
                  Jadilah yang pertama bersama {talent.name}.
                </span>
              </div>
            ) : (
            <div className="rounded-2xl bg-white border border-slate-100 p-4 sm:rounded-[24px] sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[#6819C8]" />
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Ulasan Customer
                  </h2>
                </div>
                {reviews.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>
                      {(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}
                    </span>
                    <span className="text-slate-500 font-normal">
                      dari {reviews.length} ulasan
                    </span>
                  </div>
                )}
              </div>

              {(
                <div className="space-y-3">
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="p-3.5 sm:p-4 rounded-xl bg-white border border-[#E7E7EB] shadow-[0_4px_14px_rgba(61,17,116,0.04)] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#6819C8] to-[#A77BFF] text-white flex items-center justify-center text-xs font-bold shadow-sm">
                            {rev.reviewerName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900">{rev.reviewerName}</p>
                            <p className="text-[11px] text-slate-400">
                              {new Date(rev.created_at).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star <= rev.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      {rev.review_text ? (
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                          {rev.review_text}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 italic">
                          Memberikan rating {rev.rating}/5 bintang.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}

            {/* Safety Notice */}
            <div className="yuku-talent-safety-details bg-gradient-to-br from-purple-950 via-purple-900 to-[#2D1052] text-white rounded-[26px] p-5 lg:p-6 border border-purple-800/80 shadow-[0_18px_42px_rgba(46,16,82,0.18)] ring-1 ring-white/10 space-y-3">
              <div className="flex items-center gap-2 text-pink-400 text-xs font-bold">
                <Ban className="w-4 h-4 shrink-0" />
                <span>KEBIJAKAN KESELAMATAN & KEPATUHAN ETIKA</span>
              </div>
              <h3 className="font-bold text-sm text-white">
                Panduan Sesi Bersama Talent YUKU
              </h3>
              <ul className="text-xs text-purple-200/80 space-y-1.5 list-disc list-inside">
                <li>Pertemuan tatap muka hanya boleh dilakukan di tempat umum dan terbuka (mall, kafe, bioskop).</li>
                <li>Dilarang mengajak Talent ke tempat tertutup, kamar hotel, atau tempat tinggal pribadi.</li>
                <li>YUKU secara tegas bukan layanan kencan dan menolak keras segala bentuk permintaan seksual.</li>
                <li>Semua pihak wajib berusia minimal 18 tahun dan telah terverifikasi identitas.</li>
              </ul>
            </div>
          </div>

          {/* Right Column: Booking Widget Card */}
          <div className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="relative overflow-hidden bg-white rounded-[24px] border border-[#E7E7EB] shadow-[0_18px_45px_rgba(61,17,116,0.10)] p-5 sm:p-6 space-y-5">
              <div className="-mx-5 -mt-5 mb-1 rounded-t-[24px] bg-gradient-to-br from-[#3D1174] via-[#53169D] to-[#6819C8] px-5 pb-5 pt-6 text-white sm:-mx-6 sm:-mt-6 sm:px-6">
                <span className="block text-xs font-semibold text-violet-100">Tarif Layanan</span>
                <div className="mt-1 text-2xl font-black tabular-nums text-white">
                  {selectedHourlyRate ? formatRupiah(selectedHourlyRate) : 'Disesuaikan'}
                  {selectedHourlyRate ? (
                    <span className="text-xs font-medium text-violet-100">
                      {' '}/ jam
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 text-xs text-violet-100">
                  Satu tarif per jam Talent berlaku untuk semua aktivitas, baik online maupun offline.
                </div>
              </div>

              <div className="space-y-3 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Minimal Booking:</span>
                  </span>
                  <span className="font-semibold text-slate-800">{talent.minimumBookingHours ?? 1} Jam</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Perlindungan Escrow:</span>
                  </span>
                  <span className="font-semibold text-slate-600">{isPaymentCheckoutEnabled ? 'Diproses melalui sistem escrow' : 'Aktif saat booking berbayar tersedia'}</span>
                </div>
                {talent.isVerified === true && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Status Verifikasi:</span>
                    </span>
                    <span className="font-semibold text-purple-900">Identitas terverifikasi</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsBookingModalOpen(true)}
                disabled={!canOpenBooking}
                aria-disabled={!canOpenBooking}
                aria-label={bookingCtaLabel}
                className="w-full min-h-12 py-3.5 px-4 bg-[#6819C8] hover:bg-[#5F17B7] text-white font-bold text-sm rounded-xl shadow-lg shadow-[#6819C8]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] focus-visible:ring-offset-2"
              >
                <Calendar className="w-4 h-4" />
                <span>{bookingCtaLabel}</span>
              </button>

              <p className="text-[11px] text-slate-400 text-center leading-tight">
                {isPaymentCheckoutEnabled ? '*Pembayaran booking diproses melalui sistem escrow YUKU.' : '*Booking berbayar belum tersedia. Sistem escrow digunakan saat fitur booking aktif.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Booking CTA Bar */}
      <div className="yuku-talent-mobile-cta lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-[#E7E7EB] px-3 min-[360px]:px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(61,17,116,0.10)]">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2.5 min-[390px]:flex-row min-[390px]:items-center min-[390px]:justify-between min-[390px]:gap-3">
          <div className="min-w-0 w-full min-[360px]:w-auto">
            <div className="text-lg min-[360px]:text-xl font-black text-[#1E0938] tabular-nums truncate">
              {selectedHourlyRate ? formatRupiah(selectedHourlyRate) : 'Disesuaikan'}
              {selectedHourlyRate ? <span className="text-xs min-[360px]:text-sm font-normal text-slate-500"> / jam {bookingMode === 'online' ? 'online' : 'offline'}</span> : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsBookingModalOpen(true)}
            disabled={!canOpenBooking}
            aria-disabled={!canOpenBooking}
            aria-label={bookingCtaLabel}
            className="min-h-12 w-full min-[390px]:w-auto px-4 min-[390px]:px-5 py-3 bg-[#6819C8] hover:bg-[#5F17B7] text-white font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Calendar className="w-4 h-4" />
            <span>{bookingCtaLabel}</span>
          </button>
        </div>
      </div>

      {/* Booking Modal */}
      <Modal
        isOpen={isBookingModalOpen}
        onClose={handleCloseModal}
        title={`Reservasi Aktivitas — ${talent.name}`}
      >
        {!createdBooking ? (
          <div>
            {isAuthLoading ? (
              <div className="py-8 text-center space-y-3 text-xs" role="status" aria-live="polite">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#6819C8]" />
                <p className="font-semibold text-slate-700">Memeriksa sesi akun...</p>
                <p className="text-slate-500">Mohon tunggu sebelum melanjutkan reservasi.</p>
              </div>
            ) : !currentUser ? (
              <div className="py-6 text-center space-y-4 text-xs">
                <div className="w-12 h-12 bg-[#F4F4F6] text-[#6819C8] rounded-full flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">
                  Login Diperlukan untuk Reservasi
                </h4>
                <p className="text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Untuk keamanan transaksi dan perlindungan data kedua belah pihak, silakan masuk ke akun YUKU Anda sebelum melanjutkan pemesanan Talent.
                </p>
                <div className="pt-2 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="min-h-11 rounded-xl px-4 py-2 text-slate-600 font-semibold transition-colors hover:bg-slate-100 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseModal();
                      onNavigate('/login');
                    }}
                    className="min-h-11 rounded-xl bg-[#6819C8] px-5 py-2 font-bold text-white shadow-sm transition hover:bg-[#5F17B7] cursor-pointer"
                  >
                    Masuk Sekarang
                  </button>
                </div>
              </div>
            ) : currentUser.id === talent.id ? (
              <div className="py-6 text-center space-y-3 text-xs">
                <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">
                  Profil Milik Anda Sendiri
                </h4>
                <p className="text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Anda sedang melihat profil Talent Anda sendiri. Pengguna tidak dapat membuat reservasi untuk akun mereka sendiri.
                </p>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="min-h-11 rounded-xl bg-slate-100 px-4 py-2 font-bold text-slate-700 transition hover:bg-slate-200"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleBookingSubmit} className="max-h-[min(72dvh,680px)] space-y-3.5 overflow-y-auto overscroll-contain px-0.5 pb-2 text-xs sm:max-h-[min(78dvh,760px)] sm:space-y-5">
                {bookingError && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-900 shadow-sm">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-2">
                      <p className="leading-relaxed font-medium">{bookingError}</p>
                      {bookingError.toLowerCase().includes('ktp') && (
                        <button
                          type="button"
                          onClick={() => {
                            handleCloseModal();
                            onNavigate('/verifikasi-ktp');
                          }}
                          className="px-3 py-1.5 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold rounded-lg text-[11px] cursor-pointer transition-colors"
                        >
                          Ajukan Verifikasi KTP Sekarang
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-[#E7E7EB] bg-[#F7F7F8] p-4 leading-relaxed text-[#53169D] shadow-sm">
                  <strong>Ketentuan Layanan YUKU:</strong>{' '}
                  {bookingMode === 'offline'
                    ? 'Pertemuan tatap muka wajib dilakukan di area publik terbuka seperti kafe, mal, atau restoran.'
                    : 'Untuk sesi online, tentukan platform atau kanal komunikasi yang akan digunakan. Jangan membagikan data pribadi atau informasi sensitif.'}
                </div>
                {!isPaymentCheckoutEnabled && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 leading-relaxed text-amber-900">
                    Pemesanan berbayar sedang dipersiapkan dan belum dapat digunakan. Anda masih dapat melihat detail layanan, tetapi belum bisa mengirim booking.
                  </div>
                )}

                {/* Activity & Booking Mode */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Pilih Aktivitas *
                    </label>
                    <select
                      value={selectedServiceId}
                      onChange={(e) => {
                        const nextServiceId = e.target.value;
                        setSelectedServiceId(nextServiceId);
                        const nextOffer = talent.serviceOffers?.find((offer) => offer.id === nextServiceId);
                        const nextCategory = categories.find((category) => category.id === nextOffer?.categoryId);
                        const nextCanBookOnline = Boolean(
                          nextCategory?.isOnlineAvailable && talent.serviceMode !== 'Offline Only'
                        );
                        setSelectedBookingMode(nextCanBookOnline ? 'online' : 'offline');
                      }}
                      className="w-full min-h-12 p-3 bg-white border border-[#E7E7EB] rounded-xl outline-none transition focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                    >
                      {(talent.serviceOffers || []).map((offer) => {
                        const cat = categories.find((c) => c.id === offer.categoryId);
                        return (
                          <option key={offer.id} value={offer.id}>
                            {offer.title} — {cat?.title || offer.categoryId}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Mode Aktivitas *
                    </label>
                    <select
                      value={bookingMode}
                      disabled={!(canBookOnline && canBookOffline)}
                      onChange={(event) => setSelectedBookingMode(event.target.value as 'offline' | 'online')}
                      aria-describedby="booking-mode-hint"
                      className="w-full min-h-12 rounded-xl border border-[#E7E7EB] bg-slate-50 p-3 text-base text-slate-700 outline-none sm:min-h-11 sm:p-2.5 sm:text-xs"
                    >
                      {canBookOnline && <option value="online">Online Companion / Video Chat</option>}
                      {canBookOffline && <option value="offline">Offline (IRL) — Bertemu langsung di tempat publik</option>}
                    </select>
                    <p id="booking-mode-hint" className="mt-1 text-[11px] text-slate-500">
                      {canBookOnline && canBookOffline
                        ? 'Pilih Online atau Offline (IRL) sesuai kebutuhan.'
                        : 'Mode mengikuti ketersediaan kategori dan profil Talent ini.'}
                    </p>
                  </div>
                </div>

                {/* Date & Time Picker */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tanggal Pertemuan *
                    </label>
                    <input
                      type="date"
                      required
                      min={todayStr}
                      value={bookingDate}
                      onChange={(e) => setBookingDate(e.target.value)}
                      style={{ colorScheme: 'light' }}
                      className="w-full min-h-12 p-3 bg-white text-slate-900 border border-[#E5D9F5] rounded-xl focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/15 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Jam Mulai Pertemuan *
                    </label>
                    <input
                      type="time"
                      required
                      value={bookingTime}
                      onChange={(e) => setBookingTime(e.target.value)}
                      aria-label="Jam mulai pertemuan"
                      className="w-full min-h-12 p-3 bg-white border border-[#E5D9F5] rounded-xl focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/15 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Pilih jam mulai sesuai jadwal Talent ({talentTimeLabel}).
                    </p>
                  </div>
                </div>

                {(() => {
                  const availCheck = checkBookingAgainstAvailability(
                    availabilitySlots,
                    bookingDate,
                    bookingTime,
                    durationHours,
                    talent?.city
                  );
                  return (
                    <div
                      className={`p-2.5 rounded-lg border text-[11px] flex items-center gap-2 ${
                        availCheck.isAvailable
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {availCheck.isAvailable ? (
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span>
                        {availCheck.isAvailable
                          ? 'Waktu pilihan Anda sesuai dengan jadwal ketersediaan Talent.'
                          : (availCheck.reason || 'Waktu ini belum tersedia untuk dipesan.')}
                      </span>
                    </div>
                  );
                })()}

                {/* Duration & Price Estimate */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Durasi Pertemuan *
                    </label>
                    <p className="mb-1 text-[11px] text-slate-500">Minimal {talent?.minimumBookingHours ?? 1} jam sesuai ketentuan Talent.</p>
                    <select
                      value={durationHours}
                      onChange={(e) => setDurationHours(Number(e.target.value))}
                      className="w-full min-h-12 p-3 bg-white border border-[#E5D9F5] rounded-xl focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/15 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                    >
                      {Array.from({ length: 24 - (talent?.minimumBookingHours ?? 1) }, (_, index) => (talent?.minimumBookingHours ?? 1) + index).map((hours) => (
                        <option key={hours} value={hours}>{hours} Jam</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Perkiraan Total Biaya
                    </label>
                    <div className="flex min-h-12 items-center rounded-xl border border-[#E7E7EB] bg-[#F7F7F8] p-3 text-sm font-black text-[#53169D] shadow-inner sm:min-h-11 sm:p-2.5">
                      {formatRupiah((selectedHourlyRate || 0) * durationHours)}
                    </div>
                  </div>
                </div>

                {/* Meeting location or online platform */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {bookingMode === 'offline'
                      ? 'Nama Lokasi Ruang Publik (Kafe / Mall / Restoran) *'
                      : 'Platform / Kanal Sesi Online *'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    placeholder={bookingMode === 'offline'
                      ? 'Contoh: Kafe, mal, atau restoran yang mudah dijangkau'
                      : 'Contoh: WhatsApp Video, Zoom, atau Google Meet'}
                    value={meetingLocation}
                    onChange={(e) => setMeetingLocation(e.target.value)}
                    className="w-full min-h-12 p-3 bg-white border border-[#E5D9F5] rounded-xl focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/15 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                  />
                </div>

                {bookingMode === 'offline' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Detail Alamat / Titik Temu Spesifik (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      placeholder="Contoh: Lobby utama, lantai dasar dekat pintu masuk"
                      value={meetingAddress}
                      onChange={(e) => setMeetingAddress(e.target.value)}
                      className="w-full min-h-12 p-3 bg-white border border-[#E5D9F5] rounded-xl focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/15 text-base sm:min-h-11 sm:p-2.5 sm:text-xs"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="customer-activity-note" className="mb-1 flex items-center justify-between gap-2 font-bold text-slate-700">
                    <span>Catatan Aktivitas untuk Talent (Opsional)</span>
                    <span className="text-[11px] font-normal text-slate-400">{activityNote.length}/1000</span>
                  </label>
                  <textarea
                    id="customer-activity-note"
                    rows={3}
                    maxLength={1000}
                    value={activityNote}
                    onChange={(e) => setActivityNote(e.target.value)}
                    placeholder="Ceritakan aktivitas yang ingin dilakukan, kebutuhan khusus, atau hal yang perlu Talent ketahui."
                    className="w-full min-h-24 resize-y rounded-xl border border-[#E5D9F5] bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#8B5CF6] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/15"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Catatan ini akan terlihat oleh Talent pada detail booking.</p>
                </div>

                <div className="sticky bottom-0 -mx-0.5 flex flex-col-reverse gap-2 border-t border-[#E7E7EB] bg-white/95 px-0.5 pt-3 pb-1 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:items-center sm:justify-end sm:border-0 sm:bg-transparent sm:pt-3 sm:pb-0">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    disabled={isSubmittingBooking}
                    className="min-h-11 w-full rounded-xl px-4 py-2 font-semibold text-slate-600 transition-colors hover:bg-slate-100 cursor-pointer sm:w-auto"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingBooking || !isPaymentCheckoutEnabled}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-5 py-2.5 font-bold text-white shadow-md shadow-purple-200 transition hover:bg-[#5F17B7] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    {isSubmittingBooking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sedang membuat booking...</span>
                      </>
                    ) : (
                      <span>{isPaymentCheckoutEnabled ? 'Lanjutkan Booking' : 'Booking Belum Tersedia'}</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="py-6 text-center space-y-4 text-xs">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-8 h-8" />
            </div>
            <h4 className="text-lg font-bold text-slate-900">
              Permintaan Booking Berhasil Dibuat
            </h4>
            
            <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-[#E7E7EB] bg-[#F7F7F8] p-4 text-left shadow-sm">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Kode Booking Resmi:</span>
                <span className="font-mono font-bold text-purple-900 bg-[#F4F4F6] px-2 py-0.5 rounded">
                  {createdBooking.booking_code}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Talent:</span>
                <span className="font-semibold text-slate-800">{talent.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Durasi:</span>
                <span className="font-semibold text-slate-800">{createdBooking.duration_hours} Jam</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Total Biaya:</span>
                <span className="font-bold text-slate-900">{formatRupiah(createdBooking.gross_amount)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Status Reservasi:</span>
                <span className="inline-block bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded text-[11px]">
                  {createdBooking.status}
                </span>
              </div>
            </div>

            <p className="text-slate-600 max-w-sm mx-auto leading-relaxed text-[11px]">
              Permintaan ini belum berarti booking sudah aktif. Slot diamankan selama <strong>15 menit</strong>. Lanjutkan ke halaman riwayat booking untuk melihat instruksi pembayaran QRIS dan unggah bukti pembayaran. Booking baru aktif setelah pembayaran diverifikasi Admin.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  handleCloseModal();
                  onNavigate('/riwayat-booking');
                }}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#53169D] to-[#6819C8] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-purple-200 transition hover:brightness-110 cursor-pointer sm:w-auto"
              >
                <span>Bayar Sekarang</span>
                <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
              </button>
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-h-12 w-full rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 cursor-pointer sm:w-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Photo Lightbox Overlay */}
      {lightboxIndex !== null && photoMedia[lightboxIndex] && (
        <div
          ref={lightboxDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto Talent"
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <button
            ref={lightboxCloseButtonRef}
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Tutup galeri foto"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {photoMedia.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((lightboxIndex - 1 + photoMedia.length) % photoMedia.length);
              }}
              aria-label="Foto sebelumnya"
              className="absolute left-3 sm:left-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              lightboxTouchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const startX = lightboxTouchStartX.current;
              const endX = e.changedTouches[0]?.clientX;
              lightboxTouchStartX.current = null;
              if (startX === null || endX === undefined || photoMedia.length < 2) return;
              const deltaX = endX - startX;
              if (Math.abs(deltaX) < 45) return;
              setLightboxIndex((current) => {
                if (current === null) return current;
                return deltaX < 0
                  ? (current + 1) % photoMedia.length
                  : (current - 1 + photoMedia.length) % photoMedia.length;
              });
            }}
            className="max-w-4xl w-full flex flex-col items-center gap-3 touch-pan-y"
          >
            <img
              src={photoMedia[lightboxIndex].media_url}
              onError={(e) => handleMediaUrlError(photoMedia[lightboxIndex], e.currentTarget)}
              alt={photoMedia[lightboxIndex].caption || `Foto ${talent.name}`}
              className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center justify-between gap-4 text-xs text-white/90 px-2">
              <span>{photoMedia[lightboxIndex].caption || `Foto ${talent.name}`}</span>
              <span className="font-mono text-white/60 tabular-nums">
                {lightboxIndex + 1} / {photoMedia.length}
              </span>
            </div>
          </div>

          {photoMedia.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((lightboxIndex + 1) % photoMedia.length);
              }}
              aria-label="Foto berikutnya"
              className="absolute right-3 sm:right-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
