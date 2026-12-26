import React, { useState, useEffect, useCallback, useRef } from 'react';
import '../styles/talent-dashboard-android.css';
import { BookingConfirmationCountdown } from '../components/booking/BookingConfirmationCountdown';
import {
  User,
  LayoutDashboard,
  Calendar,
  Clock,
  MapPin,
  DollarSign,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  XCircle,
  ShieldCheck,
  RefreshCw,
  Loader2,
  ArrowRight,
  Sparkles,
  Settings,
  CreditCard,
  Building,
  Smartphone,
  ChevronRight,
  ExternalLink,
  Ban,
  FileCheck,
  Eye,
  LogOut,
  HelpCircle,
  Award,
  ShieldAlert,
  Plus,
  Trash2,
  Gift,
  Copy,
  Check,
  Users,
  Image as ImageIcon,
  Video,
  Mic,
  Upload,
  Square,
  X,
  MessageSquare,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getIndonesiaTimezone, getIndonesiaTimeLabel, getZonedDateString, formatZonedDateTime } from '../utils/indonesiaTimezones';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { formatRupiah } from '../utils/formatters';
import { sortActivityCategories } from '../utils/supabaseMarketplace';
import { INDONESIA_CITIES } from '../utils/cities';
import { compressProfileImage } from '../utils/compressProfileImage';
import { TalentAvailabilityDatePicker } from '../components/talent/TalentAvailabilityDatePicker';
import { TalentPayoutDestinationPanel } from '../components/talent/TalentPayoutDestinationPanel';
import { Modal } from '../components/common/Modal';
import { PhotoCropEditor } from '../components/common/PhotoCropEditor';
import { BookingChatModal } from '../components/chat/BookingChatModal';
import { ReportCategory, TalentAvailabilityRow, TalentMediaRow, TalentMediaType } from '../types/database';
import {
  REPORT_CATEGORY_OPTIONS,
  getReportCategoryLabel,
  getReportStatusMeta,
} from '../utils/reportHelpers';
import {
  DAY_OF_WEEK_OPTIONS,
  getDayOfWeekLabel,
  formatTimeShort,
} from '../utils/availabilityHelpers';

type TalentDashboardTab = 'overview' | 'bookings' | 'availability' | 'services' | 'media' | 'referral' | 'payouts' | 'profile' | 'safety' | 'location';

interface TalentDashboardPageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  initialTab?: TalentDashboardTab;
}

interface TalentProfileData {
  id: string;
  display_name: string;
  avatar_url: string | null;
  city: string;
  gender: string;
  headline: string | null;
  bio: string | null;
  hourly_rate: number;
  online_chat_rate: number | null;
  service_mode: string;
  rating: number;
  review_count: number;
  completed_hours: number;
  referral_code?: string | null;
  is_accepting_bookings: boolean;
}

interface UserAccountData {
  account_status: string;
  is_verified_18: boolean;
}

interface TalentEarningItem {
  id: string;
  booking_id: string;
  net_earning: number;
  allocated_payout_amount: number;
  paid_out_amount: number;
  status: string;
}

interface TalentAffiliateEarningItem {
  id: string;
  reward_amount: number;
  allocated_payout_amount: number;
  paid_out_amount: number;
  status: string;
}

interface UserIdentityData {
  ktp_verification_status: 'unsubmitted' | 'pending_review' | 'verified' | 'rejected';
  full_legal_name: string;
  ktp_rejection_reason?: string | null;
  ktp_storage_path?: string | null;
}

interface TalentBookingItem {
  id: string;
  booking_code: string;
  customer_id: string;
  talent_id: string;
  activity_category_id: string;
  service_id?: string | null;
  service_title_snapshot?: string | null;
  service_description_snapshot?: string | null;
  booking_mode: 'offline' | 'online';
  start_time: string;
  end_time: string;
  duration_hours: number;
  meeting_location_name: string;
  meeting_location_address: string | null;
  activity_note?: string | null;
  gross_amount: number;
  platform_fee_amount: number;
  talent_gross_share: number;
  status: string;
  payment_expires_at: string;
  cancellation_reason: string | null;
  customer_completed_at: string | null;
  talent_completed_at: string | null;
  created_at: string;
  // Joins
  customer_name?: string;
  customer_email?: string;
  activity_title?: string;
  report?: {
    id: string;
    category: string;
    description: string;
    status: string;
    created_at: string;
  } | null;
}

interface PayoutItem {
  id: string;
  payout_number: string;
  amount: number;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder_name: string;
  payout_status: 'requested' | 'processing' | 'completed_provider_confirmed' | 'rejected' | 'failed';
  payout_provider_ref: string | null;
  rejection_reason: string | null;
  created_at: string;
}

interface ReferralNetworkItem {
  id: string;
  referee_talent_id: string;
  referee_name: string;
  referee_city: string;
  referee_account_status: string;
  referral_code_used: string;
  is_active: boolean;
  created_at: string;
}

interface MyReferrerInfo {
  id: string;
  referrer_id: string;
  referral_code_used: string;
  created_at: string;
}

interface ReferralRewardItem {
  id: string;
  referral_relationship_id: string;
  booking_id: string;
  platform_commission_base: number;
  reward_amount: number;
  status: 'pending_completion' | 'credited' | 'cancelled_disputed';
  credited_at: string | null;
  created_at: string;
}

type BookingStatusFilter =
  | 'all'
  | 'pending_payment'
  | 'paid_held_in_escrow'
  | 'confirmed_by_talent'
  | 'in_progress'
  | 'completed'
  | 'disputed_hold'
  | 'cancelled_by_customer'
  | 'cancelled_by_talent'
  | 'refunded'
  | 'expired';

export const TalentDashboardPage: React.FC<TalentDashboardPageProps> = ({ onNavigate, initialTab = 'overview' }) => {
  const { user: currentUser, role, accessSnapshot, isAuthLoading: isCheckingAuth } = useAuth();
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : role === 'talent';
  const talentApprovalStatus = accessSnapshot?.capabilities.talent?.status ?? null;
  const talentApprovalLabel = talentApprovalStatus === 'approved'
    ? 'Disetujui Admin'
    : talentApprovalStatus === 'pending_review'
      ? 'Menunggu Admin'
      : 'Status Talent belum dimuat';
  const customerWorkspaceAvailable = accessSnapshot?.capabilities.customer.available ?? role === 'customer';
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  // Profile & Verification
  const [profile, setProfile] = useState<TalentProfileData | null>(null);
  const [identity, setIdentity] = useState<UserIdentityData | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccountData | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);

  // Bookings & Ledgers
  const [bookings, setBookings] = useState<TalentBookingItem[]>([]);
  const [earnings, setEarnings] = useState<TalentEarningItem[]>([]);
  const [affiliateEarnings, setAffiliateEarnings] = useState<TalentAffiliateEarningItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<TalentAvailabilityRow[]>([]);
  const [talentServices, setTalentServices] = useState<any[]>([]);
  const [serviceCategories, setServiceCategories] = useState<any[]>([]);
  const [newServiceCategoryId, setNewServiceCategoryId] = useState('');
  const [newServiceTitle, setNewServiceTitle] = useState('');
  const [newServiceDescription, setNewServiceDescription] = useState('');
  const [requestedDisplayName, setRequestedDisplayName] = useState('');
  const [identityChangeRequests, setIdentityChangeRequests] = useState<any[]>([]);
  const [referrals, setReferrals] = useState<ReferralNetworkItem[]>([]);
  const [referralRewards, setReferralRewards] = useState<ReferralRewardItem[]>([]);
  const [myReferrer, setMyReferrer] = useState<MyReferrerInfo | null>(null);
  const [copiedReferralField, setCopiedReferralField] = useState<'code' | 'link' | null>(null);
  const [referralInputCode, setReferralInputCode] = useState('');
  const [isSubmittingReferral, setIsSubmittingReferral] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dataLoadWarnings, setDataLoadWarnings] = useState<string[]>([]);
  const [profileDataUnavailable, setProfileDataUnavailable] = useState(true);
  const [financialDataUnavailable, setFinancialDataUnavailable] = useState(false);
  const [payoutDataUnavailable, setPayoutDataUnavailable] = useState(false);
  const [bookingsDataUnavailable, setBookingsDataUnavailable] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Active Dashboard Tab
  const [activeTab, setActiveTab] = useState<TalentDashboardTab>(initialTab);
  // Keep the overview as the mobile landing view only for the overview route.
  // Deep links to a specific tab must render that tab immediately.
  const [mobileDashboardView, setMobileDashboardView] = useState<'overview' | 'content'>(() => initialTab === 'overview' ? 'overview' : 'content');
  const [bookingFilter, setBookingFilter] = useState<BookingStatusFilter>('all');
  const openDashboardTab = useCallback((tab: TalentDashboardTab, filter?: BookingStatusFilter) => {
    setActiveTab(tab);
    setMobileDashboardView(tab === 'overview' ? 'overview' : 'content');
    if (filter) setBookingFilter(filter);
  }, []);

  // Media Gallery & Voice Intro State
  const [mediaItems, setMediaItems] = useState<TalentMediaRow[]>([]);
  const [mediaMigrationMissing, setMediaMigrationMissing] = useState(false);
  const [mediaModerationAvailable, setMediaModerationAvailable] = useState(false);
  const [mediaType, setMediaType] = useState<TalentMediaType>('photo');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);

  // Voice Recorder State
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedVoiceBlob, setRecordedVoiceBlob] = useState<Blob | null>(null);
  const [recordedVoiceUrl, setRecordedVoiceUrl] = useState<string | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<BlobPart[]>([]);
  const voiceTimerRef = useRef<number | null>(null);

  // Availability Form State
  const [availabilityForm, setAvailabilityForm] = useState({
    mode: 'weekly' as 'weekly' | 'specific',
    dayOfWeek: 1,
    specificDate: (() => { const today = new Date(); return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`; })(),
    startTime: '10:00',
    endTime: '18:00',
    isAvailable: true,
  });
  const [availabilityPickerOpen, setAvailabilityPickerOpen] = useState<'day' | 'status' | null>(null);

  const talentTimezone = getIndonesiaTimezone(profile?.city);
  const talentTimeLabel = getIndonesiaTimeLabel(profile?.city) ?? 'Zona waktu belum terverifikasi';
  const minimumAvailabilityDate = talentTimezone ? getZonedDateString(new Date(), talentTimezone) : '';

  useEffect(() => {
    if (talentTimezone) {
      setAvailabilityForm((current) => ({
        ...current,
        specificDate: getZonedDateString(new Date(), talentTimezone),
      }));
    }
  }, [talentTimezone]);

  // Modals
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [talentPayoutDestinationStatus, setTalentPayoutDestinationStatus] = useState('not_submitted');
  const [isEditProfileModalOpen, setIsEditProfileModalOpen] = useState(false);
  const [profileCitySuggestionsOpen, setProfileCitySuggestionsOpen] = useState(false);
  const [profileAvatarFile, setProfileAvatarFile] = useState<File | null>(null);
  const [pendingProfileAvatarFile, setPendingProfileAvatarFile] = useState<File | null>(null);
  const [pendingGalleryPhotoFile, setPendingGalleryPhotoFile] = useState<File | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [completionTarget, setCompletionTarget] = useState<TalentBookingItem | null>(null);
  const [cancellationTarget, setCancellationTarget] = useState<TalentBookingItem | null>(null);
  const [cancellationReason, setCancellationReason] = useState('Jadwal berhalangan mendesak');

  // Incident Report Modal States
  const [reportTarget, setReportTarget] = useState<TalentBookingItem | null>(null);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('unethical_behavior');
  const [reportDescription, setReportDescription] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Real-Time Chat Modal State
  const [chatTargetBooking, setChatTargetBooking] = useState<TalentBookingItem | null>(null);

  // Payout Form State
  const [payoutForm, setPayoutForm] = useState({
    amount: '150000',
    bankName: 'BCA',
    accountNumber: '',
    holderName: '',
  });
  // Keep the same key when retrying after a network error to prevent duplicate requests.
  const [payoutIdempotencyKey, setPayoutIdempotencyKey] = useState(() => crypto.randomUUID());

  // Edit Profile Form State
  const [profileForm, setProfileForm] = useState({
    hourlyRate: '',
    minimumBookingHours: '1',
    headline: '',
    bio: '',
    city: '',
    serviceMode: 'Offline & Online',
  });

  // GPS service-area settings (coordinates are only read back by this Talent's own RPC).
  const [serviceLocation, setServiceLocation] = useState<{ latitude: number; longitude: number; radius_km: number; location_label: string | null; is_active: boolean; updated_at?: string } | null>(null);
  const [locationRadius, setLocationRadius] = useState('10');
  const [locationLabel, setLocationLabel] = useState('');
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [locationStatusMessage, setLocationStatusMessage] = useState('');

  // Load Session and Profile
  const loadDashboardData = useCallback(async (userId: string) => {
    setIsLoadingData(true);
    setErrorMessage(null);
    setDataLoadWarnings([]);
    setProfileDataUnavailable(true);
    setFinancialDataUnavailable(false);
    setPayoutDataUnavailable(false);
    setBookingsDataUnavailable(false);

    try {
      // 1. Fetch Talent Profile
      const { data: profData, error: profError } = await supabase
        .from('talent_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profError || !profData) {
        console.warn('Gagal membaca profil talent:', profError?.message || 'Profil tidak ditemukan.');
        setDataLoadWarnings((current) => [...current, 'Data profil Talent belum berhasil dimuat. Periksa kembali informasi profil sebelum mengubahnya.']);
      }

      const { data: ownLocation, error: ownLocationError } = await supabase.rpc('get_my_talent_service_location');
      if (ownLocationError) {
        console.warn('Gagal membaca pengaturan lokasi Talent:', ownLocationError.message);
        setDataLoadWarnings((current) => [...current, 'Pengaturan area layanan belum berhasil dimuat.']);
      } else {
        const savedLocation = Array.isArray(ownLocation) ? ownLocation[0] : null;
        if (savedLocation) {
          setServiceLocation(savedLocation);
          setLocationRadius(String(savedLocation.radius_km || 10));
          setLocationLabel(savedLocation.location_label || '');
        } else {
          setServiceLocation(null);
        }
      }

      if (profData) {
        setProfileDataUnavailable(false);
        setProfile(profData as TalentProfileData);
        setProfileForm({
          hourlyRate: profData.hourly_rate != null ? String(profData.hourly_rate) : '',
          minimumBookingHours: String(profData.minimum_booking_hours ?? 1),
          headline: profData.headline || '',
          bio: profData.bio || '',
          city: profData.city || '',
          serviceMode: profData.service_mode || 'Offline & Online',
        });
      }

      // 2. Fetch User Identity & Users Account Status
      const { data: idData } = await supabase
        .from('user_identities')
        .select('ktp_verification_status, full_legal_name, ktp_rejection_reason, ktp_storage_path')
        .eq('id', userId)
        .maybeSingle();

      if (idData) {
        setIdentity(idData as UserIdentityData);
      }

      const { data: userData } = await supabase
        .from('users')
        .select('account_status, is_verified_18')
        .eq('id', userId)
        .maybeSingle();

      if (userData) {
        setUserAccount(userData as UserAccountData);
      }

      const { data: payoutDestinationData, error: payoutDestinationError } = await supabase.rpc('get_my_talent_payout_destination');
      setTalentPayoutDestinationStatus(
        payoutDestinationError ? 'unavailable' : (payoutDestinationData?.status || 'not_submitted')
      );

      // 3. Fetch Bookings for this Talent
      const legacyBookingSelect = `
        id,
        booking_code,
        customer_id,
        talent_id,
        activity_category_id,
        booking_mode,
        start_time,
        end_time,
        duration_hours,
        meeting_location_name,
        meeting_location_address,
        gross_amount,
        platform_fee_amount,
        talent_gross_share,
        status,
        payment_expires_at,
        cancellation_reason,
        customer_completed_at,
        talent_completed_at,
        created_at
      `;
      let bookingRows: any[] | null = null;
      let bookingErr: any = null;
      const bookingResult = await supabase
        .from('bookings')
        .select(`
          ${legacyBookingSelect},
          activity_note,
          service_id,
          service_title_snapshot,
          service_description_snapshot
        `)
        .eq('talent_id', userId)
        .eq('booking_kind', 'activity')
        .order('created_at', { ascending: false });
      bookingRows = bookingResult.data;
      bookingErr = bookingResult.error;

      // Keep the provider dashboard compatible with environments where migration 40
      // has not yet been applied (for example, the current production preview DB).
      if (bookingErr && ['42703', 'PGRST204'].includes(bookingErr.code)) {
        const legacyResult = await supabase
          .from('bookings')
          .select(legacyBookingSelect)
          .eq('talent_id', userId)
          .eq('booking_kind', 'activity')
          .order('created_at', { ascending: false });
        bookingRows = legacyResult.data;
        bookingErr = legacyResult.error;
      }

      if (bookingErr) {
        console.warn('Gagal membaca pesanan talent:', bookingErr.message);
        setBookingsDataUnavailable(true);
        setDataLoadWarnings((current) => [...current, 'Daftar pesanan belum berhasil dimuat. Angka pesanan dan status booking belum dapat dipastikan.']);
      }

      // Enrich with customer profiles, activities, and talent-submitted reports
      let enrichedBookings: TalentBookingItem[] = [];
      if (bookingRows && bookingRows.length > 0) {
        const bookingIds = bookingRows.map((b) => b.id);
        const customerIds = Array.from(new Set(bookingRows.map((b) => b.customer_id)));

        const [{ data: customers }, { data: categories }, { data: reportsData }] = await Promise.all([
          supabase.from('customer_profiles').select('id, display_name').in('id', customerIds),
          supabase.from('activity_categories').select('id, title'),
          supabase
            .from('reports_complaints')
            .select('id, booking_id, category, description, status, created_at')
            .eq('reporter_id', userId)
            .in('booking_id', bookingIds)
            .order('created_at', { ascending: false }),
        ]);

        const customerMap = new Map((customers || []).map((c) => [c.id, c.display_name]));
        const categoryMap = new Map((categories || []).map((cat) => [cat.id, cat.title]));
        const reportMap = new Map<string, any>();
        reportsData?.forEach((rep) => {
          if (rep.booking_id && !reportMap.has(rep.booking_id)) {
            reportMap.set(rep.booking_id, rep);
          }
        });

        enrichedBookings = bookingRows.map((b) => {
          const rep = reportMap.get(b.id) ?? null;
          return {
            ...b,
            customer_name: customerMap.get(b.customer_id) || 'Member YUKU',
            activity_title: b.service_title_snapshot || categoryMap.get(b.activity_category_id) || 'Pendamping Aktivitas',
            report: rep
              ? {
                  id: rep.id,
                  category: rep.category,
                  description: rep.description,
                  status: rep.status,
                  created_at: rep.created_at,
                }
              : null,
          };
        });
      }

      setBookings(enrichedBookings);

      // 4. Fetch Payout Requests
      const { data: payoutRows, error: payoutErr } = await supabase
        .from('payout_requests')
        .select(`
          id,
          payout_number,
          amount,
          bank_name,
          bank_account_number,
          bank_account_holder_name,
          payout_status,
          payout_provider_ref,
          rejection_reason,
          created_at
        `)
        .eq('talent_id', userId)
        .order('created_at', { ascending: false });

      if (payoutErr) {
        console.warn('Gagal membaca riwayat payout:', payoutErr.message);
        setPayoutDataUnavailable(true);
        setDataLoadWarnings((current) => [...current, 'Riwayat pencairan belum berhasil dimuat. Total pencairan belum dapat dipastikan.']);
      }

      setPayouts((payoutRows as PayoutItem[]) || []);

      // 5. Fetch Talent Earnings Ledger
      const { data: earningRows, error: earningErr } = await supabase
        .from('talent_earnings')
        .select('id, booking_id, net_earning, allocated_payout_amount, paid_out_amount, status')
        .eq('talent_id', userId);

      if (earningErr) {
        console.warn('Gagal membaca data penghasilan talent:', earningErr.message);
        setFinancialDataUnavailable(true);
        setDataLoadWarnings((current) => [...current, 'Data penghasilan booking belum berhasil dimuat. Saldo belum dapat dipastikan.']);
      }

      setEarnings((earningRows as TalentEarningItem[]) || []);

      // 5a. Fetch Affiliate Earnings Ledger (only credited rewards are withdrawable)
      const { data: affiliateEarningRows, error: affiliateEarningErr } = await supabase
        .from('talent_affiliate_earnings')
        .select('id, reward_amount, allocated_payout_amount, paid_out_amount, status')
        .eq('talent_id', userId);

      if (affiliateEarningErr) {
        console.warn('Gagal membaca saldo Affiliate Talent:', affiliateEarningErr.message);
        setFinancialDataUnavailable(true);
        setDataLoadWarnings((current) => [...current, 'Data bonus Affiliate belum berhasil dimuat. Saldo belum dapat dipastikan.']);
      }

      setAffiliateEarnings((affiliateEarningRows as TalentAffiliateEarningItem[]) || []);

      // 6. Fetch Talent Availability Schedule
      const { data: availabilityRows, error: availabilityErr } = await supabase
        .from('talent_availability')
        .select('id, talent_id, day_of_week, specific_date, start_time, end_time, is_available, created_at')
        .eq('talent_id', userId)
        .order('day_of_week', { ascending: true, nullsFirst: false })
        .order('specific_date', { ascending: true, nullsFirst: false })
        .order('start_time', { ascending: true });

      if (availabilityErr) {
        console.warn('Gagal membaca jadwal ketersediaan talent:', availabilityErr.message);
        setDataLoadWarnings((current) => [...current, 'Jadwal ketersediaan belum berhasil dimuat.']);
      }

      setAvailabilitySlots((availabilityRows as TalentAvailabilityRow[]) || []);

      const [
        { data: serviceRows, error: serviceError },
        { data: categoryRows, error: categoryError },
        { data: nameRequests, error: nameRequestsError },
      ] = await Promise.all([
        supabase.rpc('talent_list_own_services'),
        supabase.from('activity_categories').select('id,title,is_active,is_online_available,is_offline_available').eq('is_active', true).order('title'),
        supabase.from('talent_identity_change_requests').select('id,field_name,old_value,requested_value,status,review_note,created_at').eq('talent_id', userId).order('created_at', { ascending: false }).limit(10),
      ]);
      if (serviceError) {
        console.warn('Gagal membaca layanan Talent:', serviceError.message);
        setDataLoadWarnings((current) => [...current, 'Daftar layanan belum berhasil dimuat.']);
      }
      setTalentServices(serviceRows || []);
      if (categoryError) {
        console.warn('Gagal membaca kategori layanan:', categoryError.message);
        setDataLoadWarnings((current) => [...current, 'Kategori layanan belum berhasil dimuat.']);
      }
      if (nameRequestsError) {
        console.warn('Gagal membaca permintaan perubahan identitas:', nameRequestsError.message);
        setDataLoadWarnings((current) => [...current, 'Riwayat perubahan identitas belum berhasil dimuat.']);
      }
      setServiceCategories(sortActivityCategories(categoryRows || []));
      setIdentityChangeRequests(nameRequests || []);
      setRequestedDisplayName(profData?.display_name || '');

      // 7. Fetch Referral Network, Referrer Relation, and Referral Rewards
      const { data: rpcReferrals, error: rpcReferralsErr } = await supabase.rpc('get_my_referral_network');
      if (!rpcReferralsErr && Array.isArray(rpcReferrals)) {
        setReferrals(rpcReferrals as ReferralNetworkItem[]);
      } else {
        const { data: rawReferrals, error: rawReferralsError } = await supabase
          .from('referral_relationships')
          .select('id, referee_talent_id, referral_code_used, is_active, created_at')
          .eq('referrer_id', userId)
          .order('created_at', { ascending: false });

        if (rawReferralsError) {
          console.warn('Gagal membaca jaringan referral:', rawReferralsError.message);
          setDataLoadWarnings((current) => [...current, 'Jaringan referral belum berhasil dimuat.']);
          setReferrals([]);
        } else if (rawReferrals && rawReferrals.length > 0) {
          const refereeIds = rawReferrals.map((r) => r.referee_talent_id);
          const { data: refereeProfiles } = await supabase
            .from('talent_profiles')
            .select('id, display_name, city')
            .in('id', refereeIds);
          const refProfileMap = new Map(
            (refereeProfiles || []).map((tp) => [tp.id, tp])
          );
          setReferrals(
            rawReferrals.map((r) => {
              const tp = refProfileMap.get(r.referee_talent_id);
              return {
                id: r.id,
                referee_talent_id: r.referee_talent_id,
                referee_name: tp?.display_name || 'Talent Terdaftar',
                referee_city: tp?.city || '-',
                referee_account_status: tp ? 'active' : 'pending_verification',
                referral_code_used: r.referral_code_used,
                is_active: r.is_active,
                created_at: r.created_at,
              };
            })
          );
        } else {
          setReferrals([]);
        }
      }

      const [
        { data: myRefData, error: myRefError },
        { data: rewardRows, error: rewardErr },
      ] = await Promise.all([
        supabase
          .from('referral_relationships')
          .select('id, referrer_id, referral_code_used, created_at')
          .eq('referee_talent_id', userId)
          .maybeSingle(),
        supabase
          .from('referral_rewards')
          .select(
            'id, referral_relationship_id, booking_id, platform_commission_base, reward_amount, status, credited_at, created_at'
          )
          .eq('referrer_id', userId)
          .order('created_at', { ascending: false }),
      ]);

      if (myRefError) {
        console.warn('Gagal membaca relasi referral pribadi:', myRefError.message);
        setDataLoadWarnings((current) => [...current, 'Informasi relasi kode referral belum berhasil dimuat.']);
      }
      setMyReferrer((myRefData as MyReferrerInfo | null) ?? null);
      if (rewardErr) {
        console.warn('Gagal membaca riwayat bonus referral:', rewardErr.message);
        setDataLoadWarnings((current) => [...current, 'Riwayat bonus referral belum berhasil dimuat.']);
      }
      setReferralRewards((rewardRows as ReferralRewardItem[]) || []);

      // 8. Fetch Talent Media Gallery & Voice Intro
      let { data: mediaRows, error: mediaErr } = await supabase
        .from('talent_media')
        .select('id, talent_id, media_type, media_url, storage_path, caption, sort_order, created_at, moderation_status, moderation_reason')
        .eq('talent_id', userId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });

      // Fail closed: do not treat legacy rows as approved when moderation schema is absent.

      if (mediaErr) {
        setMediaModerationAvailable(false);
        const msg = mediaErr.message.toLowerCase();
        if (msg.includes('talent_media') || msg.includes('does not exist') || msg.includes('schema cache')) {
          setMediaMigrationMissing(true);
        } else {
          console.warn('Gagal membaca galeri media talent:', mediaErr.message);
          setDataLoadWarnings((current) => [...current, 'Galeri media belum berhasil dimuat.']);
        }
        setMediaItems([]);
      } else {
        setMediaMigrationMissing(false);
        setMediaModerationAvailable(true);
        const ownMedia = (mediaRows || []) as TalentMediaRow[];
        const ownMediaWithSignedUrls = await Promise.all(ownMedia.map(async (item) => {
          if (!item.storage_path) return { ...item, media_url: '' };
          const { data: signedData, error: signedError } = await supabase.storage
            .from('talent-media')
            .createSignedUrl(item.storage_path, 1800);
          if (signedError || !signedData?.signedUrl) {
            console.warn('Gagal membuat URL media pribadi:', signedError?.message || item.id);
            setDataLoadWarnings((current) => current.includes('Sebagian media galeri tidak dapat ditampilkan.') ? current : [...current, 'Sebagian media galeri tidak dapat ditampilkan.']);
            return { ...item, media_url: '' };
          }
          return { ...item, media_url: signedData.signedUrl };
        }));
        setMediaItems(ownMediaWithSignedUrls as TalentMediaRow[]);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Terjadi kesalahan sistem saat memuat data dashboard.');
    } finally {
      setIsLoadingProfile(false);
      setIsLoadingData(false);
    }
  }, []);

  const currentUserId = currentUser?.id ?? null;

  // Akses dashboard mengikuti capability server, bukan hanya legacy single-role.
  // Ini menjaga akun Customer + Talent tetap dapat memakai kedua workspace.
  useEffect(() => {
    if (isCheckingAuth || !currentUserId || talentWorkspaceAvailable) return;
    if (role === 'admin') onNavigateRef.current('/admin');
    else if (accessSnapshot?.capabilities.talent?.status === 'pending_review') onNavigateRef.current('/status-pendaftaran-talent');
    else if (customerWorkspaceAvailable) onNavigateRef.current('/profil-saya');
    else if (accessSnapshot?.capabilities.professionalProvider) onNavigateRef.current('/daftar-jasa-profesional');
    else if (accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active')) onNavigateRef.current('/merchant-center');
  }, [isCheckingAuth, currentUserId, role, talentWorkspaceAvailable, customerWorkspaceAvailable, accessSnapshot]);

  useEffect(() => {
    if (isCheckingAuth) return;
    if (currentUserId && talentWorkspaceAvailable) {
      void loadDashboardData(currentUserId);
    } else {
      setIsLoadingProfile(false);
      setIsLoadingData(false);
    }
  }, [isCheckingAuth, currentUserId, talentWorkspaceAvailable, loadDashboardData]);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current !== null) {
        window.clearInterval(voiceTimerRef.current);
      }
      if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
        try {
          voiceRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (recordedVoiceUrl) {
        URL.revokeObjectURL(recordedVoiceUrl);
      }
    };
  }, [recordedVoiceUrl]);

  // Keep Admin approval and identity verification as separate statuses.
  const isKtpVerified =
    identity?.ktp_verification_status === 'verified' &&
    userAccount?.account_status === 'active' &&
    userAccount?.is_verified_18 === true;
  const activeApprovedServiceCount = talentServices.filter(
    (service) => service.approval_status === 'approved' && service.is_active
  ).length;
  const profileBasicsComplete = Boolean(
    profile?.avatar_url && profile?.headline?.trim() && profile?.bio?.trim() && profile?.city?.trim()
  );

  // Financial Calculations (derived from talent_earnings ledger)
  const completedBookings = bookings.filter((b) => b.status === 'completed');

  const availableBookingBalance = earnings
    .filter((e) => e.status === 'available_for_payout' || e.status === 'partially_paid_out')
    .reduce(
      (sum, e) =>
        sum +
        Math.max(
          0,
          Number(e.net_earning || 0) -
            Number(e.allocated_payout_amount || 0) -
            Number(e.paid_out_amount || 0)
        ),
      0
    );

  const availableAffiliateBalance = affiliateEarnings
    .filter((e) => e.status === 'available_for_payout' || e.status === 'partially_paid_out')
    .reduce(
      (sum, e) =>
        sum +
        Math.max(
          0,
          Number(e.reward_amount || 0) -
            Number(e.allocated_payout_amount || 0) -
            Number(e.paid_out_amount || 0)
        ),
      0
    );

  const availableBalance = Math.max(0, availableBookingBalance + availableAffiliateBalance);

  // Only active booking escrow is Talent income in process. Disputed cancellations
  // remain under Admin review and must not be presented as the Talent's held balance:
  // the retained customer funds can differ from the immutable original earning.
  const escrowBalance = earnings
    .filter((e) => e.status === 'held_in_escrow')
    .reduce((sum, e) => sum + Number(e.net_earning || 0), 0);

  const totalEarnedShare =
    earnings
      .filter(
        (e) =>
          e.status === 'available_for_payout' ||
          e.status === 'partially_paid_out' ||
          e.status === 'fully_paid_out'
      )
      .reduce((sum, e) => sum + Number(e.net_earning || 0), 0) +
    affiliateEarnings
      .filter(
        (e) =>
          e.status === 'available_for_payout' ||
          e.status === 'partially_paid_out' ||
          e.status === 'fully_paid_out'
      )
      .reduce((sum, e) => sum + Number(e.reward_amount || 0), 0);

  const totalPaidOut = payouts
    .filter((p) => p.payout_status === 'completed_provider_confirmed')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  // Filtered Bookings
  const filteredBookings = bookings.filter((b) => {
    if (bookingFilter === 'all') return true;
    return b.status === bookingFilter;
  });

  // Action: Accept Booking (paid_held_in_escrow -> confirmed_by_talent)
  const handleAcceptBooking = async (bookingId: string) => {
    if (!currentUser) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { data: confirmed, error } = await supabase.rpc('talent_confirm_booking', {
        p_booking_id: bookingId,
      });

      if (error) throw error;
      if (!confirmed) {
        throw new Error('Status booking tidak dapat dikonfirmasi atau data tidak ditemukan.');
      }

      setSuccessMessage('Pesanan berhasil Anda konfirmasi! Silakan periksa detail waktu dan lokasi pertemuan publik.');
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal mengonfirmasi pesanan: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Action: Start Booking Session (confirmed_by_talent -> in_progress)
  const handleStartBooking = async (booking: TalentBookingItem) => {
    if (!currentUser) return;
    const now = Date.now();
    const startAt = new Date(booking.start_time).getTime();
    const endAt = new Date(booking.end_time).getTime();
    if (now < startAt - 15 * 60 * 1000) {
      setErrorMessage('Sesi baru bisa dimulai maksimal 15 menit sebelum jadwal.');
      return;
    }
    if (now >= endAt) {
      setErrorMessage('Waktu booking sudah berakhir. Sesi tidak dapat dimulai.');
      return;
    }
    const bookingId = booking.id;
    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { data: started, error } = await supabase.rpc('talent_start_booking', {
        p_booking_id: bookingId,
      });

      if (error) throw error;
      if (!started) {
        throw new Error('Sesi booking tidak dapat dimulai atau data tidak ditemukan.');
      }

      setSuccessMessage('Sesi aktivitas dimulai! Pastikan pertemuan berlangsung di lokasi ruang publik yang aman.');
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal memulai sesi booking: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Action: Complete Booking (in_progress -> completed)
  const handleCompleteBooking = async (booking: TalentBookingItem) => {
    if (!currentUser) return;

    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { data: completionResult, error } = await supabase.rpc('confirm_booking_completion', {
        p_booking_id: booking.id,
      });

      if (error) throw error;
      if (!completionResult) {
        throw new Error('Konfirmasi penyelesaian sesi tidak berhasil diproses.');
      }

      setSuccessMessage(
        completionResult.completed
          ? `Sesi selesai setelah dikonfirmasi kedua pihak. Penghasilan ${formatRupiah(booking.talent_gross_share)} akan tersedia sesuai proses pelepasan escrow jika tidak ada sengketa.`
          : 'Konfirmasi penyelesaian Anda tercatat. Saldo akan diproses setelah Member juga mengonfirmasi sesi.'
      );
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal menyelesaikan sesi booking: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Action: Cancel Booking (paid_held_in_escrow | confirmed_by_talent -> cancelled_by_talent)
  const handleCancelBooking = async (bookingId: string, reason: string) => {
    if (!currentUser || !reason.trim()) return;

    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { data: cancellationResult, error } = await supabase.rpc('request_talent_cancellation', {
        p_booking_id: bookingId,
        p_reason: reason.trim(),
      });

      if (error) throw error;
      if (!cancellationResult?.refund_id) {
        throw new Error('Permintaan pembatalan dan refund tidak berhasil dibuat.');
      }

      setSuccessMessage(`Pembatalan dicatat dan permintaan refund penuh sebesar ${formatRupiah(Number(cancellationResult.refund_amount))} dibuat. Tim Finance harus memproses refund melalui provider sebelum dana dinyatakan kembali.`);
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal membatalkan pesanan: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Action: Submit Payout Request
  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (financialDataUnavailable || payoutDataUnavailable) {
      setErrorMessage('Data saldo atau riwayat pencairan belum berhasil dimuat. Muat ulang dashboard sebelum mengajukan pencairan.');
      return;
    }

    const amountNum = parseInt(payoutForm.amount, 10);
    if (isNaN(amountNum) || amountNum < 100000) {
      setErrorMessage('Nominal penarikan saldo minimal adalah Rp 100.000 (sesuai aturan platform YUKU).');
      return;
    }

    if (amountNum > availableBalance) {
      setErrorMessage(`Saldo tersedia Anda saat ini adalah ${formatRupiah(availableBalance)}. Anda tidak dapat mencairkan melebihi saldo tersedia.`);
      return;
    }

    if (!payoutForm.accountNumber.trim() || !payoutForm.holderName.trim()) {
      setErrorMessage('Harap lengkapi nomor rekening dan nama pemilik rekening secara valid.');
      return;
    }

    setIsSubmittingAction(true);
    setErrorMessage(null);

    try {
      const { error } = await supabase.rpc('request_talent_payout', {
        p_amount: amountNum,
        p_bank_name: payoutForm.bankName.trim(),
        p_bank_account_number: payoutForm.accountNumber.trim(),
        p_bank_account_holder_name: payoutForm.holderName.trim(),
        p_idempotency_key: payoutIdempotencyKey,
      });

      if (error) throw error;

      setIsPayoutModalOpen(false);
      setSuccessMessage(
        `Permintaan pencairan dana sebesar ${formatRupiah(amountNum)} berhasil diajukan! Tim Finance YUKU akan memverifikasi dan memproses transfer secara manual.`
      );
      setPayoutForm({
        amount: '150000',
        bankName: 'BCA',
        accountNumber: '',
        holderName: '',
      });
      setPayoutIdempotencyKey(crypto.randomUUID());
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal mengajukan pencairan saldo: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleRequestNewService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newServiceCategoryId) return;
    if (newServiceTitle.trim().length < 3 || newServiceTitle.trim().length > 80) { setErrorMessage('Nama layanan harus 3–80 karakter.'); return; }
    if (newServiceDescription.trim().length < 10 || newServiceDescription.trim().length > 500) { setErrorMessage('Deskripsi layanan harus 10–500 karakter.'); return; }
    setIsSubmittingAction(true); setErrorMessage(null);
    try {
      const { error } = await supabase.rpc('request_talent_service_custom', {
        p_activity_category_id: newServiceCategoryId,
        p_custom_title: newServiceTitle.trim(),
        p_custom_description: newServiceDescription.trim(),
        p_custom_rate_override: null,
      });
      if (error) throw error;
      setSuccessMessage('Pengajuan layanan terkirim dan menunggu persetujuan Admin.');
      setNewServiceCategoryId(''); setNewServiceTitle(''); setNewServiceDescription('');
      await loadDashboardData(currentUser.id);
    } catch (err: any) { setErrorMessage(err?.message || 'Gagal mengajukan layanan.'); }
    finally { setIsSubmittingAction(false); }
  };

  const handleToggleBookingAvailability = async () => {
    if (!currentUser || !profile) return;
    setIsSubmittingAction(true); setErrorMessage(null); setSuccessMessage(null);
    try {
      const nextAvailable = !profile.is_accepting_bookings;
      const { error } = await supabase.rpc('set_my_talent_booking_availability', { p_is_available: nextAvailable });
      if (error) throw error;
      setProfile({ ...profile, is_accepting_bookings: nextAvailable });
      setSuccessMessage(nextAvailable ? 'Profil kini tersedia untuk menerima booking.' : 'Profil disembunyikan dari daftar Talent yang siap menerima booking.');
    } catch (err: any) { setErrorMessage(err?.message || 'Gagal mengubah ketersediaan booking.'); }
    finally { setIsSubmittingAction(false); }
  };

  const handleUpdateTalentService = async (serviceId: string, active: boolean | null) => {
    setIsSubmittingAction(true); setErrorMessage(null);
    try {
      const { error } = await supabase.rpc('update_own_talent_service', {
        p_service_id: serviceId, p_is_active: active, p_custom_rate_override: null,
      });
      if (error) throw error;
      setSuccessMessage('Pengaturan layanan berhasil disimpan.');
      if (currentUser) await loadDashboardData(currentUser.id);
    } catch (err: any) { setErrorMessage(err?.message || 'Gagal memperbarui layanan.'); }
    finally { setIsSubmittingAction(false); }
  };

  const handleRequestDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedDisplayName.trim()) return;
    setIsSubmittingAction(true); setErrorMessage(null);
    try {
      const { error } = await supabase.rpc('request_talent_display_name', { p_requested_name: requestedDisplayName.trim() });
      if (error) throw error;
      setSuccessMessage('Permintaan perubahan nama dikirim untuk ditinjau Admin.');
      if (currentUser) await loadDashboardData(currentUser.id);
    } catch (err: any) { setErrorMessage(err?.message || 'Gagal mengajukan perubahan nama.'); }
    finally { setIsSubmittingAction(false); }
  };

  const handleSaveServiceLocation = async () => {
    if (!currentUser) return;
    if (!window.confirm('Pastikan Anda sedang berada di titik pertemuan PUBLIK (misalnya kafe, restoran, atau pusat perbelanjaan), bukan di rumah atau alamat pribadi. Simpan titik lokasi ini?')) return;
    if (!window.isSecureContext || !navigator.geolocation) {
      setLocationStatusMessage('GPS memerlukan browser yang mendukung lokasi dan koneksi aman (HTTPS).');
      return;
    }
    setIsSavingLocation(true);
    setLocationStatusMessage('Mengambil lokasi perangkat dengan akurasi tinggi...');
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy > 250) {
          throw new Error('Akurasi GPS masih terlalu rendah (lebih dari 250 meter). Aktifkan lokasi presisi dan coba lagi di area terbuka.');
        }
        const { error } = await supabase.rpc('save_talent_service_location', {
          p_latitude: position.coords.latitude,
          p_longitude: position.coords.longitude,
          p_radius_km: Number(locationRadius),
          p_location_label: locationLabel.trim() || null,
          p_is_active: true,
        });
        if (error) throw error;
        const updatedAt = new Date().toISOString();
        setServiceLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          radius_km: Number(locationRadius),
          location_label: locationLabel.trim() || null,
          is_active: true,
          updated_at: updatedAt,
        });
        setLocationStatusMessage('Titik publik tersimpan dan GPS aktif. Akurasi pengambilan sekitar ±' + Math.round(position.coords.accuracy) + ' meter.');
      } catch (err: any) {
        setLocationStatusMessage(err?.message || 'Gagal menyimpan titik layanan.');
      } finally {
        setIsSavingLocation(false);
      }
    }, (error) => {
      setLocationStatusMessage(error.code === 1 ? 'Izin lokasi ditolak. Izinkan akses lokasi presisi untuk melanjutkan.' : 'Lokasi tidak berhasil didapatkan. Coba lagi di area terbuka.');
      setIsSavingLocation(false);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  };

  const handleToggleServiceLocation = async () => {
    if (!serviceLocation) return;
    setIsSavingLocation(true);
    try {
      const nextActive = !serviceLocation.is_active;
      const { error } = await supabase.rpc('set_talent_location_active', { p_is_active: nextActive });
      if (error) throw error;
      setServiceLocation({ ...serviceLocation, is_active: nextActive });
      setLocationStatusMessage(nextActive ? 'Lokasi layanan diaktifkan.' : 'Lokasi layanan dinonaktifkan. Profil tetap tersedia melalui filter kota.');
    } catch (err: any) {
      setLocationStatusMessage(err?.message || 'Gagal mengubah status lokasi.');
    } finally {
      setIsSavingLocation(false);
    }
  };

  // Save the Talent avatar independently from rates and profile text fields.
  const handleProfileAvatarSave = async () => {
    if (!currentUser || !profileAvatarFile) return;

    if (profileAvatarFile.size > 10 * 1024 * 1024) {
      setErrorMessage('Ukuran foto profil maksimal 10 MB.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(profileAvatarFile.type)) {
      setErrorMessage('Format foto profil harus JPG, PNG, atau WebP.');
      return;
    }

    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    let newlyUploadedAvatarPath: string | null = null;
    try {
      const compressedAvatar = await compressProfileImage(profileAvatarFile);
      newlyUploadedAvatarPath = currentUser.id + '/avatar_' + Date.now() + '.webp';

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(newlyUploadedAvatarPath, compressedAvatar, { upsert: false, contentType: 'image/webp' });
      if (uploadError) throw new Error('Gagal mengunggah foto profil: ' + uploadError.message);

      const newAvatarUrl = supabase.storage.from('avatars').getPublicUrl(newlyUploadedAvatarPath).data.publicUrl;
      const { error: updateError } = await supabase
        .from('talent_profiles')
        .update({ avatar_url: newAvatarUrl, updated_at: new Date().toISOString() })
        .eq('id', currentUser.id);
      if (updateError) throw updateError;

      const savedAvatarPath = newlyUploadedAvatarPath;
      newlyUploadedAvatarPath = null;

      setProfile((current) => current ? { ...current, avatar_url: newAvatarUrl } : current);
      setProfileAvatarFile(null);
      setSuccessMessage('Foto profil Talent berhasil diperbarui!');

      if (profile?.avatar_url) {
        try {
          const oldUrl = new URL(profile.avatar_url);
          const marker = '/storage/v1/object/public/avatars/';
          const markerIndex = oldUrl.pathname.indexOf(marker);
          const oldPath = markerIndex >= 0
            ? decodeURIComponent(oldUrl.pathname.slice(markerIndex + marker.length))
            : '';
          if (oldPath.startsWith(currentUser.id + '/avatar_') && oldPath !== savedAvatarPath) {
            const { error: cleanupError } = await supabase.storage.from('avatars').remove([oldPath]);
            if (cleanupError) console.warn('YUKU: avatar Talent lama belum berhasil dibersihkan', cleanupError);
          }
        } catch (cleanupError) {
          console.warn('YUKU: gagal memproses pembersihan avatar Talent lama', cleanupError);
        }
      }

      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      if (newlyUploadedAvatarPath) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([newlyUploadedAvatarPath]);
        if (cleanupError) console.warn('YUKU: avatar Talent baru gagal dibersihkan setelah penyimpanan foto gagal', cleanupError);
      }
      setErrorMessage('Gagal memperbarui foto profil: ' + (err?.message || 'Terjadi kesalahan.'));
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Action: Update Profile Settings
  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const rateNum = profileForm.hourlyRate.trim() === '' ? NaN : Number(profileForm.hourlyRate);
    const minimumHoursNum = parseInt(profileForm.minimumBookingHours, 10);

    if (isNaN(rateNum) || rateNum < 50000) {
      setErrorMessage('Tarif per jam minimal adalah Rp 50.000.');
      return;
    }
    if (!Number.isInteger(minimumHoursNum) || minimumHoursNum < 1 || minimumHoursNum > 23) {
      setErrorMessage('Minimal durasi pemesanan harus 1–23 jam.');
      return;
    }

    if (profileAvatarFile) {
      if (profileAvatarFile.size > 10 * 1024 * 1024) {
        setErrorMessage('Ukuran foto profil maksimal 10 MB.');
        return;
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(profileAvatarFile.type)) {
        setErrorMessage('Format foto profil harus JPG, PNG, atau WebP.');
        return;
      }
    }

    setIsSubmittingAction(true);
    setErrorMessage(null);

    let newlyUploadedAvatarPath: string | null = null;
    try {
      let newAvatarUrl: string | undefined;
      if (profileAvatarFile) {
        const compressedAvatar = await compressProfileImage(profileAvatarFile);
        newlyUploadedAvatarPath = currentUser.id + '/avatar_' + Date.now() + '.webp';
        const { error: avatarErr } = await supabase.storage
          .from('avatars')
          .upload(newlyUploadedAvatarPath, compressedAvatar, { upsert: false, contentType: 'image/webp' });
        if (avatarErr) throw new Error('Gagal mengunggah foto profil: ' + avatarErr.message);
        newAvatarUrl = supabase.storage.from('avatars').getPublicUrl(newlyUploadedAvatarPath).data.publicUrl;
      }

      const { error } = await supabase
        .from('talent_profiles')
        .update({
          ...(newAvatarUrl ? { avatar_url: newAvatarUrl } : {}),
          hourly_rate: rateNum,
          online_chat_rate: rateNum,
          minimum_booking_hours: minimumHoursNum,
          headline: profileForm.headline.trim(),
          bio: profileForm.bio.trim(),
          city: profileForm.city.trim(),
          service_mode: profileForm.serviceMode,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentUser.id);

      if (error) throw error;

      // The database now references this object; never roll it back if a later refresh fails.
      const savedAvatarPath = newlyUploadedAvatarPath;
      newlyUploadedAvatarPath = null;
      if (savedAvatarPath && profile?.avatar_url) {
        try {
          const oldUrl = new URL(profile.avatar_url);
          const marker = '/storage/v1/object/public/avatars/';
          const markerIndex = oldUrl.pathname.indexOf(marker);
          const oldPath = markerIndex >= 0
            ? decodeURIComponent(oldUrl.pathname.slice(markerIndex + marker.length))
            : '';
          if (oldPath.startsWith(currentUser.id + '/avatar_') && oldPath !== savedAvatarPath) {
            const { error: cleanupError } = await supabase.storage.from('avatars').remove([oldPath]);
            if (cleanupError) console.warn('YUKU: avatar Talent lama belum berhasil dibersihkan', cleanupError);
          }
        } catch (cleanupError) {
          console.warn('YUKU: gagal memproses pembersihan avatar Talent lama', cleanupError);
        }
      }

      setIsEditProfileModalOpen(false);
      setProfileAvatarFile(null);
      setSuccessMessage('Profil dan tarif layanan Talent Anda berhasil diperbarui!');
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      if (newlyUploadedAvatarPath) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([newlyUploadedAvatarPath]);
        if (cleanupError) console.warn('YUKU: avatar Talent baru gagal dibersihkan setelah penyimpanan profil gagal', cleanupError);
      }
      setErrorMessage('Gagal memperbarui profil: ' + (err?.message || 'Terjadi kesalahan.'));
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const openReportModal = (booking: TalentBookingItem) => {
    setReportTarget(booking);
    setReportCategory('safety_concern');
    setReportDescription('');
    setReportError(null);
    setSuccessMessage(null);
  };

  const closeReportModal = () => {
    if (isSubmittingReport) return;
    setReportTarget(null);
    setReportError(null);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !reportTarget) return;

    const trimmedDesc = reportDescription.trim();
    if (trimmedDesc.length < 15) {
      setReportError('Mohon jelaskan kronologi kejadian minimal 15 karakter agar tim admin dapat menindaklanjuti.');
      return;
    }

    setIsSubmittingReport(true);
    setReportError(null);

    try {
      const { error } = await supabase.from('reports_complaints').insert({
        reporter_id: currentUser.id,
        reported_user_id: reportTarget.customer_id,
        booking_id: reportTarget.id,
        category: reportCategory,
        description: trimmedDesc,
      });

      if (error) throw error;

      const code = reportTarget.booking_code;
      setReportTarget(null);
      setSuccessMessage(`Laporan insiden untuk pesanan ${code} berhasil dikirim ke Tim Keamanan YUKU.`);
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setReportError(`Gagal mengirim laporan insiden: ${err?.message}`);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  // Action: Add Availability Slot
  const handleAddAvailabilitySlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!getIndonesiaTimezone(profile?.city)) {
      setErrorMessage('Lengkapi dan pilih kabupaten/kota layanan yang valid sebelum mengatur jadwal.');
      return;
    }

    if (availabilityForm.endTime <= availabilityForm.startTime) {
      setErrorMessage('Jam selesai harus lebih akhir dari jam mulai.');
      return;
    }

    if (availabilityForm.mode === 'specific' && !availabilityForm.specificDate) {
      setErrorMessage('Pilih tanggal spesifik terlebih dahulu.');
      return;
    }

    setIsSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const payload = {
        talent_id: currentUser.id,
        day_of_week: availabilityForm.mode === 'weekly' ? availabilityForm.dayOfWeek : null,
        specific_date: availabilityForm.mode === 'specific' ? availabilityForm.specificDate : null,
        start_time: `${availabilityForm.startTime}:00`,
        end_time: `${availabilityForm.endTime}:00`,
        is_available: availabilityForm.isAvailable,
      };

      const { error } = await supabase.from('talent_availability').insert(payload);
      if (error) throw error;

      setSuccessMessage('Slot jadwal ketersediaan berhasil ditambahkan.');
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal menambahkan slot jadwal: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleToggleAvailabilitySlot = async (slot: TalentAvailabilityRow) => {
    if (!currentUser) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase
        .from('talent_availability')
        .update({ is_available: !slot.is_available })
        .eq('id', slot.id)
        .eq('talent_id', currentUser.id);

      if (error) throw error;
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal mengubah status jadwal: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleDeleteAvailabilitySlot = async (slotId: string) => {
    if (!currentUser) return;
    const confirmed = window.confirm('Hapus slot jadwal ini? Member tidak lagi dapat memesan pada slot tersebut.');
    if (!confirmed) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase
        .from('talent_availability')
        .delete()
        .eq('id', slotId)
        .eq('talent_id', currentUser.id);

      if (error) throw error;
      setSuccessMessage('Slot jadwal ketersediaan berhasil dihapus.');
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal menghapus slot jadwal: ${err?.message}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const getReferralLink = () =>
    profile?.referral_code
      ? `${window.location.origin}/daftar-talent?ref=${encodeURIComponent(profile.referral_code)}`
      : '';

  const handleCopyReferral = async (type: 'code' | 'link') => {
    const code = profile?.referral_code;
    if (!code) return;
    const valueToCopy = type === 'code' ? code : getReferralLink();
    try {
      await navigator.clipboard.writeText(valueToCopy);
      setCopiedReferralField(type);
      setTimeout(() => {
        setCopiedReferralField((prev) => (prev === type ? null : prev));
      }, 2200);
    } catch {
      setErrorMessage('Gagal menyalin ke clipboard browser.');
    }
  };

  const handleShareReferralWhatsApp = () => {
    const code = profile?.referral_code;
    const link = getReferralLink();
    if (!code || !link) return;
    const message = `Yuk bergabung menjadi Talent YUKU! Daftar melalui tautan undangan saya: ${link} (Kode referral: ${code}). Real Friends. Real Moments.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const handleApplyReferralCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const normalized = referralInputCode.trim().toUpperCase();
    if (!normalized) {
      setErrorMessage('Masukkan kode referral Talent pengundang terlebih dahulu.');
      return;
    }

    setIsSubmittingReferral(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { data: rpcData, error } = await supabase.rpc('apply_talent_referral_code', {
        p_referral_code: normalized,
      });

      if (error) throw error;

      const referrerName =
        typeof rpcData === 'object' && rpcData !== null && 'referrer_name' in rpcData
          ? String((rpcData as Record<string, unknown>).referrer_name)
          : 'Talent YUKU';

      setReferralInputCode('');
      setSuccessMessage(`Kode referral ${normalized} berhasil ditautkan (pengundang: ${referrerName}).`);
      await loadDashboardData(currentUser.id);
    } catch (err: any) {
      setErrorMessage(`Gagal menautkan kode referral: ${err?.message}`);
    } finally {
      setIsSubmittingReferral(false);
    }
  };

  const stopVoiceStreamAndTimer = useCallback(() => {
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
    }
  }, []);

  const handleClearRecordedVoice = useCallback(() => {
    if (recordedVoiceUrl) {
      URL.revokeObjectURL(recordedVoiceUrl);
    }
    setRecordedVoiceBlob(null);
    setRecordedVoiceUrl(null);
    setRecordingSeconds(0);
  }, [recordedVoiceUrl]);

  const handleStopVoiceRecording = useCallback(() => {
    if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
      voiceRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
    stopVoiceStreamAndTimer();
  }, [stopVoiceStreamAndTimer]);

  const handleStartVoiceRecording = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    handleClearRecordedVoice();
    setMediaFile(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMessage('Browser Anda tidak mendukung rekam suara langsung. Silakan unggah file audio (.mp3, .wav, .m4a, atau .ogg).');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);

      voiceChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          voiceChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(voiceChunksRef.current, { type: blobType });
        if (blob.size > 0) {
          const previewUrl = URL.createObjectURL(blob);
          setRecordedVoiceBlob(blob);
          setRecordedVoiceUrl(previewUrl);
        }
        stopVoiceStreamAndTimer();
      };

      voiceRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);

      voiceTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            handleStopVoiceRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      stopVoiceStreamAndTimer();
      setErrorMessage(`Izin mikrofon ditolak atau tidak tersedia: ${err?.message || 'Periksa pengaturan mikrofon browser.'}`);
    }
  };

  const refreshTalentMediaSignedUrl = async (item: TalentMediaRow): Promise<boolean> => {
    if (!item.storage_path) return false;
    const { data, error } = await supabase.storage.from('talent-media').createSignedUrl(item.storage_path, 1800);
    if (error || !data?.signedUrl) return false;
    setMediaItems((current) => current.map((media) => media.id === item.id ? { ...media, media_url: data.signedUrl } : media));
    return true;
  };

  const handleTalentMediaUrlError = (item: TalentMediaRow, element: HTMLImageElement | HTMLMediaElement) => {
    if (element.dataset.urlRefreshAttempted === 'true') {
      if (element instanceof HTMLImageElement) element.style.display = 'none';
      return;
    }
    element.dataset.urlRefreshAttempted = 'true';
    void refreshTalentMediaSignedUrl(item).then((refreshed) => {
      if (!refreshed && element instanceof HTMLImageElement) element.style.display = 'none';
    });
  };

  const handleUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!mediaModerationAvailable) {
      setErrorMessage('Unggah media sementara dijeda sampai pembaruan keamanan galeri selesai diterapkan. Media lama tetap dapat dilihat.');
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);

    const existingCount = mediaItems.filter((item) => item.media_type === mediaType).length;
    const maxPerType: Record<TalentMediaType, number> = { photo: 8, video: 3, voice: 2 };
    const typeLabel: Record<TalentMediaType, string> = {
      photo: 'Foto',
      video: 'Video',
      voice: 'Voice Intro',
    };

    if (existingCount >= maxPerType[mediaType]) {
      setErrorMessage(`Maksimal ${maxPerType[mediaType]} ${typeLabel[mediaType]} per profil Talent. Hapus salah satu jika ingin mengganti.`);
      return;
    }

    let fileToUpload: File | Blob | null = mediaFile;
    let fileExt = 'bin';
    let contentType = mediaFile?.type || 'application/octet-stream';
    let rawFileName = mediaFile?.name || 'media';

    if (mediaType === 'voice' && !fileToUpload && recordedVoiceBlob) {
      fileToUpload = recordedVoiceBlob;
      contentType = recordedVoiceBlob.type || 'audio/webm';
      fileExt = contentType.includes('mp4') ? 'm4a' : contentType.includes('ogg') ? 'ogg' : 'webm';
      rawFileName = `voice-intro.${fileExt}`;
    }

    if (!fileToUpload) {
      setErrorMessage(
        mediaType === 'voice'
          ? 'Pilih file audio atau rekam suara langsung terlebih dahulu.'
          : `Pilih file ${typeLabel[mediaType].toLowerCase()} terlebih dahulu.`
      );
      return;
    }

    const maxBytes = mediaType === 'photo' ? 8 * 1024 * 1024 : mediaType === 'video' ? 50 * 1024 * 1024 : 15 * 1024 * 1024;
    if (fileToUpload.size === 0 || fileToUpload.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      setErrorMessage(`Ukuran file ${typeLabel[mediaType]} harus lebih dari 0 dan maksimal ${maxMb} MB.`);
      return;
    }

    const allowedTypes: Record<TalentMediaType, string[]> = {
      photo: ['image/jpeg', 'image/png', 'image/webp'],
      video: ['video/mp4', 'video/webm', 'video/quicktime'],
      voice: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/x-m4a'],
    };
    const normalizedType = (contentType || '').split(';')[0].trim().toLowerCase();
    if (!allowedTypes[mediaType].includes(normalizedType)) {
      setErrorMessage(mediaType === 'photo'
        ? 'Format foto harus JPG, PNG, atau WebP.'
        : mediaType === 'video'
        ? 'Format video harus MP4, WebM, atau MOV.'
        : 'Format audio harus MP3, WAV, OGG, WebM, atau M4A.');
      return;
    }

    if (mediaType === 'video' || mediaType === 'voice') {
      const previewUrl = URL.createObjectURL(fileToUpload);
      try {
        const duration = await new Promise<number>((resolve, reject) => {
          const mediaElement = document.createElement(mediaType === 'video' ? 'video' : 'audio');
          mediaElement.preload = 'metadata';
          mediaElement.onloadedmetadata = () => resolve(mediaElement.duration);
          mediaElement.onerror = () => reject(new Error('File tidak dapat dibaca. Pastikan format media valid.'));
          mediaElement.src = previewUrl;
        });
        const maxDuration = mediaType === 'video' ? 120 : 60;
        if (!Number.isFinite(duration) || duration <= 0 || duration > maxDuration) {
          setErrorMessage(`${typeLabel[mediaType]} maksimal ${maxDuration} detik.`);
          return;
        }
      } catch (metadataError) {
        setErrorMessage(metadataError instanceof Error ? metadataError.message : 'Media tidak dapat diperiksa.');
        return;
      } finally {
        URL.revokeObjectURL(previewUrl);
      }
    }

    if (mediaFile) {
      const parts = mediaFile.name.split('.');
      fileExt = parts.length > 1 ? parts.pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : 'bin';
      rawFileName = mediaFile.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || mediaType;
    } else {
      rawFileName = 'voice-intro';
    }
    contentType = normalizedType;

    const storagePath = `${currentUser.id}/${mediaType}/${Date.now()}-${rawFileName}.${fileExt}`;

    setIsUploadingMedia(true);
    try {
      const { error: uploadErr } = await supabase.storage
        .from('talent-media')
        .upload(storagePath, fileToUpload, {
          contentType,
          upsert: false,
        });

      if (uploadErr) {
        throw uploadErr;
      }

      // Keep the legacy media_url field populated for compatibility; the bucket is
      // private and all actual rendering uses a short-lived signed URL.
      const { data: { publicUrl } } = supabase.storage.from('talent-media').getPublicUrl(storagePath);
      const cleanCaption = mediaCaption.trim() || null;

      // Insert the media row first: the private Storage SELECT policy checks that
      // this exact object is registered to its owning Talent before signing it.
      const { data: insertedRow, error: insertErr } = await supabase
        .from('talent_media')
        .insert({
          talent_id: currentUser.id,
          media_type: mediaType,
          media_url: publicUrl,
          storage_path: storagePath,
          caption: cleanCaption,
          sort_order: existingCount,
        })
        .select('id, talent_id, media_type, media_url, storage_path, caption, sort_order, created_at, moderation_status, moderation_reason')
        .single();

      if (insertErr) {
        await supabase.storage.from('talent-media').remove([storagePath]);
        throw insertErr;
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from('talent-media')
        .createSignedUrl(storagePath, 1800);
      if (signedError || !signedData?.signedUrl) {
        await supabase.from('talent_media').delete().eq('id', insertedRow.id).eq('talent_id', currentUser.id);
        await supabase.storage.from('talent-media').remove([storagePath]);
        throw signedError || new Error('Gagal membuat pratinjau media.');
      }

      setMediaItems((prev) => [{ ...(insertedRow as TalentMediaRow), media_url: signedData.signedUrl }, ...prev]);
      setMediaFile(null);
      setMediaCaption('');
      handleClearRecordedVoice();
      if (mediaFileInputRef.current) {
        mediaFileInputRef.current.value = '';
      }
      setSuccessMessage(`${typeLabel[mediaType]} berhasil diunggah dan sedang menunggu persetujuan Admin sebelum tampil di profil publik.`);
    } catch (err: any) {
      setErrorMessage(`Gagal mengunggah ${typeLabel[mediaType].toLowerCase()}. Periksa koneksi internet dan coba lagi.`);
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleDeleteMedia = async (item: TalentMediaRow) => {
    if (!currentUser) return;
    setDeletingMediaId(item.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      // Remove the private object first; keep its moderation row if Storage rejects deletion.
      if (item.storage_path) {
        const { error: storageError } = await supabase.storage.from('talent-media').remove([item.storage_path]);
        if (storageError) throw new Error('File media gagal dihapus: ' + storageError.message);
      }

      const { error: deleteErr } = await supabase
        .from('talent_media')
        .delete()
        .eq('id', item.id)
        .eq('talent_id', currentUser.id);

      if (deleteErr) {
        throw new Error('File media sudah dihapus, tetapi data galeri gagal dihapus: ' + deleteErr.message + '. Muat ulang halaman.');
      }

      setMediaItems((prev) => prev.filter((m) => m.id !== item.id));
      setConfirmDeleteMediaId(null);
      setSuccessMessage('Media berhasil dihapus dari galeri profil Anda.');
    } catch (err: any) {
      setErrorMessage(`Gagal menghapus media: ${err?.message}`);
    } finally {
      setDeletingMediaId(null);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="py-24 text-center space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#6819C8] mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Memverifikasi sesi akun Talent...</p>
      </div>
    );
  }

  // Not Logged In View
  if (!currentUser) {
    return (
      <div className="py-20 bg-[#F7F7F8]">
        <div className="max-w-md mx-auto px-4 text-center space-y-5 bg-white p-8 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="w-14 h-14 bg-[#F7F7F8] text-[#6819C8] rounded-full flex items-center justify-center mx-auto">
            <User className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Masuk ke Dashboard Talent</h1>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Silakan login dengan akun Talent Anda untuk mengelola jadwal, menerima pesanan, dan mencairkan penghasilan.
            </p>
          </div>
          <div className="pt-2 flex flex-col gap-2.5">
            <button
              onClick={() => onNavigate('/login')}
              className="w-full py-3 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer transition-colors"
            >
              Masuk Sekarang
            </button>
            <button
              onClick={() => onNavigate('/daftar-talent')}
              className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl cursor-pointer transition-colors"
            >
              Belum Menjadi Talent? Daftar di Sini
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Capability Talent yang disetujui memberi akses meski legacy role utama adalah Customer.
  if (!talentWorkspaceAvailable) {
    return (
      <div className="py-20 bg-[#F7F7F8]">
        <div className="max-w-md mx-auto px-4 text-center space-y-5 bg-white p-8 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="w-14 h-14 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Akses Dashboard Talent Terbatas</h1>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {role === null
                ? 'Peran akun belum dapat diverifikasi. Silakan kembali ke Beranda atau hubungi Bantuan YUKU.'
                : 'Halaman ini hanya tersedia untuk akun dengan peran Talent.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(role === 'admin' ? '/admin' : customerWorkspaceAvailable ? '/profil-saya' : accessSnapshot?.capabilities.professionalProvider ? '/daftar-jasa-profesional' : accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active') ? '/merchant-center' : '/')}
            className="w-full py-3 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer transition-colors"
          >
            {role === 'admin' ? 'Buka Admin' : customerWorkspaceAvailable ? 'Buka Profil Saya' : accessSnapshot?.capabilities.professionalProvider ? 'Buka Pengajuan Profesional' : accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active') ? 'Buka Merchant Center' : 'Kembali ke Beranda'}
          </button>
        </div>
      </div>
    );
  }

  // Logged in user without talent profile
  if (!isLoadingProfile && !profile) {
    return (
      <div className="py-20 bg-[#F7F7F8]">
        <div className="max-w-lg mx-auto px-4 text-center space-y-6 bg-white p-8 rounded-2xl border border-purple-200 shadow-sm">
          <div className="w-16 h-16 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
            <Sparkles className="w-8 h-8" />
          </div>
          <div>
            <span className="text-xs font-bold text-[#6819C8] uppercase tracking-wider block mb-1">
              Akun Member Terdeteksi
            </span>
            <h1 className="text-2xl font-black text-slate-900">
              Anda Belum Terdaftar Sebagai Talent
            </h1>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Halo, <strong>{currentUser.email}</strong>. Akun Anda saat ini terdaftar sebagai Member. Dapatkan penghasilan dari aktivitas sosial positif dengan mendaftarkan diri sebagai Talent YUKU.
            </p>
          </div>
          <div className="p-4 bg-purple-50 rounded-xl text-left text-xs text-purple-900 border border-purple-100 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#6819C8]" />
              <span>Keuntungan Menjadi Talent YUKU</span>
            </div>
            <ul className="text-[11px] text-[#53169D] space-y-1 list-disc list-inside">
              <li>Mendapatkan 80% bagi hasil langsung dari setiap sesi aktivitas.</li>
              <li>Pertemuan 100% aman dan hanya diizinkan di ruang publik terbuka.</li>
              <li>Jadwal fleksibel yang dapat Anda tentukan sendiri sesuka hati.</li>
            </ul>
          </div>
          <button
            onClick={() => onNavigate('/daftar-talent')}
            className="w-full py-3.5 bg-[#6819C8] hover:bg-[#5F17B7] text-white font-bold text-xs rounded-xl shadow-md cursor-pointer transition-all"
          >
            Ajukan Profil Talent Saya Sekarang
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="yuku-talent-dashboard relative isolate w-full min-w-0 min-h-screen overflow-x-hidden bg-[var(--yuku-canvas)] pb-[calc(8rem+env(safe-area-inset-bottom,0px))] pt-2 sm:py-7">
      {pendingProfileAvatarFile && <PhotoCropEditor file={pendingProfileAvatarFile} title="Atur Foto Profil Talent" onCancel={() => setPendingProfileAvatarFile(null)} onApply={(cropped) => { setProfileAvatarFile(cropped); setPendingProfileAvatarFile(null); }} />}
      {pendingGalleryPhotoFile && <PhotoCropEditor file={pendingGalleryPhotoFile} title="Atur Foto Galeri" aspectRatio={4 / 5} onCancel={() => setPendingGalleryPhotoFile(null)} onApply={(cropped) => { setMediaFile(cropped); setPendingGalleryPhotoFile(null); }} />}
      <div className="mx-auto w-full max-w-screen-2xl min-w-0 space-y-3 px-3 sm:space-y-6 sm:px-6 lg:px-10">
        {/* Top Notification Alerts */}
        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="font-medium">{errorMessage}</p>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-500 hover:text-rose-700 font-bold"
            >
              ×
            </button>
          </div>
        )}

        {successMessage && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <p className="font-medium">{successMessage}</p>
            </div>
            <button
              onClick={() => setSuccessMessage(null)}
              className="text-emerald-500 hover:text-emerald-700 font-bold"
            >
              ×
            </button>
          </div>
        )}

        <div className="yuku-talent-dashboard-heading flex items-start justify-between gap-3 px-1 pt-0">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight text-[#5B13A6] sm:text-2xl">Dashboard Talent</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">Ringkasan aktivitas, pesanan, dan penghasilan Anda.</p>
          </div>
        </div>

        {/* Talent Profile: compact, Android-first hierarchy */}
        <section className="yuku-talent-legacy-profile min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-3xl sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-2xl border border-purple-100 bg-slate-50 sm:h-20 sm:w-20">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={profile.display_name} className="h-full w-full object-cover" />
              ) : (
                <User className="m-auto h-8 w-8 text-purple-400" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-base font-extrabold leading-tight text-slate-950 sm:text-xl">
                {profile?.display_name || 'Talent YUKU'}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {talentApprovalStatus === 'approved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800"><CheckCircle2 className="h-3 w-3" />{talentApprovalLabel}</span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">{talentApprovalLabel}</span>
                )}
                {isKtpVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-800">
                    <ShieldCheck className="h-3 w-3" /> KTP Terverifikasi 18+
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                    KTP: {identity?.ktp_verification_status === 'pending_review' ? 'Menunggu pemeriksaan' : identity?.ktp_verification_status === 'rejected' ? 'Perlu diperbaiki' : 'Belum terverifikasi'}
                  </span>
                )}
              </div>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                {profile?.headline || 'Teman pendamping ramah & menyenangkan'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <span className={`inline-flex min-w-0 items-center gap-2 text-xs font-bold ${profile?.is_accepting_bookings ? 'text-emerald-800' : 'text-slate-600'}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${profile?.is_accepting_bookings ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              {profile?.is_accepting_bookings ? 'Tersedia menerima booking' : 'Tidak menerima booking'}
            </span>
            <button
              type="button"
              onClick={handleToggleBookingAvailability}
              disabled={isSubmittingAction || !profile}
              className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-purple-200 bg-white px-3 py-2 text-[11px] font-bold text-[#5B13A6] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmittingAction ? 'Menyimpan...' : profile?.is_accepting_bookings ? 'Jeda Booking' : 'Aktifkan Booking'}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-100 bg-white py-2.5">
            <div className="min-w-0 px-2">
              <p className="truncate text-[10px] font-medium text-slate-500">Lokasi layanan</p>
              <p className="mt-1 flex items-center gap-1 text-xs font-bold text-slate-800">
                <MapPin className="h-3 w-3 shrink-0 text-[#6819C8]" />
                <span className="truncate">{profile?.city || 'Belum diatur'}</span>
              </p>
            </div>
            <div className="min-w-0 px-2">
              <p className="truncate text-[10px] font-medium text-slate-500">Tarif / jam</p>
              <p className="mt-1 truncate text-xs font-extrabold text-slate-900">
                {profile?.hourly_rate != null ? formatRupiah(profile.hourly_rate) : 'Belum diatur'}
              </p>
            </div>
            <div className="min-w-0 px-2">
              <p className="truncate text-[10px] font-medium text-slate-500">Total selesai</p>
              <p className="mt-1 truncate text-xs font-extrabold text-slate-900">
                {profile?.completed_hours != null ? `${profile.completed_hours} jam` : '—'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditProfileModalOpen(true)}
              disabled={isLoadingData || profileDataUnavailable}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-3 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#53169D] disabled:opacity-50"
            >
              <Settings className="h-4 w-4" />
              Ubah Tarif & Bio
            </button>
            <button
              type="button"
              onClick={() => currentUser && loadDashboardData(currentUser.id)}
              disabled={isLoadingData}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-purple-100 bg-purple-50 text-[#5B13A6] disabled:opacity-50"
              title="Perbarui data"
              aria-label="Perbarui data dashboard"
            >
              <RefreshCw className={`h-4 w-4 ${isLoadingData ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {/* Balance is a separate, immediately visible section under the profile */}
        <section className="yuku-talent-legacy-balance flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-100 bg-white p-3 shadow-sm sm:p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500">SALDO SIAP DICAIRKAN</p>
            <p className="mt-1 break-words text-xl font-black leading-tight tracking-tight text-[#5B13A6] tabular-nums">
              {financialDataUnavailable ? 'Belum tersedia' : formatRupiah(availableBalance)}
            </p>
            <p className="mt-1 text-[10px] text-slate-500">Mengikuti data pencairan aktual.</p>
          </div>
          <button
            type="button"
            onClick={() => setIsPayoutModalOpen(true)}
            disabled={financialDataUnavailable || payoutDataUnavailable || availableBalance < 100000 || talentPayoutDestinationStatus !== 'verified'}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-[#6819C8] px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Tarik Saldo
          </button>
        </section>

        {/* Data loading warnings: never present failed financial reads as a zero balance */}
        {dataLoadWarnings.length > 0 && (
          <div role="status" aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="min-w-0">
                <p className="font-bold">Sebagian data dashboard belum tersedia</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {dataLoadWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
                <button type="button" onClick={() => currentUser && loadDashboardData(currentUser.id)} disabled={isLoadingData} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 font-bold text-[#53169D] ring-1 ring-amber-200 disabled:opacity-50">
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
                  Coba muat ulang
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Shared mobile Talent dashboard overview for Android and mobile web. */}
        {activeTab === 'overview' && (
        <section className={`yuku-talent-android-overview space-y-2 ${mobileDashboardView === 'content' ? 'hidden' : ''}`} aria-label="Ringkasan Dashboard Talent">
          <div className="flex items-center gap-2.5 rounded-2xl border border-purple-100 bg-white p-2.5 shadow-sm">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-purple-100 bg-purple-50">
              {profile?.avatar_url ? <img src={profile.avatar_url} alt={profile.display_name} className="h-full w-full object-cover" /> : <User className="m-auto mt-5 h-8 w-8 text-[#6819C8]" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-base font-extrabold text-slate-950">{profile?.display_name || 'Talent YUKU'}</h1>
                {talentApprovalStatus === 'approved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800"><CheckCircle2 className="h-3 w-3" />{talentApprovalLabel}</span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">{talentApprovalLabel}</span>
                )}
              </div>
              <div className="mt-1">
                {isKtpVerified ? <span className="rounded-full bg-purple-100 px-2 py-1 text-[10px] font-bold text-purple-800"><ShieldCheck className="mr-1 inline h-3 w-3" />KTP Terverifikasi 18+</span> : <span className="text-[10px] font-semibold text-amber-700">KTP: {identity?.ktp_verification_status === 'pending_review' ? 'Menunggu pemeriksaan' : identity?.ktp_verification_status === 'rejected' ? 'Perlu diperbaiki' : 'Belum terverifikasi'}</span>}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{profile?.headline || 'Teman pendamping ramah & menyenangkan'}</p>
              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-slate-700"><MapPin className="h-3.5 w-3.5 shrink-0 text-[#6819C8]" />{profile?.city || 'Lokasi belum diatur'}</p>
            </div>
            <button type="button" onClick={() => openDashboardTab('profile')} aria-label="Pengaturan Talent" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-purple-100 bg-white text-[#6819C8]"><Settings className="h-5 w-5" /></button>
          </div>

          <div className="grid min-h-[68px] grid-cols-3 items-center divide-x divide-purple-100 rounded-2xl border border-purple-100 bg-white py-2 text-center shadow-sm">
            <div className="px-1"><strong className="block text-[18px] font-black leading-tight text-[#7024C9] tabular-nums">{bookingsDataUnavailable ? '—' : completedBookings.length}</strong><span className="mt-1 block text-[12px] leading-tight text-slate-500">Total Selesai</span></div>
            <div className="px-1"><strong className="block text-[18px] font-black leading-tight text-slate-950 tabular-nums">{profile?.completed_hours ?? '—'}</strong><span className="mt-1 block text-[12px] leading-tight text-slate-500">Jam</span></div>
            <div className="px-1"><strong className="block text-[20px] font-black leading-tight text-slate-950 tabular-nums">{bookingsDataUnavailable ? '—' : bookings.length}</strong><span className="mt-1 block text-[12px] leading-tight text-slate-500">Pesanan</span></div>
          </div>

          <button type="button" onClick={() => setIsEditProfileModalOpen(true)} disabled={isLoadingData || profileDataUnavailable} className="yuku-talent-hourly-banner flex w-full items-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#7024C9] via-[#6B20C8] to-[#4D12A8] px-3 py-2.5 text-left text-white shadow-md disabled:opacity-60">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20"><Clock className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-white/85">Tarif per Jam</span><strong className="mt-0.5 block text-lg font-black">{profile?.hourly_rate != null ? formatRupiah(profile.hourly_rate) : 'Belum diatur'} <span className="text-xs font-medium">/ jam</span></strong></span>
            <span className="rounded-lg bg-white px-2 py-1.5 text-[10px] font-bold leading-tight text-[#53169D]">{profile?.is_accepting_bookings ? '● Tersedia menerima booking' : 'Booking dijeda'}</span>
            <ChevronRight className="h-5 w-5 shrink-0" />
          </button>

          <section className="yuku-talent-finance-card rounded-2xl border border-purple-100 bg-white p-2.5 shadow-[0_6px_18px_-16px_rgba(76,29,149,.25)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-[#7024C9]"><CreditCard className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-slate-900">Keuangan</h2>
                  <p className="text-[11px] text-slate-500">Ringkasan saldo dan pendapatan</p>
                </div>
              </div>
              <button type="button" onClick={() => setIsPayoutModalOpen(true)} disabled={financialDataUnavailable || payoutDataUnavailable || availableBalance < 100000 || talentPayoutDestinationStatus !== 'verified'} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-[#7024C9] px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">
                Tarik Saldo <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 rounded-xl bg-[#F8F4FC] p-2">
              <span className="block text-xs font-semibold text-slate-500">Saldo siap dicairkan</span>
              <strong className="mt-1 block break-words text-[clamp(1.2rem,5vw,1.3rem)] font-black leading-tight tracking-tight text-[#7024C9] tabular-nums">{financialDataUnavailable ? '—' : formatRupiah(availableBalance)}</strong>
              <span className="mt-1 block text-[11px] leading-snug text-slate-500">Minimum pencairan Rp100.000.</span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <div className="min-w-0 rounded-xl border border-slate-100 p-2">
                <span className="block text-[11px] font-semibold leading-snug text-slate-500">Total Pendapatan</span>
                <strong className="mt-1 block break-words text-base font-extrabold leading-tight text-slate-900 tabular-nums">{financialDataUnavailable ? '—' : formatRupiah(totalEarnedShare)}</strong>
                <span className="mt-1 block text-[10px] leading-snug text-slate-500">Dari {bookingsDataUnavailable ? '—' : completedBookings.length} order selesai</span>
              </div>
              <div className="min-w-0 rounded-xl border border-slate-100 p-2">
                <span className="block text-[11px] font-semibold leading-snug text-slate-500">Dana dalam proses</span>
                <strong className="mt-1 block break-words text-base font-extrabold leading-tight text-slate-900 tabular-nums">{financialDataUnavailable ? '—' : formatRupiah(escrowBalance)}</strong>
                <span className="mt-1 block text-[10px] leading-snug text-slate-500">Dana pesanan yang masih ditahan</span>
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px]">
              <span className="text-slate-500">Total dicairkan</span>
              <strong className="font-bold text-emerald-700 tabular-nums">{payoutDataUnavailable ? '—' : formatRupiah(totalPaidOut)}</strong>
            </div>
          </section>

          <button type="button" onClick={() => { openDashboardTab('bookings'); setBookingFilter('paid_held_in_escrow'); }} className="flex w-full items-center gap-2 rounded-2xl border border-purple-100 bg-white px-2.5 py-2 text-left shadow-sm transition-colors hover:bg-purple-50/50">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-[#7024C9]"><AlertCircle className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <strong className="block text-sm font-extrabold text-slate-900">Perlu Tanggapan</strong>
              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">Reservasi yang menunggu persetujuan</span>
            </span>
            <strong className="text-[18px] font-black text-[#7024C9] tabular-nums">{bookingsDataUnavailable ? '—' : bookings.filter((b) => b.status === 'paid_held_in_escrow').length}</strong>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#7024C9]" />
          </button>

          <div className="grid grid-cols-4 gap-x-1.5 gap-y-2 rounded-2xl border border-purple-100 bg-[#FCFAFE] p-2">
            {[
              { label: 'Ubah Tarif & Bio', icon: <Settings className="h-5 w-5" />, action: () => setIsEditProfileModalOpen(true), tone: 'purple' },
              { label: profile?.is_accepting_bookings ? 'Jeda Booking' : 'Aktifkan Booking', icon: <Clock className="h-5 w-5" />, action: handleToggleBookingAvailability, tone: 'green' },
              { label: 'Galeri', icon: <ImageIcon className="h-5 w-5" />, action: () => openDashboardTab('media'), tone: 'pink' },
              { label: 'Pesanan', icon: <Calendar className="h-5 w-5" />, action: () => openDashboardTab('bookings'), tone: 'blue' },
              { label: 'Jadwal Hari Ini', icon: <Clock className="h-5 w-5" />, action: () => openDashboardTab('availability'), tone: 'orange' },
              { label: 'Pendapatan', icon: <TrendingUp className="h-5 w-5" />, action: () => openDashboardTab('payouts'), tone: 'teal' },
              { label: 'Pengaturan', icon: <Settings className="h-5 w-5" />, action: () => openDashboardTab('profile'), tone: 'slate' },
              { label: 'Layanan', icon: <Sparkles className="h-5 w-5" />, action: () => openDashboardTab('services'), tone: 'violet' },
            ].map((item) => (
              <button key={item.label} type="button" onClick={item.action} className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-purple-100 bg-white px-1 py-1.5 text-center shadow-[0_3px_10px_-10px_rgba(76,29,149,.3)] transition-transform active:scale-[.98]">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7024C9] text-white shadow-sm">{item.icon}</span>
                <span className="min-h-6 w-full whitespace-normal text-[10px] font-semibold leading-tight text-slate-800 [overflow-wrap:normal]">{item.label}</span>
              </button>
            ))}
          </div>

          <button type="button" onClick={() => { openDashboardTab('bookings'); setBookingFilter('confirmed_by_talent'); }} className="flex w-full items-center justify-between rounded-xl border border-purple-100 bg-[#F8F4FC] px-3 py-2 text-left text-xs shadow-sm">
            <span className="font-semibold text-slate-700">Jadwal terkonfirmasi</span>
            <span className="font-extrabold text-[#6819C8] tabular-nums">{bookingsDataUnavailable ? '—' : bookings.filter((b) => b.status === 'confirmed_by_talent').length} <ChevronRight className="inline h-3.5 w-3.5" /></span>
          </button>

          <button type="button" onClick={() => setIsEditProfileModalOpen(true)} className="flex w-full items-center gap-2.5 rounded-2xl border border-purple-100 bg-white p-2.5 text-left shadow-sm">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-[#6819C8]"><FileCheck className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1"><strong className="block text-sm text-slate-900">Bio</strong><span className="mt-1 block line-clamp-2 text-xs text-slate-500">{profile?.bio || profile?.headline || 'Tambahkan bio agar Member mengenal Anda.'}</span></span>
            <span className="text-xs font-bold text-[#6819C8]">Edit <ChevronRight className="inline h-4 w-4" /></span>
          </button>

          {/* Safety commitments remain in the dedicated Keamanan tab; avoid a duplicate overview card. */}

        </section>

        )}

        {activeTab !== 'overview' && (
          <button
            type="button"
            onClick={() => openDashboardTab('overview')}
            className="hidden max-[767px]:inline-flex min-h-10 items-center gap-2 self-start rounded-xl border border-purple-100 bg-white px-3 py-2 text-xs font-bold text-[#6819C8] shadow-sm"
          >
            <ArrowRight className="h-3.5 w-3.5 rotate-180" />
            Kembali ke Ringkasan
          </button>
        )}

        {/* 4 Financial & Operational Metric Cards */}
        <div className="yuku-talent-mobile-metrics grid min-w-0 grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {/* Card 2: Total Akumulasi Pendapatan & Dana pesanan yang masih ditahan */}
          <div className="min-w-0 rounded-[16px] border border-slate-100 bg-white p-2.5 shadow-[0_10px_28px_-22px_rgba(76,29,149,0.2)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-500 uppercase">Total Pendapatan</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg sm:text-2xl font-black text-slate-900 tabular-nums break-words">
              {financialDataUnavailable ? 'Belum tersedia' : formatRupiah(totalEarnedShare)}
            </div>
            <p className="text-[11px] leading-snug text-slate-500 mt-1 line-clamp-3">
              {bookingsDataUnavailable ? 'Data pesanan belum tersedia.' : `Akumulasi dari ${completedBookings.length} order yang telah selesai.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <div className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md font-medium inline-block">
                Sudah Dicairkan: {payoutDataUnavailable ? 'Belum tersedia' : formatRupiah(totalPaidOut)}
              </div>
              <div className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-md font-medium inline-block">
                Dana pesanan yang masih ditahan: {financialDataUnavailable ? 'Belum tersedia' : formatRupiah(escrowBalance)}
              </div>
            </div>
          </div>

          {/* Card 3: Pesanan Menunggu Konfirmasi */}
          <div className="min-w-0 rounded-[18px] border border-white/90 bg-white p-2.5 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-500 uppercase">Perlu Tanggapan</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-lg sm:text-2xl font-black text-amber-600 tabular-nums">
              {bookingsDataUnavailable ? '—' : bookings.filter((b) => b.status === 'paid_held_in_escrow').length}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Permintaan reservasi Member menunggu persetujuan Anda.
            </p>
            <button
              onClick={() => {
                openDashboardTab('bookings', 'paid_held_in_escrow');
              }}
              className="mt-2 text-[11px] text-[#6819C8] font-bold hover:underline inline-flex items-center gap-1"
            >
              <span>Tinjau pesanan masuk</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 4: Jadwal Aktif Mendatang */}
          <div className="min-w-0 rounded-[20px] border border-white/90 bg-white p-3 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-500 uppercase">Jadwal Terkonfirmasi</span>
              <Calendar className="w-4 h-4 text-[#6819C8]" />
            </div>
            <div className="text-lg sm:text-2xl font-black text-purple-900 tabular-nums">
              {bookingsDataUnavailable ? '—' : bookings.filter((b) => b.status === 'confirmed_by_talent').length}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Pertemuan terjadwal yang siap dilaksanakan di tempat publik.
            </p>
            <button
              onClick={() => {
                openDashboardTab('bookings', 'confirmed_by_talent');
              }}
              className="mt-3 text-xs text-[#6819C8] font-bold hover:underline inline-flex items-center gap-1"
            >
              <span>Lihat jadwal aktif</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Approved Talent: show setup guidance only while setup is incomplete */}
        {(!profileBasicsComplete || activeApprovedServiceCount === 0 || availabilitySlots.length === 0) &&
          !dataLoadWarnings.some((warning) => warning.includes('Daftar layanan') || warning.includes('Jadwal ketersediaan')) && (
        <section className="rounded-[22px] border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-purple-50 p-3 shadow-sm sm:rounded-[26px] sm:p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6819C8] text-white">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">Selamat! Pendaftaran Talent kamu sudah disetujui Admin.</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Akun Talent sudah disetujui. Agar Member bisa menemukan dan memesan layananmu, pastikan layanan sudah disetujui dan aktif, lalu atur jadwal ketersediaan.
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button type="button" onClick={() => openDashboardTab('services')} className="flex min-h-[64px] items-center gap-2.5 rounded-xl border border-white bg-white p-2.5 text-left shadow-xs transition hover:border-purple-200 hover:bg-white">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#6819C8] text-white`}>
                {activeApprovedServiceCount > 0 ? <CheckCircle2 className="h-4 w-4" /> : <Settings className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <strong className="block text-xs text-slate-900">1. Layanan</strong>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{activeApprovedServiceCount > 0 ? `${activeApprovedServiceCount} layanan aktif & disetujui` : 'Ajukan layanan dan tunggu persetujuan Admin'}</span>
              </span>
              <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
            </button>
            <button type="button" onClick={() => openDashboardTab('availability')} className="flex min-h-[76px] items-center gap-3 rounded-xl border border-white bg-white p-3 text-left shadow-xs transition hover:border-purple-200 hover:bg-white">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#6819C8] text-white`}>
                {availabilitySlots.length > 0 ? <CheckCircle2 className="h-4 w-4" /> : <Calendar className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <strong className="block text-xs text-slate-900">2. Jadwal</strong>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{availabilitySlots.length > 0 ? `${availabilitySlots.length} jadwal tersimpan` : 'Atur hari dan jam kamu tersedia'}</span>
              </span>
              <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
            </button>
            <button type="button" onClick={() => setIsEditProfileModalOpen(true)} className="flex min-h-[76px] items-center gap-3 rounded-xl border border-white bg-white p-3 text-left shadow-xs transition hover:border-purple-200 hover:bg-white">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#6819C8] text-white`}>
                {profileBasicsComplete ? <CheckCircle2 className="h-4 w-4" /> : <User className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <strong className="block text-xs text-slate-900">3. Profil</strong>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{profileBasicsComplete ? 'Foto dan deskripsi profil terisi' : 'Lengkapi foto, headline, dan bio'}</span>
              </span>
              <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </div>
          <p className="mt-2 rounded-xl bg-white/80 px-3 py-2 text-[10px] leading-relaxed text-slate-500">
            Catatan: persetujuan akun Talent berbeda dari persetujuan setiap layanan. Layanan baru hanya bisa dipesan setelah statusnya <strong>Disetujui · Aktif</strong>.
          </p>
        </section>
        )}

        {/* Navigasi dikelompokkan agar sepuluh fitur Talent mudah ditemukan di layar HP. */}
        {(() => {
          const groups = [
            { id: 'operasional', label: 'Operasional', items: [
              { id: 'overview', label: 'Ringkasan', icon: <LayoutDashboard className="h-4 w-4" /> },
              { id: 'bookings', label: 'Pesanan', icon: <Calendar className="h-4 w-4" /> },
              { id: 'availability', label: 'Jadwal', icon: <Clock className="h-4 w-4" /> },
              { id: 'services', label: 'Layanan', icon: <Settings className="h-4 w-4" /> },
            ] },
            { id: 'profil', label: 'Profil & Area', items: [
              { id: 'profile', label: 'Profil', icon: <User className="h-4 w-4" /> },
              { id: 'media', label: 'Galeri', icon: <ImageIcon className="h-4 w-4" /> },
              { id: 'location', label: 'Area Layanan', icon: <MapPin className="h-4 w-4" /> },
            ] },
            { id: 'pengelolaan', label: 'Pendapatan & Akun', items: [
              { id: 'payouts', label: 'Pendapatan', icon: <DollarSign className="h-4 w-4" /> },
              { id: 'referral', label: 'Referral', icon: <Gift className="h-4 w-4" /> },
              { id: 'safety', label: 'Keamanan', icon: <ShieldCheck className="h-4 w-4" /> },
            ] },
          ];
          const activeGroup = groups.find((group) => group.items.some((item) => item.id === activeTab)) || groups[0];
          return (
            <nav aria-label="Menu Dashboard Talent" className="yuku-talent-legacy-tabs sticky top-2 z-20 rounded-xl border border-slate-200 bg-white p-2 shadow-sm lg:top-[88px]">
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Kelompok menu Talent">
                {groups.map((group) => (
                  <button key={group.id} type="button" onClick={() => openDashboardTab(group.items[0].id as typeof activeTab)}
                    aria-pressed={activeGroup.id === group.id}
                    className={`min-h-10 rounded-lg px-2 py-2 text-[10px] font-bold leading-tight transition-colors sm:text-xs ${activeGroup.id === group.id ? 'bg-[#F1E9FA] text-[#53169D]' : 'text-slate-600 hover:bg-slate-50'}`}>
                    {group.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-1 overflow-x-auto overscroll-x-contain border-t border-slate-100 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {activeGroup.items.map((item) => (
                  <button key={item.id} type="button" onClick={() => openDashboardTab(item.id as typeof activeTab)}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    className={`flex min-h-11 min-w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold transition-colors sm:min-w-[92px] sm:flex-row sm:text-xs ${activeTab === item.id ? 'bg-[#6819C8] text-white shadow-sm' : 'text-slate-600 hover:bg-purple-50'}`}>
                    {item.icon}<span className="whitespace-nowrap">{item.label}</span>
                  </button>
                ))}
              </div>
            </nav>
          );
        })()}

        {activeTab === 'profile' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">Pengaturan Profil</h2>
            <p className="mt-1 text-xs text-slate-500">Kelola informasi dan fitur pendukung akun Talent dari satu tempat.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { id: 'media', label: 'Galeri Profil', detail: 'Foto dan video' },
                { id: 'location', label: 'Area Layanan', detail: 'Lokasi dan radius' },
                { id: 'payouts', label: 'Penghasilan', detail: 'Penarikan dan riwayat' },
                { id: 'referral', label: 'Referral', detail: 'Undang teman' },
                { id: 'safety', label: 'Keamanan', detail: 'Perlindungan akun' },
              ].map((item) => (
                <button key={item.id} type="button" onClick={() => openDashboardTab(item.id as typeof activeTab)}
                  className="min-h-[68px] rounded-xl border border-slate-100 bg-slate-50 p-3 text-left transition hover:border-purple-200 hover:bg-purple-50">
                  <span className="block text-xs font-bold text-slate-800">{item.label}</span>
                  <span className="mt-1 block text-[10px] text-slate-500">{item.detail}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setIsEditProfileModalOpen(true)} className="mt-3 min-h-11 w-full rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Ubah Data Profil</button>
          </section>
        )}

        {activeTab === 'location' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Lokasi Layanan & GPS</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">Tentukan titik layanan atau area pertemuan publik, bukan alamat rumah pribadi. Member hanya akan melihat perkiraan jarak, bukan koordinat Anda.</p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              <label className="text-xs font-semibold text-slate-700">
                Nama titik layanan (opsional)
                <input value={locationLabel} onChange={(e) => setLocationLabel(e.target.value)} maxLength={100} placeholder="Contoh: Area Botani Square" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Radius layanan
                <select value={locationRadius} onChange={(e) => setLocationRadius(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal">
                  <option value="5">5 km</option><option value="10">10 km</option><option value="20">20 km</option>
                </select>
              </label>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              {serviceLocation ? <>
                {(() => {
                  const isStale = Boolean(serviceLocation.updated_at) && Date.now() - new Date(serviceLocation.updated_at as string).getTime() > 90 * 24 * 60 * 60 * 1000;
                  return <>
                    Status: <strong className={serviceLocation.is_active && !isStale ? 'text-emerald-700' : 'text-amber-700'}>{serviceLocation.is_active ? (isStale ? 'GPS Aktif · Perlu diperbarui' : 'GPS Aktif') : 'GPS Nonaktif'}</strong>
                    <span className="block mt-1">Titik layanan: {serviceLocation.location_label || 'Titik publik tersimpan'}</span>
                    <span className="block mt-1">Radius tersimpan: {serviceLocation.radius_km} km</span>
                    {serviceLocation.updated_at && <span className="block mt-1">Diperbarui: {new Date(serviceLocation.updated_at).toLocaleString('id-ID')}</span>}
                    {isStale && <span className="mt-2 block font-semibold text-amber-700">Lokasi lebih dari 90 hari tidak ditampilkan dalam pencarian GPS. Simpan ulang dari titik publik untuk mengaktifkannya kembali.</span>}
                  </>;
                })()}
              </> : 'Belum ada titik layanan yang disimpan.'}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" onClick={handleSaveServiceLocation} disabled={isSavingLocation} className="min-h-11 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{isSavingLocation ? 'Memproses...' : 'Gunakan Lokasi Saya & Aktifkan'}</button>
              {serviceLocation && <button type="button" onClick={handleToggleServiceLocation} disabled={isSavingLocation} className="min-h-11 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50">{serviceLocation.is_active ? 'Nonaktifkan GPS' : 'Aktifkan GPS'}</button>}
            </div>
            {locationStatusMessage && <p role="status" aria-live="polite" className="text-xs text-slate-600">{locationStatusMessage}</p>}
            <p className="text-[11px] leading-relaxed text-slate-500">Catatan: menonaktifkan GPS hanya mengeluarkan Anda dari pencarian berdasarkan jarak. Profil dan pencarian berdasarkan kota tetap tersedia.</p>
          </section>
        )}

        {/* TAB 1: BOOKING MANAGEMENT */}
        {activeTab === 'bookings' && (
          <div className={`space-y-4 ${mobileDashboardView === 'overview' ? 'max-[767px]:hidden' : ''}`}>
            {/* Filter Sub-nav */}
            <div className="yuku-talent-booking-filters flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-semibold mr-1">Filter:</span>
              {[
                { label: 'Semua', val: 'all' },
                { label: 'Menunggu Pembayaran', val: 'pending_payment' },
                { label: 'Dibayar (Perlu Konfirmasi)', val: 'paid_held_in_escrow' },
                { label: 'Terkonfirmasi', val: 'confirmed_by_talent' },
                { label: 'Sedang Berlangsung', val: 'in_progress' },
                { label: 'Selesai', val: 'completed' },
                { label: 'Dalam Sengketa', val: 'disputed_hold' },
                { label: 'Dibatalkan Member', val: 'cancelled_by_customer' },
                { label: 'Dibatalkan Talent', val: 'cancelled_by_talent' },
                { label: 'Refund', val: 'refunded' },
                { label: 'Kedaluwarsa', val: 'expired' },
              ].map((f) => (
                <button
                  key={f.val}
                  onClick={() => setBookingFilter(f.val as BookingStatusFilter)}
                  className={`px-3.5 py-2 rounded-full border text-xs font-semibold cursor-pointer transition-all duration-200 ${
                    bookingFilter === f.val
                      ? 'bg-[#6819C8] text-white border-purple-700 font-bold shadow-[0_6px_16px_-8px_rgba(76,29,149,0.55)]'
                      : 'bg-white text-slate-600 border-white shadow-[0_4px_14px_-10px_rgba(30,9,56,0.28)] hover:bg-white hover:border-purple-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {isLoadingData ? (
              <div className="py-12 bg-white rounded-2xl border border-slate-200/80 text-center space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#6819C8] mx-auto" />
                <p className="text-xs text-slate-500">Memuat daftar pesanan...</p>
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="yuku-talent-empty-state py-12 bg-white rounded-2xl border border-slate-200/80 text-center space-y-3 p-6">
                <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
                <h3 className="text-sm font-bold text-slate-800">
                  {bookingsDataUnavailable ? 'Daftar Pesanan Belum Tersedia' : 'Tidak Ada Pesanan Pada Kategori Ini'}
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {bookingsDataUnavailable
                    ? 'Data pesanan gagal dimuat. Coba muat ulang dashboard sebelum menyimpulkan belum ada pesanan.'
                    : 'Belum ada permintaan booking dengan status tersebut. Pastikan profil Anda sudah diatur ke status aktif agar Member dapat menemukan Anda di katalog publik.'}
                </p>
                {bookingsDataUnavailable && (
                  <button type="button" onClick={() => currentUser && loadDashboardData(currentUser.id)} disabled={isLoadingData} className="min-h-10 rounded-xl bg-[#6819C8] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                    {isLoadingData ? 'Memuat...' : 'Muat Ulang Pesanan'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredBookings.map((b) => {
                  const startDate = new Date(b.start_time);
                  const isUpcoming = startDate.getTime() > Date.now();

                  return (
                    <div
                      key={b.id}
                      className="bg-white rounded-[26px] border border-white p-5 shadow-[0_14px_34px_rgba(76,29,149,0.09)] ring-1 ring-slate-200/80 transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(76,29,149,0.13)] space-y-4"
                    >
                      {/* Top Row: Code, Status & Compensation */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs bg-purple-50 text-purple-900 px-2.5 py-1 rounded-md border border-purple-100">
                            {b.booking_code}
                          </span>
                          <span className="text-xs text-slate-500">
                            Aktivitas: <strong className="text-slate-800">{b.activity_title}</strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                              Kompensasi Anda (80%)
                            </span>
                            <span className="text-base font-black text-emerald-700 tabular-nums">
                              {formatRupiah(b.talent_gross_share || 0)}
                            </span>
                          </div>

                          {/* Status Badge */}
                          {b.status === 'pending_payment' ? (
                            <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-lg flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Menunggu Pembayaran</span>
                            </span>
                          ) : b.status === 'paid_held_in_escrow' ? (
                            <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-lg flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Dibayar (Menunggu Konfirmasi)</span>
                            </span>
                          ) : b.status === 'confirmed_by_talent' ? (
                            <span className="px-2.5 py-1 bg-[#F7F7F8] text-purple-900 text-xs font-bold rounded-lg flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Terkonfirmasi</span>
                            </span>
                          ) : b.status === 'in_progress' ? (
                            <span className="px-2.5 py-1 bg-[#F7F7F8] text-purple-900 text-xs font-bold rounded-lg flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Sedang Berlangsung</span>
                            </span>
                          ) : b.status === 'completed' ? (
                            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-lg flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Sesi Selesai</span>
                            </span>
                          ) : b.status === 'disputed_hold' ? (
                            <span className="px-2.5 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-lg flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Dalam Sengketa (Hold)</span>
                            </span>
                          ) : b.status === 'cancelled_by_customer' ? (
                            <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Dibatalkan Member</span>
                            </span>
                          ) : b.status === 'cancelled_by_talent' ? (
                            <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Dibatalkan Talent</span>
                            </span>
                          ) : b.status === 'refunded' ? (
                            <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg flex items-center gap-1">
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Dana Dikembalikan</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>{b.status === 'expired' ? 'Kedaluwarsa' : `Status: ${b.status.replace(/_/g, ' ')}`}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {b.status === 'paid_held_in_escrow' && (
                        <BookingConfirmationCountdown bookingId={b.id} />
                      )}

                      {/* Middle: Details Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600">
                        <div className="space-y-1">
                          <span className="text-slate-400 font-semibold block text-[11px]">Member:</span>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-[#6819C8]" />
                            <span>{b.customer_name}</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-slate-400 font-semibold block text-[11px]">Jadwal & Durasi:</span>
                          <div className="font-medium text-slate-900 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              {talentTimezone ? `${formatZonedDateTime(b.start_time, talentTimezone)} ${talentTimeLabel}` : 'Zona waktu layanan belum terverifikasi'} ({b.duration_hours} Jam)
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-slate-400 font-semibold block text-[11px]">Lokasi Ruang Publik:</span>
                          <div className="font-medium text-slate-900 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">
                              {b.meeting_location_name} {b.meeting_location_address ? `(${b.meeting_location_address})` : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      {b.activity_note?.trim() && (
                        <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3 text-xs text-slate-700">
                          <p className="mb-1 font-bold text-purple-900">Catatan Kegiatan dari Customer</p>
                          <p className="whitespace-pre-wrap break-words">{b.activity_note}</p>
                        </div>
                      )}

                      {b.cancellation_reason && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900">
                          <strong>Alasan Pembatalan:</strong> {b.cancellation_reason}
                        </div>
                      )}

                      {/* Bottom Action Buttons for Talent */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-3">
                          {['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => setChatTargetBooking(b)}
                              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-[#F7F7F8] text-purple-900 border border-purple-200 text-xs font-bold transition-colors cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-[#6819C8]" />
                              <span>Chat Member</span>
                            </button>
                          )}

                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              b.meeting_location_name + ' ' + (b.meeting_location_address || '')
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="min-h-11 text-[11px] text-[#6819C8] font-semibold hover:underline flex items-center gap-2"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Buka Peta Lokasi di Google Maps</span>
                          </a>

                          {!b.report && ['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => openReportModal(b)}
                              className="min-h-11 text-[11px] text-slate-500 hover:text-rose-700 font-semibold inline-flex items-center gap-2 cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Laporkan Insiden</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {b.status === 'pending_payment' && (
                            <span className="text-xs font-medium text-amber-700">
                              Menunggu pembayaran Member
                            </span>
                          )}

                          {b.status === 'paid_held_in_escrow' && (
                            new Date(b.start_time).getTime() > Date.now() ? (
                              <>
                                <button
                                  onClick={() => { setCancellationReason('Jadwal berhalangan mendesak'); setCancellationTarget(b); }}
                                  disabled={isSubmittingAction}
                                  className="min-h-11 px-3 py-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                                >
                                  Tolak
                                </button>
                                <button
                                  onClick={() => handleAcceptBooking(b.id)}
                                  disabled={isSubmittingAction}
                                  className="min-h-11 px-4 py-2 bg-[#6819C8] hover:bg-[#53169D] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Terima & Konfirmasi</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-xs font-semibold text-amber-700">Waktu sesi telah dimulai/terlewat. Silakan ajukan laporan insiden ke Admin.</span>
                            )
                          )}

                          {b.status === 'confirmed_by_talent' && (
                            <>
                              {new Date(b.start_time).getTime() > Date.now() && (
                                <button
                                  onClick={() => { setCancellationReason('Jadwal berhalangan mendesak'); setCancellationTarget(b); }}
                                  disabled={isSubmittingAction}
                                  className="min-h-11 px-3 py-2 text-xs text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
                                >
                                  Batalkan Jadwal
                                </button>
                              )}
                              {Date.now() < new Date(b.start_time).getTime() - 15 * 60 * 1000 ? (
                                <span className="text-xs font-semibold text-slate-500">Tombol mulai tersedia 15 menit sebelum jadwal.</span>
                              ) : Date.now() < new Date(b.end_time).getTime() ? (
                                <button
                                  onClick={() => handleStartBooking(b)}
                                  disabled={isSubmittingAction}
                                  className="px-4 py-1.5 bg-[#6819C8] hover:bg-[#53169D] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Mulai Sesi</span>
                                </button>
                              ) : (
                                <span className="text-xs font-semibold text-amber-700">Waktu sesi telah berakhir. Silakan ajukan laporan insiden ke Admin.</span>
                              )}
                            </>
                          )}

                          {b.status === 'in_progress' && !b.talent_completed_at && (
                            <button
                              onClick={() => setCompletionTarget(b)}
                              disabled={isSubmittingAction}
                              className="min-h-11 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Konfirmasi Sesi Selesai</span>
                            </button>
                          )}
                          {b.status === 'in_progress' && b.talent_completed_at && (
                            <span className="text-xs font-semibold text-amber-700">Menunggu konfirmasi Member</span>
                          )}
                        </div>
                      </div>

                      {b.report && (() => {
                        const statusMeta = getReportStatusMeta(b.report.status);
                        return (
                          <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-1 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                                <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                                <span>Laporan Anda: {getReportCategoryLabel(b.report.category)}</span>
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.badgeClass}`}>
                                {statusMeta.label}
                              </span>
                            </div>
                            <p className="text-slate-700">{b.report.description}</p>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AVAILABILITY SCHEDULE MANAGEMENT */}
        {activeTab === 'availability' && (
          <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-12 lg:gap-6">
            {/* Form Add Schedule */}
            <div className="lg:col-span-5 bg-white p-4 sm:p-6 rounded-2xl sm:rounded-[28px] border border-white shadow-[0_14px_36px_rgba(76,29,149,0.09)] ring-1 ring-slate-200/80 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Tambah Slot Ketersediaan
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur hari dan jam yang benar-benar tersedia. Member hanya bisa memesan di dalam jadwal ini.
                </p>
              </div>

              <form onSubmit={handleAddAvailabilitySlot} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl font-bold">
                  <button
                    type="button"
                    onClick={() => setAvailabilityForm({ ...availabilityForm, mode: 'weekly' })}
                    className={`py-2 rounded-lg transition-colors cursor-pointer ${
                      availabilityForm.mode === 'weekly'
                        ? 'bg-white text-purple-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rutin Mingguan
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvailabilityForm({ ...availabilityForm, mode: 'specific' })}
                    className={`py-2 rounded-lg transition-colors cursor-pointer ${
                      availabilityForm.mode === 'specific'
                        ? 'bg-white text-purple-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tanggal Khusus
                  </button>
                </div>

                {availabilityForm.mode === 'weekly' ? (
                  <div>
                    <label htmlFor="avail-day" className="block font-bold text-slate-700 mb-1">
                      Hari *
                    </label>
                    <div className="relative">
                      <button
                        id="avail-day"
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={availabilityPickerOpen === 'day'}
                        aria-controls="avail-day-options"
                        onClick={() => setAvailabilityPickerOpen((open) => open === 'day' ? null : 'day')}
                        className="flex min-h-12 w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-sm font-semibold text-slate-900 transition-colors hover:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-200"
                      >
                        <span>{getDayOfWeekLabel(availabilityForm.dayOfWeek)}</span>
                        <ChevronRight className={`h-4 w-4 text-slate-500 transition-transform ${availabilityPickerOpen === 'day' ? 'rotate-90' : 'rotate-0'}`} />
                      </button>
                      {availabilityPickerOpen === 'day' && (
                        <div id="avail-day-options" role="listbox" aria-label="Pilih hari" className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm sm:grid-cols-3">
                          {DAY_OF_WEEK_OPTIONS.map((day) => (
                            <button
                              key={day.value}
                              type="button"
                              role="option"
                              aria-selected={availabilityForm.dayOfWeek === day.value}
                              onClick={() => {
                                setAvailabilityForm((current) => ({ ...current, dayOfWeek: day.value }));
                                setAvailabilityPickerOpen(null);
                              }}
                              className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                                availabilityForm.dayOfWeek === day.value
                                  ? 'border-purple-600 bg-purple-50 text-purple-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-purple-300'
                              }`}
                            >
                              {day.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="avail-date" className="block font-bold text-slate-700 mb-1">
                      Tanggal Spesifik *
                    </label>
                    <TalentAvailabilityDatePicker
                      value={availabilityForm.specificDate}
                      minDate={minimumAvailabilityDate}
                      onChange={(specificDate) =>
                        setAvailabilityForm((current) => ({ ...current, specificDate }))
                      }
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="avail-start" className="block font-bold text-slate-700 mb-1">
                      Jam Mulai ({talentTimeLabel}) *
                    </label>
                    <input
                      id="avail-start"
                      type="time"
                      step={900}
                      required
                      style={{ colorScheme: 'light' }}
                      value={availabilityForm.startTime}
                      onChange={(e) =>
                        setAvailabilityForm({ ...availabilityForm, startTime: e.target.value })
                      }
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="avail-end" className="block font-bold text-slate-700 mb-1">
                      Jam Selesai ({talentTimeLabel}) *
                    </label>
                    <input
                      id="avail-end"
                      type="time"
                      step={900}
                      required
                      style={{ colorScheme: 'light' }}
                      value={availabilityForm.endTime}
                      onChange={(e) =>
                        setAvailabilityForm({ ...availabilityForm, endTime: e.target.value })
                      }
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Status Ketersediaan
                  </label>
                  <div className="space-y-2">
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={availabilityPickerOpen === 'status'}
                      aria-controls="avail-status-options"
                      onClick={() => setAvailabilityPickerOpen((open) => open === 'status' ? null : 'status')}
                      className="flex min-h-12 w-full items-center justify-between rounded-xl border border-purple-300 bg-slate-50 px-3.5 py-3 text-left text-sm font-semibold text-slate-900 transition-colors hover:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-200"
                    >
                      <span>{availabilityForm.isAvailable ? 'Tersedia untuk Dipesan' : 'Tandai Tidak Tersedia / Libur'}</span>
                      <ChevronRight className={`h-4 w-4 text-slate-500 transition-transform ${availabilityPickerOpen === 'status' ? 'rotate-90' : 'rotate-0'}`} />
                    </button>
                    {availabilityPickerOpen === 'status' && (
                      <div id="avail-status-options" role="listbox" aria-label="Pilih status ketersediaan" className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                        <button
                          type="button"
                          role="option"
                          aria-selected={availabilityForm.isAvailable}
                          onClick={() => {
                            setAvailabilityForm((current) => ({ ...current, isAvailable: true }));
                            setAvailabilityPickerOpen(null);
                          }}
                          className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            availabilityForm.isAvailable
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                          }`}
                        >
                          Tersedia untuk Dipesan
                        </button>
                        <button
                          type="button"
                          role="option"
                          aria-selected={!availabilityForm.isAvailable}
                          onClick={() => {
                            setAvailabilityForm((current) => ({ ...current, isAvailable: false }));
                            setAvailabilityPickerOpen(null);
                          }}
                          className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            !availabilityForm.isAvailable
                              ? 'border-slate-400 bg-slate-100 text-slate-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                          }`}
                        >
                          Tandai Tidak Tersedia / Libur
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingAction}
                  className="w-full py-2.5 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold rounded-xl shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Simpan Slot Jadwal</span>
                </button>
              </form>
            </div>

            {/* Existing Slots List */}
            <div className="lg:col-span-7 bg-white p-4 sm:p-6 rounded-2xl sm:rounded-[28px] border border-white shadow-[0_14px_36px_rgba(76,29,149,0.09)] ring-1 ring-slate-200/80 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Daftar Jadwal Aktif Anda
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Member hanya dapat memesan pada jam yang Anda tandai tersedia. Tanggal khusus akan mengesampingkan jadwal mingguan.
                  </p>
                </div>
              </div>

              {availabilitySlots.length === 0 ? (
                <div className="py-10 px-4 rounded-xl bg-slate-50 border border-slate-200/70 text-center space-y-1.5">
                  <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Belum Ada Jadwal Terdaftar</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Belum ada jadwal khusus. Untuk saat ini, Member masih dapat mengajukan booking pada waktu mendatang. Tambahkan jadwal rutin mingguan atau tanggal khusus jika ingin membatasi jam pemesanan.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {availabilitySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">
                            {slot.specific_date
                              ? new Date(`${slot.specific_date}T00:00:00`).toLocaleDateString('id-ID', {
                                  weekday: 'long',
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : `Setiap Hari ${getDayOfWeekLabel(slot.day_of_week)}`}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F7F7F8] text-purple-900 font-bold text-[10px]">
                            {slot.specific_date ? 'Tanggal Khusus' : 'Rutin Mingguan'}
                          </span>
                        </div>
                        <p className="text-slate-600 font-mono">
                          {formatTimeShort(slot.start_time)} – {formatTimeShort(slot.end_time)} {talentTimeLabel}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleAvailabilitySlot(slot)}
                          disabled={isSubmittingAction}
                          className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                            slot.is_available
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200'
                              : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                          }`}
                        >
                          {slot.is_available ? 'Tersedia' : 'Libur'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAvailabilitySlot(slot.id)}
                          disabled={isSubmittingAction}
                          aria-label="Hapus slot jadwal"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: GALERI FOTO, VIDEO & VOICE INTRO */}
        {activeTab === 'services' && (
          <div className="space-y-3 sm:space-y-4">
            <div className="rounded-2xl border border-purple-100 bg-white p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F7F8] text-[#6819C8]">
                  <Settings className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Kelola layanan kamu</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Pilih layanan yang ingin kamu tawarkan. Layanan baru akan diperiksa Admin sebelum bisa dilihat dan dipesan Member.
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-white bg-white p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-900">{talentServices.filter((s) => s.approval_status === 'approved' && s.is_active).length}</div>
                  <div className="text-[10px] font-medium text-slate-500">Aktif</div>
                </div>
                <div className="rounded-xl border border-white bg-white p-3 text-center">
                  <div className="text-lg font-extrabold text-amber-600">{talentServices.filter((s) => s.approval_status === 'pending').length}</div>
                  <div className="text-[10px] font-medium text-slate-500">Menunggu</div>
                </div>
                <div className="rounded-xl border border-white bg-white p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-700">{talentServices.length}</div>
                  <div className="text-[10px] font-medium text-slate-500">Total</div>
                </div>
              </div>
            </div>

            <form onSubmit={handleRequestNewService} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6819C8] text-white">
                  <Plus className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tambah layanan versi kamu</h3>
                  <p className="text-[11px] text-slate-500">Pilih kategori YUKU, lalu tulis nama dan detail layanan yang kamu tawarkan.</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="talent-service-category" className="block text-xs font-semibold text-slate-700">Kategori layanan</label>
                <select
                  id="talent-service-category"
                  required
                  value={newServiceCategoryId}
                  onChange={(e) => setNewServiceCategoryId(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                >
                  <option value="">Pilih kategori layanan</option>
                  {serviceCategories.filter((c) => {
                    if (c.is_active === false) return false;
                    if (profileForm.serviceMode === 'Online Only') return c.is_online_available === true;
                    if (profileForm.serviceMode === 'Offline Only') return c.is_offline_available === true;
                    return c.is_online_available === true || c.is_offline_available === true;
                  }).map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">Kamu boleh menyediakan layanan di beberapa kategori. Profilmu akan muncul pada kategori yang memiliki minimal satu layanan aktif dan disetujui Admin. Kamu juga boleh membuat beberapa layanan berbeda dalam kategori yang sama.</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="talent-service-title" className="block text-xs font-semibold text-slate-700">Nama layanan</label>
                <input id="talent-service-title" required minLength={3} maxLength={80} value={newServiceTitle} onChange={(e) => setNewServiceTitle(e.target.value)} placeholder="Contoh: Teman city walk dan eksplorasi kuliner" className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100" />
                <p className="text-[11px] text-slate-500">3–80 karakter. Tulis secara spesifik apa yang kamu tawarkan.</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="talent-service-description" className="block text-xs font-semibold text-slate-700">Deskripsi layanan</label>
                <textarea id="talent-service-description" required minLength={10} maxLength={500} rows={3} value={newServiceDescription} onChange={(e) => setNewServiceDescription(e.target.value)} placeholder="Jelaskan aktivitas, cakupan pendampingan, dan hal yang termasuk dalam layanan." className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100" />
                <p className="text-[11px] text-slate-500">10–500 karakter. Hindari klaim keahlian profesional jika layananmu berupa Paid Companion.</p>
              </div>

              <div className="space-y-1.5">
                <p className="rounded-xl bg-purple-50 px-3 py-2 text-xs text-purple-800">Semua layanan menggunakan satu tarif per jam yang kamu atur di profil. Biaya transportasi, tiket, dan makanan dibayar terpisah oleh Member.</p>
              </div>

              <button
                type="submit"
                disabled={isSubmittingAction || !newServiceCategoryId || newServiceTitle.trim().length < 3 || newServiceDescription.trim().length < 10}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#53169D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmittingAction ? <><Loader2 className="h-4 w-4 animate-spin" /> Mengirim pengajuan...</> : <><Plus className="h-4 w-4" /> Kirim untuk persetujuan Admin</>}
              </button>
            </form>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Layanan kamu</h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{talentServices.length} layanan</span>
              </div>

              {talentServices.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Settings className="h-6 w-6" /></div>
                  <p className="mt-3 text-sm font-semibold text-slate-800">Belum ada layanan</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">Pilih kategori di atas untuk mulai mengajukan layanan pertamamu.</p>
                </div>
              ) : talentServices.map((service) => {
                const category = serviceCategories.find((c) => c.id === service.activity_category_id);
                const statusLabel = service.approval_status === 'approved'
                  ? (service.is_active ? 'Disetujui · Aktif' : 'Disetujui · Nonaktif')
                  : service.approval_status === 'rejected'
                    ? 'Ditolak Admin'
                    : service.approval_status === 'disabled_by_admin'
                      ? 'Dinonaktifkan Admin'
                      : 'Menunggu persetujuan';
                const statusClass = service.approval_status === 'approved'
                  ? (service.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')
                  : service.approval_status === 'rejected' || service.approval_status === 'disabled_by_admin'
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-amber-50 text-amber-700';
                return (
                  <div key={service.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="break-words text-sm font-bold leading-snug text-slate-900">{service.custom_title || category?.title || service.activity_category_id}</h4>
                        {service.custom_title && <p className="mt-1 text-[11px] font-medium text-[#6819C8]">{category?.title || service.activity_category_id}</p>}
                        {service.custom_description && <p className="mt-2 text-xs leading-relaxed text-slate-600">{service.custom_description}</p>}
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold leading-tight ${statusClass}`}>{statusLabel}</span>
                    </div>
                    {service.review_note && (
                      <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                        Catatan Admin: {service.review_note}
                      </div>
                    )}
                    {service.approval_status === 'approved' && (
                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          disabled={isSubmittingAction}
                          onClick={() => handleUpdateTalentService(service.id, !service.is_active)}
                          className={`min-h-11 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${service.is_active ? 'bg-amber-50 text-amber-800 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}
                        >
                          {service.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleRequestDisplayName} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Permintaan perubahan nama tampilan</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">Nama tampilan memerlukan persetujuan Admin. Nama legal/KTP tetap dikelola melalui proses verifikasi identitas.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input required minLength={2} maxLength={60} value={requestedDisplayName} onChange={(e) => setRequestedDisplayName(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100" placeholder="Nama tampilan yang diinginkan" />
                <button disabled={isSubmittingAction || identityChangeRequests.some((r) => r.status === 'pending')} className="min-h-11 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Ajukan perubahan</button>
              </div>
              {identityChangeRequests.slice(0,3).map((r) => (
                <div key={r.id} className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  {r.old_value} → {r.requested_value}: <b>{r.status === 'pending' ? 'Menunggu Admin' : r.status === 'approved' ? 'Disetujui' : 'Ditolak'}</b>{r.review_note ? ` · ${r.review_note}` : ''}
                </div>
              ))}
            </form>
          </div>
        )}

        {activeTab === 'media' && (() => {
          const photoItems = mediaItems.filter((m) => m.media_type === 'photo');
          const videoItems = mediaItems.filter((m) => m.media_type === 'video');
          const voiceItems = mediaItems.filter((m) => m.media_type === 'voice');

          return (
            <div className="space-y-4">
              {mediaMigrationMissing && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">Galeri Foto &amp; Voice Intro Belum Tersedia</div>
                    <p className="text-amber-800 leading-relaxed">
                      Fitur galeri foto, video, dan voice intro Talent sedang disiapkan. Silakan coba lagi nanti.
                    </p>
                  </div>
                </div>
              )}
              {!mediaModerationAvailable && !mediaMigrationMissing && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Pembaruan keamanan galeri sedang disiapkan. Unggah baru dijeda sementara; media lama tetap dapat dilihat.
                </div>
              )}

              {/* Upload / Record Card */}
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Tambah Foto, Video &amp; Voice Intro
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tampilkan kepribadian, hobi, dan sapaan suara Anda agar profil lebih menarik saat dilihat Member.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600 sm:flex-nowrap">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100">Foto {photoItems.length}/8</span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100">Video {videoItems.length}/3</span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100">Voice {voiceItems.length}/2</span>
                  </div>
                </div>

                {/* Media Type Switcher */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { type: 'photo' as TalentMediaType, label: 'Foto Aktivitas', icon: ImageIcon, hint: 'Maks 8 foto (JPG/PNG/WebP)' },
                    { type: 'video' as TalentMediaType, label: 'Video Perkenalan', icon: Video, hint: 'Maks 3 video (MP4/WebM/MOV, 50 MB, 2 menit)' },
                    { type: 'voice' as TalentMediaType, label: 'Voice Intro', icon: Mic, hint: 'Maks 2 audio (15 MB, 60 detik)' },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = mediaType === opt.type;
                    return (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => {
                          setMediaType(opt.type);
                          setMediaFile(null);
                          if (mediaFileInputRef.current) mediaFileInputRef.current.value = '';
                          if (opt.type !== 'voice') {
                            if (isRecordingVoice) handleStopVoiceRecording();
                            handleClearRecordedVoice();
                          }
                        }}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-purple-50 border-purple-500 ring-1 ring-purple-500/30'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className={`flex items-center gap-2 text-xs font-bold ${active ? 'text-purple-900' : 'text-slate-800'}`}>
                          <Icon className={`w-4 h-4 ${active ? 'text-[#6819C8]' : 'text-slate-400'}`} />
                          <span>{opt.label}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 hidden sm:block">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleUploadMedia} className="space-y-4">
                  {/* Voice Recorder Box (only when voice tab active) */}
                  {mediaType === 'voice' && (
                    <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200/80 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                            <Mic className="w-4 h-4 text-[#6819C8]" />
                            <span>Rekam Sapaan Suara Langsung (Maks 60 Detik)</span>
                          </div>
                          <p className="text-[11px] text-[#53169D]/80 mt-0.5">
                            Ucapkan sapaan hangat singkat tentang aktivitas favorit Anda, atau unggah file audio di bawah.
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {!isRecordingVoice ? (
                            <button
                              type="button"
                              onClick={handleStartVoiceRecording}
                              className="px-3.5 py-2 bg-[#6819C8] hover:bg-[#53169D] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <Mic className="w-3.5 h-3.5" />
                              <span>{recordedVoiceUrl ? 'Rekam Ulang' : 'Mulai Rekam Suara'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleStopVoiceRecording}
                              className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <Square className="w-3.5 h-3.5 fill-current" />
                              <span>Berhenti ({recordingSeconds}d)</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {recordedVoiceUrl && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-xl border border-purple-200">
                          <audio controls src={recordedVoiceUrl} className="w-full h-9" />
                          <button
                            type="button"
                            onClick={handleClearRecordedVoice}
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer flex items-center gap-1 self-end sm:self-center"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Buang Rekaman</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {mediaType === 'photo'
                          ? 'Pilih File Foto (JPG, PNG, WebP · Maks 8 MB)'
                          : mediaType === 'video'
                          ? 'Pilih File Video (MP4, WebM, MOV · Maks 50 MB · 2 menit)'
                          : 'Atau Unggah File Audio (MP3, WAV, M4A, OGG, WebM · Maks 15 MB · 60 detik)'}
                      </label>
                      <input
                        ref={mediaFileInputRef}
                        type="file"
                        accept={
                          mediaType === 'photo'
                            ? 'image/jpeg,image/png,image/webp'
                            : mediaType === 'video'
                            ? 'video/mp4,video/webm,video/quicktime'
                            : 'audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/webm,audio/mp4,audio/aac,audio/x-m4a'
                        }
                        onChange={(e) => {
                          const selected = e.target.files?.[0] ?? null;
                          if (selected && mediaType === 'photo') {
                            if (selected.size === 0 || selected.size > 15 * 1024 * 1024) {
                              setErrorMessage('Ukuran foto asli maksimal 15 MB. Pilih foto lain atau kecilkan ukuran file terlebih dahulu.');
                              e.target.value = '';
                              return;
                            }
                            setPendingGalleryPhotoFile(selected);
                            e.target.value = '';
                          } else {
                            setMediaFile(selected);
                          }
                          if (selected && mediaType === 'voice') {
                            handleClearRecordedVoice();
                          }
                        }}
                        className="w-full min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#F7F7F8] file:text-[#53169D] hover:file:bg-purple-200 cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Keterangan / Caption Singkat (Opsional)
                      </label>
                      <input
                        type="text"
                        maxLength={140}
                        value={mediaCaption}
                        onChange={(e) => setMediaCaption(e.target.value)}
                        placeholder={
                          mediaType === 'photo'
                            ? 'Misal: Ngopi sore & diskusi buku di Kemang'
                            : mediaType === 'video'
                            ? 'Misal: Sapaan singkat & cerita hobi traveling saya'
                            : 'Misal: Halo! Kenalan yuk lewat voice intro ini'
                        }
                        className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isUploadingMedia || isRecordingVoice}
                      className="px-5 py-2.5 bg-[#6819C8] hover:bg-[#53169D] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingMedia ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Mengunggah Media...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>
                            Simpan{' '}
                            {mediaType === 'photo'
                              ? 'Foto'
                              : mediaType === 'video'
                              ? 'Video'
                              : 'Voice Intro'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* Voice Intro Preview List */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Mic className="w-4 h-4 text-[#6819C8]" />
                    <span>Voice Intro ({voiceItems.length})</span>
                  </h4>
                </div>
                {voiceItems.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                    Belum ada Voice Intro. Rekaman suara singkat membantu Member mengenal karakter ramah Anda sebelum booking.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {voiceItems.map((voice) => (
                      <div
                        key={voice.id}
                        className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            {voice.caption || 'Sapaan Suara Talent'}
                          </span>
                          {confirmDeleteMediaId === voice.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteMedia(voice)}
                                disabled={deletingMediaId === voice.id}
                                className="px-2 py-1 bg-rose-600 text-white text-[11px] font-bold rounded-lg cursor-pointer"
                              >
                                {deletingMediaId === voice.id ? 'Menghapus...' : 'Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMediaId(null)}
                                className="px-2 py-1 bg-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMediaId(voice.id)}
                              aria-label="Hapus voice intro"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <audio controls preload="metadata" src={voice.media_url} onError={(e) => handleTalentMediaUrlError(voice, e.currentTarget)} className="w-full h-9" />
                        <p className="text-[11px] font-semibold text-amber-700">{voice.moderation_status === 'rejected' ? 'Ditolak · tidak tampil di profil publik' : voice.moderation_status === 'pending' ? 'Menunggu persetujuan Admin' : 'Disetujui · tampil di profil publik'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Photo Gallery Grid */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#6819C8]" />
                  <span>Galeri Foto ({photoItems.length})</span>
                </h4>
                {photoItems.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                    Belum ada foto tambahan. Unggah foto gaya kasual, hobi, atau aktivitas agar profil Anda tampil lebih hidup.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4">
                    {photoItems.map((photo) => (
                      <div
                        key={photo.id}
                        className="group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex flex-col"
                      >
                        <div className="relative aspect-[4/3] bg-slate-200 flex items-center justify-center overflow-hidden">
                          <img
                            src={photo.media_url}
                            alt={photo.caption || 'Foto profil Talent'}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={(e) => handleTalentMediaUrlError(photo, e.currentTarget)}
                          />
                        </div>
                        <div className="p-2.5 bg-white flex items-center justify-between gap-2 text-xs">
                          <span className="text-[10px] font-semibold text-amber-700">{photo.moderation_status === 'rejected' ? 'Ditolak' : photo.moderation_status === 'pending' ? 'Menunggu review' : 'Disetujui'}</span>
                          <span className="text-[11px] text-slate-600 truncate">
                            {photo.caption || 'Foto Aktivitas'}
                          </span>
                          {confirmDeleteMediaId === photo.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteMedia(photo)}
                                disabled={deletingMediaId === photo.id}
                                className="px-2 py-0.5 bg-rose-600 text-white text-[10px] font-bold rounded cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMediaId(null)}
                                className="px-1.5 py-0.5 bg-slate-200 text-slate-700 text-[10px] font-semibold rounded cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMediaId(photo.id)}
                              aria-label="Hapus foto"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Video Gallery Grid */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#6819C8]" />
                  <span>Video Perkenalan ({videoItems.length})</span>
                </h4>
                {videoItems.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                    Belum ada video perkenalan. Video singkat membantu membangun kepercayaan Member sebelum melakukan booking.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {videoItems.map((vid) => (
                      <div
                        key={vid.id}
                        className="rounded-xl overflow-hidden border border-slate-200 bg-white flex flex-col"
                      >
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          src={vid.media_url}
                          onError={(e) => handleTalentMediaUrlError(vid, e.currentTarget)}
                          className="w-full aspect-video bg-slate-950 object-cover"
                        />
                        <div className="p-3 flex items-center justify-between gap-2 text-xs">
                          <span className="text-[10px] font-semibold text-amber-700">{vid.moderation_status === 'rejected' ? 'Ditolak' : vid.moderation_status === 'pending' ? 'Menunggu review' : 'Disetujui'}</span>
                          <span className="font-semibold text-slate-700 truncate">
                            {vid.caption || 'Video Perkenalan Talent'}
                          </span>
                          {confirmDeleteMediaId === vid.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteMedia(vid)}
                                disabled={deletingMediaId === vid.id}
                                className="px-2.5 py-1 bg-rose-600 text-white text-[11px] font-bold rounded-lg cursor-pointer"
                              >
                                {deletingMediaId === vid.id ? 'Menghapus...' : 'Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMediaId(null)}
                                className="px-2 py-1 bg-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMediaId(vid.id)}
                              aria-label="Hapus video"
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* TAB: REFERRAL PROGRAM */}
        {activeTab === 'referral' && (() => {
          const creditedTotal = referralRewards
            .filter((rw) => rw.status === 'credited')
            .reduce((sum, rw) => sum + Number(rw.reward_amount || 0), 0);
          const pendingTotal = referralRewards
            .filter((rw) => rw.status === 'pending_completion')
            .reduce((sum, rw) => sum + Number(rw.reward_amount || 0), 0);

          return (
            <div className="space-y-4">
              {/* Referral Hero & Code Share */}
              <div className="bg-[#6819C8] text-white p-4 sm:p-5 rounded-2xl border border-purple-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 uppercase tracking-wider">
                    <Gift className="w-4 h-4" />
                    <span>Program Referral Komunitas Talent (1-Tier Permanen)</span>
                  </div>
                  <h3 className="text-xl font-black text-white">
                    Undang Rekan Talent & Dapatkan Reward Affiliate
                  </h3>
                  <p className="text-xs text-purple-200/90 leading-relaxed">
                    Bagikan kode atau tautan undangan kepada calon Talent terpercaya. Reward mengikuti persentase yang ditetapkan Admin dari komisi platform YUKU. Reward dikreditkan setelah sesi selesai dan transaksi valid, selama tidak ada sengketa atau penahanan. Program berlaku satu tingkat.
                  </p>
                </div>

                <div className="w-full min-w-0 lg:min-w-[270px] bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-4 space-y-3">
                  <div>
                    <span className="text-[11px] text-purple-200 font-semibold block">
                      Kode Referral Unik Anda
                    </span>
                    <div className="text-xl font-mono font-black tracking-wider text-amber-300 mt-0.5">
                      {profile?.referral_code || 'Belum tersedia'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyReferral('code')}
                      disabled={!profile?.referral_code}
                      className="flex-1 px-3 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {copiedReferralField === 'code' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Kode Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin Kode</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyReferral('link')}
                      disabled={!profile?.referral_code}
                      className="flex-1 px-3 py-2 bg-white/15 hover:bg-white/25 text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {copiedReferralField === 'link' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Link Tersalin</span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Salin Link</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleShareReferralWhatsApp}
                      disabled={!profile?.referral_code}
                      className="w-full px-3 py-2 bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Bagikan lewat WhatsApp</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 3 Referral Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="min-w-0 rounded-[20px] border border-white/90 bg-white p-3 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase">Talent Terundang</span>
                    <Users className="w-4 h-4 text-[#6819C8]" />
                  </div>
                  <div className="text-2xl font-black text-slate-900 tabular-nums">
                    {referrals.length} Talent
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Relasi 1-tier permanen yang terdaftar melalui kode Anda.
                  </p>
                </div>

                <div className="min-w-0 rounded-[20px] border border-white/90 bg-white p-3 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase">Bonus Dikreditkan</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-black text-emerald-700 tabular-nums">
                    {formatRupiah(creditedTotal)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Akumulasi reward Affiliate dari sesi yang telah selesai dan memenuhi syarat.
                  </p>
                </div>

                <div className="min-w-0 rounded-[20px] border border-white/90 bg-white p-3 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase">Bonus Tertunda</span>
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="text-2xl font-black text-amber-600 tabular-nums">
                    {formatRupiah(pendingTotal)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Menunggu sesi selesai dan pemeriksaan sengketa.
                  </p>
                </div>
              </div>

              {/* Optional: Bind Referrer Code if not yet linked */}
              <div className="min-w-0 rounded-[20px] border border-white/90 bg-white p-3 shadow-[0_16px_38px_-22px_rgba(76,29,149,0.22)] ring-1 ring-[#8B5CF6]/15 backdrop-blur-2xl transition-all duration-300 hover:-translate-y-0.5 sm:rounded-[28px] sm:p-5 sm:hover:-translate-y-1">
                {myReferrer ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Akun Anda terhubung dengan kode referral pengundang:{' '}
                        <strong className="font-mono text-purple-900">{myReferrer.referral_code_used}</strong>
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Terhubung pada{' '}
                      {new Date(myReferrer.created_at).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleApplyReferralCode}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <h4 className="font-bold text-slate-900">Punya Kode Referral dari Rekan Pengundang?</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Jika Anda diundang oleh Talent lain namun belum memasukkan kodenya saat mendaftar, tautkan di sini (1 kali & permanen).
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                      <input
                        type="text"
                        maxLength={20}
                        placeholder="YUKU-XXXXXXXX"
                        value={referralInputCode}
                        onChange={(e) =>
                          setReferralInputCode(e.target.value.toUpperCase().replace(/\s+/g, ''))
                        }
                        className="w-full sm:w-40 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs uppercase focus:outline-none focus:border-purple-600"
                      />
                      <button
                        type="submit"
                        disabled={isSubmittingReferral || !referralInputCode.trim()}
                        className="w-full sm:w-auto px-4 py-2 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isSubmittingReferral ? 'Menautkan...' : 'Tautkan Kode'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Invited Talents & Rewards Ledger */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Invited Talents List */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                  <h4 className="text-sm font-bold text-slate-900">
                    Daftar Talent yang Anda Undang ({referrals.length})
                  </h4>
                  {referrals.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                      Belum ada rekan Talent yang mendaftar menggunakan kode referral Anda.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {referrals.map((ref) => (
                        <div
                          key={ref.id}
                          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{ref.referee_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {ref.referee_city} • Bergabung{' '}
                              {new Date(ref.created_at).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              ref.referee_account_status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {ref.referee_account_status === 'active' ? 'Aktif' : 'Menunggu Verifikasi'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Referral Rewards History */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                  <h4 className="text-sm font-bold text-slate-900">
                    Riwayat Bonus Referral ({referralRewards.length})
                  </h4>
                  {referralRewards.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                      Belum ada transaksi bonus referral. Bonus tercatat otomatis setelah sesi selesai dan transaksi memenuhi syarat.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {referralRewards.map((rw) => (
                        <div
                          key={rw.id}
                          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-black text-slate-900 tabular-nums">
                              {formatRupiah(rw.reward_amount)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Basis Komisi YUKU: {formatRupiah(rw.platform_commission_base)} •{' '}
                              {new Date(rw.created_at).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              rw.status === 'credited'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rw.status === 'cancelled_disputed'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {rw.status === 'credited'
                              ? 'Dikreditkan'
                              : rw.status === 'cancelled_disputed'
                              ? 'Dibatalkan'
                              : 'Menunggu Penyelesaian Sesi'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 3: PAYOUT HISTORY */}
        {activeTab === 'payouts' && (
          <div className="space-y-4">
            <TalentPayoutDestinationPanel mode="talent" onStatusChange={setTalentPayoutDestinationStatus} />
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Riwayat Pencairan Penghasilan (Payout Requests)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Setiap penarikan dana diproses oleh tim keuangan YUKU langsung ke nomor rekening terdaftar.
                </p>
              </div>

              <button
                onClick={() => setIsPayoutModalOpen(true)}
                disabled={financialDataUnavailable || payoutDataUnavailable || availableBalance < 100000}
                className="w-full sm:w-auto px-4 py-3 sm:py-2.5 bg-[#6819C8] hover:bg-[#5F17B7] text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-40"
              >
                + Ajukan Pencairan Baru
              </button>
            </div>

            {payouts.length === 0 ? (
              <div className="py-8 bg-white rounded-2xl border border-slate-200 text-center space-y-2 p-4 shadow-sm">
                <CreditCard className="w-8 h-8 text-slate-300 mx-auto" />
                <h4 className="text-sm font-bold text-slate-800">{payoutDataUnavailable ? 'Riwayat Pencairan Belum Tersedia' : 'Belum Ada Riwayat Penarikan Dana'}</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {payoutDataUnavailable ? 'Riwayat pencairan gagal dimuat. Muat ulang dashboard untuk mencoba kembali.' : 'Setelah Anda menyelesaikan sesi aktivitas dan mengumpulkan saldo minimal Rp 100.000, Anda dapat mengajukan pencairan dana di sini.'}
                </p>
              </div>
            ) : (
              <div className="bg-white backdrop-blur-xl rounded-[28px] border border-white overflow-hidden shadow-[0_20px_48px_-24px_rgba(76,29,149,0.32)] ring-1 ring-violet-100/80">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F7F8] border-b border-[#E7E7EB] text-slate-600 font-bold">
                      <tr>
                        <th className="p-3.5">Nomor Payout</th>
                        <th className="p-3.5">Tanggal Pengajuan</th>
                        <th className="p-3.5">Bank / E-Wallet</th>
                        <th className="p-3.5">Nomor Rekening</th>
                        <th className="p-3.5">Nominal Dicairkan</th>
                        <th className="p-3.5">Referensi Transfer</th>
                        <th className="p-3.5">Status Transfer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payouts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/60">
                          <td className="p-3.5 font-mono font-bold text-purple-900">
                            {p.payout_number}
                          </td>
                          <td className="p-3.5 text-slate-600">
                            {new Date(p.created_at).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="p-3.5 font-semibold text-slate-900">
                            {p.bank_name}
                          </td>
                          <td className="p-3.5 text-slate-600 font-mono">
                            {p.bank_account_number ? `••••${String(p.bank_account_number).slice(-4)}` : '—'} ({p.bank_account_holder_name})
                          </td>
                          <td className="p-3.5 font-black text-slate-900 tabular-nums">
                            {formatRupiah(p.amount)}
                          </td>
                          <td className="p-3.5">
                            {p.payout_status === 'completed_provider_confirmed' && p.payout_provider_ref ? (
                              <span className="block max-w-[180px] break-all font-mono text-[11px] text-slate-600">Ref: {p.payout_provider_ref}</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="p-3.5">
                            {p.payout_status === 'completed_provider_confirmed' ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                Berhasil Ditransfer
                              </span>
                            ) : p.payout_status === 'processing' ? (
                              <span className="px-2 py-0.5 rounded-full bg-[#F7F7F8] text-purple-900 text-[11px] font-bold">
                                Sedang Diproses Bank
                              </span>
                            ) : p.payout_status === 'rejected' ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold">
                                Ditolak: {p.rejection_reason || 'Data rekening tidak valid'}
                              </span>
                            ) : p.payout_status === 'failed' ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold">
                                Gagal Ditransfer
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                Menunggu Verifikasi
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SAFETY & PROTOCOL */}
        {activeTab === 'safety' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white p-6 rounded-2xl border border-purple-200 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-[#6819C8] font-bold text-sm">
                <ShieldCheck className="w-5 h-5" />
                <span>PANDUAN KESELAMATAN TALENT YUKU</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                YUKU berkomitmen penuh menjaga keamanan fisik dan psikologis seluruh Talent pendamping sosial. Pastikan Anda selalu mematuhi batasan berikut:
              </p>
              <ul className="text-xs text-slate-700 space-y-2.5 list-disc list-inside">
                <li>
                  <strong>Hanya di Area Publik Terbuka:</strong> Pertemuan tatap muka wajib dilakukan di kafe, restoran, pusat perbelanjaan (mall), atau tempat terbuka umum yang ramai.
                </li>
                <li>
                  <strong>Larangan Keras Tempat Tertutup:</strong> Tolak dan batalkan sesi jika Member meminta bertemu di kamar hotel, apartemen tertutup, atau tempat tinggal pribadi.
                </li>
                <li>
                  <strong>Bukan Layanan Kencan:</strong> YUKU secara tegas melarang segala bentuk permintaan bernuansa seksual atau sentuhan fisik tidak sopan.
                </li>
                <li>
                  <strong>Hak Membatalkan Sesi:</strong> Anda memegang kendali penuh. Anda berhak meninggalkan lokasi dan membatalkan pesanan secara sepihak jika Member melanggar etika.
                </li>
              </ul>
            </div>

            <div className="bg-purple-950 text-white p-6 rounded-2xl border border-purple-900 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
                <Ban className="w-5 h-5" />
                <span>BANTUAN DARURAT & RESPONS CEPAT</span>
              </div>
              <p className="text-xs text-purple-200/90 leading-relaxed">
                Jika Anda merasa tidak aman, terancam, atau mengalami kendala saat mendampingi Member di lapangan, gunakan jalur komunikasi resmi:
              </p>
              <div className="p-3 bg-purple-900/60 rounded-xl border border-purple-800 text-xs space-y-1">
                <div className="font-bold text-amber-300">Tim Dukungan YUKU (24/7):</div>
                <div className="text-[11px] text-purple-200">Email: yukusocial@gmail.com</div>
                <div className="text-[11px] text-purple-200">Bantuan Lapangan & Darurat: Keamanan Ruang Publik Terdekat</div>
              </div>
              <button
                onClick={() => onNavigate('/bantuan')}
                className="w-full py-2.5 bg-white text-purple-950 font-bold text-xs rounded-xl hover:bg-purple-50 transition-colors"
              >
                Pusat Bantuan & Lapor Pelanggaran
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL 1: PAYOUT REQUEST */}
      <Modal
        isOpen={isPayoutModalOpen}
        onClose={() => setIsPayoutModalOpen(false)}
        title="Ajukan Penarikan Saldo Penghasilan"
        footer={
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button
              type="button"
              onClick={() => setIsPayoutModalOpen(false)}
              className="min-h-11 w-full sm:w-auto px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-lg cursor-pointer text-center"
            >
              Batal
            </button>
            <button
              type="submit"
              form="talent-payout-request-form"
              disabled={isSubmittingAction || financialDataUnavailable || payoutDataUnavailable || availableBalance < 100000}
              className="min-h-11 w-full sm:w-auto justify-center px-4 py-2 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmittingAction ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <span>Konfirmasi Penarikan</span>
              )}
            </button>
          </div>
        }
      >
        <form id="talent-payout-request-form" onSubmit={handlePayoutSubmit} className="space-y-3 text-xs">
          <div className="p-4 bg-slate-50 border border-violet-100 rounded-2xl shadow-inner text-purple-950">
            <span className="text-slate-500 block text-[11px]">Saldo Tersedia Anda:</span>
            <span className="text-xl font-black text-purple-900 tabular-nums">
              {financialDataUnavailable ? 'Belum tersedia' : formatRupiah(availableBalance)}
            </span>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Pilih Bank Tujuan / E-Wallet *
            </label>
            <select
              value={payoutForm.bankName}
              onChange={(e) => setPayoutForm({ ...payoutForm, bankName: e.target.value })}
              className="min-h-11 w-full min-w-0 p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs font-semibold"
            >
              <option value="BCA">Bank Central Asia (BCA)</option>
              <option value="Mandiri">Bank Mandiri</option>
              <option value="BRI">Bank Rakyat Indonesia (BRI)</option>
              <option value="BNI">Bank Negara Indonesia (BNI)</option>
              <option value="BSI">Bank Syariah Indonesia (BSI)</option>
              <option value="Bank Jago">Bank Jago</option>
              <option value="SeaBank">SeaBank</option>
              <option value="GoPay">GoPay (Nomor HP Terdaftar)</option>
              <option value="OVO">OVO (Nomor HP Terdaftar)</option>
              <option value="DANA">DANA (Nomor HP Terdaftar)</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Nomor Rekening / Nomor Akun E-Wallet *
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: 1234567890 / 08123456789"
              value={payoutForm.accountNumber}
              onChange={(e) => setPayoutForm({ ...payoutForm, accountNumber: e.target.value })}
              className="min-h-10 w-full min-w-0 p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Nama Lengkap Pemilik Rekening (Sesuai Buku Tabungan/KTP) *
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: Sarah Dian Pratami"
              value={payoutForm.holderName}
              onChange={(e) => setPayoutForm({ ...payoutForm, holderName: e.target.value })}
              className="min-h-11 w-full min-w-0 p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Nominal Penarikan (Rp) * (Min. Rp 100.000)
            </label>
            <input
              type="number"
              step="10000"
              min="100000"
              max={availableBalance}
              required
              value={payoutForm.amount}
              onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs font-bold"
            />
          </div>

        </form>
      </Modal>

      {/* MODAL 2: EDIT PROFILE & RATES */}
      <Modal
        isOpen={isEditProfileModalOpen}
        onClose={() => setIsEditProfileModalOpen(false)}
        title="Ubah Tarif Layanan & Bio Profil"
        footer={
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button
              type="button"
              onClick={() => setIsEditProfileModalOpen(false)}
              className="min-h-11 w-full sm:w-auto px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-lg cursor-pointer text-center"
            >
              Batal
            </button>
            <button
              type="submit"
              form="talent-profile-edit-form"
              disabled={isSubmittingAction}
              className="min-h-11 w-full sm:w-auto justify-center px-4 py-2 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmittingAction ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>Simpan Perubahan</span>
              )}
            </button>
          </div>
        }
      >
        <form id="talent-profile-edit-form" onSubmit={handleProfileUpdate} className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Ganti Foto Profil <span className="font-normal text-slate-500">(JPG/PNG/WebP, maks. 10 MB; otomatis dikompres WebP)</span>
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => { const selected = e.target.files?.[0] || null; if (selected) setPendingProfileAvatarFile(selected); e.target.value = ''; }}
              className="min-h-10 w-full min-w-0 p-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
            />
            {profileAvatarFile && (
              <p className="text-[11px] text-emerald-700 mt-1">Dipilih: {profileAvatarFile.name}</p>
            )}
            {profileAvatarFile && (
              <button
                type="button"
                onClick={handleProfileAvatarSave}
                disabled={isSubmittingAction}
                className="mt-2 min-h-10 w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg disabled:opacity-50"
              >
                {isSubmittingAction ? 'Menyimpan foto...' : 'Simpan Foto Profil'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Tarif per jam (berlaku untuk semua kategori) *
              </label>
              <input
                type="number"
                step="10000"
                min="50000"
                required
                value={profileForm.hourlyRate}
                onChange={(e) => setProfileForm({ ...profileForm, hourlyRate: e.target.value })}
                className="min-h-10 w-full min-w-0 appearance-auto p-2 bg-white text-slate-900 [color-scheme:light] border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Minimal durasi pemesanan *</label>
              <select
                required
                value={profileForm.minimumBookingHours}
                onChange={(e) => setProfileForm({ ...profileForm, minimumBookingHours: e.target.value })}
                className="min-h-11 w-full min-w-0 appearance-auto rounded-lg border border-slate-200 bg-white p-2 text-base text-slate-900 [color-scheme:light] focus:border-purple-600 focus:outline-none sm:text-xs"
              >
                {Array.from({ length: 23 }, (_, index) => index + 1).map((hours) => <option key={hours} value={hours} className="bg-white text-slate-900">{hours} jam</option>)}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">Member wajib memesan minimal sesuai pilihan ini.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Lokasi Layanan *</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={profileCitySuggestionsOpen}
                  aria-controls="talent-dashboard-cities-list"
                  placeholder="Cari atau pilih kota"
                  value={profileForm.city}
                  onFocus={() => setProfileCitySuggestionsOpen(true)}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, city: e.target.value });
                    setProfileCitySuggestionsOpen(true);
                  }}
                  onBlur={(e) => {
                    if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) {
                      setProfileCitySuggestionsOpen(false);
                    }
                  }}
                  className="min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-purple-600 focus:outline-none sm:text-xs"
                />
                {profileCitySuggestionsOpen && (
                  <div
                    id="talent-dashboard-cities-list"
                    role="listbox"
                    aria-label="Pilihan kota layanan"
                    className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
                  >
                    {INDONESIA_CITIES
                      .filter((city) => city.toLocaleLowerCase('id-ID').includes(profileForm.city.trim().toLocaleLowerCase('id-ID')))
                      .slice(0, 30)
                      .map((city) => (
                        <button
                          key={city}
                          type="button"
                          role="option"
                          aria-selected={profileForm.city === city}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setProfileForm((current) => ({ ...current, city }));
                            setProfileCitySuggestionsOpen(false);
                          }}
                          className="min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-purple-50 focus:bg-purple-50 focus:outline-none"
                        >
                          {city}
                        </button>
                      ))}
                    {INDONESIA_CITIES.filter((city) => city.toLocaleLowerCase('id-ID').includes(profileForm.city.trim().toLocaleLowerCase('id-ID'))).length === 0 && (
                      <p className="px-3 py-3 text-sm text-slate-500">Kota tidak ditemukan. Periksa ejaan kota.</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Mode Layanan *</label>
              <select
                value={profileForm.serviceMode}
                onChange={(e) => setProfileForm({ ...profileForm, serviceMode: e.target.value })}
                className="min-h-11 w-full min-w-0 appearance-auto rounded-lg border border-slate-200 bg-white p-2 text-base text-slate-900 [color-scheme:light] focus:border-purple-600 focus:outline-none sm:text-xs"
              >
                <option value="Offline & Online" className="bg-white text-slate-900">Offline (IRL) & Online</option>
                <option value="Offline Only" className="bg-white text-slate-900">Hanya Offline (IRL) di Tempat Publik</option>
                <option value="Online Only" className="bg-white text-slate-900">Hanya Teman Online (Chat/Video)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Headline Sapaan Singkat (Maks. 150 karakter) *
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={profileForm.headline}
              onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
              className="min-h-10 w-full min-w-0 p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Deskripsi Tentang Saya & Hobi *
            </label>
            <textarea
              rows={3}
              required
              value={profileForm.bio}
              onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
              className="min-h-10 w-full min-w-0 p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-base sm:text-xs"
            />
          </div>

      </form>
      </Modal>

      {/* Booking completion confirmation */}
      <Modal
        isOpen={Boolean(completionTarget)}
        onClose={() => !isSubmittingAction && setCompletionTarget(null)}
        title="Konfirmasi Sesi Selesai"
      >
        {completionTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <p className="text-xs leading-relaxed">
                Pastikan sesi bersama Member benar-benar sudah selesai. Konfirmasi Talent akan dicatat; booking baru berstatus selesai setelah Member juga mengonfirmasi.
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs font-bold text-slate-800">{completionTarget.booking_code}</p>
              <p className="mt-1 text-xs text-slate-600">{completionTarget.customer_name || 'Member YUKU'} · {completionTarget.activity_title}</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setCompletionTarget(null)} disabled={isSubmittingAction} className="min-h-11 rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Kembali</button>
              <button type="button" onClick={() => { const booking = completionTarget; setCompletionTarget(null); void handleCompleteBooking(booking); }} disabled={isSubmittingAction} className="min-h-11 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">Konfirmasi Sesi Selesai</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Talent booking cancellation with required reason */}
      <Modal
        isOpen={Boolean(cancellationTarget)}
        onClose={() => !isSubmittingAction && setCancellationTarget(null)}
        title="Konfirmasi Pembatalan Booking"
      >
        {cancellationTarget && (
          <form onSubmit={(event) => { event.preventDefault(); const booking = cancellationTarget; const reason = cancellationReason.trim(); if (!reason) return; setCancellationTarget(null); void handleCancelBooking(booking.id, reason); }} className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <p className="text-xs leading-relaxed">Pembatalan Talent akan membuat permintaan refund penuh untuk Member. Refund tetap harus diproses Tim Finance melalui provider sebelum dinyatakan selesai.</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs font-bold text-slate-800">{cancellationTarget.booking_code}</p>
              <p className="mt-1 text-xs text-slate-600">{cancellationTarget.customer_name || 'Member YUKU'} · {cancellationTarget.activity_title}</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="talent-booking-cancellation-reason" className="block text-xs font-bold text-slate-800">Alasan pembatalan *</label>
              <textarea id="talent-booking-cancellation-reason" rows={3} required maxLength={1000} value={cancellationReason} onChange={(event) => setCancellationReason(event.target.value)} placeholder="Jelaskan alasan pembatalan sesi..." className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-800 focus:border-purple-600 focus:outline-none" />
              <p className="text-[11px] text-slate-500">Alasan ini akan dicatat pada permintaan refund.</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setCancellationTarget(null)} disabled={isSubmittingAction} className="min-h-11 rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Kembali</button>
              <button type="submit" disabled={isSubmittingAction || !cancellationReason.trim()} className="min-h-11 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">Ajukan Pembatalan & Refund</button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 3: LAPORAN INSIDEN & KESELAMATAN TALENT */}
      <Modal
        isOpen={Boolean(reportTarget)}
        onClose={closeReportModal}
        title="Laporkan Insiden Keamanan Member"
      >
        {reportTarget && (
          <form onSubmit={handleSubmitReport} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-rose-900">{reportTarget.booking_code}</span>
                <span className="text-[11px] font-semibold text-rose-700">
                  Member: {reportTarget.customer_name}
                </span>
              </div>
              <p className="text-[11px] text-rose-800 leading-relaxed">
                Keselamatan Talent adalah prioritas utama YUKU. Segera laporkan jika Member melanggar batas etika atau meminta pertemuan di ruang tertutup.
              </p>
            </div>

            {reportError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{reportError}</span>
              </div>
            )}

            <div>
              <label htmlFor="talent-report-category" className="block font-bold text-slate-700 mb-1">
                Kategori Pelanggaran *
              </label>
              <select
                id="talent-report-category"
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs font-semibold"
              >
                {REPORT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="talent-report-desc" className="flex items-center justify-between font-bold text-slate-700 mb-1">
                <span>Kronologi Kejadian (Minimal 15 karakter) *</span>
                <span className="text-[11px] font-normal text-slate-400">
                  {reportDescription.length}/1000
                </span>
              </label>
              <textarea
                id="talent-report-desc"
                rows={4}
                required
                minLength={15}
                maxLength={1000}
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                placeholder="Tuliskan detail kejadian secara lengkap agar Tim Keamanan YUKU dapat segera menindaklanjuti..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs resize-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeReportModal}
                disabled={isSubmittingReport}
                className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmittingReport ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Kirim Laporan Insiden</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Real-Time Chat Modal with Member */}
      {currentUser && (
        <BookingChatModal
          isOpen={Boolean(chatTargetBooking)}
          onClose={() => setChatTargetBooking(null)}
          booking={
            chatTargetBooking
              ? {
                  id: chatTargetBooking.id,
                  booking_code: chatTargetBooking.booking_code,
                  status: chatTargetBooking.status,
                  start_time: chatTargetBooking.start_time,
                  duration_hours: chatTargetBooking.duration_hours,
                  meeting_location_name: chatTargetBooking.meeting_location_name,
                  activity_title: chatTargetBooking.activity_title,
                  talent_city: profile?.city,
                }
              : null
          }
          currentUserId={currentUser.id}
          partnerName={chatTargetBooking?.customer_name || 'Member YUKU'}
          partnerRoleLabel="Member"
        />
      )}
    </div>
  );
};
