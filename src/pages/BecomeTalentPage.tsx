import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Sparkles,
  CheckCircle2,
  DollarSign,
  Gift,
  ShieldCheck,
  AlertCircle,
  Clock,
  ArrowRight,
  Send,
  Loader2,
  Lock,
  Mail,
  User,
  Phone,
  MapPin,
  Image as ImageIcon,
} from 'lucide-react';
import { YUKU_BUSINESS_RULES } from '../utils/businessRules';
import { formatRupiah } from '../utils/formatters';
import { AppRoute } from '../types/navigation';
import { ActivityCategory } from '../types/talent';
import { fetchCategoriesFromSupabase } from '../utils/supabaseMarketplace';
import { supabase } from '../lib/supabase';
import { getEmailConfirmationRedirect } from '../lib/authRedirect';
import { useAuth } from '../contexts/AuthContext';
import { INDONESIA_REGENCY_CITIES } from '../utils/indonesiaRegencies';
import { PhotoCropEditor } from '../components/common/PhotoCropEditor';
import { BirthDatePicker } from '../components/common/BirthDatePicker';
import { compressProfileImage } from '../utils/compressProfileImage';
import { ResendConfirmation } from '../components/auth/ResendConfirmation';

interface BecomeTalentPageProps {
  onNavigate: (path: AppRoute) => void;
}

const TALENT_DRAFT_KEY = 'yuku_talent_registration_draft';

export const BecomeTalentPage: React.FC<BecomeTalentPageProps> = ({ onNavigate }) => {
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Authentication check
  const { user: currentSessionUser, refreshRole, isAuthLoading } = useAuth();
  const currentSessionUserId = currentSessionUser?.id ?? null;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [talentStep, setTalentStep] = useState<2 | 3 | 4>(2);
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const isAndroidApp = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  // Keep each Android registration stage aligned to the top of the screen.
  useEffect(() => {
    if (isAndroidApp) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [talentStep, isAndroidApp]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    talentId: string;
    emailNeedsConfirmation: boolean;
    email: string;
    referralStatus?: {
      ok: boolean;
      message: string;
    };
  } | null>(null);

  // Maximum date of birth for age 18+ (today minus 18 years)
  const maxDobDate = new Date();
  maxDobDate.setFullYear(maxDobDate.getFullYear() - 18);
  const maxDobString = `${String(maxDobDate.getFullYear())}-${String(maxDobDate.getMonth() + 1).padStart(2, '0')}-${String(maxDobDate.getDate()).padStart(2, '0')}`;

  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    city: '',
    gender: '' as '' | 'Pria' | 'Wanita',
    dateOfBirth: '',
    ktpNumber: '',
    headline: 'Teman ramah, sopan, dan asik diajak mengobrol santai',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=600',
    bio: '',
    hourlyRate: '150000',
    referralCode: '',
    selectedActivities: [] as string[],
    agreeTerms: false,
    agreeAge18: false,
  });
  const filteredCityOptions = INDONESIA_REGENCY_CITIES
    .filter((city) => city.toLocaleLowerCase('id').includes(formData.city.trim().toLocaleLowerCase('id')))
    .slice(0, 60);

  // Auto-fill referral code from ?ref= query parameter or pending sessionStorage
  useEffect(() => {
    try {
      const refParam = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase();
      const storedRef = sessionStorage.getItem('yuku_pending_referral_code')?.trim().toUpperCase();
      const initialRef = refParam || storedRef || '';
      if (initialRef) {
        setFormData((prev) => ({
          ...prev,
          referralCode: prev.referralCode || initialRef,
        }));
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Pulihkan draf hanya setelah email akun terautentikasi cocok.
  // Draf browser bersama tidak boleh tampil ke akun lain.
  useEffect(() => {
    if (!currentSessionUser) return;
    try {
      // Utamakan draf browser bila tersedia; jika pengguna pindah perangkat,
      // pulihkan draf aman dari metadata akun yang dibuat saat sign-up.
      const raw = localStorage.getItem(TALENT_DRAFT_KEY);
      const metadataDraft = currentSessionUser.user_metadata?.talent_registration_draft;
      const accountEmail = (currentSessionUser.email || '').trim().toLowerCase();
      let draft = metadataDraft as Record<string, unknown> | null;

      // Draf lokal hanya dipakai untuk akun yang sama. Jika berasal dari akun
      // lain atau rusak, bersihkan lalu tetap coba draf aman dari metadata akun.
      if (raw) {
        try {
          const localDraft = JSON.parse(raw) as Record<string, unknown> | null;
          const localEmail = typeof localDraft?.email === 'string'
            ? localDraft.email.trim().toLowerCase()
            : '';
          if (localDraft && typeof localDraft === 'object' && localEmail && localEmail === accountEmail) {
            draft = localDraft;
          } else {
            localStorage.removeItem(TALENT_DRAFT_KEY);
          }
        } catch {
          localStorage.removeItem(TALENT_DRAFT_KEY);
        }
      }

      if (!draft || typeof draft !== 'object') return;
      const draftEmail = typeof draft.email === 'string' ? draft.email.trim().toLowerCase() : '';
      if (!draftEmail || !accountEmail || draftEmail !== accountEmail) return;
      setFormData((prev) => ({
        ...prev,
        fullName: typeof draft.fullName === 'string' ? draft.fullName : prev.fullName,
        email: draftEmail,
        phone: typeof draft.phone === 'string' ? draft.phone : prev.phone,
        city: typeof draft.city === 'string' ? draft.city : prev.city,
        gender: draft.gender === 'Pria' || draft.gender === 'Wanita' ? draft.gender : prev.gender,
        dateOfBirth: typeof draft.dateOfBirth === 'string' ? draft.dateOfBirth : prev.dateOfBirth,
        headline: typeof draft.headline === 'string' ? draft.headline : prev.headline,
        avatarUrl: typeof draft.avatarUrl === 'string' ? draft.avatarUrl : prev.avatarUrl,
        bio: typeof draft.bio === 'string' ? draft.bio : prev.bio,
        hourlyRate: typeof draft.hourlyRate === 'string' ? draft.hourlyRate : prev.hourlyRate,
        // Tautan undangan yang sedang dibuka harus mengalahkan kode dari draf lama.
        referralCode: (() => {
          const urlReferral = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase();
          let storedReferral = '';
          try {
            storedReferral = sessionStorage.getItem('yuku_pending_referral_code')?.trim().toUpperCase() || '';
          } catch {
            // Storage dapat tidak tersedia pada mode privat/perangkat tertentu.
          }
          return urlReferral || storedReferral ||
            (typeof draft.referralCode === 'string' ? draft.referralCode : prev.referralCode);
        })(),
        selectedActivities: Array.isArray(draft.selectedActivities)
          ? draft.selectedActivities.filter((value): value is string => typeof value === 'string')
          : prev.selectedActivities,
        password: '',
        ktpNumber: prev.ktpNumber,
      }));
    } catch {
      // Draf rusak tidak boleh dipulihkan.
      try { localStorage.removeItem(TALENT_DRAFT_KEY); } catch { /* storage unavailable */ }
    }
  }, [currentSessionUserId, currentSessionUser?.email]);

  // Isi otomatis formulir dari akun yang sudah login (data dari AuthContext).
  useEffect(() => {
    if (!currentSessionUser) return;
    setFormData((prev) => ({
      ...prev,
      email: currentSessionUser.email || prev.email,
      fullName: currentSessionUser.user_metadata?.full_name || prev.fullName,
      phone: currentSessionUser.user_metadata?.phone_number || prev.phone,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSessionUserId]);

  useEffect(() => {
    let isMounted = true;
    async function loadCategories() {
      try {
        setIsLoadingCategories(true);
        setCategoryError(null);
        const data = await fetchCategoriesFromSupabase();
        if (isMounted) {
          setCategories(data);
          if (data.length > 0) {
            setFormData((prev) => ({
              ...prev,
              selectedActivities: prev.selectedActivities.length > 0 ? prev.selectedActivities : [data[0].id],
            }));
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setCategoryError(err?.message || 'Gagal memuat kategori aktivitas.');
        }
      } finally {
        if (isMounted) {
          setIsLoadingCategories(false);
        }
      }
    }
    loadCategories();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleActivityToggle = (id: string) => {
    setFormData((prev) => {
      const exists = prev.selectedActivities.includes(id);
      return {
        ...prev,
        selectedActivities: exists
          ? prev.selectedActivities.filter((a) => a !== id)
          : [...prev.selectedActivities, id],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    // Pengunjung membuat satu akun terlebih dahulu. Data profil dan identitas
    // baru diminta setelah email terverifikasi dan pengguna login.
    if (!currentSessionUser) {
      if (!formData.fullName.trim() || !formData.email.trim() || !formData.phone.trim()) {
        setSubmitError('Lengkapi nama, email, dan nomor WhatsApp untuk membuat akun.');
        return;
      }
      const normalizedPhone = formData.phone.replace(/[\s()-]/g, '');
      if (!/^(?:\+?62|0)8[1-9]\d{7,10}$/.test(normalizedPhone)) {
        setSubmitError('Masukkan nomor WhatsApp Indonesia yang valid, contoh 081234567890.');
        return;
      }
      if (!formData.password || formData.password.length < 8) {
        setSubmitError('Kata sandi wajib diisi minimal 8 karakter untuk keamanan akun Anda.');
        return;
      }
      setIsSubmitting(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: formData.email.trim(),
          password: formData.password,
          options: {
            emailRedirectTo: getEmailConfirmationRedirect('/daftar-talent'),
            data: {
            full_name: formData.fullName.trim(),
            phone_number: formData.phone.trim(),
            user_role: 'talent',
            talent_registration_draft: {
              fullName: formData.fullName.trim(),
              email: formData.email.trim().toLowerCase(),
              phone: formData.phone.trim(),
              referralCode: formData.referralCode.trim().toUpperCase(),
            },
          } },
        });
        if (error) throw new Error(`Pendaftaran akun gagal: ${error.message}`);
        if (!data.user) throw new Error('Gagal membuat akun. Silakan coba kembali.');
        if (!data.session) setSuccessInfo({ talentId: data.user.id, emailNeedsConfirmation: true, email: formData.email.trim() });
        // Jika konfirmasi email nonaktif, AuthContext memuat sesi dan tahap profil tampil.
      } catch (err: any) {
        setSubmitError(err?.message || 'Terjadi kesalahan saat membuat akun.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Validasi bertahap agar tiap layar hanya meminta data yang relevan.
    const isProfileStep = talentStep === 2;
    const isServiceStep = isAndroidApp ? talentStep === 3 : talentStep === 2;
    const isIdentityStep = isAndroidApp ? talentStep === 4 : talentStep === 3;

    if (isProfileStep && !['Pria', 'Wanita'].includes(formData.gender)) {
      setSubmitError('Pilih gender terlebih dahulu.');
      return;
    }
    if (isProfileStep && !INDONESIA_REGENCY_CITIES.includes(formData.city.trim())) {
      setSubmitError('Pilih Lokasi Layanan dari daftar kabupaten/kota yang tersedia.');
      return;
    }
    if (isIdentityStep && (!formData.agreeAge18 || !formData.agreeTerms)) {
      setSubmitError('Harap setujui pernyataan usia minimal 18 tahun dan kepatuhan norma komunitas YUKU.');
      return;
    }
    if (isProfileStep) {
      if (!formData.dateOfBirth) {
        setSubmitError('Masukkan tanggal lahir sesuai KTP untuk verifikasi usia minimal 18 tahun.');
        return;
      }
      const [birthYear, birthMonth, birthDay] = formData.dateOfBirth.split('-').map(Number);
      const birthDate = new Date(birthYear, birthMonth - 1, birthDay);
      if (Number.isNaN(birthDate.getTime())) {
        setSubmitError('Format tanggal lahir tidak valid. Silakan pilih tanggal lahir kembali.');
        return;
      }
      const today = new Date();
      let ageCalc = today.getFullYear() - birthDate.getFullYear();
      const m = today.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) ageCalc--;
      if (ageCalc < 18) {
        setSubmitError('Pendaftaran ditolak: Usia minimal Talent adalah 18 tahun.');
        return;
      }
    }

    const selectedCategoryRows = categories.filter((category) => formData.selectedActivities.includes(category.id));
    const supportsOffline = selectedCategoryRows.some((category) => category.isOfflineAvailable);
    const supportsOnline = selectedCategoryRows.some((category) => category.isOnlineAvailable);
    const derivedServiceMode = supportsOffline && supportsOnline ? 'Offline & Online' : supportsOffline ? 'Offline Only' : 'Online Only';
    const rateNum = parseInt(formData.hourlyRate, 10);
    if (isServiceStep || isIdentityStep) {
      if (formData.selectedActivities.length === 0 || selectedCategoryRows.length === 0 || (!supportsOffline && !supportsOnline)) {
        setSubmitError('Pilih minimal satu kategori aktivitas yang memiliki mode layanan tersedia.');
        return;
      }
      if (isNaN(rateNum) || rateNum < 50000) {
        setSubmitError('Usulan tarif minimal adalah Rp 50.000 / jam.');
        return;
      }
      if (!avatarFile) {
        setSubmitError('Unggah foto profil utama (JPG, PNG, atau WebP).');
        return;
      }
      if (avatarFile.size > 10 * 1024 * 1024) {
        setSubmitError('Ukuran foto profil maksimal 10 MB.');
        return;
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(avatarFile.type)) {
        setSubmitError('Format foto profil harus JPG, PNG, atau WebP.');
        return;
      }
    }

    if (currentSessionUser && isAndroidApp && talentStep === 2) { setTalentStep(3); setSubmitError(null); return; }
    if (currentSessionUser && isAndroidApp && talentStep === 3) { setTalentStep(4); setSubmitError(null); return; }
    if (currentSessionUser && !isAndroidApp && talentStep === 2) { setTalentStep(3); setSubmitError(null); return; }

    setIsSubmitting(true);

    // Keep cleanup tracking outside try so the catch handler can access it.
    const uploadedEvidencePaths: string[] = [];

    try {
      let activeUserId = currentSessionUser?.id;

      // Akun pengunjung belum memiliki user ID. Jangan menjalankan query
      // identitas sampai akun Auth benar-benar dibuat.
      let existingIdentityForValidation: {
        ktp_number?: string | null;
        ktp_storage_path?: string | null;
        selfie_storage_path?: string | null;
        ktp_verification_status?: string | null;
      } | null = null;
      if (activeUserId) {
        const { data, error } = await supabase
          .from('user_identities')
          .select('ktp_number,ktp_storage_path,selfie_storage_path,ktp_verification_status')
          .eq('id', activeUserId)
          .maybeSingle();
        if (error) {
          throw new Error(`Gagal memeriksa dokumen identitas: ${error.message}`);
        }
        existingIdentityForValidation = data;
      }
      const hasExistingKtpNumber = typeof existingIdentityForValidation?.ktp_number === 'string' && existingIdentityForValidation.ktp_number.length === 16;
      const hasExistingKtpFile = typeof existingIdentityForValidation?.ktp_storage_path === 'string' && existingIdentityForValidation.ktp_storage_path.trim().length > 0;
      const hasExistingSelfie = typeof existingIdentityForValidation?.selfie_storage_path === 'string' && existingIdentityForValidation.selfie_storage_path.trim().length > 0;
      const isRejectedIdentity = existingIdentityForValidation?.ktp_verification_status === 'rejected';
      if (!hasExistingKtpNumber && !/^\d{16}$/.test(formData.ktpNumber.trim())) {
        throw new Error('Masukkan NIK e-KTP yang valid (16 digit).');
      }
      // Rejected submissions must replace their evidence so the database trigger
      // can move the identity back to pending_review. Existing paths alone do not
      // count as a resubmission because unchanged paths leave the status rejected.
      if (isRejectedIdentity && !ktpFile) {
        throw new Error('Pengajuan identitas sebelumnya ditolak. Unggah ulang foto e-KTP yang sudah diperbaiki.');
      }
      if (isRejectedIdentity && !selfieFile) {
        throw new Error('Pengajuan identitas sebelumnya ditolak. Unggah ulang foto selfie untuk mengajukan verifikasi kembali.');
      }
      if (!isRejectedIdentity && !hasExistingKtpFile && !ktpFile) {
        throw new Error('Unggah foto e-KTP untuk verifikasi identitas.');
      }
      if (!isRejectedIdentity && !hasExistingSelfie && !selfieFile) {
        throw new Error('Unggah foto selfie wajah untuk verifikasi identitas.');
      }
      for (const [label, file] of [['foto e-KTP', ktpFile], ['foto selfie', selfieFile]] as const) {
        if (!file) continue;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error(`Format ${label} harus JPG, PNG, atau WebP.`);
        }
        if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
          throw new Error(`Ukuran ${label} harus lebih dari 0 KB dan maksimal 5 MB.`);
        }
      }

      // 2. If not logged in, execute real signUp
      if (!activeUserId) {
        if (!formData.password || formData.password.length < 8) {
          setSubmitError('Kata sandi wajib diisi minimal 8 karakter untuk keamanan akun Anda.');
          setIsSubmitting(false);
          return;
        }

        // Simpan hanya data awal non-rahasia agar dapat dipulihkan lintas perangkat.
        // Kata sandi, tanggal lahir, NIK, berkas KTP, dan persetujuan tidak disimpan di metadata.
        const {
          password: _password,
          ktpNumber: _ktpNumber,
          dateOfBirth: _dateOfBirth,
          agreeTerms: _agreeTerms,
          agreeAge18: _agreeAge18,
          ...safeTalentDraft
        } = formData;

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: formData.email.trim(),
          password: formData.password,
          options: {
            data: {
              full_name: formData.fullName.trim(),
              phone_number: formData.phone.trim(),
              user_role: 'talent', // Niat onboarding saja; role database tetap Customer sampai RPC.
              talent_registration_draft: safeTalentDraft,
            },
          },
        });

        if (signUpError) {
          throw new Error(`Pendaftaran akun gagal: ${signUpError.message}`);
        }

        if (!signUpData.user) {
          throw new Error('Gagal membuat pengguna di sistem autentikasi.');
        }

        activeUserId = signUpData.user.id;

        // If email confirmation is required by Supabase and no active session was returned
        if (!signUpData.session) {
          const pendingRef = formData.referralCode.trim().toUpperCase();
          if (pendingRef) {
            try {
              sessionStorage.setItem('yuku_pending_referral_code', pendingRef);
            } catch {
              // Ignore storage access errors
            }
          }
          try {
            const {
              password: _pw,
              ktpNumber: _ktp,
              dateOfBirth: _dob,
              agreeTerms: _t,
              agreeAge18: _a,
              ...safeDraft
            } = formData;
            localStorage.setItem(TALENT_DRAFT_KEY, JSON.stringify(safeDraft));
          } catch {
            // Abaikan jika penyimpanan browser tidak tersedia
          }
          setSuccessInfo({
            talentId: activeUserId,
            emailNeedsConfirmation: true,
            email: formData.email,
          });
          setIsSubmitting(false);
          return;
        }
      }

      // 2b. Pastikan peran akun menjadi Talent.
      // RPC bersifat idempoten. Jika respons jaringan/PostgREST melaporkan
      // error setelah role sudah berubah (mis. percobaan sebelumnya), verifikasi
      // role dari baris akun sendiri sebelum menghentikan onboarding.
      const { error: roleError } = await supabase.rpc('become_talent');
      if (roleError) {
        const { data: roleCheck, error: roleCheckError } = await supabase
          .from('users')
          .select('role')
          .eq('id', activeUserId)
          .maybeSingle();

        if (roleCheckError || roleCheck?.role !== 'talent') {
          throw new Error(`Gagal mengaktifkan peran Talent: ${roleError.message}`);
        }
      }

      // 2c. Unggah foto profil ke bucket publik 'avatars' (folder = id pengguna, sesuai aturan RLS).
      let uploadedAvatarUrl: string | null = null;
      if (avatarFile) {
        const compressedAvatar = await compressProfileImage(avatarFile);
        const avatarPath = `${activeUserId}/avatar_${Date.now()}.webp`;
        const { error: avatarUploadError } = await supabase.storage
          .from('avatars')
          .upload(avatarPath, compressedAvatar, { upsert: false, contentType: 'image/webp' });
        if (avatarUploadError) {
          throw new Error(`Gagal mengunggah foto profil: ${avatarUploadError.message}`);
        }
        uploadedAvatarUrl = supabase.storage.from('avatars').getPublicUrl(avatarPath).data.publicUrl;
      }

      // 3. Save public.talent_profiles (select first: update without id if exists, insert with id if new)
      const { data: existingProfile, error: profileLookupError } = await supabase
        .from('talent_profiles')
        .select('id')
        .eq('id', activeUserId)
        .maybeSingle();

      if (profileLookupError) {
        throw new Error(`Gagal memeriksa profil Talent: ${profileLookupError.message}`);
      }

      const profileFields = {
        display_name: formData.fullName.trim(),
        avatar_url:
          uploadedAvatarUrl ||
          formData.avatarUrl.trim() ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=600',
        city: formData.city.trim(),
        gender: formData.gender,
        headline: formData.headline.trim() || `Teman ramah & terpercaya di ${formData.city}`,
        bio: formData.bio.trim(),
        hourly_rate: rateNum,
        service_mode: derivedServiceMode,
      };

      const { error: profileError } = existingProfile
        ? await supabase.from('talent_profiles').update(profileFields).eq('id', activeUserId)
        : await supabase.from('talent_profiles').insert({ id: activeUserId, ...profileFields });

      if (profileError) {
        throw new Error(`Gagal menyimpan profil Talent: ${profileError.message} (${profileError.code || 'RLS_ERR'})`);
      }

      // 4. Ajukan semua layanan melalui satu RPC atomik. Semua layanan baru
      // berstatus pending dan tidak tampil / dapat dibooking sebelum Admin menyetujui.
      if (formData.selectedActivities.length > 0) {
        const { error: serviceRequestError } = await supabase.rpc('request_talent_services', {
          p_activity_category_ids: formData.selectedActivities,
          p_custom_rate_override: null,
        });
        if (serviceRequestError) {
          throw new Error(`Gagal mengajukan layanan Talent: ${serviceRequestError.message}`);
        }
      }

      // 5. Read identity state before uploading evidence. If the previous attempt
      // already committed the identity application, do not upload duplicate files
      // or mutate legal data that is now locked for Admin review.
      const { data: existingIdentity, error: identityLookupError } = await supabase
        .from('user_identities')
        .select('id, ktp_verification_status')
        .eq('id', activeUserId)
        .maybeSingle();

      if (identityLookupError) {
        throw new Error(`Gagal memeriksa data identitas: ${identityLookupError.message}`);
      }

      const identityAlreadySubmitted = Boolean(
        existingIdentity &&
        ['pending_review', 'verified'].includes(existingIdentity.ktp_verification_status)
      );

      // Newly uploaded evidence is retained only after its database paths are saved.
      if (!identityAlreadySubmitted) {
        // Upload KTP and selfie only while identity evidence is still editable.
        let uploadedKtpPath: string | null = null;
        if (ktpFile) {
          const fileExt = ktpFile.name.split('.').pop() || 'jpg';
          const storagePath = `${activeUserId}/ktp_${Date.now()}.${fileExt}`;
          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('ktp-documents')
            .upload(storagePath, ktpFile, { upsert: false });

          if (uploadError || !uploadData) {
            throw new Error(`Gagal mengunggah dokumen KTP: ${uploadError?.message || 'Upload gagal'}`);
          }
          uploadedKtpPath = storagePath;
          uploadedEvidencePaths.push(storagePath);
        }

        let uploadedSelfiePath: string | null = null;
        if (selfieFile) {
          const selfieExt = selfieFile.name.split('.').pop() || 'jpg';
          const selfiePath = `${activeUserId}/selfie_${Date.now()}.${selfieExt}`;
          const { data: selfieUploadData, error: selfieUploadError } = await supabase.storage
            .from('ktp-documents')
            .upload(selfiePath, selfieFile, { upsert: false });

          if (selfieUploadError || !selfieUploadData) {
            throw new Error(`Gagal mengunggah foto selfie: ${selfieUploadError?.message || 'Upload gagal'}`);
          }
          uploadedSelfiePath = selfiePath;
          uploadedEvidencePaths.push(selfiePath);
        }

        const identityFields: Record<string, any> = {
          full_legal_name: formData.fullName.trim(),
          date_of_birth: formData.dateOfBirth,
          emergency_contact_phone: formData.phone.trim(),
        };

        if (formData.ktpNumber.trim()) {
          identityFields.ktp_number = formData.ktpNumber.trim();
        }
        if (uploadedKtpPath) {
          identityFields.ktp_storage_path = uploadedKtpPath;
        }
        if (uploadedSelfiePath) {
          identityFields.selfie_storage_path = uploadedSelfiePath;
        }

        const { error: identityError } = existingIdentity
          ? await supabase.from('user_identities').update(identityFields).eq('id', activeUserId)
          : await supabase.from('user_identities').insert({ id: activeUserId, ...identityFields });

        if (identityError) {
          throw new Error(`Gagal menyimpan data identitas legal: ${identityError.message}`);
        }

        // The identity row now references both objects; retain them permanently.
        uploadedEvidencePaths.length = 0;
      }

      // 7. Apply optional referral code (1-tier permanent, anti self-referral)
      let referralStatus: { ok: boolean; message: string } | undefined;
      const trimmedReferral = formData.referralCode.trim().toUpperCase();
      if (trimmedReferral) {
        const { data: rpcData, error: rpcError } = await supabase.rpc('apply_talent_referral_code', {
          p_referral_code: trimmedReferral,
        });

        if (rpcError) {
          referralStatus = {
            ok: false,
            message: `Profil Talent berhasil dibuat, namun kode referral ${trimmedReferral} belum tertaut: ${rpcError.message}. Anda dapat mencoba menautkannya kembali di Dashboard Talent.`,
          };
        } else {
          const refName =
            typeof rpcData === 'object' && rpcData !== null && 'referrer_name' in rpcData
              ? String((rpcData as Record<string, unknown>).referrer_name)
              : 'Talent YUKU';
          referralStatus = {
            ok: true,
            message: `Kode referral ${trimmedReferral} berhasil ditautkan (diundang oleh ${refName}).`,
          };
          try {
            sessionStorage.removeItem('yuku_pending_referral_code');
          } catch {
            // Ignore storage access errors
          }
        }
      }

      try {
        localStorage.removeItem(TALENT_DRAFT_KEY);
      } catch {
        // Abaikan
      }

      // Profil Talent sudah tersimpan. Segarkan role/capabilities dari server agar
      // navigasi langsung mencerminkan akses terbaru tanpa mengharuskan logout.
      try {
        await refreshRole();
      } catch (refreshError) {
        console.error('YUKU: gagal menyegarkan akses setelah pendaftaran Talent', refreshError);
      }

      setSuccessInfo({
        talentId: activeUserId,
        emailNeedsConfirmation: false,
        email: formData.email,
        referralStatus,
      });
    } catch (err: any) {
      // Avoid orphaning private KTP/selfie files when the second upload or DB save fails.
      if (uploadedEvidencePaths.length > 0) {
        const { error: cleanupError } = await supabase.storage
          .from('ktp-documents')
          .remove(uploadedEvidencePaths);
        if (cleanupError) {
          console.warn('Berkas identitas yang gagal disimpan perlu dibersihkan:', cleanupError.message);
        }
      }
      setSubmitError(err?.message || 'Terjadi kesalahan sistem saat memproses pendaftaran.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isAuthLoading) return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[var(--yuku-canvas)] px-4 py-12" aria-live="polite">
      <section className="rounded-2xl border border-[#E7E7EB] bg-white p-6 text-center shadow-sm">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#6819C8]" />
        <h1 className="mt-3 text-base font-extrabold text-slate-900">Memeriksa sesi akun...</h1>
        <p className="mt-2 text-sm text-slate-500">Mohon tunggu sebelum melanjutkan pendaftaran Talent.</p>
      </section>
    </main>
  );

  return (
    <>
      {pendingAvatarFile && <PhotoCropEditor file={pendingAvatarFile} title="Atur Foto Profil Talent" onCancel={() => setPendingAvatarFile(null)} onApply={(cropped) => { setAvatarFile(cropped); setPendingAvatarFile(null); }} />}
    <div className={`relative isolate w-full min-w-0 bg-[var(--yuku-canvas)] ${isAndroidApp ? "py-4 pt-[72px]" : "py-7 sm:py-12"}`}>
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 lg:px-8">
        <>
        {/* Header */}
        <div className={`mx-auto max-w-3xl rounded-[1.5rem] border border-slate-200 bg-white text-center shadow-[0_24px_70px_-38px_rgba(76,29,149,0.35)] backdrop-blur-xl ${isAndroidApp ? "mb-5 px-4 py-4" : "mb-7 px-4 py-6 sm:px-9 sm:py-8"}`}>
          <span className="text-xs font-bold text-[#6819C8] tracking-wider uppercase mb-2 block">
            Peluang Karier Fleksibel
          </span>
          <h1 className={`leading-tight font-black text-[#1E0938] tracking-tight ${isAndroidApp ? "mb-3 text-[clamp(1.3rem,5vw,2rem)]" : "mb-4 text-[clamp(1.45rem,5.4vw,3rem)]"}`}>
            Daftar Jadi Talent YUKU
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-slate-600 leading-relaxed">
            Dapatkan penghasilan dari aktivitas yang kamu sukai. Atur jadwal sendiri dan bergabung bersama komunitas Talent YUKU.
          </p>
        </div>

        {/* Business Rules Spec Box (Transparent earnings) */}
        <div className={`grid grid-cols-2 items-stretch sm:grid-cols-2 lg:grid-cols-4 ${isAndroidApp ? "gap-2 mb-5" : "gap-3 sm:gap-4 mb-7"}`}>
          <div className={`h-full min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-[0_18px_45px_-30px_rgba(76,29,149,0.35)] ring-1 ring-slate-200/70 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(76,29,149,0.4)] ${isAndroidApp ? "p-3" : "p-4 sm:p-5"}`}>
            <span className="block text-[10px] leading-snug font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              Sistem Penghasilan
            </span>
            <div className={`mt-2 leading-tight font-extrabold tracking-tight text-[#6819C8] ${isAndroidApp ? "text-[clamp(.9rem,3.5vw,1.05rem)]" : "text-[clamp(1rem,3.8vw,1.25rem)]"}`}>Adil & Transparan</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
              Dapatkan penghasilan dari setiap sesi aktivitas.
            </p>
          </div>

          <div className={`h-full min-w-0 rounded-[1.5rem] border border-slate-200 bg-white shadow-[0_18px_45px_-30px_rgba(76,29,149,0.35)] ring-1 ring-slate-200/70 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(76,29,149,0.4)] ${isAndroidApp ? "p-3" : "p-4 sm:p-5"}`}>
            <span className="block text-[10px] leading-snug font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              Program Komunitas
            </span>
            <div className={`mt-2 leading-tight font-extrabold tracking-tight text-amber-600 ${isAndroidApp ? "text-[clamp(.9rem,3.5vw,1.05rem)]" : "text-[clamp(1rem,3.8vw,1.25rem)]"}`}>Apresiasi Rekan</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
              Raih bonus dengan mengajak rekan bergabung sebagai Talent.
            </p>
          </div>

          <div className="h-full min-w-0 rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-[0_18px_45px_-30px_rgba(76,29,149,0.35)] ring-1 ring-slate-200/70 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(76,29,149,0.4)] sm:p-5">
            <span className="block text-[10px] leading-snug font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              Minimal Pencairan
            </span>
            <div className={`mt-2 whitespace-nowrap leading-tight font-extrabold tracking-tight text-slate-900 ${isAndroidApp ? "text-[clamp(1rem,3.8vw,1.2rem)]" : "text-[clamp(1.05rem,4vw,1.5rem)]"}`}>
              {formatRupiah(YUKU_BUSINESS_RULES.minPayoutAmount)}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
              Tarik penghasilan ke rekening bank pilihanmu.
            </p>
          </div>

          <div className="h-full min-w-0 rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-[0_18px_45px_-30px_rgba(76,29,149,0.35)] ring-1 ring-slate-200/70 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(76,29,149,0.4)] sm:p-5">
            <span className="block text-[10px] leading-snug font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              Kepatuhan Usia
            </span>
            <div className={`mt-2 leading-tight font-extrabold tracking-tight text-fuchsia-700 ${isAndroidApp ? "text-[clamp(1rem,3.8vw,1.2rem)]" : "text-[clamp(1.1rem,4vw,1.5rem)]"}`}>18+ Tahun</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
              Verifikasi menggunakan e-KTP.
            </p>
          </div>
        </div>

        </>

        {/* Main 2-Column: Information vs Form */}
        <div className={`grid grid-cols-1 gap-3 items-start ${isAndroidApp ? "" : "lg:grid-cols-12 lg:gap-7"}`}>
          {!isAndroidApp && (
            <>
              {/* Left Column: Requirements & Safety */}
              <div className="lg:col-span-5 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 shadow-[0_22px_55px_-34px_rgba(76,29,149,0.38)] ring-1 ring-slate-200/70 backdrop-blur-xl">
              <h2 className="text-lg font-bold text-slate-900 mb-4">
                Syarat Menjadi Talent
              </h2>
              <ul className="space-y-3 text-xs sm:text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>WNI, minimal 18 tahun, dan memiliki e-KTP.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Ramah, sopan, dan tepat waktu.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Bersedia bertemu di tempat umum yang aman.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Tidak melakukan aktivitas seksual atau penipuan.</span>
                </li>
              </ul>
            </div>

            <div className="relative overflow-hidden rounded-[1.75rem] border border-white/15 bg-gradient-to-br from-[#1E0938] via-[#321052] to-[#6421A0] p-6 text-white shadow-[0_25px_60px_-28px_rgba(30,9,56,0.55)] ring-1 ring-white/15">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>KEAMANAN & PERLINDUNGAN TALENT</span>
              </div>
              <h3 className="font-bold text-sm text-white mb-2">
                Kamu Selalu Memegang Kendali
              </h3>
              <p className="text-xs text-purple-200/80 leading-relaxed mb-3">
                Kamu berhak menolak ajakan yang tidak nyaman atau membatalkan sesi jika aturan dilanggar.
              </p>
              <div className="text-[11px] text-purple-300 border-t border-purple-900/60 pt-2">
                YUKU menyediakan tombol darurat dan dukungan selama sesi.
              </div>
            </div>
          </div>

            </>
          )}

          {/* Right Column: Registration Form Mockup */}
          <div className={isAndroidApp ? "w-full min-w-0" : "lg:col-span-7"}>
            <div className={`rounded-[1.25rem] border border-slate-200 bg-white shadow-[0_26px_65px_-36px_rgba(76,29,149,0.42)] ring-1 ring-slate-200/70 ${isAndroidApp ? "p-4" : "p-6 backdrop-blur-2xl sm:p-8"}`}>
              <div className={isAndroidApp ? "mb-4" : "mb-6"}>
                <span className="text-xs font-semibold text-[#6819C8] block mb-0.5">
                  Formulir Pendaftaran Talent
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {currentSessionUser ? (talentStep === 2 ? 'Lengkapi Profil Talent' : (isAndroidApp && talentStep === 3 ? 'Atur Layanan Talent' : 'Verifikasi Identitas')) : 'Buat Akun Talent'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {currentSessionUser
                    ? (talentStep === 2 ? 'Lengkapi informasi dasar profil Anda.' : (isAndroidApp && talentStep === 3 ? 'Pilih aktivitas dan lengkapi informasi layanan Anda.' : 'Masukkan data identitas dan unggah dokumen untuk menyelesaikan pendaftaran.'))
                    : 'Buat akun YUKU terlebih dahulu. Setelah email dikonfirmasi dan Anda login, lengkapi profil serta data Talent.'}
                </p>
              </div>

              {currentSessionUser && (
                <div className="mb-5 rounded-2xl border border-violet-100 bg-violet-50/60 p-3 sm:p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="text-[11px] font-extrabold tracking-wide text-[#53169D]">PENDAFTARAN TALENT</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#6819C8]">
                      {isAndroidApp
                        ? (talentStep === 2 ? 'Langkah 1 dari 3' : talentStep === 3 ? 'Langkah 2 dari 3' : 'Langkah 3 dari 3')
                        : (talentStep === 2 ? 'Langkah 1 dari 2' : 'Langkah 2 dari 2')}
                    </span>
                  </div>
                  {isAndroidApp ? (
                    <div className="grid grid-cols-3 gap-2" aria-label="Progres pendaftaran">
                      {[
                        { step: 2, label: 'Profil', Icon: User },
                        { step: 3, label: 'Layanan', Icon: Sparkles },
                        { step: 4, label: 'Verifikasi', Icon: ShieldCheck },
                      ].map(({ step, label, Icon }) => (
                        <div key={step} className={`min-w-0 rounded-xl border p-2.5 ${talentStep === step ? 'border-[#6819C8] bg-white' : talentStep > step ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white/70'}`}>
                          <div className={`mb-1 flex items-center gap-1 text-[10px] font-bold ${talentStep > step ? 'text-emerald-700' : 'text-[#6819C8]'}`}>
                            {talentStep > step ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <Icon className="h-3.5 w-3.5 shrink-0" />}
                            <span>0{step - 1}</span>
                          </div>
                          <p className="truncate text-[11px] font-bold text-slate-800">{label}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2" aria-label="Progres pendaftaran">
                      <div className={`rounded-xl border p-3 ${talentStep === 2 ? 'border-[#6819C8] bg-white' : 'border-emerald-200 bg-emerald-50'}`}>
                        <div className={`mb-1 flex items-center gap-1.5 text-[10px] font-bold ${talentStep === 3 ? 'text-emerald-700' : 'text-[#6819C8]'}`}>
                          {talentStep === 3 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />} LANGKAH 1
                        </div>
                        <p className="text-xs font-bold text-slate-800">Profil & layanan</p>
                      </div>
                      <div className={`rounded-xl border p-3 ${talentStep === 3 ? 'border-[#6819C8] bg-white' : 'border-slate-200 bg-white/70'}`}>
                        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold text-[#6819C8]">
                          <ShieldCheck className="h-3.5 w-3.5" /> LANGKAH 2
                        </div>
                        <p className="text-xs font-bold text-slate-800">Verifikasi identitas</p>
                      </div>
                    </div>
                  )}
                  <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
                    {isAndroidApp
                      ? (talentStep === 2 ? 'Isi data dasar profil terlebih dahulu.' : talentStep === 3 ? 'Lengkapi layanan yang ingin Anda tawarkan.' : 'Unggah dokumen identitas untuk pemeriksaan Admin YUKU.')
                      : (talentStep === 2 ? 'Isi informasi profil dan layanan terlebih dahulu. Setelah itu, lanjutkan ke verifikasi identitas.' : 'Masukkan NIK dan unggah e-KTP serta selfie. Dokumen ini bersifat privat dan hanya digunakan untuk pemeriksaan Admin.')}
                  </p>
                  {talentStep > 2 && <button type="button" onClick={() => { setTalentStep((current) => current === 4 ? 3 : 2); setSubmitError(null); }} className="mt-2 text-[11px] font-bold text-[#6819C8] underline underline-offset-2">← Kembali ke langkah sebelumnya</button>}
                </div>
              )}

              {submitError && (
                <div role="alert" aria-live="assertive" className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed font-medium">{submitError}</p>
                </div>
              )}

              {currentSessionUser && (
                <div className="mb-5 p-3 rounded-xl bg-[var(--yuku-canvas)] border border-[#E7E7EB] text-slate-800 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#6819C8]" />
                    <span>
                      Terhubung dengan akun: <strong>{currentSessionUser.email}</strong>
                    </span>
                  </div>
                  <span className="text-[10px] bg-[#E7E7EB] text-[#53169D] font-bold px-2 py-0.5 rounded-full">
                    Sesi Aktif
                  </span>
                </div>
              )}

              {!successInfo ? (
                <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                  {/* Name & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nama Lengkap (sesuai KTP) *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          placeholder="Contoh: Sarah Dian Pratami"
                          value={formData.fullName}
                          disabled={Boolean(currentSessionUser)}
                          onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs disabled:opacity-70 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Alamat Email Aktif *
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          disabled={Boolean(currentSessionUser)}
                          placeholder="nama@email.com"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs disabled:opacity-70 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Password & WhatsApp */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nomor WhatsApp Aktif *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          required
                          placeholder="08123456789"
                          value={formData.phone}
                          disabled={Boolean(currentSessionUser)}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs disabled:opacity-70 disabled:bg-slate-100"
                        />
                      </div>
                      <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                        Digunakan untuk komunikasi resmi dan pemberitahuan dari YUKU. Nomor WhatsApp tidak ditampilkan kepada Customer.
                      </p>
                    </div>

                    {!currentSessionUser && (
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Kata Sandi Akun Baru * (min. 8 karakter)
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            required
                            minLength={8}
                            placeholder="Minimal 8 karakter"
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {currentSessionUser && talentStep === 2 && (
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Lokasi Layanan *
                        </label>
                        <p className="text-[10px] text-slate-500 mb-1">Pilih kabupaten/kota tempat Anda menyediakan layanan.</p>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            required
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded={cityDropdownOpen}
                            aria-controls="talent-city-options"
                            placeholder="Ketik atau pilih kabupaten/kota"
                            autoComplete="off"
                            value={formData.city}
                            onFocus={() => setCityDropdownOpen(true)}
                            onBlur={() => setTimeout(() => setCityDropdownOpen(false), 120)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setCityDropdownOpen(false);
                            }}
                            onChange={(e) => {
                              setFormData((current) => ({ ...current, city: e.target.value }));
                              setCityDropdownOpen(true);
                            }}
                            className="w-full pl-9 pr-10 py-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#7024C9] focus:ring-2 focus:ring-[#7024C9]/15 text-sm text-slate-700 placeholder:text-slate-400"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none">▾</span>
                          {cityDropdownOpen && (
                            <div
                              id="talent-city-options"
                              role="listbox"
                              className="absolute left-0 right-0 top-full z-50 mt-2 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
                            >
                              {filteredCityOptions.length > 0 ? filteredCityOptions.map((city) => (
                                <button
                                  key={city}
                                  type="button"
                                  role="option"
                                  aria-selected={formData.city === city}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    setFormData((current) => ({ ...current, city }));
                                    setCityDropdownOpen(false);
                                  }}
                                  className="block w-full px-4 py-3 text-left text-sm text-slate-700 hover:bg-violet-50 active:bg-violet-100"
                                >
                                  {city}
                                </button>
                              )) : (
                                <p className="px-4 py-3 text-sm text-slate-500">Kabupaten/kota tidak ditemukan.</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>


                  {currentSessionUser && (
                    <>
                  {talentStep === 2 && <>
                  {/* Gender, Tanggal Lahir (KTP 18+), Hourly Rate */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Gender *</label>
                      <div role="group" aria-label="Pilih gender" className="grid grid-cols-2 gap-2">
                        {(['Pria', 'Wanita'] as const).map((gender) => (
                          <button
                            key={gender}
                            type="button"
                            aria-pressed={formData.gender === gender}
                            onClick={() => setFormData((current) => ({ ...current, gender }))}
                            className={`min-h-11 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#7024C9]/30 ${formData.gender === gender ? 'border-[#7024C9] bg-violet-50 text-[#53169D]' : 'border-slate-200 bg-slate-50 text-slate-600'}`}
                          >
                            {gender}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Tanggal Lahir Sesuai KTP *
                      </label>
                      <BirthDatePicker
                        value={formData.dateOfBirth}
                        maxDate={maxDobString}
                        onChange={(date) => setFormData((current) => ({ ...current, dateOfBirth: date }))}
                      />
                    </div>
                  </div>

                  </>}

                  {/* NIK e-KTP, foto KTP, dan selfie biasa */}
                  {((isAndroidApp && talentStep === 4) || (!isAndroidApp && talentStep === 3)) && <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Nomor Induk Kependudukan (NIK e-KTP)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={16}
                        placeholder="16 digit NIK e-KTP"
                        value={formData.ktpNumber}
                        onChange={(e) => setFormData({ ...formData, ktpNumber: e.target.value.replace(/\D/g, '') })}
                        className="w-full p-2.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">Masukkan 16 digit NIK sesuai e-KTP. Angka tidak ditampilkan saat diketik.</p>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Unggah Foto e-KTP (Dokumen Privat)
                      </label>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            setKtpFile(e.target.files[0]);
                          }
                        }}
                        className="w-full min-w-0 p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-[var(--yuku-canvas)] file:text-[#53169D] hover:file:bg-[#E7E7EB] cursor-pointer"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block">
                        Pastikan seluruh bagian KTP terlihat dan tulisan terbaca jelas, tidak silau atau tertutup. Dokumen disimpan secara privat dan hanya diperiksa Admin YUKU.
                      </span>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Unggah Foto Selfie Wajah (Dokumen Privat)
                      </label>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => setSelfieFile(e.target.files?.[0] || null)}
                        className="w-full min-w-0 p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-[var(--yuku-canvas)] file:text-[#53169D] hover:file:bg-[#E7E7EB] cursor-pointer"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block">
                        Ambil foto wajah dengan pencahayaan cukup dan wajah terlihat jelas. Tidak perlu memegang KTP. Foto bersifat privat dan hanya diperiksa Admin berwenang.
                      </span>
                    </div>
                  </div>}

                  {((isAndroidApp && talentStep === 3) || (!isAndroidApp && talentStep === 2)) && <>
                  <div className="max-w-sm">
                    <label className="block font-bold text-slate-700 mb-1">Tarif per Jam (Rp) *</label>
                    <p className="text-[10px] text-slate-500 mb-1">Satu tarif berlaku untuk semua kategori aktivitas.</p>
                    <input
                      type="number"
                      step="10000"
                      min="50000"
                      required
                      value={formData.hourlyRate}
                      onChange={(e) => setFormData({ ...formData, hourlyRate: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                    />
                  </div>
                  {/* Headline & Foto Profil */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Deskripsi Singkat *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={150}
                        placeholder="Contoh: Teman ngobrol asik & kulineran seru"
                        value={formData.headline}
                        onChange={(e) => setFormData({ ...formData, headline: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Foto Profil Utama * <span className="font-normal text-slate-500">(JPG/PNG/WebP, maks. 10 MB; otomatis dikompres WebP)</span>
                      </label>
                      <div className="relative">
                        <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => { const selected = e.target.files?.[0] || null; if (selected) setPendingAvatarFile(selected); e.target.value = ''; }}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">Gunakan foto yang jelas agar calon pengguna mudah mengenali profil Anda.</p>
                      {avatarFile && (
                        <p className="text-[11px] text-emerald-700 mt-1">Dipilih: {avatarFile.name}</p>
                      )}
                    </div>
                  </div>

                  {/* Activity Checkboxes */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Pilih Aktivitas yang Ingin Kamu Temani:
                    </label>
                    <p className="text-[10px] text-slate-500 mb-2">Pilih aktivitas yang sesuai dengan minat Anda. Contoh pada tiap kategori dapat membantu memberi gambaran layanan.</p>
                    {isLoadingCategories ? (
                      <div className="flex items-center gap-2 p-4 text-xs text-slate-500 bg-slate-50 rounded-lg">
                        <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
                        <span>Memuat pilihan aktivitas...</span>
                      </div>
                    ) : categoryError ? (
                      <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                        {categoryError}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {([
                          { title: 'OFFLINE', description: 'Aktivitas bertemu langsung', items: categories.filter((act) => act.isOfflineAvailable) },
                          { title: 'ONLINE', description: 'Aktivitas melalui chat, voice call, atau internet', items: categories.filter((act) => act.isOnlineAvailable) },
                        ] as const).map((group) => (
                          group.items.length > 0 && (
                            <section key={group.title} className="space-y-2">
                              <div>
                                <h4 className="text-[11px] font-extrabold tracking-wider text-[#53169D]">{group.title}</h4>
                                <p className="text-[11px] text-slate-500">{group.description}</p>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {group.items.map((act) => {
                                  const isChecked = formData.selectedActivities.includes(act.id);
                                  return (
                                    <label
                                      key={act.id}
                                      className={`p-2.5 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                                        isChecked
                                          ? 'bg-[var(--yuku-canvas)] border-[#6819C8] text-[#53169D] font-semibold'
                                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleActivityToggle(act.id)}
                                        className="accent-purple-700 rounded"
                                      />
                                      <span className="min-w-0 flex-1">
                                        <span className="block">{act.title}</span>
                                        {act.description && <span className="mt-0.5 block text-[10px] font-normal leading-snug text-slate-500">{act.description}</span>}
                                        {act.examples.length > 0 && <span className="mt-0.5 block text-[10px] font-normal leading-snug text-slate-400">Contoh: {act.examples.join(', ')}</span>}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </section>
                          )
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Short Bio */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tentang Dirimu *
                    </label>
                    <textarea
                      rows={3}
                      required
                      placeholder="Ceritakan hobi, minat, dan aktivitas yang kamu sukai."
                      value={formData.bio}
                      onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs"
                    />
                  </div>

                  {/* Optional Referral Code */}
                  <div className="p-3.5 bg-amber-50/70 rounded-xl border border-amber-200/80">
                    <label
                      htmlFor="talent-referral-code"
                      className="flex items-center gap-1.5 font-bold text-slate-800 mb-1"
                    >
                      <Gift className="w-3.5 h-3.5 text-amber-600" />
                      <span>Kode Referral Talent Pengundang (Opsional)</span>
                    </label>
                    <input
                      id="talent-referral-code"
                      type="text"
                      maxLength={20}
                      placeholder="Contoh: YUKU-A1B2C3D4"
                      value={formData.referralCode}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          referralCode: e.target.value.toUpperCase().replace(/\s+/g, ''),
                        })
                      }
                      className="w-full p-2.5 bg-white border border-amber-200 rounded-lg focus:outline-none focus:border-purple-600 text-xs font-mono uppercase"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Isi jika Anda diundang bergabung oleh sesama Talent YUKU (hanya berlaku 1 kali & permanen).
                    </p>
                  </div>
                  </>}

                  {((isAndroidApp && talentStep === 4) || (!isAndroidApp && talentStep === 3)) && <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={formData.agreeAge18}
                        onChange={(e) => setFormData({ ...formData, agreeAge18: e.target.checked })}
                        className="accent-purple-700 rounded mt-0.5"
                      />
                      <span>
                        Saya menyatakan telah <strong>berusia minimal 18 tahun</strong> dan bersedia
                        melakukan verifikasi KTP resmi.
                      </span>
                    </label>

                    <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={formData.agreeTerms}
                        onChange={(e) => setFormData({ ...formData, agreeTerms: e.target.checked })}
                        className="accent-purple-700 rounded mt-0.5"
                      />
                      <span>
                        Saya memahami bahwa YUKU <strong>bukan aplikasi kencan</strong> dan menyetujui
                        seluruh Syarat & Ketentuan serta kebijakan anti-layanan seksual.
                      </span>
                    </label>
                  </div>}

                    </>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-12 px-4 py-3 bg-[#6819C8] hover:bg-[#5F17B7] text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer mt-4 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{currentSessionUser ? 'Mengirim Pendaftaran Talent...' : 'Membuat Akun YUKU...'}</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>{currentSessionUser ? (isAndroidApp ? (talentStep === 2 ? 'Lanjut ke Layanan' : talentStep === 3 ? 'Lanjut ke Verifikasi' : 'Kirim Pendaftaran Talent') : (talentStep === 2 ? 'Lanjut ke Verifikasi Identitas' : 'Kirim Pendaftaran Talent')) : 'Buat Akun & Lanjutkan'}</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-900">
                    {successInfo.emailNeedsConfirmation
                      ? 'Akun Berhasil Dibuat. Tinggal Satu Langkah Lagi!'
                      : 'Pendaftaran Talent Berhasil Dikirim'}
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    {successInfo.emailNeedsConfirmation ? (
                      <>
                        Akun Anda (<code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[11px] text-purple-900">{successInfo.email}</code>) sudah dibuat. Tahap profil dan dokumen Talent <strong>belum dikirim</strong>; lanjutkan setelah email dikonfirmasi dan Anda masuk kembali.
                      </>
                    ) : (
                      <>
                        Data pendaftaran Talent Anda sudah kami terima. Tim YUKU akan meninjau profil dan dokumen identitas Anda sebelum profil ditampilkan di katalog publik.
                      </>
                    )}
                  </p>

                  {successInfo.emailNeedsConfirmation ? (
                    <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs text-left space-y-1.5 max-w-md mx-auto">
                      <div className="font-bold flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-amber-700" />
                        <span>Konfirmasi Email Anda</span>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        Tautan aktivasi telah dikirimkan ke <strong>{successInfo.email}</strong>. Setelah email Anda aktif, silakan <strong>login</strong> terlebih dahulu lalu <strong>buka kembali halaman ini</strong> untuk melanjutkan. Data awal pendaftaran Anda tersimpan pada akun dan dapat dipulihkan setelah login dari perangkat lain. Setelah verifikasi email, login dengan akun yang sama. Nama, email, dan WhatsApp tidak perlu diisi ulang. Anda akan melanjutkan ke data profil, tanggal lahir, persetujuan, foto profil, dan dokumen KTP.
                      </p>
                      <ResendConfirmation email={successInfo.email} startCooldown />
                    </div>
                  ) : (
                    <div className="p-4 bg-[var(--yuku-canvas)] border border-[#E7E7EB] text-slate-800 rounded-xl text-xs text-left space-y-1.5 max-w-md mx-auto">
                      <div className="font-bold flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#6819C8]" />
                        <span>Tahap Kurasi & Verifikasi Identitas</span>
                      </div>
                      <p className="text-[11px] text-[#53169D] leading-relaxed">
                        Pendaftaran Anda sedang menunggu pemeriksaan. Tim YUKU akan meninjau kelengkapan identitas resmi sebelum profil ditampilkan di katalog publik.
                      </p>
                    </div>
                  )}

                  {successInfo.referralStatus && (
                    <div
                      className={`p-3.5 rounded-xl border text-xs text-left max-w-md mx-auto flex items-start gap-2 ${
                        successInfo.referralStatus.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <Gift className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">{successInfo.referralStatus.message}</p>
                    </div>
                  )}

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      onClick={() => onNavigate('/talent')}
                      className="px-5 py-2.5 bg-[#6819C8] text-white text-xs font-bold rounded-lg hover:bg-[#53169D] cursor-pointer"
                    >
                      Lihat Katalog Talent
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
};
