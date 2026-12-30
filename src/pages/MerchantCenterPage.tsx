import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../styles/merchant-center-android.css';
import { ArrowLeft, Building2, MapPin, Plus, Send, Store, CheckCircle2, Clock3, AlertCircle, Loader2, Users, UserPlus, UserMinus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { MerchantMediaManager } from '../components/MerchantMediaManager';
import { MERCHANT_CATEGORIES } from '../constants/merchantCategories';

interface Props { onNavigate: (path: AppRoute) => void; }
interface MerchantBusiness {
  id: string;
  business_name: string;
  description: string | null;
  business_category: string | null;
  public_phone: string | null;
  website_url: string | null;
  review_status: 'draft' | 'pending_review' | 'needs_revision' | 'approved' | 'rejected' | 'suspended';
}
interface MerchantLocation {
  id: string;
  business_id: string;
  location_name: string;
  address_text: string;
  city: string | null;
  province: string | null;
  public_phone: string | null;
  is_active: boolean;
  opening_hours: Record<string, unknown>;
}
interface MerchantMember {
  membership_id: string;
  email: string | null;
  member_role: 'owner' | 'manager' | 'staff';
  membership_status: 'pending_invitation' | 'active' | 'suspended' | 'revoked';
  invited_at: string | null;
  accepted_at: string | null;
}
interface MerchantOffer {
  id: string;
  title: string;
  description: string;
  offer_type: 'discount' | 'bundle' | 'event' | 'benefit' | 'other';
  starts_at: string;
  ends_at: string | null;
  eligibility: string | null;
  quota: number | null;
  funded_by: 'merchant';
  terms: string | null;
  redemption_instructions: string | null;
  status: 'draft' | 'pending_review' | 'approved' | 'needs_revision' | 'rejected' | 'suspended';
}
interface MerchantOfferHistory {
  id: string;
  offer_id: string;
  from_status: string | null;
  to_status: string;
  decision_note: string | null;
  created_at: string;
}
interface MerchantReviewEvent {
  id: string;
  from_status: string | null;
  to_status: string;
  decision_note: string | null;
  actor_role: 'owner' | 'admin' | 'system';
  created_at: string;
}

const statusCopy: Record<MerchantBusiness['review_status'], string> = {
  draft: 'Lengkapi profil dan lokasi, lalu ajukan verifikasi',
  pending_review: 'Menunggu pemeriksaan tim YUKU',
  needs_revision: 'Ada data yang perlu diperbaiki',
  approved: 'Bisnis disetujui. Perubahan profil atau cabang akan memicu pemeriksaan ulang dan menyembunyikan bisnis sementara.',
  rejected: 'Pengajuan belum disetujui',
  suspended: 'Profil mitra sedang dinonaktifkan',
};

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-100';
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-600';
const normalizeMerchantWebsite = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

const toLocalDateTimeInput = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export const MerchantCenterPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, accessSnapshot, refreshRole, isAuthLoading, accountStatus } = useAuth();
  const [businesses, setBusinesses] = useState<MerchantBusiness[]>([]);
  const [locations, setLocations] = useState<MerchantLocation[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreateBusinessForm, setShowCreateBusinessForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [businessName, setBusinessName] = useState(() => String(user?.user_metadata?.merchant_business_name || ''));

  // Auth context may finish loading after this page's first render; hydrate the
  // one-time signup value when the authenticated user becomes available.
  useEffect(() => {
    const signupBusinessName = String(user?.user_metadata?.merchant_business_name || '').trim();
    if (signupBusinessName && !businessName.trim()) setBusinessName(signupBusinessName);
  }, [user?.id, user?.user_metadata?.merchant_business_name]);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [locationName, setLocationName] = useState('Lokasi utama');
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [locationIsActive, setLocationIsActive] = useState(true);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [locationPhone, setLocationPhone] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [teamMembers, setTeamMembers] = useState<MerchantMember[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'manager' | 'staff'>('staff');
  const [pendingInvitationIds, setPendingInvitationIds] = useState<Record<string,string>>({});
  const [reviewHistory, setReviewHistory] = useState<MerchantReviewEvent[]>([]);
  const [reviewHistoryLoading, setReviewHistoryLoading] = useState(false);
  const [offers, setOffers] = useState<MerchantOffer[]>([]);
  const [offerHistoryRows, setOfferHistoryRows] = useState<MerchantOfferHistory[]>([]);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDescription, setOfferDescription] = useState('');
  const [offerType, setOfferType] = useState<MerchantOffer['offer_type']>('discount');
  const [offerStart, setOfferStart] = useState(() => toLocalDateTimeInput(new Date().toISOString()));
  const [offerEnd, setOfferEnd] = useState('');
  const [offerEligibility, setOfferEligibility] = useState('');
  const [offerQuota, setOfferQuota] = useState('');
  const [offerTerms, setOfferTerms] = useState('');
  const [offerInstructions, setOfferInstructions] = useState('');
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  // Prevent slower requests from a previous account/business from overwriting the current workspace.
  const locationSaveRef = useRef(false);
  const loadRequestRef = useRef(0);
  const teamRequestRef = useRef(0);
  const reviewHistoryRequestRef = useRef(0);
  const offerHistoryRequestRef = useRef(0);
  const workspaceRef = useRef<{ userId: string | null; businessId: string | null }>({ userId: null, businessId: null });

  const activeBusiness = useMemo(
    () => businesses.find((business) => business.id === activeBusinessId) || businesses[0] || null,
    [businesses, activeBusinessId],
  );
  const memberships = accessSnapshot?.capabilities.merchantMemberships || [];
  const activeMembership = memberships.find((membership) => membership.businessId === activeBusiness?.id);
  workspaceRef.current = { userId: user?.id ?? null, businessId: activeBusiness?.id ?? null };
  const captureWorkspace = () => ({ userId: user?.id ?? null, businessId: activeBusiness?.id ?? null });
  const isWorkspaceCurrent = (snapshot: { userId: string | null; businessId: string | null }) =>
    workspaceRef.current.userId === snapshot.userId && workspaceRef.current.businessId === snapshot.businessId;

  useEffect(() => {
    setSaving(false);
    setError('');
    setSuccess('');
    setEditingLocationId(null);
    setLocationName('Lokasi utama'); setAddress(''); setCity(''); setProvince('');
    setLocationPhone(''); setOpeningHours(''); setLocationIsActive(true);
    setEditingOfferId(null);
    setOfferTitle(''); setOfferDescription(''); setOfferStart(toLocalDateTimeInput(new Date().toISOString()));
    setOfferEnd(''); setOfferEligibility(''); setOfferQuota(''); setOfferTerms(''); setOfferInstructions('');
  }, [user?.id, activeBusiness?.id]);

  const isOwner = activeMembership?.role === 'owner' && activeMembership.status === 'active';
  const canEdit = isOwner && ['draft','needs_revision','approved'].includes(activeBusiness?.review_status || '');
  const canManageLocations = activeMembership?.status === 'active' && (
    (['draft', 'needs_revision'].includes(activeBusiness?.review_status || '') && ['owner', 'manager'].includes(activeMembership.role)) ||
    (activeBusiness?.review_status === 'approved' && isOwner)
  );
  const canSubmitForReview = isOwner && (activeBusiness?.review_status === 'draft' || activeBusiness?.review_status === 'needs_revision');

  const load = useCallback(async (preferredBusinessId?: string) => {
    const requestId = ++loadRequestRef.current;
    const requestedUserId = user?.id ?? null;
    const isCurrentRequest = () =>
      requestId === loadRequestRef.current && requestedUserId === (user?.id ?? null);
    if (!user) {
      setBusinesses([]); setLocations([]); setOffers([]); setTeamMembers([]);
      setPendingInvitationIds({}); setReviewHistory([]); setOfferHistoryRows([]);
      setActiveBusinessId(''); setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setError('');
      setBusinesses([]);
    setLocations([]);
    setOffers([]);
    setTeamMembers([]);
    setReviewHistory([]);
    setOfferHistoryRows([]);
    const { data: ownMemberships, error: membershipError } = await supabase
      .from('merchant_memberships')
      .select('id,business_id,membership_status')
      .eq('user_id', user.id)
      .in('membership_status', ['active','pending_invitation']);
    if (!isCurrentRequest()) return;
    if (membershipError) {
      setError('Layanan Mitra YUKU sedang mengalami kendala. Silakan coba lagi nanti atau hubungi Bantuan YUKU.');
      setBusinesses([]);
      setLocations([]);
      setOffers([]);
      setTeamMembers([]);
      setPendingInvitationIds({});
      setReviewHistory([]);
      setOfferHistoryRows([]);
      setActiveBusinessId('');
      setLoading(false);
      return;
    }
    const membershipRows = (ownMemberships || []) as { id: string; business_id: string; membership_status: string }[];
    const businessIds = [...new Set(membershipRows.map((membership) => membership.business_id))];
    setPendingInvitationIds(Object.fromEntries(membershipRows.filter((membership) => membership.membership_status === 'pending_invitation').map((membership) => [membership.business_id,membership.id])));
    const { data, error: queryError } = businessIds.length
      ? await supabase.from('merchant_businesses')
          .select('id,business_name,description,business_category,public_phone,website_url,review_status')
          .in('id', businessIds)
          .order('created_at', { ascending: false })
      : { data: [] as any[], error: null };
    if (!isCurrentRequest()) return;
    if (queryError) {
      setError('Profil mitra milik akun ini belum dapat dimuat.');
      setBusinesses([]);
      setLocations([]);
      setOffers([]);
      setTeamMembers([]);
      setPendingInvitationIds({});
      setReviewHistory([]);
      setOfferHistoryRows([]);
      setActiveBusinessId('');
      setLoading(false);
      return;
    }
    const rows = (data || []) as MerchantBusiness[];
    setBusinesses(rows);
    const preferredId = preferredBusinessId || activeBusinessId;
    const nextId = rows.some((row) => row.id === preferredId) ? preferredId : rows[0]?.id || '';
    setActiveBusinessId(nextId);
    if (nextId) {
      const { data: locationRows, error: locationError } = await supabase
        .from('merchant_locations')
        .select('id,business_id,location_name,address_text,city,province,public_phone,is_active,opening_hours')
        .eq('business_id', nextId)
        .order('created_at', { ascending: true });
      if (!isCurrentRequest()) return;
      if (locationError) setError('Profil mitra terbaca, tetapi daftar lokasi belum dapat dimuat.');
      setLocations((locationRows || []) as MerchantLocation[]);
      const { data: offerRows, error: offerError } = await supabase
        .from('merchant_offers')
        .select('id,title,description,offer_type,starts_at,ends_at,eligibility,quota,funded_by,terms,redemption_instructions,status')
        .eq('business_id', nextId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (!isCurrentRequest()) return;
      if (offerError) {
        setOffers([]);
        setError('Fitur promo belum dapat digunakan saat ini. Silakan coba lagi nanti.');
      } else setOffers((offerRows || []) as MerchantOffer[]);
    } else {
      setLocations([]);
      setOffers([]);
    }
    } catch (cause) {
      if (isCurrentRequest()) {
        setError(cause instanceof Error
          ? `Data mitra gagal dimuat: ${cause.message}`
          : 'Data mitra gagal dimuat. Silakan coba lagi.');
      }
    } finally {
      if (isCurrentRequest()) setLoading(false);
    }
  }, [user, activeBusinessId]);

  useEffect(() => { void load(); }, [load]);

  const loadTeam = useCallback(async () => {
    const requestId = ++teamRequestRef.current;
    try {
    if (!activeBusiness || !['owner','manager'].includes(activeMembership?.role || '') || activeMembership?.status !== 'active') {
      setTeamMembers([]);
      setTeamLoading(false);
      return;
    }
    const businessId = activeBusiness.id;
    setTeamMembers([]);
    setTeamLoading(true);
    const { data, error: teamError } = await supabase.rpc('get_merchant_business_members', {
      p_business_id: businessId,
    });
    if (requestId !== teamRequestRef.current) return;
    if (teamError) {
      setError('Daftar anggota belum dapat dimuat. Silakan coba lagi.');
      setTeamMembers([]);
    } else {
      setTeamMembers((data || []) as MerchantMember[]);
    }
    setTeamLoading(false);
    } catch (cause) {
      if (requestId === teamRequestRef.current) {
        setError(cause instanceof Error ? cause.message : 'Daftar anggota gagal dimuat.');
        setTeamMembers([]);
      }
    } finally {
      if (requestId === teamRequestRef.current) setTeamLoading(false);
    }
  }, [activeBusiness?.id, activeMembership?.role, activeMembership?.status, user?.id]);

  useEffect(() => { void loadTeam(); }, [loadTeam]);

  const loadReviewHistory = useCallback(async () => {
    const requestId = ++reviewHistoryRequestRef.current;
    try {
    if (!activeBusiness || !isOwner) {
      setReviewHistory([]);
      setReviewHistoryLoading(false);
      return;
    }
    const businessId = activeBusiness.id;
    setReviewHistory([]);
    setReviewHistoryLoading(true);
    const { data, error: historyError } = await supabase
      .from('merchant_business_review_history')
      .select('id,from_status,to_status,decision_note,actor_role,created_at')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(10);
    if (requestId !== reviewHistoryRequestRef.current) return;
    if (!historyError) setReviewHistory((data || []) as MerchantReviewEvent[]);
    else setReviewHistory([]);
    setReviewHistoryLoading(false);
    } catch (cause) {
      if (requestId === reviewHistoryRequestRef.current) {
        setReviewHistory([]);
        setError(cause instanceof Error ? cause.message : 'Riwayat verifikasi gagal dimuat.');
      }
    } finally {
      if (requestId === reviewHistoryRequestRef.current) setReviewHistoryLoading(false);
    }
  }, [activeBusiness?.id, isOwner, user?.id]);

  useEffect(() => { void loadReviewHistory(); }, [loadReviewHistory]);

  const loadOfferHistory = useCallback(async () => {
    const requestId = ++offerHistoryRequestRef.current;
    try {
    if (!activeBusiness || !isOwner) {
      setOfferHistoryRows([]);
      return;
    }
    const offerIds = offers.map((offer) => offer.id);
    if (offerIds.length === 0) {
      setOfferHistoryRows([]);
      return;
    }
    setOfferHistoryRows([]);
    const { data, error: historyError } = await supabase
      .from('merchant_offer_history')
      .select('id,offer_id,from_status,to_status,decision_note,created_at')
      .in('offer_id', offerIds)
      .order('created_at', { ascending: false })
      .limit(300);
    if (requestId !== offerHistoryRequestRef.current) return;
    if (!historyError) setOfferHistoryRows((data || []) as MerchantOfferHistory[]);
    else setOfferHistoryRows([]);
    } catch (cause) {
      if (requestId === offerHistoryRequestRef.current) {
        setOfferHistoryRows([]);
        setError(cause instanceof Error ? cause.message : 'Riwayat promo gagal dimuat.');
      }
    } finally {
      // No separate loading indicator for offer history.
    }
  }, [activeBusiness?.id, isOwner, offers, user?.id]);

  useEffect(() => { void loadOfferHistory(); }, [loadOfferHistory]);

  useEffect(() => {
    if (!activeBusiness) return;
    setBusinessName(activeBusiness.business_name);
    setDescription(activeBusiness.description || '');
    setCategory(activeBusiness.business_category || '');
    setPhone(activeBusiness.public_phone || '');
    setWebsite(activeBusiness.website_url || '');
  }, [activeBusiness?.id, activeBusiness?.business_name, activeBusiness?.description, activeBusiness?.business_category, activeBusiness?.public_phone, activeBusiness?.website_url]);

  const runAction = async (action: () => Promise<{ error: { message: string } | null }>, done: string) => {
    const workspace = captureWorkspace();
    setSaving(true); setError(''); setSuccess('');
    try {
      const result = await action();
      if (!isWorkspaceCurrent(workspace)) return;
      if (result.error) setError(result.error.message || 'Aksi belum berhasil. Coba lagi.');
      else {
        setSuccess(done);
        await refreshRole();
        if (isWorkspaceCurrent(workspace)) await load(workspace.businessId || undefined);
      }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi gagal diproses. Silakan coba lagi.');
      }
    } finally {
      locationSaveRef.current = false;
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const createBusiness = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!businessName.trim() || !user) { setError('Nama bisnis wajib diisi.'); return; }
    const normalizedWebsite = normalizeMerchantWebsite(website);
    if (website.trim() && !normalizedWebsite) { setError('Alamat website tidak valid. Masukkan contoh: www.namabisnis.com'); return; }
    const workspace = captureWorkspace();
    const creatingUserId = user.id;
    setSaving(true); setError(''); setSuccess('');
    try {
      // Cegah pembuatan bisnis duplikat jika pengiriman sebelumnya sebenarnya
      // berhasil tetapi pembaruan tampilan setelah RPC gagal.
      const { data: existingMemberships, error: existingMembershipError } = await supabase
        .from('merchant_memberships')
        .select('business_id')
        .eq('user_id', creatingUserId)
        .eq('member_role', 'owner')
        .eq('membership_status', 'active');
      if (workspace.userId !== creatingUserId || creatingUserId !== (user?.id ?? null)) return;
      if (existingMembershipError) {
        setError('Belum dapat memeriksa pendaftaran bisnis sebelumnya. Muat ulang halaman sebelum mencoba lagi.');
        return;
      }
      // Hanya pulihkan bisnis dengan nama yang sama sebagai pengaman retry.
      // Membership bisnis lain tidak boleh menghalangi Owner membuat bisnis tambahan.
      const existingBusinessIds = [...new Set((existingMemberships || []).map((row: { business_id: string }) => row.business_id))];
      let createdBusinessId = '';
      if (existingBusinessIds.length > 0) {
        const { data: existingBusinesses, error: existingBusinessesError } = await supabase
          .from('merchant_businesses')
          .select('id,business_name')
          .in('id', existingBusinessIds);
        if (workspace.userId !== creatingUserId || creatingUserId !== (user?.id ?? null)) return;
        if (existingBusinessesError) {
          setError('Belum dapat memastikan pendaftaran bisnis sebelumnya. Muat ulang halaman sebelum mencoba lagi.');
          return;
        }
        const requestedName = businessName.trim().toLocaleLowerCase('id-ID');
        createdBusinessId = (existingBusinesses || []).find((business: { id: string; business_name: string }) =>
          business.business_name.trim().toLocaleLowerCase('id-ID') === requestedName
        )?.id || '';
      }
      if (!createdBusinessId) {
        const { data, error: rpcError } = await supabase.rpc('create_merchant_business', {
          p_business_name: businessName.trim(),
          p_description: description || null,
          p_business_category: category || null,
          p_public_phone: phone || null,
          p_website_url: normalizedWebsite,
        });
        if (workspace.userId !== creatingUserId || creatingUserId !== (user?.id ?? null)) return;
        if (rpcError) {
          setError('Profil mitra belum berhasil dibuat. Silakan periksa data dan coba lagi.');
          return;
        }
        createdBusinessId = String(data || '');
      }
      if (!createdBusinessId) {
        setError('Profil mitra belum dapat dipastikan. Muat ulang halaman sebelum mencoba lagi.');
        return;
      }
      setActiveBusinessId(createdBusinessId);
      setShowCreateBusinessForm(false);
      setSuccess(existingMemberships?.length
        ? 'Profil mitra Anda sudah terdaftar. Data bisnis berhasil dimuat.'
        : 'Profil mitra berhasil dibuat sebagai draft. Tambahkan lokasi usaha sebelum mengajukan verifikasi.');
      // Refreshing capabilities is secondary; it must not turn a successful
      // database insert into a UUID-looking error banner or invite resubmission.
      try { await refreshRole(); } catch (refreshError) {
        console.warn('YUKU: akses mitra belum berhasil diperbarui.', refreshError);
      }
      if (creatingUserId === (user?.id ?? null)) await load(createdBusinessId);
      if (user?.user_metadata?.merchant_business_name) {
        try {
          const { error: metadataError } = await supabase.auth.updateUser({ data: { merchant_business_name: null } });
          if (metadataError) console.warn('YUKU: nama bisnis awal belum dapat dibersihkan dari metadata.', metadataError);
        } catch (metadataError) {
          console.warn('YUKU: nama bisnis awal belum dapat dibersihkan dari metadata.', metadataError);
        }
      }
    } catch (cause) {
      if (creatingUserId === (user?.id ?? null)) {
        console.error('YUKU: proses pasca-pendaftaran Merchant gagal.', cause);
        setError('Profil mitra sudah mungkin tersimpan. Muat ulang halaman untuk memeriksa status sebelum mengirim ulang.');
      }
    } finally {
      // The active business ID changes after creation, so only account identity
      // is used to decide whether this request may update the current screen.
      if (creatingUserId === (user?.id ?? null)) setSaving(false);
    }
  };

  const saveBusiness = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeBusiness) return;
    const normalizedWebsite = normalizeMerchantWebsite(website);
    if (website.trim() && !normalizedWebsite) { setError('Alamat website tidak valid. Masukkan contoh: www.namabisnis.com'); return; }
    await runAction(async () => {
      const { error: rpcError } = await supabase.rpc('update_merchant_business_profile', {
        p_business_id: activeBusiness.id,
        p_business_name: businessName.trim(),
        p_description: description || null,
        p_business_category: category || null,
        p_public_phone: phone || null,
        p_website_url: normalizedWebsite,
      });
      return { error: rpcError };
    }, 'Profil mitra disimpan.');
  };

  const addLocation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeBusiness || locationSaveRef.current) return;
    if (!locationName.trim() || !address.trim()) { setError('Nama lokasi dan alamat wajib diisi.'); return; }
    locationSaveRef.current = true;
    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const locationPayload = {
      p_business_id: businessId,
      p_location_name: locationName.trim(),
      p_address_text: address.trim(),
      p_city: city || null,
      p_province: province || null,
      p_public_phone: locationPhone || null,
      p_opening_hours: openingHours.trim() ? { display: openingHours.trim() } : {},
    };
    const { error: rpcError } = editingLocationId
      ? await supabase.rpc('update_merchant_location', {
          ...locationPayload,
          p_location_id: editingLocationId,
          p_is_active: locationIsActive,
        })
      : await supabase.rpc('add_merchant_location', locationPayload);
    if (!isWorkspaceCurrent(workspace)) return;
    if (rpcError) setError(rpcError.message);
    else {
      setEditingLocationId(null);
      setLocationName('Lokasi utama'); setAddress(''); setCity(''); setProvince('');
      setLocationPhone(''); setOpeningHours(''); setLocationIsActive(true);
      setSuccess(editingLocationId ? 'Lokasi berhasil diperbarui.' : 'Lokasi usaha berhasil ditambahkan.');
      await load(businessId);
      if (isWorkspaceCurrent(workspace)) await loadReviewHistory();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const editLocation = (location: MerchantLocation) => {
    setEditingLocationId(location.id);
    setLocationName(location.location_name);
    setAddress(location.address_text);
    setCity(location.city || '');
    setProvince(location.province || '');
    setLocationPhone(location.public_phone || '');
    setOpeningHours(typeof location.opening_hours?.display === 'string' ? location.opening_hours.display : '');
    setLocationIsActive(location.is_active);
    setError('');
    setSuccess('');
  };

  const cancelLocationEdit = () => {
    setEditingLocationId(null);
    setLocationName('Lokasi utama'); setAddress(''); setCity(''); setProvince('');
    setLocationPhone(''); setOpeningHours(''); setLocationIsActive(true);
  };

  const createOffer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeBusiness) return;

    const parsedStart = offerStart ? new Date(offerStart) : new Date();
    const parsedEnd = offerEnd ? new Date(offerEnd) : null;
    const parsedQuota = offerQuota.trim() ? Number(offerQuota) : null;
    if (!offerTitle.trim() || !offerDescription.trim()) {
      setError('Judul dan deskripsi promo wajib diisi.');
      return;
    }
    if (Number.isNaN(parsedStart.getTime())) {
      setError('Tanggal mulai promo tidak valid.');
      return;
    }
    if (parsedEnd && (Number.isNaN(parsedEnd.getTime()) || parsedEnd <= parsedStart)) {
      setError('Tanggal akhir harus setelah tanggal mulai.');
      return;
    }
    if (parsedQuota !== null && (!Number.isSafeInteger(parsedQuota) || parsedQuota <= 0)) {
      setError('Kuota harus berupa bilangan bulat lebih dari 0.');
      return;
    }

    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { error: offerError } = await supabase.rpc('save_merchant_offer', {
      p_business_id: businessId,
      p_offer_id: editingOfferId,
      p_title: offerTitle.trim(),
      p_description: offerDescription.trim(),
      p_offer_type: offerType,
      p_starts_at: parsedStart.toISOString(),
      p_ends_at: parsedEnd ? parsedEnd.toISOString() : null,
      p_eligibility: offerEligibility.trim() || null,
      p_quota: parsedQuota,
      p_terms: offerTerms.trim() || null,
      p_redemption_instructions: offerInstructions.trim() || null,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (offerError) setError(offerError.message);
    else {
      setOfferTitle(''); setOfferDescription(''); setOfferStart(toLocalDateTimeInput(new Date().toISOString())); setOfferEnd('');
      setOfferEligibility(''); setOfferQuota(''); setOfferTerms(''); setOfferInstructions(''); setEditingOfferId(null);
      setSuccess('Promo berhasil disimpan sebagai draft. Owner perlu mengajukannya untuk pemeriksaan YUKU.');
      await load(businessId);
      if (isWorkspaceCurrent(workspace)) await loadOfferHistory();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const editOffer = (offer: MerchantOffer) => {
    setEditingOfferId(offer.id);
    setOfferTitle(offer.title);
    setOfferDescription(offer.description);
    setOfferType(offer.offer_type);
    setOfferStart(toLocalDateTimeInput(offer.starts_at));
    setOfferEnd(toLocalDateTimeInput(offer.ends_at));
    setOfferEligibility(offer.eligibility || '');
    setOfferQuota(offer.quota ? String(offer.quota) : '');
    setOfferTerms(offer.terms || '');
    setOfferInstructions(offer.redemption_instructions || '');
    setError('');
    setSuccess('');
  };

  const submitOfferForReview = async (offerId: string) => {
    if (!activeBusiness) return;
    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { error: submitError } = await supabase.rpc('submit_merchant_offer_for_review', {
      p_offer_id: offerId,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (submitError) setError(submitError.message);
    else {
      setSuccess('Promo dikirim untuk pemeriksaan YUKU. Promo belum tampil di direktori sampai disetujui.');
      await load(businessId);
      if (isWorkspaceCurrent(workspace)) await loadOfferHistory();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const submitForReview = async () => {
    if (!activeBusiness) return;
    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { error: rpcError } = await supabase.rpc('submit_merchant_business_for_review', {
      p_business_id: businessId,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (rpcError) setError(rpcError.message);
    else {
      setSuccess('Pengajuan verifikasi berhasil dikirim. Bisnis belum tampil publik sampai disetujui.');
      await load(businessId);
      if (isWorkspaceCurrent(workspace)) await loadReviewHistory();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const acceptInvitation = async () => {
    if (!activeBusiness || !user) return;
    const workspace = captureWorkspace();
    const membershipId = pendingInvitationIds[activeBusiness.id];
    if (!membershipId) return;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { data, error: acceptError } = await supabase.rpc('accept_merchant_invitation', {
      p_membership_id: membershipId,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (acceptError) setError(acceptError.message);
    else if (data !== true) setError('Undangan tidak lagi tersedia atau sudah diproses.');
    else {
      setSuccess('Undangan diterima. Akses bisnis sekarang aktif.');
      await refreshRole();
      if (isWorkspaceCurrent(workspace)) await load(workspace.businessId || undefined);
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const inviteMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeBusiness || !user || !inviteEmail.trim()) return;
    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { error: inviteError } = await supabase.rpc('invite_merchant_member_by_email', {
      p_business_id: businessId,
      p_email: inviteEmail.trim(),
      p_member_role: inviteRole,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (inviteError) setError(inviteError.message);
    else {
      setInviteEmail('');
      setSuccess('Undangan berhasil dibuat dan notifikasi YUKU dikirim ke akun penerima. Akses baru aktif setelah undangan diterima.');
      await loadTeam();
      await refreshRole();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  const revokeMember = async (member: MerchantMember) => {
    if (!activeBusiness || !user || !window.confirm(`Cabut akses ${member.email || 'anggota ini'} dari bisnis?`)) return;
    const workspace = captureWorkspace();
    const businessId = activeBusiness.id;
    setSaving(true); setError(''); setSuccess('');
    try {
    const { error: revokeError } = await supabase.rpc('revoke_merchant_business_member', {
      p_business_id: businessId,
      p_membership_id: member.membership_id,
    });
    if (!isWorkspaceCurrent(workspace)) return;
    if (revokeError) setError(revokeError.message);
    else {
      setSuccess('Akses anggota berhasil dicabut.');
      await loadTeam();
      await refreshRole();
    }
    } catch (cause) {
      if (isWorkspaceCurrent(workspace)) {
        setError(cause instanceof Error ? cause.message : 'Aksi mitra gagal diproses. Silakan coba lagi.');
      }
    } finally {
      if (isWorkspaceCurrent(workspace)) setSaving(false);
    }
  };

  if (isAuthLoading) {
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center" aria-live="polite">
        <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-[#53169D]" />
        <h1 className="text-xl font-black text-slate-900">Memeriksa sesi akun...</h1>
        <p className="mt-2 text-sm text-slate-600">Mohon tunggu sebentar.</p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center">
        <Building2 className="mx-auto mb-4 h-10 w-10 text-[#53169D]" />
        <h1 className="text-2xl font-black text-slate-900">Pusat Mitra YUKU</h1>
        <p className="mt-2 text-sm text-slate-600">Masuk ke akun YUKU untuk mendaftarkan dan mengelola bisnis.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button onClick={() => { try { localStorage.setItem('yuku_onboarding_intent', 'merchant_partner'); } catch {} onNavigate('/register'); }} className="rounded-xl bg-purple-800 px-5 py-3 text-sm font-bold text-white">Daftar sebagai Mitra</button>
          <button onClick={() => { try { localStorage.setItem('yuku_onboarding_intent', 'merchant_partner'); } catch {} onNavigate('/login'); }} className="rounded-xl border border-purple-200 bg-white px-5 py-3 text-sm font-bold text-purple-800">Sudah punya akun? Masuk</button>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">Buat akun YUKU terlebih dahulu. Setelah email dikonfirmasi, masuk kembali dan Anda akan diarahkan ke Pusat Mitra YUKU untuk mendaftarkan tempat atau usaha sebagai Owner.</p>
      </section>
    );
  }

  return (
    <main className="yuku-merchant-center w-full min-w-0 min-h-[70vh] bg-white px-3 py-4 sm:px-5 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><button onClick={() => onNavigate('/')} className="inline-flex items-center gap-2 text-xs font-bold text-purple-800 hover:text-purple-950"><ArrowLeft className="h-4 w-4" /> Kembali ke Beranda</button>{businesses.length > 0 && !showCreateBusinessForm && <button type="button" onClick={() => { setBusinessName(''); setDescription(''); setCategory(''); setPhone(''); setWebsite(''); setShowCreateBusinessForm(true); }} className="inline-flex items-center gap-2 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white"><Plus className="h-4 w-4" /> Tambah Mitra</button>}</div>
        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-5">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-[#F3EDFA] p-3"><Store className="h-7 w-7 text-slate-600" /></div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#6819C8]">PENGELOLAAN MITRA</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">Pusat Mitra YUKU</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Kelola profil, lokasi, tim, dan promo usaha atau tempat Anda. Setelah disetujui YUKU, mitra dapat ditemukan pelanggan.</p>
            </div>
          </div>
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
            Profil mitra terpisah dari Talent · Satu bisnis dapat memiliki beberapa lokasi · Pembayaran langsung ke penyedia.
          </p>
        </div>

        {error && <div role="alert" className="mb-4 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
        {success && <div role="status" className="mb-4 flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</div>}

        {loading ? (
          <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat Pusat Mitra YUKU...</div>
        ) : (businesses.length === 0 || showCreateBusinessForm) && accountStatus !== 'active' ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm sm:p-7">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h2 className="text-base font-extrabold text-amber-950">
                  {accountStatus === 'pending_verification' ? 'Verifikasi akun diperlukan' : 'Status akun belum dapat dipastikan'}
                </h2>
                <p className="mt-2 text-sm leading-6 text-amber-900">
                  {accountStatus === 'pending_verification'
                    ? 'Selesaikan verifikasi identitas (KTP) sampai akun YUKU aktif. Setelah disetujui, kembali ke sini untuk membuat profil mitra Mitra YUKU.'
                    : 'YUKU belum dapat memastikan status akun Anda. Muat ulang halaman atau hubungi Bantuan YUKU sebelum membuat profil mitra.'}
                </p>
                {accountStatus === 'pending_verification' && (
                  <button type="button" onClick={() => onNavigate('/verifikasi-ktp')} className="mt-4 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white">
                    Lanjutkan Verifikasi KTP
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : businesses.length === 0 || showCreateBusinessForm ? (
          <form onSubmit={createBusiness} className="rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm sm:p-7">
            <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold text-slate-900">{businesses.length === 0 ? 'Daftarkan mitra pertama' : 'Tambah mitra'}</h2>{businesses.length > 0 && <button type="button" onClick={() => { setShowCreateBusinessForm(false); setBusinessName(activeBusiness?.business_name || ''); setDescription(activeBusiness?.description || ''); setCategory(activeBusiness?.business_category || ''); setPhone(activeBusiness?.public_phone || ''); setWebsite(activeBusiness?.website_url || ''); }} className="text-xs font-bold text-slate-500">Batal</button>}</div>
            <p className="mb-5 mt-1 text-xs leading-5 text-slate-500">Gunakan nama dan informasi bisnis yang benar. Pengajuan akan berstatus draft sampai lokasi ditambahkan dan dikirim untuk verifikasi.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className={labelClass}>Nama tempat / usaha *</span><input className={inputClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={120} required placeholder="Contoh: Kopi Senja" /></label>
              <label><span className={labelClass}>Jenis mitra / kategori</span><select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Pilih kategori</option>{category && !MERCHANT_CATEGORIES.some((item) => item.value === category) && <option value={category}>Kategori saat ini: {category}</option>}{MERCHANT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label><span className={labelClass}>Nomor kontak publik</span><input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="Nomor WhatsApp bisnis" /></label>
              <label><span className={labelClass}>Website / tautan bisnis</span><input type="text" inputMode="url" className={inputClass} value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={500} placeholder="https://" /></label>
            </div>
            <label className="mt-4 block"><span className={labelClass}>Deskripsi bisnis</span><textarea className={inputClass} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder="Ceritakan bisnis dan layanan utama..." /></label>
            <button disabled={saving} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-purple-800 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-purple-900/15 disabled:opacity-60"><Plus className="h-4 w-4" />{saving ? 'Menyimpan...' : 'Buat Profil Bisnis'}</button>
            {memberships.length > 0 && <p className="mt-3 text-[11px] text-slate-500">Membership terdeteksi: {memberships.length} bisnis. Jika daftar belum muncul, muat ulang halaman.</p>}
          </form>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
            <section className="space-y-4 sm:space-y-5">
              {businesses.length > 1 && <label className="block"><span className={labelClass}>Pilih bisnis</span><select className={inputClass} value={activeBusiness?.id || ''} onChange={(e) => setActiveBusinessId(e.target.value)}>{businesses.map((business) => <option key={business.id} value={business.id}>{business.business_name} · {business.review_status.replaceAll("_", " ")} · {business.id.slice(0, 8)}</option>)}</select></label>}
              {activeBusiness && <>
                {['invited','pending_invitation'].includes(activeMembership?.status || '') && <section className="rounded-2xl border border-[#E7E7EB] bg-[#F4F4F6] p-4"><p className="text-xs font-extrabold text-purple-950">Undangan bergabung ke bisnis</p><p className="mt-1 text-[11px] leading-5 text-purple-800">Anda diundang sebagai {activeMembership?.role === 'manager' ? 'Manager' : 'Staff'} di bisnis {activeBusiness.business_name}. Terima undangan untuk mengaktifkan akses.</p><button type="button" onClick={() => void acceptInvitation()} disabled={saving || !pendingInvitationIds[activeBusiness.id]} className="mt-3 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Terima undangan</button></section>}
                <nav aria-label="Navigasi pengelolaan mitra" className="yuku-merchant-center-nav flex flex-col rounded-2xl border border-purple-100 bg-white px-3">
                  {[
                    { label: 'Profil mitra', target: 'merchant-profile' },
                    { label: 'Media bisnis', target: 'merchant-media' },
                    { label: 'Promo & penawaran', target: 'merchant-offers' },
                    { label: 'Riwayat verifikasi', target: 'merchant-review-history' },
                    { label: 'Lokasi & cabang', target: 'merchant-locations' },
                    { label: 'Tim bisnis', target: 'merchant-team' },
                  ].map((item) => <button key={item.target} type="button" onClick={() => document.getElementById(item.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="flex min-h-[50px] w-full items-center justify-between border-b border-slate-100 px-1 py-3 text-left text-xs font-bold text-purple-900 last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
                    {item.label}<span aria-hidden="true" className="ml-3 text-2xl font-normal leading-none text-slate-400">›</span>
                  </button>)}
                </nav>
                <section aria-label="Ringkasan bisnis" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-semibold text-slate-500">Status bisnis</p><p className="mt-2 text-sm font-extrabold capitalize text-slate-900">{activeBusiness.review_status.replaceAll('_',' ')}</p></div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-semibold text-slate-500">Lokasi terdaftar</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{locations.length}</p></div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-semibold text-slate-500">Promo aktif / tayang</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{offers.filter((offer) => offer.status === 'approved' && new Date(offer.starts_at).getTime() <= Date.now() && (!offer.ends_at || new Date(offer.ends_at).getTime() >= Date.now())).length}</p></div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-semibold text-slate-500">Menunggu pemeriksaan</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{(activeBusiness.review_status === 'pending_review' ? 1 : 0) + offers.filter((offer) => offer.status === 'pending_review').length}</p></div>
                </section>
                <form id="merchant-profile" onSubmit={saveBusiness} className="scroll-mt-24 rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div><h2 className="text-base font-extrabold text-slate-900">Profil mitra</h2><p className="mt-1 text-[11px] text-slate-500">Informasi publik Mitra YUKU</p></div>
                    <span className="rounded-full bg-purple-50 px-3 py-1.5 text-[10px] font-bold text-purple-800">{activeBusiness.review_status.replace('_',' ')}</span>
                  </div>
                  <div className="mb-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600"><Clock3 className="h-4 w-4 shrink-0 text-[#53169D]" />{statusCopy[activeBusiness.review_status]}</div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label><span className={labelClass}>Nama tempat / usaha *</span><input className={inputClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={120} required disabled={!canEdit} /></label>
                    <label><span className={labelClass}>Jenis mitra / kategori</span><select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} disabled={!canEdit}><option value="">Pilih kategori</option>{category && !MERCHANT_CATEGORIES.some((item) => item.value === category) && <option value={category}>Kategori lama: {category}</option>}{MERCHANT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                    <label><span className={labelClass}>Kontak publik</span><input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} disabled={!canEdit} /></label>
                    <label><span className={labelClass}>Website</span><input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="www.namabisnis.com" className={inputClass} value={website} onChange={(e) => setWebsite(e.target.value)} onBlur={() => { const normalized = normalizeMerchantWebsite(website); if (normalized) setWebsite(normalized); }} maxLength={500} disabled={!canEdit} /></label>
                  </div>
                  <label className="mt-4 block"><span className={labelClass}>Deskripsi</span><textarea className={inputClass} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} disabled={!canEdit} /></label>
                  {canEdit && <button disabled={saving} className="mt-4 rounded-xl border border-[#E7E7EB] bg-[#F4F4F6] px-4 py-2.5 text-xs font-bold text-purple-900 disabled:opacity-60">Simpan Profil</button>}
                  {!isOwner && activeMembership?.role === 'manager' && <p className="mt-3 text-[11px] text-slate-500">Akses Manager: dapat mengelola lokasi, tetapi perubahan identitas bisnis dan pengajuan verifikasi hanya dapat dilakukan Owner.</p>}
                </form>
                <div id="merchant-media" className="scroll-mt-24"><MerchantMediaManager
                  businessId={activeBusiness.id}
                  userId={user.id}
                  role={activeMembership?.role || ''}
                  membershipStatus={activeMembership?.status || ''}
                  locations={locations.map((location) => ({ id: location.id, location_name: location.location_name }))}
                /></div>
                {activeBusiness.review_status === 'approved' && <section id="merchant-offers" className="scroll-mt-24 rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-base font-extrabold text-slate-900">Promo & penawaran</h2><p className="mt-1 text-[11px] text-slate-500">Informasi promo mitra yang dapat digunakan langsung di lokasi.</p></div><Store className="h-5 w-5 text-[#53169D]" /></div>
                  <div className="space-y-2">{offers.map((offer) => <div key={offer.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-800">{offer.title}</p><span className="rounded-full bg-white px-2.5 py-1 text-[9px] font-bold text-purple-800">{offer.status === 'pending_review' ? 'Menunggu pemeriksaan' : offer.status === 'approved' ? 'Tayang' : offer.status === 'needs_revision' ? 'Perlu perbaikan' : offer.status === 'rejected' ? 'Ditolak' : offer.status === 'suspended' ? 'Dinonaktifkan' : 'Draft'}</span></div><p className="mt-1 text-[11px] leading-5 text-slate-600">{offer.description}</p>{isOwner && offerHistoryRows.find((event) => event.offer_id === offer.id && event.decision_note) && <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-5 text-amber-900">Catatan YUKU: {offerHistoryRows.find((event) => event.offer_id === offer.id && event.decision_note)?.decision_note}</p>}{offer.eligibility && <p className="mt-1 text-[10px] text-slate-500">Syarat peserta: {offer.eligibility}</p>}<p className="mt-1 text-[10px] text-slate-500">{offer.quota ? 'Kuota: '+offer.quota : 'Kuota: tidak dibatasi'} · Ditanggung penyedia</p>{offer.ends_at && <p className="mt-1 text-[10px] text-slate-500">Berakhir {new Date(offer.ends_at).toLocaleDateString('id-ID')}</p>}{['owner','manager'].includes(activeMembership?.role || '') && ['draft','needs_revision','approved'].includes(offer.status) && <button type="button" onClick={() => editOffer(offer)} disabled={saving} className="mt-2 mr-2 rounded-lg border border-[#E7E7EB] bg-white px-3 py-2 text-[10px] font-bold text-purple-800 disabled:opacity-50">Edit promo</button>}{isOwner && ['draft','needs_revision'].includes(offer.status) && <button type="button" onClick={() => void submitOfferForReview(offer.id)} disabled={saving} className="mt-2 rounded-lg bg-purple-800 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">Ajukan pemeriksaan</button>}</div>)}{offers.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada promo untuk bisnis ini.</p>}</div>
                  {['owner','manager'].includes(activeMembership?.role || '') && activeMembership?.status === 'active' && <form onSubmit={createOffer} className="mt-4 border-t border-slate-100 pt-4"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-xs font-extrabold text-slate-800">{editingOfferId ? 'Edit promo' : 'Buat promo baru'}</h3>{editingOfferId && <button type="button" onClick={() => {setEditingOfferId(null);setOfferTitle('');setOfferDescription('');setOfferStart(toLocalDateTimeInput(new Date().toISOString()));setOfferEnd('');setOfferEligibility('');setOfferQuota('');setOfferTerms('');setOfferInstructions('');}} className="text-[10px] font-bold text-slate-500">Batal edit</button>}</div><div className="grid gap-3 sm:grid-cols-2"><label><span className={labelClass}>Judul promo *</span><input className={inputClass} value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} maxLength={100} required placeholder="Contoh: Diskon 20% weekday" /></label><label><span className={labelClass}>Jenis penawaran</span><select className={inputClass} value={offerType} onChange={(e) => setOfferType(e.target.value as MerchantOffer['offer_type'])}><option value="discount">Diskon</option><option value="bundle">Paket / bundling</option><option value="event">Event</option><option value="benefit">Benefit khusus</option><option value="other">Lainnya</option></select></label></div><label className="mt-3 block"><span className={labelClass}>Deskripsi *</span><textarea className={inputClass} rows={3} value={offerDescription} onChange={(e) => setOfferDescription(e.target.value)} maxLength={1200} minLength={10} required placeholder="Jelaskan promo, manfaat, dan siapa yang bisa menggunakannya." /></label><div className="mt-3 grid gap-3 sm:grid-cols-2"><label><span className={labelClass}>Mulai berlaku</span><input type="datetime-local" required className={inputClass} value={offerStart} onChange={(e) => setOfferStart(e.target.value)} min={editingOfferId ? undefined : toLocalDateTimeInput(new Date().toISOString())} /></label><label><span className={labelClass}>Berlaku sampai (opsional)</span><input type="datetime-local" className={inputClass} value={offerEnd} onChange={(e) => setOfferEnd(e.target.value)} min={offerStart || toLocalDateTimeInput(new Date().toISOString())} /></label><label><span className={labelClass}>Kuota (opsional)</span><input type="number" min={1} step={1} className={inputClass} value={offerQuota} onChange={(e) => setOfferQuota(e.target.value)} placeholder="Kosongkan jika tanpa batas" /></label><label className="sm:col-span-2"><span className={labelClass}>Syarat peserta / eligibility</span><input className={inputClass} value={offerEligibility} onChange={(e) => setOfferEligibility(e.target.value)} maxLength={500} placeholder="Contoh: Pengguna baru, Senin–Jumat, minimal pembelian..." /></label><label><span className={labelClass}>Cara penukaran</span><input className={inputClass} value={offerInstructions} onChange={(e) => setOfferInstructions(e.target.value)} maxLength={500} placeholder="Tunjukkan halaman promo ini di kasir" /></label></div><label className="mt-3 block"><span className={labelClass}>Syarat & ketentuan</span><textarea className={inputClass} rows={2} value={offerTerms} onChange={(e) => setOfferTerms(e.target.value)} maxLength={1000} placeholder="Ketentuan penggunaan promo..." /></label><button disabled={saving || !offerTitle.trim() || offerDescription.trim().length < 10} className="mt-3 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{editingOfferId ? 'Simpan perubahan' : 'Simpan draft promo'}</button><p className="mt-2 text-[10px] leading-5 text-slate-500">Promo harus disetujui YUKU sebelum tampil. Kuota hanya informasi dan tidak dikurangi otomatis. Penukaran dan pembayaran dilakukan langsung dengan penyedia; tidak ada checkout atau voucher saldo YUKU.</p></form>}
                </section>}
                {isOwner && <section id="merchant-review-history" className="scroll-mt-24 rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-base font-extrabold text-slate-900">Riwayat verifikasi</h2><p className="mt-1 text-[11px] text-slate-500">Catatan pemeriksaan dan perubahan status bisnis.</p></div><Clock3 className="h-5 w-5 text-[#53169D]" /></div>
                  {reviewHistoryLoading ? <p className="text-xs text-slate-500">Memuat riwayat...</p> : reviewHistory.length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada catatan pemeriksaan.</p> : <div className="space-y-3">{reviewHistory.map((event) => <div key={event.id} className="border-l-2 border-violet-200 pl-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{event.to_status === 'pending_review' ? 'Diajukan untuk verifikasi' : event.to_status === 'approved' ? 'Bisnis disetujui' : event.to_status === 'needs_revision' ? 'Perlu perbaikan' : event.to_status === 'rejected' ? 'Pengajuan ditolak' : event.to_status === 'suspended' ? 'Bisnis dinonaktifkan' : event.to_status}</p><time className="text-[10px] text-slate-400">{new Date(event.created_at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'})}</time></div>{event.decision_note && <p className="mt-1 rounded-lg bg-amber-50 p-2.5 text-[11px] leading-5 text-amber-900">{event.decision_note}</p>}<p className="mt-1 text-[10px] text-slate-400">{event.actor_role === 'owner' ? 'Dikirim oleh Owner' : event.actor_role === 'admin' ? 'Tim Verifikasi YUKU' : 'Sistem YUKU'}</p></div>)}</div>}
                </section>}
                <section id="merchant-locations" className="scroll-mt-24 rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between"><div><h2 className="text-base font-extrabold text-slate-900">Lokasi & cabang</h2><p className="mt-1 text-[11px] text-slate-500">{locations.length} lokasi terdaftar</p></div><MapPin className="h-5 w-5 text-[#53169D]" /></div>
                  {locations.map((location) => <div key={location.id} className="mb-2 flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-slate-800">{location.location_name}</p><span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${location.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{location.is_active ? 'Aktif' : 'Nonaktif'}</span></div><p className="mt-1 text-[11px] leading-5 text-slate-500">{location.address_text}{location.city ? `, ${location.city}` : ''}{location.province ? `, ${location.province}` : ''}</p>{location.public_phone && <p className="mt-1 text-[10px] text-slate-500">Telepon: {location.public_phone}</p>}{typeof location.opening_hours?.display === 'string' && <p className="mt-1 text-[10px] text-slate-500">Jam operasional: {location.opening_hours.display}</p>}</div>{canManageLocations && <button type="button" onClick={() => editLocation(location)} className="shrink-0 rounded-lg border border-[#E7E7EB] bg-white px-3 py-2 text-[10px] font-bold text-purple-800">Edit</button>}</div>)}
                  {activeBusiness.review_status === 'approved' && isOwner && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] leading-5 text-amber-900">Penambahan cabang pada bisnis yang sudah tayang akan mengirim ulang profil untuk pemeriksaan YUKU. Bisnis disembunyikan sementara sampai pemeriksaan selesai.</p>}
                  {activeBusiness.review_status === 'approved' && !isOwner && <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[10px] leading-5 text-slate-500">Cabang baru pada bisnis yang sudah tayang hanya dapat ditambahkan Owner agar alamat baru diperiksa terlebih dahulu.</p>}
                  {canManageLocations && <form onSubmit={addLocation} className="mt-4 border-t border-slate-100 pt-4">
                    <div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-xs font-extrabold text-slate-800">{editingLocationId ? 'Edit lokasi' : 'Tambah lokasi'}</h3>{editingLocationId && <button type="button" onClick={cancelLocationEdit} className="text-[10px] font-bold text-slate-500">Batal edit</button>}</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label><span className={labelClass}>Nama lokasi *</span><input className={inputClass} value={locationName} onChange={(e) => setLocationName(e.target.value)} maxLength={120} required /></label>
                      <label><span className={labelClass}>Nomor telepon lokasi</span><input className={inputClass} value={locationPhone} onChange={(e) => setLocationPhone(e.target.value)} maxLength={40} /></label>
                      <label className="sm:col-span-2"><span className={labelClass}>Alamat lengkap *</span><input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} required placeholder="Jalan, nomor, gedung, patokan..." /></label>
                      <label><span className={labelClass}>Kota / Kabupaten</span><input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} /></label>
                      <label><span className={labelClass}>Provinsi</span><input className={inputClass} value={province} onChange={(e) => setProvince(e.target.value)} maxLength={100} /></label>
                      <label className="sm:col-span-2"><span className={labelClass}>Jam operasional</span><input className={inputClass} value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} maxLength={160} placeholder="Contoh: Setiap hari, 09.00–21.00" /></label>{editingLocationId && <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={locationIsActive} onChange={(e) => setLocationIsActive(e.target.checked)} /> Lokasi aktif dan ditampilkan kepada pelanggan</label>}
                    </div>
                    <button disabled={saving} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#E7E7EB] bg-[#F4F4F6] px-4 py-2.5 text-xs font-bold text-purple-900"><Plus className="h-4 w-4" /> {editingLocationId ? 'Simpan Perubahan' : 'Tambah Lokasi'}</button>
                  </form>}
                </section>
                {canSubmitForReview && <button onClick={submitForReview} disabled={saving || locations.length === 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-purple-900/15 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" /> Ajukan Verifikasi Bisnis</button>}
                {['owner','manager'].includes(activeMembership?.role || '') && activeMembership?.status === 'active' && <section id="merchant-team" className="scroll-mt-24 rounded-2xl border border-[#E7E7EB] bg-white p-4 sm:p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-base font-extrabold text-slate-900">Tim bisnis</h2><p className="mt-1 text-[11px] text-slate-500">Kelola akses orang yang membantu operasional bisnis.</p></div><Users className="h-5 w-5 text-[#53169D]" /></div>
                  {teamLoading ? <p className="text-xs text-slate-500">Memuat anggota...</p> : <div className="space-y-2">
                    {teamMembers.map((member) => <div key={member.membership_id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                      <div className="min-w-0"><p className="truncate text-xs font-bold text-slate-800">{member.email || (member.member_role === 'owner' ? 'Pemilik bisnis' : 'Anggota tim')}</p><p className="mt-1 text-[10px] text-slate-500">{member.member_role === 'owner' ? 'Owner' : member.member_role === 'manager' ? 'Manager' : 'Staff'} · {member.membership_status === 'active' ? 'Aktif' : member.membership_status === 'pending_invitation' ? 'Menunggu diterima' : member.membership_status}</p></div>
                      {isOwner && member.member_role !== 'owner' && member.membership_status !== 'revoked' && <button type="button" onClick={() => void revokeMember(member)} disabled={saving} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-[10px] font-bold text-rose-700 disabled:opacity-50"><UserMinus className="h-3 w-3" /> Cabut akses</button>}
                    </div>)}
                    {teamMembers.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada anggota lain di bisnis ini.</p>}
                  </div>}
                  {isOwner && <form onSubmit={inviteMember} className="mt-4 border-t border-slate-100 pt-4">
                    <h3 className="mb-3 flex items-center gap-2 text-xs font-extrabold text-slate-800"><UserPlus className="h-4 w-4 text-[#53169D]" /> Undang anggota</h3>
                    <label className="block"><span className={labelClass}>Email akun YUKU</span><input type="email" required maxLength={254} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="nama@email.com" className={inputClass} /></label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]"><label><span className={labelClass}>Hak akses</span><select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'manager' | 'staff')} className={inputClass}><option value="staff">Staff — lihat informasi bisnis</option><option value="manager">Manager — kelola lokasi & lihat tim</option></select></label><button disabled={saving || !inviteEmail.trim()} className="inline-flex items-center justify-center gap-2 self-end rounded-xl bg-purple-800 px-4 py-3 text-xs font-bold text-white disabled:opacity-50"><UserPlus className="h-4 w-4" /> Buat undangan</button></div>
                    <p className="mt-2 text-[10px] leading-5 text-slate-500">Undangan hanya untuk akun YUKU aktif. Penerima mendapat notifikasi di lonceng YUKU dan harus menerima undangan sebelum akses aktif.</p>
                  </form>}
                  {!isOwner && <p className="mt-3 text-[10px] text-slate-500">Manager dapat melihat daftar tim, tetapi undangan dan pencabutan akses hanya dapat dilakukan Owner.</p>}
                </section>}
              </>}
            </section>
            {activeBusiness && activeBusiness.review_status !== 'approved' && (
              <section aria-label="Panduan aktivasi bisnis" className="h-fit rounded-2xl border border-amber-200 bg-amber-50/80 p-3 sm:p-4">
                <h3 className="text-xs font-extrabold text-amber-950">Alur aktivasi</h3>
                <p className="mt-2 text-[11px] leading-5 text-amber-900">1. Lengkapi profil · 2. Tambahkan lokasi · 3. Ajukan verifikasi · 4. Bisnis tampil di Jelajah setelah disetujui.</p>
                <p className="mt-2 border-t border-amber-200 pt-2 text-[10px] leading-5 text-amber-900">Pembayaran transaksi langsung ke merchant. Checkout, voucher, komisi, dan settlement merchant belum termasuk tahap ini.</p>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
};
