import React, { useState, useEffect, useCallback, useRef } from 'react';
import '../styles/booking-history-android.css';
import {
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  XCircle,
  ShieldCheck,
  User,
  ArrowRight,
  RefreshCw,
  Loader2,
  CalendarCheck,
  ShoppingBag,
  ExternalLink,
  Star,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { formatRupiah } from '../utils/formatters';
import { getIndonesiaTimezone, getIndonesiaTimeLabel, formatZonedDateTime } from '../utils/indonesiaTimezones';
import { Modal } from '../components/common/Modal';
import { BookingChatModal } from '../components/chat/BookingChatModal';
import { BookingConfirmationCountdown } from '../components/booking/BookingConfirmationCountdown';
import { QrisCustomerPaymentPanel } from '../components/booking/QrisCustomerPaymentPanel';
import { BankTransferCustomerPaymentPanel } from '../components/booking/BankTransferCustomerPaymentPanel';
import { ProfessionalProjectCustomerOrders } from '../components/professional/ProfessionalProjectCustomerOrders';
import { ReportCategory } from '../types/database';
import {
  REPORT_CATEGORY_OPTIONS,
  getReportCategoryLabel,
  getReportStatusMeta,
} from '../utils/reportHelpers';

interface BookingHistoryPageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  initialBookingId?: string;
  initialBookingRequestKey?: number;
}

interface CustomerQuoteRequest {
  id: string; service_id: string; provider_id: string; customer_brief: string;
  status: string; offer_amount: number | null; offer_message: string | null; created_at: string;
}

interface BookingItem {
  id: string;
  booking_code: string;
  customer_id: string;
  talent_id: string;
  activity_category_id: string;
  service_id?: string | null;
  service_title_snapshot?: string | null;
  service_description_snapshot?: string | null;
  booking_mode?: 'offline' | 'online';
  start_time: string;
  end_time?: string;
  duration_hours: number;
  meeting_location_name: string;
  meeting_location_address: string | null;
  activity_note?: string | null;
  gross_amount: number;
  platform_fee_amount?: number;
  talent_gross_share?: number;
  status: string;
  payment_expires_at: string;
  // Legacy Xendit value remains readable for historical bookings only.
  payment_route: 'xendit' | 'manual_qris' | 'manual_bank_transfer' | null;
  cancellation_reason?: string | null;
  customer_completed_at: string | null;
  talent_completed_at?: string | null;
  created_at: string;
  // Enriched metadata
  talentName?: string;
  talentAvatar?: string;
  talentCity?: string;
  customerName?: string;
  customerAvatar?: string;
  activityTitle?: string;
  refund?: {
    id: string;
    amount: number;
    status: 'requested' | 'approved' | 'processed' | 'rejected';
    provider_refund_id: string | null;
    refund_method: 'bank_transfer' | 'payment_provider' | null;
    destination?: { destination_type: 'bank_transfer' | 'original_payment_method'; bank_name: string | null; account_holder_name: string | null; account_number: string | null; provider_name: string | null } | null;
  } | null;
  cancellationCase?: {
    case_id: string;
    gross_amount: number;
    automatic_refund_amount: number;
    retained_pending_admin_amount: number;
    policy_code: string;
    case_status: string;
    admin_decision: string | null;
    admin_hold_until: string | null;
    created_at: string;
    resolved_at: string | null;
  } | null;
  review?: {
    id: string;
    rating: number;
    review_text: string | null;
    created_at: string;
  } | null;
  report?: {
    id: string;
    category: string;
    description: string;
    status: string;
    created_at: string;
  } | null;
}

export const BookingHistoryPage: React.FC<BookingHistoryPageProps> = ({ onNavigate, initialBookingId, initialBookingRequestKey = 0 }) => {
  const { user: currentUser, isAuthLoading: isCheckingAuth } = useAuth();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [professionalQuotes, setProfessionalQuotes] = useState<CustomerQuoteRequest[]>([]);
  const [quoteActionId, setQuoteActionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnceRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [refundDestinationEditId, setRefundDestinationEditId] = useState<string | null>(null);
  const [refundDestinationType, setRefundDestinationType] = useState<'bank_transfer' | 'original_payment_method'>('bank_transfer');
  const [refundBankName, setRefundBankName] = useState('');
  const [refundAccountHolder, setRefundAccountHolder] = useState('');
  const [refundAccountNumber, setRefundAccountNumber] = useState('');
  const [refundProviderName, setRefundProviderName] = useState('');
  const [savingRefundDestinationId, setSavingRefundDestinationId] = useState<string | null>(null);
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState({ qris: false, bankTransfer: false, loading: true });

  useEffect(() => {
    let alive = true;
    const loadPaymentMethods = async () => {
      if (!currentUser) {
        if (alive) setAvailablePaymentMethods({ qris: false, bankTransfer: false, loading: false });
        return;
      }
      try {
        const db = supabase as any;
        const [qrisResult, bankResult] = await Promise.all([
          db.from('qris_payment_settings').select('is_active').eq('id', true).maybeSingle(),
          db.from('bank_transfer_settings').select('is_active').eq('id', true).maybeSingle(),
        ]);
        if (alive) {
          // Fail closed: a method is offered only when its active setting is readable.
          setAvailablePaymentMethods({
            qris: !qrisResult.error && qrisResult.data?.is_active === true,
            bankTransfer: !bankResult.error && bankResult.data?.is_active === true,
            loading: false,
          });
        }
      } catch (error) {
        console.warn('YUKU: pengaturan metode pembayaran booking tidak dapat dimuat.', error);
        if (alive) setAvailablePaymentMethods({ qris: false, bankTransfer: false, loading: false });
      }
    };
    loadPaymentMethods();
    return () => { alive = false; };
  }, [currentUser]);

  // Filter Tab
  const [roleFilter, setRoleFilter] = useState<'customer' | 'talent'>('customer');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);
  const [cancelBookingId, setCancelBookingId] = useState<string | null>(null);
  const [completionTarget, setCompletionTarget] = useState<BookingItem | null>(null);

  // Review Modal States
  const [reviewTarget, setReviewTarget] = useState<BookingItem | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewText, setReviewText] = useState<string>('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Report Modal States
  const [reportTarget, setReportTarget] = useState<BookingItem | null>(null);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('unethical_behavior');
  const [reportDescription, setReportDescription] = useState<string>('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Real-Time Chat Modal State
  const [chatTarget, setChatTarget] = useState<BookingItem | null>(null);
  const openedNotificationBookingIdRef = useRef<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!currentUser) {
      setIsLoading(false);
      return;
    }

    if (!hasLoadedOnceRef.current) setIsLoading(true);
    setErrorMsg(null);

    try {
      const { data: quoteRows, error: quoteError } = await supabase
        .from('professional_service_quote_requests')
        .select('id,service_id,provider_id,customer_brief,status,offer_amount,offer_message,created_at')
        .eq('customer_id', currentUser.id)
        .order('created_at', { ascending: false });
      // Production may not have the additive quote tables until the coordinated
      // database rollout. Keep the existing activity booking history available.
      const quoteTableUnavailable = quoteError?.code === '42P01' || quoteError?.code === 'PGRST205';
      if (quoteError && !quoteTableUnavailable) {
        throw new Error('Permintaan penawaran jasa profesional belum dapat dimuat.');
      }
      setProfessionalQuotes((quoteTableUnavailable ? [] : quoteRows || []) as CustomerQuoteRequest[]);

      // 1. Fetch bookings for current user (handled safely by RLS)
      const { data: rawBookings, error: bookingsError } = await supabase
        .from('bookings')
        // Request only fields used by the customer/talent history UI and actions.
        // Avoid transferring unrelated internal booking columns to the browser.
        .select('id, booking_code, customer_id, talent_id, activity_category_id, service_title_snapshot, start_time, duration_hours, meeting_location_name, meeting_location_address, activity_note, gross_amount, status, payment_expires_at, payment_route, customer_completed_at, talent_completed_at, created_at')
        // Professional bookings have their own snapshot-aware history component.
        // Keep this legacy view strictly Activity-only so null activity fields are
        // never enriched or rendered as if they were hourly Activity bookings.
        .eq('booking_kind', 'activity')
        .order('created_at', { ascending: false });

      if (bookingsError) {
        throw new Error('Riwayat booking belum dapat dimuat. Silakan coba lagi.');
      }

      if (!rawBookings || rawBookings.length === 0) {
        setBookings([]);
        setIsLoading(false);
        return;
      }

      // 2. Fetch related profiles, categories, and reviews
      const bookingIds = rawBookings.map((b) => b.id);
      const talentIds = Array.from(new Set(rawBookings.map((b) => b.talent_id)));
      const customerIds = Array.from(new Set(rawBookings.map((b) => b.customer_id)));
      const categoryIds = Array.from(new Set(rawBookings.map((b) => b.activity_category_id)));

      const [talentsRes, customersRes, categoriesRes, reviewsRes, reportsRes, refundsRes, cancellationCasesRes] = await Promise.all([
        talentIds.length > 0
          ? supabase.from('talent_profiles').select('id, display_name, avatar_url, city').in('id', talentIds)
          : { data: [] },
        customerIds.length > 0
          ? supabase.from('customer_profiles').select('id, display_name, avatar_url').in('id', customerIds)
          : { data: [] },
        categoryIds.length > 0
          ? supabase.from('activity_categories').select('id, title').in('id', categoryIds)
          : { data: [] },
        bookingIds.length > 0
          ? supabase
              .from('reviews')
              .select('id, booking_id, rating, review_text, created_at')
              .in('booking_id', bookingIds)
          : { data: [] },
        bookingIds.length > 0
          ? supabase
              .from('reports_complaints')
              .select('id, booking_id, category, description, status, created_at')
              .eq('reporter_id', currentUser.id)
              .in('booking_id', bookingIds)
              .order('created_at', { ascending: false })
          : { data: [] },
        bookingIds.length > 0
          ? supabase
              .from('refunds')
              .select('id, booking_id, refund_amount, status, provider_refund_id, refund_method, created_at')
              .in('booking_id', bookingIds)
              .order('created_at', { ascending: false })
          : { data: [] },
        supabase.rpc('get_my_customer_cancellation_cases'),
      ]);

      const relatedQueryErrors = [
        { label: 'profil Talent', error: 'error' in talentsRes ? talentsRes.error : null },
        { label: 'profil Pelanggan', error: 'error' in customersRes ? customersRes.error : null },
        { label: 'kategori aktivitas', error: 'error' in categoriesRes ? categoriesRes.error : null },
        { label: 'ulasan', error: 'error' in reviewsRes ? reviewsRes.error : null },
        { label: 'laporan', error: 'error' in reportsRes ? reportsRes.error : null },
        { label: 'refund', error: 'error' in refundsRes ? refundsRes.error : null },
        { label: 'riwayat keputusan pembatalan', error: cancellationCasesRes.error },
      ].filter((item) => item.error);

      // The booking rows are the source of truth for this screen. Enrichment
      // queries (profiles, category labels, reviews, reports and refunds) are
      // optional: a permission/schema issue in one must never hide all bookings.
      if (relatedQueryErrors.length > 0) {
        console.warn(
          'YUKU: sebagian metadata riwayat booking tidak tersedia; data booking utama tetap ditampilkan.',
          relatedQueryErrors.map((item) => item.label)
        );
      }

      const talentMap = new Map<string, any>();
      (talentsRes.data ?? []).forEach((t) => talentMap.set(t.id, t));

      const customerMap = new Map<string, any>();
      (customersRes.data ?? []).forEach((c) => customerMap.set(c.id, c));

      const categoryMap = new Map<string, string>();
      (categoriesRes.data ?? []).forEach((c) => categoryMap.set(c.id, c.title));

      const reviewMap = new Map<string, any>();
      (reviewsRes.data ?? []).forEach((r) => reviewMap.set(r.booking_id, r));

      const refundMap = new Map<string, any>();
      (refundsRes.data ?? []).forEach((refund) => {
        if (!refundMap.has(refund.booking_id)) refundMap.set(refund.booking_id, refund);
      });
      const cancellationCaseMap = new Map<string, any>();
      (cancellationCasesRes.data ?? []).forEach((item: any) => {
        if (item.booking_id && !cancellationCaseMap.has(item.booking_id)) {
          cancellationCaseMap.set(item.booking_id, item);
        }
      });
      const refundIds = Array.from(new Set((refundsRes.data ?? []).map((refund: any) => refund.id).filter(Boolean)));
      const { data: refundDestinationRows, error: refundDestinationError } = refundIds.length
        ? await (supabase as any).from('refund_destination_details').select('refund_id,destination_type,bank_name,account_holder_name,account_number,provider_name').in('refund_id', refundIds)
        : { data: [], error: null };
      if (refundDestinationError) console.warn('YUKU: data tujuan refund belum dapat dimuat.', refundDestinationError.message);
      const refundDestinationMap = new Map<string, any>();
      (refundDestinationRows ?? []).forEach((destination: any) => refundDestinationMap.set(destination.refund_id, destination));

      const reportMap = new Map<string, any>();
      (reportsRes.data ?? []).forEach((rep) => {
        if (rep.booking_id && !reportMap.has(rep.booking_id)) {
          reportMap.set(rep.booking_id, rep);
        }
      });

      const enriched: BookingItem[] = rawBookings.map((b) => {
        const talent = talentMap.get(b.talent_id);
        const customer = customerMap.get(b.customer_id);
        const existingReview = reviewMap.get(b.id) ?? null;
        const existingReport = reportMap.get(b.id) ?? null;
        return {
          ...b,
          talentName: talent?.display_name || 'Talent YUKU',
          talentAvatar: talent?.avatar_url,
          talentCity: talent?.city,
          customerName: customer?.display_name || 'Pelanggan YUKU',
          customerAvatar: customer?.avatar_url,
          activityTitle: b.service_title_snapshot || categoryMap.get(b.activity_category_id) || 'Aktivitas YUKU',
          refund: refundMap.has(b.id)
            ? {
                id: refundMap.get(b.id).id,
                amount: Number(refundMap.get(b.id).refund_amount),
                status: refundMap.get(b.id).status,
                provider_refund_id: refundMap.get(b.id).provider_refund_id ?? null,
                refund_method: refundMap.get(b.id).refund_method ?? null,
                destination: refundDestinationMap.get(refundMap.get(b.id).id) ?? null,
              }
            : null,
          cancellationCase: cancellationCaseMap.has(b.id)
            ? {
                ...cancellationCaseMap.get(b.id),
                gross_amount: Number(cancellationCaseMap.get(b.id).gross_amount),
                automatic_refund_amount: Number(cancellationCaseMap.get(b.id).automatic_refund_amount),
                retained_pending_admin_amount: Number(cancellationCaseMap.get(b.id).retained_pending_admin_amount),
              }
            : null,
          review: existingReview
            ? {
                id: existingReview.id,
                rating: Number(existingReview.rating),
                review_text: existingReview.review_text ?? null,
                created_at: existingReview.created_at,
              }
            : null,
          report: existingReport
            ? {
                id: existingReport.id,
                category: existingReport.category,
                description: existingReport.description,
                status: existingReport.status,
                created_at: existingReport.created_at,
              }
            : null,
        };
      });

      setBookings(enriched);

      // Jika akun hanya memiliki booking sebagai Talent, buka tab Pesanan Masuk
      // secara otomatis agar halaman tidak tampak kosong pada tab Pelanggan.
      const hasOwnCustomerBookings = enriched.some((booking) => booking.customer_id === currentUser.id);
      const hasOwnTalentBookings = enriched.some((booking) => booking.talent_id === currentUser.id);
      if (!hasOwnCustomerBookings && hasOwnTalentBookings) {
        setRoleFilter('talent');
      }

      hasLoadedOnceRef.current = true;
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengambil riwayat booking.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!initialBookingId || !currentUser || isLoading || openedNotificationBookingIdRef.current === `${initialBookingRequestKey}:${initialBookingId}`) return;

    const target = bookings.find((booking) =>
      booking.id === initialBookingId &&
      (booking.customer_id === currentUser.id || booking.talent_id === currentUser.id)
    );

    if (!target) {
      if (!errorMsg) setErrorMsg('Pesanan tidak ditemukan atau tidak dapat diakses oleh akun ini.');
      openedNotificationBookingIdRef.current = `${initialBookingRequestKey}:${initialBookingId}`;
      return;
    }

    const isCustomerBooking = target.customer_id === currentUser.id;
    setRoleFilter(isCustomerBooking ? 'customer' : 'talent');
    setStatusFilter('all');
    if (['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(target.status)) {
      setChatTarget(target);
    }
    openedNotificationBookingIdRef.current = `${initialBookingRequestKey}:${initialBookingId}`;
  }, [initialBookingId, initialBookingRequestKey, currentUser, isLoading, bookings, errorMsg]);

  useEffect(() => {
    if (currentUser) {
      loadBookings();
    } else {
      setIsLoading(false);
    }
  }, [currentUser, loadBookings]);

  const handleAcceptProfessionalQuote = async (quote: CustomerQuoteRequest) => {
    if (quoteActionId) return;
    setQuoteActionId(quote.id);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.rpc('accept_professional_quote_offer', {
        p_quote_request_id: quote.id,
      });
      if (error) {
        throw new Error(error.message || 'Penawaran belum berhasil disetujui.');
      }

      // The RPC can return success:false when the offer expires between page
      // load and confirmation. Never present a stale offer as accepted.
      if (!data?.success || data.status !== 'accepted') {
        if (data?.status === 'expired') {
          setProfessionalQuotes((items) =>
            items.map((item) => item.id === quote.id ? { ...item, status: 'expired' } : item)
          );
          throw new Error('Penawaran sudah kedaluwarsa. Minta penyedia mengirim penawaran baru.');
        }
        throw new Error(data?.message || 'Penawaran belum dapat disetujui. Muat ulang data dan coba lagi.');
      }

      if (!data.project_order_id) {
        throw new Error('Penawaran disetujui, tetapi nomor pesanan proyek tidak diterima. Muat ulang halaman atau hubungi Admin YUKU.');
      }

      setProfessionalQuotes((items) =>
        items.map((item) => item.id === quote.id ? { ...item, status: 'accepted' } : item)
      );

      // Refresh the already-mounted project-order panel so the newly created
      // order and its QRIS checkout action appear immediately after acceptance.
      window.dispatchEvent(new Event('yuku-professional-project-orders-refresh'));
      setSuccessMsg('Penawaran disetujui. Pesanan proyek sudah dibuat; lanjutkan pembayaran QRIS pada bagian Pesanan Proyek Profesional di halaman ini.');
    } catch (error: unknown) {
      setErrorMsg(error instanceof Error ? error.message : 'Penawaran belum berhasil disetujui. Silakan coba lagi.');
    } finally {
      setQuoteActionId(null);
    }
  };

  const handleWithdrawProfessionalQuote = async (quote: CustomerQuoteRequest) => {
    if (quoteActionId) return;
    setQuoteActionId(quote.id);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.rpc('withdraw_professional_quote_request', {
        p_quote_request_id: quote.id,
      });
      if (error) {
        throw new Error(error.message || 'Permintaan belum berhasil dibatalkan.');
      }
      // Do not change the visible state unless the server confirms the
      // locked quote transition. A stale page or concurrent provider action
      // may make a previously withdrawable quote no longer withdrawable.
      if (data?.success !== true || data.status !== 'withdrawn') {
        throw new Error(data?.message || 'Permintaan sudah berubah dan tidak dapat dibatalkan. Muat ulang data.');
      }
      setProfessionalQuotes((items) =>
        items.map((item) => item.id === quote.id ? { ...item, status: 'withdrawn' } : item)
      );
      setSuccessMsg('Permintaan penawaran berhasil dibatalkan.');
    } catch (error: any) {
      setErrorMsg(error?.message || 'Permintaan belum berhasil dibatalkan.');
    } finally {
      setQuoteActionId(null);
    }
  };

  // Cancel booking handler (Allowed for Customer on pending_payment)
  const handleCancelBooking = async (bookingId: string) => {
    if (!currentUser) return;
    setActionInProgressId(bookingId);
    setErrorMsg(null);
    try {
      const { data: result, error: cancelError } = await supabase.rpc('request_customer_cancellation', {
        p_booking_id: bookingId,
        p_reason: 'Dibatalkan oleh Pelanggan melalui aplikasi',
      });

      if (cancelError) {
        throw new Error(`Gagal membatalkan booking: ${cancelError.message}`);
      }
      if (!result?.case_id) {
        throw new Error('Permintaan pembatalan tidak menghasilkan catatan transaksi. Silakan hubungi Admin YUKU.');
      }

      const refundAmount = Number(result.automatic_refund_amount || 0);
      const retainedAmount = Number(result.retained_pending_admin_amount || 0);
      if (result.policy_code === 'unpaid_cancel') {
        setSuccessMsg('Reservasi yang belum dibayar berhasil dibatalkan.');
      } else if (result.policy_code === 'more_than_24h') {
        setSuccessMsg(`Pembatalan tercatat. Refund ${formatRupiah(refundAmount)} menunggu proses Finance YUKU.`);
      } else if (result.policy_code === '6_to_24h') {
        setSuccessMsg(`Pembatalan tercatat. Refund ${formatRupiah(refundAmount)} menunggu Finance. Sisa ${formatRupiah(retainedAmount)} ditahan untuk keputusan Admin.`);
      } else {
        setSuccessMsg(`Pembatalan tercatat untuk peninjauan Admin. Tidak ada refund otomatis; dana ${formatRupiah(retainedAmount)} ditahan sampai keputusan Admin.`);
      }

      await loadBookings();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membatalkan booking.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleSaveRefundDestination = async (refundId: string) => {
    if (!currentUser) return;
    const accountNumber = refundAccountNumber.replace(/\s/g, '');
    if (refundDestinationType === 'bank_transfer' && (!refundBankName.trim() || !refundAccountHolder.trim() || !/^\d{6,30}$/.test(accountNumber))) {
      setErrorMsg('Lengkapi nama bank, nama pemilik rekening, dan nomor rekening yang valid (6–30 digit).');
      return;
    }
    if (refundDestinationType === 'original_payment_method' && !refundProviderName.trim()) {
      setErrorMsg('Masukkan nama provider atau kanal pembayaran asal.');
      return;
    }
    setSavingRefundDestinationId(refundId); setErrorMsg(null); setSuccessMsg(null);
    try {
      const { error } = await (supabase as any).from('refund_destination_details').upsert({
        refund_id: refundId, customer_id: currentUser.id, destination_type: refundDestinationType,
        bank_name: refundDestinationType === 'bank_transfer' ? refundBankName.trim() : null,
        account_holder_name: refundDestinationType === 'bank_transfer' ? refundAccountHolder.trim() : null,
        account_number: refundDestinationType === 'bank_transfer' ? accountNumber : null,
        provider_name: refundDestinationType === 'original_payment_method' ? refundProviderName.trim() : null,
      }, { onConflict: 'refund_id' });
      if (error) throw error;
      setRefundDestinationEditId(null); setSuccessMsg('Data tujuan pengembalian dana berhasil disimpan.');
      await loadBookings();
    } catch (error: any) { setErrorMsg(error?.message || 'Gagal menyimpan data tujuan refund.'); }
    finally { setSavingRefundDestinationId(null); }
  };

  const handleTalentBookingAction = async (booking: BookingItem, action: 'confirm' | 'start') => {
    if (!currentUser || booking.talent_id !== currentUser.id) return;

    setActionInProgressId(booking.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const rpcName = action === 'confirm' ? 'talent_confirm_booking' : 'talent_start_booking';
      const { error } = await supabase.rpc(rpcName, { p_booking_id: booking.id });
      if (error) throw new Error(error.message);

      setSuccessMsg(
        action === 'confirm'
          ? 'Pesanan berhasil dikonfirmasi. Mulai aktivitas sesuai jadwal booking.'
          : 'Aktivitas dimulai. Setelah sesi benar-benar selesai, ajukan penyelesaian agar Customer dapat mengonfirmasi.'
      );
      await loadBookings();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Tindakan booking belum berhasil diproses.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleConfirmCompletion = async (booking: BookingItem) => {
    if (!currentUser) return;

    setActionInProgressId(booking.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { data, error } = await supabase.rpc('confirm_booking_completion', {
        p_booking_id: booking.id,
      });
      if (error) throw new Error(error.message);
      if (!data) throw new Error('Konfirmasi penyelesaian tidak berhasil diproses.');

      setSuccessMsg(
        data.completed
          ? 'Kedua pihak telah mengonfirmasi sesi selesai. Saldo Talent akan tersedia jika tidak ada sengketa aktif.'
          : roleFilter === 'talent'
            ? 'Pengajuan penyelesaian tercatat. Menunggu Customer mengonfirmasi sesi selesai.'
            : 'Konfirmasi Anda tercatat. Booking menunggu penyelesaian dari Talent.'
      );
      await loadBookings();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengonfirmasi penyelesaian sesi.');
    } finally {
      setActionInProgressId(null);
    }
  };

  const openReviewModal = (booking: BookingItem) => {
    setReviewTarget(booking);
    setReviewRating(5);
    setHoverRating(0);
    setReviewText('');
    setReviewError(null);
    setSuccessMsg(null);
  };

  const closeReviewModal = () => {
    if (isSubmittingReview) return;
    setReviewTarget(null);
    setReviewError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !reviewTarget) return;

    if (reviewTarget.status !== 'completed') {
      setReviewError('Ulasan hanya dapat dikirim untuk sesi booking yang sudah selesai.');
      return;
    }

    if (reviewTarget.customer_id !== currentUser.id) {
      setReviewError('Hanya Pelanggan yang memesan yang dapat memberikan ulasan pada sesi ini.');
      return;
    }

    if (reviewRating < 1 || reviewRating > 5) {
      setReviewError('Pilih rating antara 1 hingga 5 bintang.');
      return;
    }

    setIsSubmittingReview(true);
    setReviewError(null);

    try {
      const { error } = await supabase.from('reviews').insert({
        booking_id: reviewTarget.id,
        customer_id: currentUser.id,
        talent_id: reviewTarget.talent_id,
        rating: reviewRating,
        review_text: reviewText.trim() || null,
      });

      if (error) {
        if (error.code === '23505') {
          throw new Error('Anda sudah memberikan ulasan untuk booking ini.');
        }
        throw new Error(`Gagal mengirim ulasan: ${error.message}`);
      }

      const talentLabel = reviewTarget.talentName || 'Talent';
      setReviewTarget(null);
      setSuccessMsg(`Terima kasih! Ulasan Anda untuk ${talentLabel} berhasil disimpan.`);
      await loadBookings();
    } catch (err: any) {
      setReviewError(err?.message || 'Terjadi kesalahan saat menyimpan ulasan.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const getRatingLabel = (rating: number) => {
    switch (rating) {
      case 1:
        return '1 / 5 — Kurang Memuaskan';
      case 2:
        return '2 / 5 — Cukup';
      case 3:
        return '3 / 5 — Baik';
      case 4:
        return '4 / 5 — Sangat Baik';
      case 5:
        return '5 / 5 — Luar Biasa';
      default:
        return '';
    }
  };

  const openReportModal = (booking: BookingItem) => {
    setReportTarget(booking);
    setReportCategory('unethical_behavior');
    setReportDescription('');
    setReportError(null);
    setSuccessMsg(null);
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
      setReportError('Mohon jelaskan kronologi atau kendala minimal 15 karakter agar tim admin dapat menindaklanjuti.');
      return;
    }

    const reportedUserId =
      reportTarget.customer_id === currentUser.id ? reportTarget.talent_id : reportTarget.customer_id;

    setIsSubmittingReport(true);
    setReportError(null);

    try {
      const { error } = await supabase.from('reports_complaints').insert({
        reporter_id: currentUser.id,
        reported_user_id: reportedUserId,
        booking_id: reportTarget.id,
        category: reportCategory,
        description: trimmedDesc,
      });

      if (error) {
        throw new Error(`Gagal mengirim laporan: ${error.message}`);
      }

      const code = reportTarget.booking_code;
      setReportTarget(null);
      setSuccessMsg(`Laporan insiden untuk booking ${code} telah diterima dan akan segera ditinjau oleh Tim Keamanan YUKU.`);
      await loadBookings();
    } catch (err: any) {
      setReportError(err?.message || 'Terjadi kesalahan saat mengirim laporan insiden.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  // Status Badge Helper
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'pending_payment':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            <span>Menunggu Pembayaran</span>
          </span>
        );
      case 'paid_held_in_escrow':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-[#6819C8]/15">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Dibayar (Dana di Escrow)</span>
          </span>
        );
      case 'confirmed_by_talent':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-[#6819C8]/15">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Terkonfirmasi Talent</span>
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <Clock className="w-3.5 h-3.5" />
            <span>Aktivitas Berlangsung</span>
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800 border border-green-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Selesai</span>
          </span>
        );
      case 'disputed_hold':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Dalam Penanganan Sengketa</span>
          </span>
        );
      case 'refunded':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Dana Dikembalikan</span>
          </span>
        );
      case 'cancelled_by_customer':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <XCircle className="w-3.5 h-3.5" />
            <span>Dibatalkan Pelanggan</span>
          </span>
        );
      case 'cancelled_by_talent':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5" />
            <span>Dibatalkan Talent</span>
          </span>
        );
      case 'expired':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-200">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Kedaluwarsa</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  // Format Date & Time
  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  const formatBookingDateTime = (isoString: string, city?: string) => {
    try {
      const timezone = getIndonesiaTimezone(city);
      return timezone
        ? `${formatZonedDateTime(isoString, timezone)} ${getIndonesiaTimeLabel(city) || ''}`.trim()
        : `${formatDateTime(isoString)} (zona waktu layanan belum terverifikasi)`;
    } catch (error) {
      console.warn('YUKU: format jadwal booking gagal; gunakan waktu perangkat.', error);
      return formatDateTime(isoString);
    }
  };

  // Filter Bookings by Role & Status
  const filteredBookings = bookings.filter((b) => {
    const isAsCustomer = b.customer_id === currentUser?.id;
    const isAsTalent = b.talent_id === currentUser?.id;

    if (roleFilter === 'customer' && !isAsCustomer) return false;
    if (roleFilter === 'talent' && !isAsTalent) return false;

    if (statusFilter !== 'all' && b.status !== statusFilter) {
      return false;
    }

    return true;
  });

  const hasCustomerBookings = bookings.some((b) => b.customer_id === currentUser?.id);
  const hasTalentBookings = bookings.some((b) => b.talent_id === currentUser?.id);

  if (isCheckingAuth) {
    return (
      <div className="yuku-booking-history-state py-24 bg-[var(--yuku-canvas)] min-h-[60vh] flex items-center justify-center">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#53169D]" />
          <span>Memeriksa sesi pengguna...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="yuku-booking-history-state py-16 bg-[var(--yuku-canvas)] min-h-[60vh]">
        <div className="max-w-md mx-auto px-4 text-center bg-white p-8 rounded-3xl border border-slate-200 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-4">
          <div className="w-14 h-14 bg-[#6819C8] text-white rounded-full flex items-center justify-center mx-auto">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Masuk untuk Melihat Riwayat Booking
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Daftar reservasi dan transaksi aman YUKU tersimpan rapi di akun Anda. Silakan masuk terlebih dahulu untuk memantau status pesanan.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              onClick={() => onNavigate('/login')}
              className="px-6 py-2.5 bg-[#53169D] text-white font-bold text-xs rounded-xl hover:bg-purple-800 shadow-xs cursor-pointer"
            >
              Masuk ke Akun
            </button>
            <button
              onClick={() => onNavigate('/talent')}
              className="px-4 py-2.5 bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl hover:bg-slate-200 cursor-pointer"
            >
              Jelajahi Talent
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="yuku-booking-history w-full min-w-0 min-h-screen overflow-x-hidden bg-white py-2.5 sm:py-8">
      <div className="mx-auto w-full max-w-6xl space-y-3 px-3 sm:space-y-6 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-2.5 rounded-[20px] border border-white bg-white/95 p-3 shadow-[0_12px_32px_-24px_rgba(76,29,149,0.3)] ring-1 ring-[#8B5CF6]/15 sm:flex-row sm:items-center sm:justify-between sm:rounded-2xl sm:p-6">
          <div>
            <span className="text-xs font-bold text-[#53169D] tracking-wider uppercase mb-1 block">
              Manajemen Reservasi & Transaksi
            </span>
            <h1 className="text-xl sm:text-3xl font-black text-[#1E0938] tracking-tight">
              Riwayat Booking Saya
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Pantau jadwal pertemuan, status pembayaran, dan perlindungan escrow langsung dari akun YUKU Anda.
            </p>
          </div>

          <button
            onClick={loadBookings}
            disabled={isLoading}
            className="min-h-11 w-full sm:w-auto self-start sm:self-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#F7F7F8] border border-[#E5D9F5] rounded-xl text-xs font-bold text-[#53169D] hover:bg-white shadow-sm cursor-pointer disabled:opacity-50 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Data</span>
          </button>
        </div>

        {roleFilter === 'customer' && <ProfessionalProjectCustomerOrders />}

        {professionalQuotes.length > 0 && <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-extrabold text-slate-900">Penawaran Jasa Profesional</h2><span className="text-[10px] text-slate-500">{professionalQuotes.length} permintaan</span></div>
          <div className="mt-3 space-y-3">{professionalQuotes.map((quote) => <article key={quote.id} className="rounded-xl border border-slate-100 p-3">
            <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">Permintaan jasa proyek</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${quote.status === 'offered' ? 'bg-amber-50 text-amber-800' : quote.status === 'accepted' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{quote.status === 'requested' ? 'Menunggu penawaran' : quote.status === 'offered' ? 'Menunggu persetujuanmu' : quote.status === 'accepted' ? 'Harga disetujui' : quote.status === 'declined' ? 'Tidak diterima penyedia' : quote.status === 'withdrawn' ? 'Dibatalkan' : quote.status}</span></div>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{quote.customer_brief}</p>
            {quote.offer_amount !== null && <div className="mt-3 rounded-lg bg-violet-50 p-3"><p className="text-sm font-extrabold text-violet-900">Rp {Number(quote.offer_amount).toLocaleString('id-ID')}</p><p className="mt-1 whitespace-pre-wrap text-xs text-violet-800">{quote.offer_message}</p></div>}
            {quote.status === 'offered' && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-bold text-amber-900">Penawaran diterima untuk ditinjau</p><p className="mt-1 text-[11px] leading-relaxed text-amber-800">Persetujuan harga dan pembayaran proyek sementara belum dibuka karena perlindungan booking, escrow, refund, dan pencairan Profesional masih diselesaikan. Belum ada pesanan atau tagihan yang dibuat. Permintaan ini tetap tersimpan; kamu dapat membatalkannya atau menunggu kesiapan transaksi.</p></div>}
            {['requested','offered'].includes(quote.status) && <button type="button" disabled={quoteActionId !== null} onClick={() => void handleWithdrawProfessionalQuote(quote)} className="mt-2 min-h-9 w-full rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 disabled:opacity-50">Batalkan permintaan</button>}
            {quote.status === 'accepted' && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-900">Pesanan proyek sudah dibuat. Lanjutkan pembayaran QRIS pada bagian Pesanan Proyek Profesional di halaman ini. Penyedia baru dapat mulai bekerja setelah Finance memverifikasi pembayaran.</p>}
          </article>)}</div>
        </section>}

        {/* Role Selector Tabs (shown only if user also has bookings as Talent) */}
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          {bookings.some((b) => b.talent_id === currentUser?.id) ? (
            <div className="grid w-full grid-cols-2 gap-1.5 p-1.5 bg-white/90 border border-white ring-1 ring-[#8B5CF6]/15 rounded-xl text-[11px] sm:text-xs font-bold sm:w-auto">
              <button
                type="button"
                onClick={() => setRoleFilter('customer')}
                className={`min-h-11 min-w-0 whitespace-normal text-center px-2 sm:px-4 py-2.5 rounded-lg transition-all duration-300 cursor-pointer ${
                  roleFilter === 'customer'
                    ? 'bg-white text-purple-900 shadow-[0_6px_18px_-8px_rgba(76,29,149,0.35)] ring-1 ring-purple-100'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sebagai Pelanggan (Pesanan Saya)
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter('talent')}
                className={`min-h-11 min-w-0 whitespace-normal text-center px-2 sm:px-4 py-2.5 rounded-lg transition-all duration-300 cursor-pointer ${
                  roleFilter === 'talent'
                    ? 'bg-white text-purple-900 shadow-[0_6px_18px_-8px_rgba(76,29,149,0.35)] ring-1 ring-purple-100'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sebagai Talent (Pesanan Masuk)
              </button>
            </div>
          ) : (
            <div className="text-xs font-bold text-purple-900 bg-[#F4F4F6] border border-[#6819C8]/15 px-3.5 py-2 rounded-xl">
              Pesanan Saya (Pelanggan)
            </div>
          )}

          {/* Status Filter */}
          <div className="flex w-full sm:w-auto items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium hidden sm:inline">Filter Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-11 w-full sm:w-auto min-w-0 flex-1 sm:flex-none p-2.5 bg-white border border-[#E5D9F5] rounded-xl text-xs font-semibold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/20 transition-all"
            >
              <option value="all">Semua Status</option>
              <option value="pending_payment">Menunggu Pembayaran</option>
              <option value="paid_held_in_escrow">Dibayar (Escrow)</option>
              <option value="confirmed_by_talent">Terkonfirmasi Talent</option>
              <option value="in_progress">Aktivitas Berlangsung</option>
              <option value="completed">Selesai</option>
              <option value="disputed_hold">Dalam Penanganan Sengketa</option>
              <option value="refunded">Dana Dikembalikan</option>
              <option value="cancelled_by_customer">Dibatalkan Pelanggan</option>
              <option value="cancelled_by_talent">Dibatalkan Talent</option>
              <option value="expired">Kedaluwarsa</option>
            </select>
          </div>
        </div>

        {/* Success Notification */}
        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <p className="font-semibold">{successMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Error Notification */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">{errorMsg}</p>
              <button
                onClick={loadBookings}
                className="mt-2 text-rose-700 underline font-bold cursor-pointer"
              >
                Coba Muat Ulang
              </button>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading ? (
          <div className="space-y-4">
            <div className="h-32 bg-slate-200 animate-pulse rounded-2xl" />
            <div className="h-32 bg-slate-200 animate-pulse rounded-2xl" />
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="space-y-4 rounded-[22px] border border-white bg-white/95 p-6 text-center shadow-sm ring-1 ring-[#8B5CF6]/10 sm:rounded-2xl sm:p-12">
            <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto">
              <CalendarCheck className="w-8 h-8" />
            </div>
            {statusFilter !== 'all' ? (
              <>
                <h3 className="text-lg font-bold text-slate-800">Tidak Ada Booking dengan Status Ini</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Belum ada pesanan {roleFilter === 'customer' ? 'milik Anda' : 'yang masuk ke akun Talent Anda'} dengan status “{statusFilter.replace(/_/g, ' ')}”. Data booking lainnya tetap tersimpan.
                </p>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="px-5 py-2.5 bg-[#53169D] text-white text-xs font-bold rounded-xl hover:bg-purple-800 shadow-xs cursor-pointer"
                >
                  Tampilkan Semua Status
                </button>
              </>
            ) : (
              <>
                <h3 className="text-lg font-bold text-slate-800">
                  Belum Ada Reservasi {roleFilter === 'customer' ? 'Pesanan' : 'Masuk'}
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  {roleFilter === 'customer'
                    ? 'Anda belum memiliki riwayat reservasi aktif. Jelajahi katalog Talent untuk menemukan teman aktivitas sosial positif.'
                    : 'Belum ada pesanan yang masuk ke profil Talent Anda saat ini.'}
                </p>
                {roleFilter === 'customer' && (
                  <button
                    onClick={() => onNavigate('/talent')}
                    className="px-5 py-2.5 bg-[#53169D] text-white text-xs font-bold rounded-xl hover:bg-purple-800 shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>Cari Teman Aktivitas</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((item) => (
              <div
                key={item.id}
                className="relative min-w-0 space-y-3 rounded-[20px] border border-white bg-white/95 p-3 shadow-[0_12px_30px_-24px_rgba(76,29,149,0.28)] ring-1 ring-[#8B5CF6]/10 transition-shadow duration-200 sm:space-y-4 sm:rounded-2xl sm:p-6"
              >
                {/* Top Row: Code, Date created, Status */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 border-b border-slate-100 pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-purple-900 bg-[#F4F4F6] border border-[#6819C8]/15 px-2.5 py-1 rounded-md shrink-0">
                      {item.booking_code}
                    </span>
                    <span className="min-w-0 break-words text-[11px] text-slate-400">
                      Diajukan {formatDateTime(item.created_at)}
                    </span>
                  </div>

                  <div>{renderStatusBadge(item.status)}</div>
                </div>

                {item.status === 'paid_held_in_escrow' && (
                  <BookingConfirmationCountdown bookingId={item.id} />
                )}

                {/* Main Booking Details */}
                <div className="grid min-w-0 grid-cols-1 items-start gap-3.5 sm:gap-5 md:grid-cols-12">
                  {/* Partner Profile (Talent or Customer) */}
                  <div className="flex min-w-0 items-center gap-3 md:col-span-4">
                    <div className="w-14 h-14 rounded-2xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200 flex items-center justify-center">
                      {(roleFilter === 'customer' ? item.talentAvatar : item.customerAvatar) ? (
                        <img
                          src={roleFilter === 'customer' ? item.talentAvatar : item.customerAvatar}
                          alt={roleFilter === 'customer' ? 'Foto Talent' : 'Foto Pelanggan Pemesan'}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 uppercase font-bold block">
                        {roleFilter === 'customer' ? 'Talent YUKU' : 'Pelanggan Pemesan'}
                      </span>
                      <h4 className="text-sm font-extrabold text-slate-900">
                        {roleFilter === 'customer' ? item.talentName : item.customerName}
                      </h4>
                      <span className="text-xs text-[#53169D] font-semibold block">
                        {item.activityTitle}
                      </span>
                    </div>
                  </div>

                  {/* Schedule & Location */}
                  <div className="min-w-0 space-y-2 rounded-xl border border-[#E7E7EB] bg-[#F7F7F8] p-3 text-xs text-slate-600 md:col-span-5 md:border-0 md:bg-transparent md:p-0">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#6819C8] shrink-0" />
                      <span>
                        <strong>Jadwal:</strong> {formatBookingDateTime(item.start_time, item.talentCity)} ({item.duration_hours} Jam)
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <span>
                          <strong>Lokasi:</strong> {item.meeting_location_name}
                        </span>
                        {item.meeting_location_address && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {item.meeting_location_address}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.activity_note?.trim() && (
                    <div className="rounded-xl border border-[#E5D9F5] bg-[#FAF7FF] p-3 text-xs text-slate-700 md:col-span-9">
                      <p className="mb-1 font-bold text-[#53169D]">Catatan Kegiatan Customer</p>
                      <p className="whitespace-pre-wrap break-words">{item.activity_note}</p>
                    </div>
                  )}

                  {/* Pricing & Escrow */}
                  <div className="space-y-1 rounded-xl border border-[#E5D9F5] bg-[#F7F7F8] p-3 text-left md:col-span-3 md:border-0 md:bg-transparent md:p-0 md:text-right">
                    <span className="text-[11px] text-slate-400 font-medium block">
                      Total Biaya Sesi
                    </span>
                    <div className="text-lg font-black text-[#1E0938] tabular-nums tracking-tight">
                      {formatRupiah(item.gross_amount)}
                    </div>
{['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(item.status) && (
                      <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full inline-block font-semibold">
                        Pembayaran diproses melalui escrow YUKU
                      </span>
                    )}
                  </div>
                </div>

                {roleFilter === 'customer' && item.status === 'pending_payment' && (
                  <div className="space-y-3">
                    {item.payment_route === null && (
                      <div className="space-y-3 rounded-2xl border border-[#E7E7EB] bg-white p-3.5 shadow-sm ring-1 ring-[#8B5CF6]/10 sm:p-4">
                        <div><h3 className="text-sm font-extrabold text-[#3D1174]">Pilih Metode Pembayaran</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Pilih satu metode. Pilihan akan dikunci untuk booking ini agar instruksi pembayaran tetap konsisten.</p></div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {availablePaymentMethods.qris && <button type="button" onClick={async () => { const { error } = await (supabase as any).rpc('claim_booking_payment_route', { p_booking_id: item.id, p_route: 'manual_qris' }); if (error) setErrorMsg(error.message); else setBookings(prev => prev.map(b => b.id === item.id ? { ...b, payment_route: 'manual_qris' as const } : b)); }} className="flex min-h-14 items-center justify-center rounded-xl border border-[#E7E7EB] bg-[#F4F4F6] px-4 py-3 text-center text-xs font-extrabold text-[#53169D] shadow-sm transition hover:border-[#8B5CF6] hover:bg-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/30">Bayar dengan QRIS</button>}
                          {availablePaymentMethods.bankTransfer && <button type="button" onClick={async () => { const { error } = await (supabase as any).rpc('get_bank_transfer_instructions', { p_booking_id: item.id }); if (error) setErrorMsg(error.message); else setBookings(prev => prev.map(b => b.id === item.id ? { ...b, payment_route: 'manual_bank_transfer' as const } : b)); }} className="flex min-h-14 items-center justify-center rounded-xl border border-[#E7E7EB] bg-white px-4 py-3 text-center text-xs font-extrabold text-slate-800 shadow-sm transition hover:border-[#8B5CF6] hover:bg-[#F7F7F8] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/30">Transfer Bank</button>}
                          {!availablePaymentMethods.qris && !availablePaymentMethods.bankTransfer && <p className="col-span-full rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{availablePaymentMethods.loading ? 'Memuat metode pembayaran...' : 'Metode pembayaran sementara belum tersedia. Silakan hubungi Bantuan YUKU.'}</p>}
                        </div>
                      </div>
                    )}
                    {item.payment_route === 'xendit' && item.status === 'pending_payment' && (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                        <p className="text-xs leading-relaxed text-amber-900">
                          Metode pembayaran lama ini sudah tidak tersedia. Jangan gunakan tautan pembayaran sebelumnya.
                          Hubungi Bantuan YUKU agar tim kami membantu menyelesaikan booking ini.
                        </p>
                      </div>
                    )}
                    {item.payment_route === 'manual_qris' && <QrisCustomerPaymentPanel bookingId={item.id} expiresAt={item.payment_expires_at} amount={Number(item.gross_amount)} bookingStatus={item.status} paymentRoute={item.payment_route} />}
                    {item.payment_route === 'manual_bank_transfer' && <BankTransferCustomerPaymentPanel bookingId={item.id} expiresAt={item.payment_expires_at} amount={Number(item.gross_amount)} bookingStatus={item.status} paymentRoute={item.payment_route} onRouteClaimed={(route) => setBookings(prev => prev.map(b => b.id === item.id ? { ...b, payment_route: route } : b))} />}
                  </div>
                )}

                {/* Bottom Row: Review Section for Completed Bookings */}
                {item.status === 'completed' && (
                  <div className="pt-3 border-t border-slate-100">
                    {item.review ? (
                      <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800">
                              {roleFilter === 'customer' ? 'Ulasan Anda' : 'Ulasan dari Pelanggan'}
                            </span>
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  className={`w-3.5 h-3.5 ${
                                    star <= item.review!.rating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-300'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="font-bold text-amber-800 tabular-nums">
                              {item.review.rating}/5
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(item.review.created_at)}
                          </span>
                        </div>
                        {item.review.review_text ? (
                          <p className="text-slate-700 leading-relaxed">
                            "{item.review.review_text}"
                          </p>
                        ) : (
                          <p className="text-slate-400 italic">
                            Rating diberikan tanpa komentar tambahan.
                          </p>
                        )}
                      </div>
                    ) : roleFilter === 'customer' && item.customer_id === currentUser?.id ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <span className="text-slate-600">
                          Sesi telah selesai. Bagikan pengalaman Anda bersama {item.talentName}.
                        </span>
                        <button
                          type="button"
                          onClick={() => openReviewModal(item)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#53169D] hover:bg-purple-800 text-white font-bold text-xs rounded-xl shadow-2xs transition-colors cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                          <span>Beri Ulasan</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}

                {roleFilter === 'customer' && item.cancellationCase && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-950 space-y-1">
                      <div className="font-bold">Rincian pembatalan dan keputusan Admin</div>
                      <div>Nilai booking: {formatRupiah(item.cancellationCase.gross_amount)}</div>
                      <div>Refund otomatis: {formatRupiah(item.cancellationCase.automatic_refund_amount)}</div>
                      <div>Dana ditahan untuk keputusan Admin: {formatRupiah(item.cancellationCase.retained_pending_admin_amount)}</div>
                      <div>Status: {({ 
                        no_admin_review_required: 'Tidak memerlukan pemeriksaan Admin',
                        pending_admin_review: 'Menunggu pemeriksaan Admin',
                        pending_review: 'Menunggu pemeriksaan Admin',
                        resolved: 'Keputusan Admin sudah diberikan',
                      } as Record<string, string>)[item.cancellationCase.case_status] || 'Sedang diproses YUKU'}</div>
                      {item.cancellationCase.admin_decision && <div>Keputusan: {({
                        refund_customer: 'Refund kepada pelanggan',
                        release_to_talent: 'Dana diberikan kepada Talent sesuai hasil pemeriksaan',
                        split_refund: 'Pengembalian dana sebagian sesuai keputusan Admin',
                        no_refund: 'Tidak ada refund sesuai keputusan Admin',
                      } as Record<string, string>)[item.cancellationCase.admin_decision] || 'Keputusan Admin tercatat'}</div>}
                      {item.cancellationCase.admin_hold_until && item.cancellationCase.case_status !== 'resolved' && (
                        <div>Batas penahanan dana: {formatDateTime(item.cancellationCase.admin_hold_until)}</div>
                      )}
                      {item.cancellationCase.resolved_at && <div>Diputuskan pada: {formatDateTime(item.cancellationCase.resolved_at)}</div>}
                      <div className="pt-1 text-violet-800">Rincian ini mengikuti catatan pembatalan resmi YUKU. Dana belum dianggap diterima sampai proses refund selesai.</div>
                    </div>
                  </div>
                )}

                {roleFilter === 'customer' && ['cancelled_by_customer', 'cancelled_by_talent', 'expired'].includes(item.status) && item.refund && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 space-y-1">
                      <div className="font-bold">Informasi refund: {formatRupiah(item.refund.amount)}</div>
                      <div>Status: {{
                        requested: 'Permintaan refund tercatat, menunggu Finance mengembalikan dana',
                        approved: 'Refund disetujui, menunggu pelaksanaan oleh Finance',
                        processed: 'Finance mencatat refund telah dikirim; periksa kanal pembayaran asal',
                        rejected: 'Permintaan refund ditolak oleh Finance',
                      }[item.refund.status]}</div>
                      {item.refund.refund_method && <div>Metode pengembalian: {item.refund.refund_method === 'bank_transfer' ? 'Transfer bank' : 'Provider pembayaran'}</div>}
                      {item.refund.provider_refund_id && <div>Referensi refund: <span className="font-mono">{item.refund.provider_refund_id}</span></div>}
                      {item.refund.status === 'processed' && <div>Catatan: status diproses bukan konfirmasi bahwa dana sudah masuk ke rekening atau saldo Anda. Periksa kanal pembayaran asal dan hubungi Bantuan YUKU jika dana belum diterima.</div>}
                      {item.refund.status === 'requested' && <div>Dana belum dikembalikan. Finance perlu menyelesaikan pengembalian terlebih dahulu.</div>}
                      {item.refund.status !== 'processed' && item.refund.status !== 'rejected' && (
                        <div className="mt-3 pt-3 border-t border-amber-200 space-y-2">
                          <div className="font-bold">Data tujuan pengembalian dana</div>
                          {item.refund.destination && refundDestinationEditId !== item.id && (
                            <div className="rounded-lg bg-white/80 border border-amber-200 p-2 space-y-1">
                              <div>Tujuan: {item.refund.destination.destination_type === 'bank_transfer' ? 'Transfer bank' : 'Metode pembayaran asal'}</div>
                              {item.refund.destination.destination_type === 'bank_transfer' ? <>
                                <div>Bank: {item.refund.destination.bank_name}</div>
                                <div>Nama pemilik: {item.refund.destination.account_holder_name}</div>
                                <div>Nomor rekening: ••••••{(item.refund.destination.account_number || '').slice(-4)}</div>
                              </> : <div>Provider: {item.refund.destination.provider_name}</div>}
                              <button type="button" onClick={() => {
                                setRefundDestinationType(item.refund!.destination!.destination_type);
                                setRefundBankName(item.refund!.destination!.bank_name || '');
                                setRefundAccountHolder(item.refund!.destination!.account_holder_name || '');
                                setRefundAccountNumber(item.refund!.destination!.account_number || '');
                                setRefundProviderName(item.refund!.destination!.provider_name || '');
                                setRefundDestinationEditId(item.id);
                              }} className="text-purple-700 font-bold underline">Ubah data tujuan</button>
                            </div>
                          )}
                          {(!item.refund.destination || refundDestinationEditId === item.id) && (
                            <div className="rounded-lg bg-white border border-amber-200 p-3 space-y-2">
                              <label className="block font-semibold">Dana dikembalikan ke</label>
                              <select value={refundDestinationType} onChange={(e) => setRefundDestinationType(e.target.value as any)} className="min-h-11 w-full rounded-lg border border-amber-300 bg-white px-3">
                                <option value="bank_transfer">Rekening bank saya</option>
                                <option value="original_payment_method">Metode pembayaran asal</option>
                              </select>
                              {refundDestinationType === 'bank_transfer' ? <>
                                <input value={refundBankName} onChange={(e) => setRefundBankName(e.target.value)} placeholder="Nama bank (contoh: BCA)" maxLength={80} className="min-h-11 w-full rounded-lg border border-amber-300 px-3" />
                                <input value={refundAccountHolder} onChange={(e) => setRefundAccountHolder(e.target.value)} placeholder="Nama pemilik rekening" maxLength={120} className="min-h-11 w-full rounded-lg border border-amber-300 px-3" />
                                <input value={refundAccountNumber} onChange={(e) => setRefundAccountNumber(e.target.value)} placeholder="Nomor rekening tujuan" inputMode="numeric" maxLength={30} className="min-h-11 w-full rounded-lg border border-amber-300 px-3" />
                              </> : <input value={refundProviderName} onChange={(e) => setRefundProviderName(e.target.value)} placeholder="Nama provider/kanal pembayaran" maxLength={80} className="min-h-11 w-full rounded-lg border border-amber-300 px-3" />}
                              <p className="text-[10px] text-amber-900">Data rekening hanya dapat dilihat oleh Anda dan Admin Finance. Nomor rekening disamarkan di riwayat Anda.</p>
                              <button type="button" onClick={() => handleSaveRefundDestination(item.refund!.id)} disabled={savingRefundDestinationId === item.refund.id} className="min-h-11 w-full rounded-lg bg-purple-700 text-white font-bold disabled:opacity-50">{savingRefundDestinationId === item.refund.id ? 'Menyimpan...' : 'Simpan tujuan refund'}</button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {roleFilter === 'talent' && item.status === 'paid_held_in_escrow' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 text-xs">
                    <p className="text-slate-600">Pembayaran sudah diamankan di escrow. Konfirmasikan pesanan sebelum sesi dimulai.</p>
                    <button
                      type="button"
                      onClick={() => handleTalentBookingAction(item, 'confirm')}
                      disabled={actionInProgressId === item.id}
                      className="min-h-11 w-full rounded-xl bg-[#53169D] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-purple-800 disabled:opacity-50 sm:w-auto"
                    >
                      {actionInProgressId === item.id ? 'Memproses...' : 'Konfirmasi Pesanan'}
                    </button>
                  </div>
                )}

                {roleFilter === 'talent' && item.status === 'confirmed_by_talent' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 text-xs">
                    <p className="text-slate-600">Mulai sesi hanya pada rentang waktu yang diizinkan sesuai jadwal booking.</p>
                    <button
                      type="button"
                      onClick={() => handleTalentBookingAction(item, 'start')}
                      disabled={actionInProgressId === item.id}
                      className="min-h-11 w-full rounded-xl bg-[#53169D] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-purple-800 disabled:opacity-50 sm:w-auto"
                    >
                      {actionInProgressId === item.id ? 'Memproses...' : 'Mulai Aktivitas'}
                    </button>
                  </div>
                )}

                {roleFilter === 'talent' && item.status === 'in_progress' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 text-xs">
                    {item.talent_completed_at ? (
                      <span className="text-amber-700 font-semibold">Pengajuan penyelesaian tercatat. Menunggu Customer mengonfirmasi sesi selesai.</span>
                    ) : (
                      <>
                        <p className="text-slate-600">Setelah aktivitas benar-benar selesai, ajukan penyelesaian. Dana tetap ditahan sampai Customer mengonfirmasi.</p>
                        <button
                          type="button"
                          onClick={() => handleConfirmCompletion(item)}
                          disabled={actionInProgressId === item.id}
                          className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
                        >
                          {actionInProgressId === item.id ? 'Mengirim...' : 'Ajukan Sesi Selesai'}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {roleFilter === 'customer' && item.status === 'in_progress' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                    {item.talent_completed_at ? (
                      item.customer_completed_at ? (
                        <span className="text-amber-700 font-semibold">Konfirmasi Anda tercatat. Penyelesaian sedang disinkronkan.</span>
                      ) : (
                        <>
                          <span className="text-slate-600">Talent telah mengajukan penyelesaian. Periksa sesi dan konfirmasikan hanya jika aktivitas benar-benar selesai.</span>
                          <button
                            type="button"
                            onClick={() => setCompletionTarget(item)}
                            disabled={actionInProgressId === item.id}
                            className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
                          >
                            {actionInProgressId === item.id ? 'Menyimpan...' : 'Konfirmasi Sesi Selesai'}
                          </button>
                        </>
                      )
                    ) : (
                      <span className="text-amber-700 font-semibold">Menunggu Talent mengajukan penyelesaian sesi.</span>
                    )}
                  </div>
                )}

                {/* Bottom Row: Actions & Expiration Notice */}
                {roleFilter === 'customer' && ['pending_payment', 'paid_held_in_escrow', 'confirmed_by_talent'].includes(item.status) && new Date(item.start_time).getTime() > Date.now() && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2 text-amber-800 bg-amber-50 px-3 py-2.5 rounded-lg border border-amber-200 text-[11px] leading-relaxed">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {item.status === 'pending_payment'
                          ? 'Slot waktu dikunci sementara. Selesaikan pembayaran sebelum batas waktu yang ditampilkan pada informasi pembayaran.'
                          : 'Pembatalan mengikuti kebijakan refund YUKU berdasarkan waktu sebelum sesi. Sisa dana tertentu dapat ditahan untuk peninjauan Admin.'}
                      </span>
                    </div>

                    <button
                        onClick={() => setCancelBookingId(item.id)}
                        disabled={actionInProgressId === item.id}
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-700 cursor-pointer disabled:opacity-50 sm:w-auto"
                      >
                        {actionInProgressId === item.id ? 'Membatalkan...' : 'Batalkan Reservasi'}
                    </button>
                  </div>
                )}

                {/* Bottom Row: Incident Report Status or Action */}
                {item.report ? (
                  <div className="pt-3 border-t border-slate-100">
                    {(() => {
                      const statusMeta = getReportStatusMeta(item.report.status);
                      return (
                        <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                              <span className="font-bold text-slate-900">
                                Laporan Insiden: {getReportCategoryLabel(item.report.category)}
                              </span>
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="text-slate-700 leading-relaxed">{item.report.description}</p>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  ['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(item.status) && (
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setChatTarget(item)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F4F6] hover:bg-purple-100 text-purple-900 border border-[#6819C8]/15 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#53169D]" />
                        <span>
                          Chat {roleFilter === 'customer' ? 'Talent' : 'Pelanggan'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openReportModal(item)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-rose-700 transition-colors cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Laporkan Insiden / Pelanggaran</span>
                      </button>
                    </div>
                  )
                )}
                {item.report && ['paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'completed', 'disputed_hold'].includes(item.status) && (
                  <div className="pt-2 flex items-center justify-start">
                    <button
                      type="button"
                      onClick={() => setChatTarget(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F4F6] hover:bg-purple-100 text-purple-900 border border-[#6819C8]/15 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#53169D]" />
                      <span>Chat {roleFilter === 'customer' ? 'Talent' : 'Pelanggan'}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Customer completion confirmation */}
      <Modal
        isOpen={Boolean(completionTarget)}
        onClose={() => actionInProgressId !== completionTarget?.id && setCompletionTarget(null)}
        title="Konfirmasi Sesi Selesai"
      >
        <div className="space-y-4 text-sm">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <p className="text-xs leading-relaxed">Pastikan sesi bersama Talent benar-benar sudah selesai. Konfirmasi ini akan dicatat dan booking menunggu konfirmasi Talent jika belum ada.</p>
          </div>
          {completionTarget && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs font-bold text-slate-800">{completionTarget.booking_code}</p>
              <p className="mt-1 text-xs text-slate-600">{completionTarget.talentName || 'Talent YUKU'} · {completionTarget.activityTitle}</p>
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setCompletionTarget(null)} disabled={actionInProgressId === completionTarget?.id} className="min-h-11 rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Kembali</button>
            <button
              type="button"
              onClick={() => {
                if (!completionTarget) return;
                const booking = completionTarget;
                setCompletionTarget(null);
                void handleConfirmCompletion(booking);
              }}
              disabled={!completionTarget || actionInProgressId === completionTarget?.id}
              className="min-h-11 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >Konfirmasi Sesi Selesai</button>
          </div>
        </div>
      </Modal>

      {/* Customer cancellation confirmation */}
      <Modal
        isOpen={Boolean(cancelBookingId)}
        onClose={() => actionInProgressId !== cancelBookingId && setCancelBookingId(null)}
        title="Konfirmasi Pembatalan Reservasi"
      >
        <div className="space-y-4 text-sm">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <p className="text-xs leading-relaxed">Pembatalan akan dicatat sesuai kebijakan refund YUKU berdasarkan waktu sebelum sesi. Refund tidak selalu diproses otomatis; sebagian dana dapat ditahan untuk peninjauan Admin.</p>
          </div>
          <p className="text-xs text-slate-600">Apakah kamu yakin ingin membatalkan reservasi ini?</p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setCancelBookingId(null)} disabled={actionInProgressId === cancelBookingId} className="min-h-11 rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Kembali</button>
            <button
              type="button"
              onClick={() => {
                if (!cancelBookingId) return;
                const bookingId = cancelBookingId;
                setCancelBookingId(null);
                void handleCancelBooking(bookingId);
              }}
              disabled={!cancelBookingId || actionInProgressId === cancelBookingId}
              className="min-h-11 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >Batalkan Reservasi</button>
          </div>
        </div>
      </Modal>

      {/* Review Submission Modal */}
      <Modal
        isOpen={Boolean(reviewTarget)}
        onClose={closeReviewModal}
        title="Beri Ulasan & Rating Sesi"
      >
        {reviewTarget && (
          <form onSubmit={handleSubmitReview} className="space-y-5 text-xs">
            <div className="p-3.5 rounded-xl bg-[#F4F4F6]/70 border border-purple-100 flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] text-[#53169D] font-bold uppercase block">
                  {reviewTarget.booking_code}
                </span>
                <p className="text-sm font-extrabold text-slate-900">
                  {reviewTarget.talentName}
                </p>
                <p className="text-[11px] text-slate-500">
                  {reviewTarget.activityTitle} • {formatBookingDateTime(reviewTarget.start_time, reviewTarget.talentCity)}
                </p>
              </div>
            </div>

            {reviewError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{reviewError}</span>
              </div>
            )}

            {/* Star Rating Selector */}
            <div className="space-y-2">
              <label className="block font-bold text-slate-800">
                Penilaian Anda (1–5 Bintang)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const isFilled = starValue <= (hoverRating || reviewRating);
                  return (
                    <button
                      key={starValue}
                      type="button"
                      onClick={() => setReviewRating(starValue)}
                      onMouseEnter={() => setHoverRating(starValue)}
                      onMouseLeave={() => setHoverRating(0)}
                      aria-label={`Beri ${starValue} bintang`}
                      className="p-1.5 rounded-lg hover:bg-amber-50 transition-transform hover:scale-110 cursor-pointer focus:outline-none"
                    >
                      <Star
                        className={`w-7 h-7 transition-colors ${
                          isFilled ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
                <span className="ml-2 text-xs font-bold text-slate-700">
                  {getRatingLabel(hoverRating || reviewRating)}
                </span>
              </div>
            </div>

            {/* Review Textarea */}
            <div className="space-y-1.5">
              <label htmlFor="review-text-input" className="flex items-center justify-between font-bold text-slate-800">
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#6819C8]" />
                  <span>Ceritakan Pengalaman Anda (Opsional)</span>
                </span>
                <span className="text-[11px] font-normal text-slate-400">
                  {reviewText.length}/500
                </span>
              </label>
              <textarea
                id="review-text-input"
                rows={4}
                maxLength={500}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Bagaimana kesan Anda selama aktivitas bersama Talent? (Contoh: ramah, tepat waktu, obrolan seru)"
                className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-600 text-slate-800 placeholder:text-slate-400 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeReviewModal}
                disabled={isSubmittingReview}
                className="px-4 py-2.5 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingReview}
                className="px-5 py-2.5 rounded-xl bg-[#53169D] hover:bg-purple-800 text-white font-bold shadow-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmittingReview ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <span>Kirim Ulasan</span>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Incident Report Modal */}
      <Modal
        isOpen={Boolean(reportTarget)}
        onClose={closeReportModal}
        title="Laporkan Insiden & Pelanggaran Etika"
      >
        {reportTarget && (
          <form onSubmit={handleSubmitReport} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-rose-900">{reportTarget.booking_code}</span>
                <span className="text-[11px] font-semibold text-rose-700">
                  Terlapor: {roleFilter === 'customer' ? reportTarget.talentName : reportTarget.customerName}
                </span>
              </div>
              <p className="text-[11px] text-rose-800 leading-relaxed">
                Laporan Anda bersifat rahasia dan akan ditinjau langsung oleh Tim Keamanan YUKU. Untuk transaksi aktif, dana escrow dapat ditahan selama investigasi.
              </p>
            </div>

            {reportError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{reportError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="booking-report-category" className="block font-bold text-slate-800">
                Kategori Pelanggaran / Kendala *
              </label>
              <select
                id="booking-report-category"
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
                className="w-full p-2.5 bg-[#F7F7F8] border border-slate-200 rounded-xl focus:outline-none focus:border-purple-600 font-semibold text-slate-800"
              >
                {REPORT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                {REPORT_CATEGORY_OPTIONS.find((o) => o.value === reportCategory)?.description}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="booking-report-desc" className="flex items-center justify-between font-bold text-slate-800">
                <span>Kronologi Kejadian (Minimal 15 karakter) *</span>
                <span className="text-[11px] font-normal text-slate-400">
                  {reportDescription.length}/1000
                </span>
              </label>
              <textarea
                id="booking-report-desc"
                rows={4}
                required
                minLength={15}
                maxLength={1000}
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                placeholder="Jelaskan secara objektif waktu kejadian, lokasi, dan bentuk pelanggaran atau kendala yang terjadi..."
                className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-purple-600 text-slate-800 placeholder:text-slate-400 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeReportModal}
                disabled={isSubmittingReport}
                className="px-4 py-2.5 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmittingReport ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengirim Laporan...</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4" />
                    <span>Kirim Laporan Insiden</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Real-Time Booking Chat Modal */}
      {currentUser && chatTarget && (
        <BookingChatModal
          isOpen={Boolean(chatTarget)}
          onClose={() => setChatTarget(null)}
          booking={
            chatTarget
              ? {
                  id: chatTarget.id,
                  booking_code: chatTarget.booking_code,
                  status: chatTarget.status,
                  start_time: chatTarget.start_time,
                  duration_hours: chatTarget.duration_hours,
                  meeting_location_name: chatTarget.meeting_location_name,
                  activity_title: chatTarget.activityTitle,
                  talent_city: chatTarget.talentCity,
                }
              : null
          }
          currentUserId={currentUser.id}
          partnerName={
            chatTarget
              ? roleFilter === 'customer'
                ? chatTarget.talentName || 'Talent YUKU'
                : chatTarget.customerName || 'Pelanggan YUKU'
              : ''
          }
          partnerRoleLabel={roleFilter === 'customer' ? 'Talent YUKU' : 'Pelanggan'}
          partnerAvatar={
            chatTarget
              ? roleFilter === 'customer'
                ? chatTarget.talentAvatar
                : chatTarget.customerAvatar
              : null
          }
        />
      )}
    </div>
  );
};
