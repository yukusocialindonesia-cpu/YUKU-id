import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Upload,
  FileCheck,
  Loader2,
  User,
  Phone,
  CreditCard,
  ArrowRight,
  RefreshCw,
  Lock,
  Camera,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { BirthDatePicker } from '../components/common/BirthDatePicker';

interface VerifyKtpPageProps {
  onNavigate: (path: AppRoute) => void;
}

interface IdentityRecord {
  id: string;
  full_legal_name: string;
  date_of_birth: string;
  ktp_number: string | null;
  ktp_storage_path: string | null;
  selfie_storage_path: string | null;
  ktp_verification_status: 'unsubmitted' | 'pending_review' | 'verified' | 'rejected';
  ktp_rejection_reason: string | null;
  emergency_contact_phone: string | null;
}

interface UserAccountInfo {
  account_status: string;
  is_verified_18: boolean;
  full_name: string | null;
  phone_number: string | null;
}

export const VerifyKtpPage: React.FC<VerifyKtpPageProps> = ({ onNavigate }) => {
  const { user: currentUser, isAuthLoading: isCheckingAuth } = useAuth();
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [identity, setIdentity] = useState<IdentityRecord | null>(null);
  const [userInfo, setUserInfo] = useState<UserAccountInfo | null>(null);

  // Max DOB for 18+
  const maxDobDate = new Date();
  maxDobDate.setFullYear(maxDobDate.getFullYear() - 18);
  const maxDobString = `${String(maxDobDate.getFullYear())}-${String(maxDobDate.getMonth() + 1).padStart(2, '0')}-${String(maxDobDate.getDate()).padStart(2, '0')}`;

  // Form state
  const [fullLegalName, setFullLegalName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [ktpNumber, setKtpNumber] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [ktpPreviewUrl, setKtpPreviewUrl] = useState<string | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [agreeStatement, setAgreeStatement] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadIdentityData = useCallback(async (user: any) => {
    setIsLoadingData(true);
    setErrorMessage(null);
    try {
      const [{ data: idData, error: idErr }, { data: uData, error: uErr }] = await Promise.all([
        supabase
          .from('user_identities')
          .select(
            'id, full_legal_name, date_of_birth, ktp_number, ktp_storage_path, selfie_storage_path, ktp_verification_status, ktp_rejection_reason, emergency_contact_phone'
          )
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('users')
          .select('account_status, is_verified_18, full_name, phone_number')
          .eq('id', user.id)
          .maybeSingle(),
      ]);

      if (idErr) {
        throw new Error(`Gagal memuat status verifikasi KTP: ${idErr.message}`);
      }
      if (uErr) {
        console.warn('Gagal membaca info akun:', uErr.message);
      }

      const typedId = (idData as IdentityRecord | null) ?? null;
      const typedUser = (uData as UserAccountInfo | null) ?? null;

      setIdentity(typedId);
      setUserInfo(typedUser);

      setFullLegalName(
        typedId?.full_legal_name ||
          typedUser?.full_name ||
          user.user_metadata?.full_name ||
          ''
      );
      if (typedId?.date_of_birth) {
        setDateOfBirth(typedId.date_of_birth);
      }
      if (typedId?.ktp_number) {
        setKtpNumber(typedId.ktp_number);
      }
      setEmergencyPhone(
        typedId?.emergency_contact_phone ||
          typedUser?.phone_number ||
          user.user_metadata?.phone_number ||
          ''
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Terjadi kesalahan saat memeriksa data identitas.');
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    if (isCheckingAuth) return;
    if (currentUser) {
      void loadIdentityData(currentUser);
    } else {
      setIdentity(null);
      setUserInfo(null);
      setIsLoadingData(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCheckingAuth, currentUserId, loadIdentityData]);

  useEffect(() => {
    return () => {
      if (ktpPreviewUrl) URL.revokeObjectURL(ktpPreviewUrl);
    };
  }, [ktpPreviewUrl]);

  useEffect(() => {
    return () => {
      if (selfiePreviewUrl) URL.revokeObjectURL(selfiePreviewUrl);
    };
  }, [selfiePreviewUrl]);

  const validateAndSelectImage = (
    e: React.ChangeEvent<HTMLInputElement>,
    label: string,
    setFile: React.Dispatch<React.SetStateAction<File | null>>,
    setPreview: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setFile(null);
      setPreview(null);
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    if (!allowedTypes.includes(file.type) || !allowedExtensions.includes(ext)) {
      setErrorMessage(
        `Format file ${label} tidak valid. Gunakan gambar JPG, JPEG, PNG, atau WEBP.`
      );
      e.target.value = '';
      setFile(null);
      setPreview(null);
      return;
    }

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setErrorMessage(`Ukuran file ${label} harus lebih dari 0 KB dan maksimal 5 MB.`);
      e.target.value = '';
      setFile(null);
      setPreview(null);
      return;
    }

    setErrorMessage(null);
    setFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    if (!fullLegalName.trim()) {
      setErrorMessage('Nama lengkap sesuai e-KTP wajib diisi.');
      return;
    }

    if (!/^\d{16}$/.test(ktpNumber.trim())) {
      setErrorMessage('Nomor NIK e-KTP wajib terdiri dari tepat 16 digit angka.');
      return;
    }

    if (!emergencyPhone.trim() || emergencyPhone.trim().length < 8) {
      setErrorMessage('Nomor WhatsApp / kontak darurat aktif wajib diisi dengan benar.');
      return;
    }

    // Age 18+ validation; keep date-only values in local time to avoid UTC shifts.
    if (!dateOfBirth) {
      setErrorMessage('Tanggal lahir sesuai e-KTP wajib dipilih.');
      return;
    }
    const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number);
    const birthDate = new Date(birthYear, birthMonth - 1, birthDay);
    if (isNaN(birthDate.getTime())) {
      setErrorMessage('Tanggal lahir tidak valid.');
      return;
    }
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    if (age < 18) {
      setErrorMessage('Pengguna YUKU wajib berusia minimal 18 tahun sesuai KTP.');
      return;
    }

    if (!ktpFile) {
      setErrorMessage('Harap unggah foto e-KTP yang jelas dan terbaca.');
      return;
    }

    if (!selfieFile) {
      setErrorMessage('Harap unggah foto selfie wajah Anda.');
      return;
    }

    if (!agreeStatement) {
      setErrorMessage('Harap centang pernyataan keaslian dokumen e-KTP dan swafoto.');
      return;
    }

    setIsSubmitting(true);
    let uploadedEvidencePaths: string[] = [];

    try {
      const timestamp = Date.now();

      // 1. Upload Foto KTP & selfie biasa ke bucket privat ktp-documents.
      const ktpExt = ktpFile.name.split('.').pop() || 'jpg';
      const ktpStoragePath = `${currentUser.id}/ktp_${timestamp}.${ktpExt}`;

      const selfieExt = selfieFile.name.split('.').pop() || 'jpg';
      const selfieStoragePath = `${currentUser.id}/selfie_${timestamp}.${selfieExt}`;

      // Upload sequentially and register each unique path before the request starts.
      // If Storage commits an upload but the response is lost, the catch block still
      // knows which path to remove. Sequential requests also prevent cleanup racing
      // against a second upload that is still in flight.
      uploadedEvidencePaths.push(ktpStoragePath);
      const ktpUploadRes = await supabase.storage
        .from('ktp-documents')
        .upload(ktpStoragePath, ktpFile, { upsert: false });
      if (ktpUploadRes.error || !ktpUploadRes.data) {
        throw new Error(
          `Gagal mengunggah foto e-KTP: ${ktpUploadRes.error?.message || 'Upload gagal'}`
        );
      }

      uploadedEvidencePaths.push(selfieStoragePath);
      const selfieUploadRes = await supabase.storage
        .from('ktp-documents')
        .upload(selfieStoragePath, selfieFile, { upsert: false });
      if (selfieUploadRes.error || !selfieUploadRes.data) {
        throw new Error(
          `Gagal mengunggah foto selfie: ${selfieUploadRes.error?.message || 'Upload gagal'}`
        );
      }

      // 2. Check existing evidence paths so replaced, now-unreferenced files can be cleaned safely.
      const { data: existingRow, error: lookupError } = await supabase
        .from('user_identities')
        .select('id, ktp_storage_path, selfie_storage_path')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (lookupError) {
        throw new Error(`Gagal memeriksa data identitas: ${lookupError.message}`);
      }

      const identityFields = {
        full_legal_name: fullLegalName.trim(),
        date_of_birth: dateOfBirth,
        ktp_number: ktpNumber.trim(),
        ktp_storage_path: ktpStoragePath,
        selfie_storage_path: selfieStoragePath,
        emergency_contact_phone: emergencyPhone.trim(),
      };

      const { error: saveError } = existingRow
        ? await supabase
            .from('user_identities')
            .update(identityFields)
            .eq('id', currentUser.id)
        : await supabase
            .from('user_identities')
            .insert({ id: currentUser.id, ...identityFields });

      if (saveError) {
        throw new Error(`Gagal menyimpan pengajuan verifikasi KTP: ${saveError.message}`);
      }

      // The database now references both files; don't remove them in the failure cleanup.
      uploadedEvidencePaths = [];
      const previousEvidencePaths = [
        existingRow?.ktp_storage_path,
        existingRow?.selfie_storage_path,
      ].filter((path): path is string =>
        Boolean(path) && path !== ktpStoragePath && path !== selfieStoragePath
      );
      if (previousEvidencePaths.length) {
        const { error: cleanupError } = await supabase.storage
          .from('ktp-documents')
          .remove(previousEvidencePaths);
        if (cleanupError) {
          console.warn('Berkas identitas lama tidak dapat dibersihkan:', cleanupError.message);
        }
      }

      setKtpFile(null);
      setKtpPreviewUrl(null);
      setSelfieFile(null);
      setSelfiePreviewUrl(null);
      setSuccessMessage(
        'Foto e-KTP dan swafoto Anda berhasil diunggah! Tim Admin YUKU akan meninjau dokumen Anda sebelum fitur booking aktif.'
      );
      await loadIdentityData(currentUser);
    } catch (err: any) {
      if (uploadedEvidencePaths.length) {
        const { error: cleanupError } = await supabase.storage
          .from('ktp-documents')
          .remove(uploadedEvidencePaths);
        if (cleanupError) {
          console.warn('Berkas identitas yang gagal disimpan perlu dibersihkan:', cleanupError.message);
        }
      }
      setErrorMessage(err?.message || 'Terjadi kesalahan saat mengirim verifikasi KTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const maskNik = (nik: string | null) => {
    if (!nik || nik.length < 8) return nik || '-';
    return `${nik.slice(0, 4)}••••••••${nik.slice(-4)}`;
  };

  if (isCheckingAuth || (currentUser && isLoadingData && !identity && !errorMessage)) {
    return (
      <div className="yuku-verify-ktp-state py-24 bg-[var(--yuku-canvas)] min-h-[60vh] flex items-center justify-center">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#6819C8]" />
          <span>Memeriksa status verifikasi KTP Anda...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="yuku-verify-ktp-state py-16 bg-[var(--yuku-canvas)] min-h-[60vh]">
        <div className="mx-auto max-w-md space-y-4 rounded-[2rem] border border-white/90 bg-white/90 px-8 py-9 text-center shadow-[0_24px_60px_-34px_rgba(76,29,149,0.35)] ring-1 ring-[#E7E7EB] backdrop-blur-xl">
          <div className="w-14 h-14 bg-purple-100 text-[#6819C8] rounded-full flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Masuk untuk Verifikasi e-KTP 18+
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            Demi keamanan komunitas YUKU, setiap Customer wajib menyelesaikan verifikasi e-KTP terlebih dahulu sebelum dapat membuat reservasi booking.
          </p>
          <div className="pt-2 flex flex-col gap-2.5">
            <button
              onClick={() => onNavigate('/login')}
              className="w-full py-3 bg-[#6819C8] text-white font-bold text-xs rounded-xl hover:bg-[#53169D] shadow-xs cursor-pointer"
            >
              Masuk ke Akun
            </button>
            <button
              onClick={() => onNavigate('/register')}
              className="w-full py-3 bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl hover:bg-slate-200 cursor-pointer"
            >
              Belum Punya Akun? Daftar Customer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const ktpStatus = identity?.ktp_verification_status || 'unsubmitted';
  const isFullyVerified = ktpStatus === 'verified';

  return (
    <div className="yuku-verify-ktp-page relative isolate w-full min-w-0 min-h-screen overflow-hidden bg-[var(--yuku-canvas)] py-5 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 sm:space-y-8">
        {/* Page Header */}
        <div className="mx-auto max-w-2xl space-y-2 rounded-[2rem] border border-white/85 bg-white/65 px-4 py-5 text-center sm:px-9 sm:py-8 shadow-[0_24px_65px_-38px_rgba(76,29,149,0.35)] backdrop-blur-xl sm:px-9">
          <span className="text-xs font-bold text-[#6819C8] tracking-wider uppercase block">
            Keamanan & Perlindungan Komunitas 18+
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-[#1E0938] tracking-tight">
            Verifikasi Identitas e-KTP Customer
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Verifikasi identitas hanya dilakukan satu kali. Dokumen Anda disimpan aman di penyimpanan privat terisolasi dan hanya ditinjau oleh Admin YUKU.
          </p>
        </div>

        {/* Alerts */}
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5 shadow-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="font-medium leading-relaxed">{errorMessage}</p>
          </div>
        )}

        {successMessage && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5 shadow-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="font-medium leading-relaxed">{successMessage}</p>
          </div>
        )}

        {/* CASE 1: VERIFIED */}
        {isFullyVerified && identity && (
          <div className="space-y-6 rounded-[2rem] border border-emerald-200/80 bg-white/90 p-6 shadow-[0_26px_65px_-36px_rgba(16,185,129,0.22)] ring-1 ring-white backdrop-blur-2xl sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-7 h-7" />
                </div>
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold mb-1">
                    Terverifikasi 18+
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Identitas e-KTP Anda Sudah Terverifikasi
                  </h2>
                </div>
              </div>
              <button
                onClick={() => onNavigate('/talent')}
                className="px-5 py-2.5 bg-[#6819C8] hover:bg-[#53169D] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <span>Jelajahi Talent & Booking</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200/80 text-xs">
              <div>
                <span className="text-slate-400 font-semibold block">Nama Legal Sesuai KTP</span>
                <span className="font-bold text-slate-900">{identity.full_legal_name}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Nomor NIK</span>
                <span className="font-mono font-bold text-slate-900">{maskNik(identity.ktp_number)}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Status Akun</span>
                <span className="font-bold text-emerald-700">
                  {userInfo?.account_status === 'active' && userInfo?.is_verified_18
                    ? 'Aktif & Memenuhi Syarat Booking'
                    : userInfo?.account_status || 'Terverifikasi'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Kontak Darurat / WA</span>
                <span className="font-semibold text-slate-800">{identity.emergency_contact_phone || '-'}</span>
              </div>
            </div>
          </div>
        )}

        {/* CASE 2: PENDING REVIEW */}
        {ktpStatus === 'pending_review' && identity && (
          <div className="space-y-6 rounded-[2rem] border border-amber-200/80 bg-white/90 p-6 shadow-[0_26px_65px_-36px_rgba(217,119,6,0.2)] ring-1 ring-white backdrop-blur-2xl sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Clock className="w-7 h-7" />
                </div>
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold mb-1">
                    Menunggu Peninjauan Admin (pending_review)
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Dokumen e-KTP Anda Sedang Diverifikasi
                  </h2>
                </div>
              </div>

              <button
                onClick={() => loadIdentityData(currentUser)}
                disabled={isLoadingData}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
                <span>Perbarui Status</span>
              </button>
            </div>

            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 leading-relaxed">
              Berkas e-KTP Anda telah diterima oleh sistem YUKU dan terkunci selama proses pemeriksaan Admin. Setelah status berubah menjadi <strong>verified</strong>, Anda dapat langsung mengajukan reservasi booking ke Talent pilihan Anda.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200/80 text-xs">
              <div>
                <span className="text-slate-400 font-semibold block">Nama Legal</span>
                <span className="font-bold text-slate-900">{identity.full_legal_name}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Nomor NIK</span>
                <span className="font-mono font-bold text-slate-900">{maskNik(identity.ktp_number)}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Tanggal Lahir</span>
                <span className="font-semibold text-slate-800">{identity.date_of_birth}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block">Dokumen Terunggah</span>
                <span className="font-semibold text-[#53169D] flex items-center gap-1">
                  <FileCheck className="w-3.5 h-3.5" />
                  <span>Berkas KTP tersimpan di storage privat</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* CASE 3 & 4: UNSUBMITTED OR REJECTED -> SHOW FORM */}
        {(ktpStatus === 'unsubmitted' || ktpStatus === 'rejected') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Guidelines */}
            <div className="lg:col-span-5 space-y-5">
              {ktpStatus === 'rejected' && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 space-y-2 text-xs text-rose-900">
                  <div className="font-bold flex items-center gap-1.5 text-rose-800">
                    <AlertCircle className="w-4 h-4" />
                    <span>Pengajuan Sebelumnya Ditolak</span>
                  </div>
                  <p className="leading-relaxed">
                    <strong>Alasan Admin:</strong>{' '}
                    {identity?.ktp_rejection_reason || 'Dokumen KTP kurang jelas atau data tidak sesuai. Silakan unggah ulang foto e-KTP yang valid.'}
                  </p>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#6819C8]" />
                  <span>Panduan Foto e-KTP yang Valid</span>
                </h2>
                <ul className="space-y-2.5 text-xs text-slate-600">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Gunakan e-KTP asli milik sendiri yang masih berlaku dan berusia minimal 18 tahun.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Pastikan seluruh sudut KTP masuk frame, teks NIK dan nama terbaca jelas, dan tidak silau pantulan cahaya.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Dokumen dilindungi RLS storage privat terenkripsi dan tidak pernah ditampilkan ke Talent maupun publik.</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Right Form */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-sm">
              <div className="mb-6">
                <h2 className="text-xl font-extrabold text-slate-900">
                  {ktpStatus === 'rejected'
                    ? 'Ajukan Ulang Verifikasi e-KTP'
                    : 'Formulir Verifikasi Identitas'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Terhubung sebagai <strong>{currentUser.email}</strong>
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Lengkap (Sesuai e-KTP) *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Budi Santoso"
                      value={fullLegalName}
                      onChange={(e) => setFullLegalName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tanggal Lahir (Minimal 18+) *
                    </label>
                    <BirthDatePicker
                      value={dateOfBirth}
                      maxDate={maxDobString}
                      onChange={setDateOfBirth}
                      legacyMonthYearSelects
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nomor WhatsApp / Kontak Darurat *
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        placeholder="08123456789"
                        value={emergencyPhone}
                        onChange={(e) => setEmergencyPhone(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nomor Induk Kependudukan (16 Digit NIK e-KTP) *
                  </label>
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      minLength={16}
                      maxLength={16}
                      placeholder="Masukkan 16 digit NIK sesuai e-KTP"
                      value={ktpNumber}
                      onChange={(e) => setKtpNumber(e.target.value.replace(/\D/g, ''))}
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Upload Foto KTP */}
                  <div className="p-4 bg-[#F7F7F8] border border-violet-200 rounded-2xl space-y-2.5">
                    <label className="block font-bold text-slate-800">
                      Unggah Foto e-KTP Asli *
                    </label>
                    <p className="text-[11px] text-slate-500">
                      JPG / PNG / WEBP, maks. 5 MB. Pastikan NIK & nama terbaca jelas.
                    </p>
                    <div className="flex items-center gap-2">
                      <Upload className="w-4 h-4 text-[#6819C8] shrink-0" />
                      <input
                        type="file"
                        required
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          validateAndSelectImage(e, 'Foto e-KTP', setKtpFile, setKtpPreviewUrl)
                        }
                        className="w-full min-w-0 p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#6819C8] text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-purple-100 file:text-[#53169D] hover:file:bg-violet-200 cursor-pointer"
                      />
                    </div>
                    {ktpPreviewUrl && ktpFile && (
                      <div className="space-y-1.5 pt-1">
                        <img
                          src={ktpPreviewUrl}
                          alt="Pratinjau foto e-KTP"
                          className="w-full h-32 object-cover rounded-xl border border-[#E7E7EB] bg-white"
                        />
                        <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 truncate">
                          <FileCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {ktpFile.name} ({Math.round(ktpFile.size / 1024)} KB)
                          </span>
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Upload Swafoto dengan KTP */}
                  <div className="p-4 bg-[#F4F4F6] border border-[#E7E7EB] rounded-2xl space-y-2.5">
                    <label className="block font-bold text-slate-800">
                      Unggah Foto Selfie Wajah *
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Unggah foto wajah Anda sendiri dengan pencahayaan yang jelas. Tidak perlu memegang KTP.
                    </p>
                    <div className="flex items-center gap-2">
                      <Camera className="w-4 h-4 text-[#6819C8] shrink-0" />
                      <input
                        type="file"
                        required
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          validateAndSelectImage(
                            e,
                            'Foto selfie',
                            setSelfieFile,
                            setSelfiePreviewUrl
                          )
                        }
                        className="w-full min-w-0 p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#6819C8] text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-purple-100 file:text-[#53169D] hover:file:bg-purple-200 cursor-pointer"
                      />
                    </div>
                    {selfiePreviewUrl && selfieFile && (
                      <div className="space-y-1.5 pt-1">
                        <img
                          src={selfiePreviewUrl}
                          alt="Pratinjau foto selfie"
                          className="w-full h-32 object-cover rounded-xl border border-[#E7E7EB] bg-white"
                        />
                        <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 truncate">
                          <FileCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {selfieFile.name} ({Math.round(selfieFile.size / 1024)} KB)
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <label className="flex items-start gap-2.5 pt-2 border-t border-slate-100 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={agreeStatement}
                    onChange={(e) => setAgreeStatement(e.target.checked)}
                    className="accent-[#6819C8] rounded mt-0.5"
                  />
                  <span className="leading-relaxed">
                    Saya menyatakan bahwa data dan foto e-KTP yang diunggah adalah asli milik saya sendiri, saya berusia minimal 18 tahun, dan data ini hanya digunakan untuk verifikasi keamanan YUKU.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-[#6819C8] via-[#7C35D6] to-[#8B5CF6] hover:from-[#53169D] hover:to-[#6819C8] text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mengunggah & Mengirim Pengajuan...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Kirim Pengajuan Verifikasi KTP</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
