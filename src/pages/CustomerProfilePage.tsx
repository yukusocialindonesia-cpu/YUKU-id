import React, { useEffect, useRef, useState } from 'react';
import {
  UserRound,
  Camera,
  MapPin,
  VenusAndMars,
  FileText,
  Mail,
  Phone,
  Save,
  KeyRound,
  ChevronRight,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { GenderType } from '../types/database';
import { PhotoLightbox } from '../components/common/PhotoLightbox';
import { PhotoCropEditor } from '../components/common/PhotoCropEditor';

interface CustomerProfilePageProps {
  onNavigate: (path: AppRoute) => void;
}

interface CustomerProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  city: string | null;
  gender: GenderType | null;
  bio: string | null;
}

const GENDER_OPTIONS: GenderType[] = [
  'Pria',
  'Wanita',
];

export const CustomerProfilePage: React.FC<CustomerProfilePageProps> = ({ onNavigate }) => {
  const { user, role, accessSnapshot, isAuthLoading } = useAuth();
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [gender, setGender] = useState<GenderType | ''>('');
  const [bio, setBio] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      setProfile(null);
      setDisplayName('');
      setCity('');
      setGender('');
      setBio('');
      setPhoneNumber('');
      setIsLoading(false);
      onNavigateRef.current('/login');
      return;
    }
    // Akun yang memulai pendaftaran Talent tidak boleh tersangkut di Profil Member.
    // Metadata hanya penanda niat onboarding; role database tetap menjadi sumber otorisasi.
    const requestedTalentOnboarding = user.user_metadata?.user_role === 'talent' && role === 'customer';
    if (requestedTalentOnboarding) {
      setProfile(null);
      setIsLoading(false);
      onNavigateRef.current('/daftar-talent');
      return;
    }

    // Snapshot multi-profile is authoritative when available: Talent/Professional/Merchant
    // accounts may also use their Customer profile. Keep legacy role fallback during rollout.
    const customerAvailable = accessSnapshot
      ? accessSnapshot.capabilities.customer.available
      : role === 'customer';
    const talentWorkspaceAvailable = accessSnapshot
      ? accessSnapshot.capabilities.talent?.status === 'approved'
      : role === 'talent';
    if (!customerAvailable) {
      setProfile(null);
      setIsLoading(false);
      onNavigateRef.current(
        role === 'talent' || talentWorkspaceAvailable ? '/dashboard-talent'
          : accessSnapshot?.capabilities.professionalProvider ? '/daftar-jasa-profesional'
            : accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active')
              ? '/merchant-center' : '/',
      );
      return;
    }

    let active = true;
    const loadProfile = async () => {
      setIsLoading(true);
      setProfile(null);
      setDisplayName('');
      setCity('');
      setGender('');
      setBio('');
      setPhoneNumber('');
      setErrorMessage('');
      setSuccessMessage('');
      const [{ data, error }, { data: accountData }] = await Promise.all([
        supabase
          .from('customer_profiles')
          .select('id, display_name, avatar_url, city, gender, bio')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('users')
          .select('phone_number')
          .eq('id', user.id)
          .maybeSingle(),
      ]);

      if (!active) return;
      setPhoneNumber(accountData?.phone_number || user.user_metadata?.phone_number || '');
      if (error) {
        setErrorMessage('Profil belum bisa dimuat. Silakan coba lagi.');
      } else if (!data) {
        setErrorMessage('Data profil Member belum ditemukan. Silakan hubungi bantuan YUKU.');
      } else {
        const loaded = data as CustomerProfile;
        setProfile(loaded);
        setDisplayName(loaded.display_name || '');
        setCity(loaded.city || '');
        setGender(loaded.gender || '');
        setBio(loaded.bio || '');
      }
      setIsLoading(false);
    };

    void loadProfile();
    return () => { active = false; };
  }, [isAuthLoading, user?.id, role, accessSnapshot]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    setErrorMessage('');
    setSuccessMessage('');
    if (!file) {
      setAvatarFile(null);
      return;
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setErrorMessage('Foto harus berformat JPG, PNG, atau WEBP.');
      event.target.value = '';
      return;
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      setErrorMessage('Ukuran foto maksimal 2 MB.');
      event.target.value = '';
      return;
    }
    setPendingAvatarFile(file);
    event.target.value = '';
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !profile) return;
    setErrorMessage('');
    setSuccessMessage('');

    const cleanName = displayName.trim();
    if (!cleanName) {
      setErrorMessage('Nama tampilan wajib diisi.');
      return;
    }
    if (cleanName.length > 100) {
      setErrorMessage('Nama tampilan maksimal 100 karakter.');
      return;
    }
    if (bio.length > 500) {
      setErrorMessage('Bio maksimal 500 karakter.');
      return;
    }

    setIsSaving(true);
    let newlyUploadedAvatarPath: string | null = null;
    let newlyUploadedAvatarUrl: string | null = null;
    try {
      let avatarUrl = profile.avatar_url;
      if (avatarFile) {
        const extension = avatarFile.name.split('.').pop()?.toLowerCase() || 'jpg';
        const filePath = `${user.id}/customer-avatar-${Date.now()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, avatarFile, { contentType: avatarFile.type, upsert: false });
        if (uploadError) throw uploadError;
        newlyUploadedAvatarPath = filePath;

        const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
        avatarUrl = publicUrlData.publicUrl;
        newlyUploadedAvatarUrl = avatarUrl;
      }

      const { data, error } = await supabase
        .from('customer_profiles')
        .update({
          display_name: cleanName,
          avatar_url: avatarUrl,
          city: city.trim() || null,
          gender: gender || null,
          bio: bio.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select('id, display_name, avatar_url, city, gender, bio')
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error('Profil tidak berhasil diperbarui. Silakan muat ulang halaman.');

      setProfile(data as CustomerProfile);
      setDisplayName(data.display_name || '');
      setAvatarFile(null);

      // Remove the previous customer-owned avatar only after the new profile URL is saved.
      if (newlyUploadedAvatarPath && profile.avatar_url) {
        try {
          const oldUrl = new URL(profile.avatar_url);
          const marker = '/storage/v1/object/public/avatars/';
          const markerIndex = oldUrl.pathname.indexOf(marker);
          const oldPath = markerIndex >= 0
            ? decodeURIComponent(oldUrl.pathname.slice(markerIndex + marker.length))
            : '';
          if (oldPath.startsWith(`${user.id}/customer-avatar-`) && oldPath !== newlyUploadedAvatarPath) {
            const { error: removeOldError } = await supabase.storage.from('avatars').remove([oldPath]);
            if (removeOldError) console.warn('YUKU: avatar lama belum berhasil dibersihkan', removeOldError);
          }
        } catch (cleanupError) {
          console.warn('YUKU: gagal memproses pembersihan avatar lama', cleanupError);
        }
      }
      setSuccessMessage('Profil berhasil diperbarui.');
      setIsEditing(false);
    } catch (error: any) {
      // The profile UPDATE may have committed even when the client lost its response.
      // Reconcile before deleting the uploaded avatar to avoid leaving a broken URL.
      if (newlyUploadedAvatarPath && newlyUploadedAvatarUrl) {
        try {
          const { data: reconciledProfile, error: reconcileError } = await supabase
            .from('customer_profiles')
            .select('id, display_name, avatar_url, city, gender, bio')
            .eq('id', user.id)
            .maybeSingle();

          if (!reconcileError && reconciledProfile?.avatar_url === newlyUploadedAvatarUrl) {
            setProfile(reconciledProfile as CustomerProfile);
            setDisplayName(reconciledProfile.display_name || '');
            setAvatarFile(null);
            setIsEditing(false);
            setSuccessMessage('Profil berhasil diperbarui.');
            return;
          }

          // If reconciliation failed, preserve the upload rather than risk deleting
          // a file that the committed profile row may already reference.
          if (reconcileError) {
            console.warn('YUKU: status penyimpanan profil belum dapat dipastikan; avatar baru dipertahankan.', reconcileError);
            setErrorMessage('Status penyimpanan belum dapat dipastikan. Foto tetap disimpan sementara agar tidak merusak profil. Muat ulang halaman untuk memeriksa hasilnya.');
            return;
          }
        } catch (reconcileError) {
          console.warn('YUKU: status penyimpanan profil belum dapat dipastikan; avatar baru dipertahankan.', reconcileError);
          setErrorMessage('Status penyimpanan belum dapat dipastikan. Foto tetap disimpan sementara agar tidak merusak profil. Muat ulang halaman untuk memeriksa hasilnya.');
          return;
        }

        const { error: cleanupError } = await supabase.storage.from('avatars').remove([newlyUploadedAvatarPath]);
        if (cleanupError) console.warn('YUKU: avatar baru gagal dibersihkan setelah penyimpanan profil gagal', cleanupError);
      }
      console.error('YUKU: gagal menyimpan profil customer', error);
      setErrorMessage(error?.message || 'Profil gagal disimpan. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isAuthLoading || isLoading) {
    return (
      <div className="yuku-customer-profile-state min-h-[55vh] flex items-center justify-center px-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
          Memuat profil...
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <div className="yuku-customer-profile-state max-w-xl mx-auto px-4 py-12">
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <p>{errorMessage}</p>
          </div>
        )}
        <button type="button" onClick={() => onNavigate('/')} className="mt-4 text-sm font-bold text-[#53169D]">
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const currentAvatar = avatarPreview || profile.avatar_url;

  return (
    <>
    {pendingAvatarFile && <PhotoCropEditor file={pendingAvatarFile} title="Atur Foto Profil" onCancel={() => setPendingAvatarFile(null)} onApply={(cropped) => { setAvatarFile(cropped); setPendingAvatarFile(null); }} />}
    <div className="yuku-app-profile yuku-brand-canvas w-full min-w-0 min-h-[65vh] px-3 py-3 sm:px-4 sm:py-10">
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-4 sm:mb-6 rounded-3xl bg-gradient-to-br from-[#7024C9] via-[#641DB5] to-[#451078] px-5 py-5 text-white shadow-[0_14px_32px_-20px_rgba(70,20,130,0.65)] sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-inherit sm:shadow-none">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 border border-white/20 text-xs font-bold text-white sm:bg-[#F4F4F6] sm:border-[#E7E7EB] sm:text-[#6819C8]">
            <UserRound className="w-3.5 h-3.5" />
            Akun Member
          </div>
          <h1 className="mt-3 text-xl sm:text-3xl font-black tracking-tight text-white sm:text-[#1E0938]">Profil Saya</h1>
          <p className="mt-1 text-xs sm:text-sm text-white/80 sm:text-slate-500">Kelola informasi profil yang tampil di YUKU.</p>
        </div>

        <section className="mb-4 overflow-hidden rounded-[26px] border border-[#E9E3F1] bg-white shadow-[0_12px_30px_-24px_rgba(45,20,80,0.35)] sm:hidden" aria-label="Ringkasan profil">
          {successMessage && <div role="status" aria-live="polite" className="mx-4 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4" />{successMessage}</div>}
          <div className="bg-gradient-to-r from-[#7024C9] to-[#4F168F] px-4 pb-5 pt-4 text-white">
            <div className="flex items-center gap-3">
              <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-2xl border-2 border-white/80 bg-white/15">
                {currentAvatar ? <PhotoLightbox src={currentAvatar} alt="Foto profil Member" className="h-full w-full" imageClassName="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center"><UserRound className="h-8 w-8 text-white" /></div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/75">Profil Member</p>
                <h2 className="mt-1 truncate text-lg font-extrabold leading-tight">{profile.display_name || 'Member YUKU'}</h2>
                <p className="mt-1 truncate text-xs text-white/80">{profile.city || 'Tambahkan kota Anda'}</p>
              </div>
            </div>
            <button type="button" onClick={() => setIsEditing(true)} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-[#7024C9] shadow-sm active:scale-[0.99]">
              <Pencil className="h-4 w-4" /> Edit Profil
            </button>
          </div>
          <div className="divide-y divide-[#F0ECF4] px-4">
            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-xs text-slate-500">Email akun</span><span className="max-w-[65%] break-all text-right text-xs font-semibold text-[#28133D]">{user.email || 'Tidak tersedia'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-xs text-slate-500">WhatsApp</span><span className="text-right text-xs font-semibold text-[#28133D]">{phoneNumber || 'Belum tersedia'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-xs text-slate-500">Jenis kelamin</span><span className="text-right text-xs font-semibold text-[#28133D]">{profile.gender || 'Belum diisi'}</span>
            </div>
            <div className="py-3">
              <p className="text-xs text-slate-500">Tentang saya</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#28133D]">{profile.bio || 'Ceritakan sedikit tentang diri Anda.'}</p>
            </div>
          </div>
        </section>

        <nav aria-label="Akses cepat profil" className="mb-4 grid grid-cols-3 gap-2 sm:hidden">
          <button type="button" onClick={() => onNavigate('/riwayat-booking')} className="min-w-0 rounded-2xl border border-[#E9E3F1] bg-white px-2.5 py-3 text-left shadow-[0_6px_18px_-16px_rgba(45,20,80,0.35)] transition active:scale-[0.98]">
            <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2EAFB] text-[#7024C9]"><FileText className="h-4 w-4" /></span>
            <span className="block text-[11px] font-bold leading-tight text-[#28133D]">Riwayat</span>
            <span className="mt-1 block text-[10px] leading-tight text-slate-500">Booking</span>
          </button>
          <button type="button" onClick={() => onNavigate('/verifikasi-ktp')} className="min-w-0 rounded-2xl border border-[#E9E3F1] bg-white px-2.5 py-3 text-left shadow-[0_6px_18px_-16px_rgba(45,20,80,0.35)] transition active:scale-[0.98]">
            <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2EAFB] text-[#7024C9]"><CheckCircle2 className="h-4 w-4" /></span>
            <span className="block text-[11px] font-bold leading-tight text-[#28133D]">Verifikasi</span>
            <span className="mt-1 block text-[10px] leading-tight text-slate-500">Identitas</span>
          </button>
          <button type="button" onClick={() => onNavigate('/ganti-sandi')} className="min-w-0 rounded-2xl border border-[#E9E3F1] bg-white px-2.5 py-3 text-left shadow-[0_6px_18px_-16px_rgba(45,20,80,0.35)] transition active:scale-[0.98]">
            <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2EAFB] text-[#7024C9]"><KeyRound className="h-4 w-4" /></span>
            <span className="block text-[11px] font-bold leading-tight text-[#28133D]">Keamanan</span>
            <span className="mt-1 block text-[10px] leading-tight text-slate-500">Kata sandi</span>
          </button>
        </nav>

        <form onSubmit={handleSave} className={`${isEditing ? 'block' : 'hidden'} sm:block bg-white rounded-[24px] sm:rounded-[28px] border border-[#E9E3F1] shadow-[0_10px_28px_-22px_rgba(45,20,80,0.28)] ring-0 overflow-hidden sm:border-[#E7E7EB] sm:shadow-[0_12px_36px_-26px_rgba(24,24,27,0.18)]`}>
          <div className="p-4 sm:p-7 border-b border-[#EEEAF3] bg-gradient-to-b from-[#FBF9FE] to-white flex flex-row sm:flex-row items-center sm:items-start gap-3 sm:gap-4 text-left sm:bg-white sm:border-[#E7E7EB]">
            <div className="relative shrink-0">
              <div className="w-[76px] h-[76px] sm:w-24 sm:h-24 rounded-2xl sm:rounded-full bg-[#F3ECFB] sm:bg-[#F4F4F6] border-2 sm:border-[5px] border-white shadow-[0_8px_20px_rgba(76,29,149,0.12)] sm:shadow-[0_12px_28px_rgba(76,29,149,0.24)] ring-1 ring-[#E9DDF8] sm:ring-purple-200 overflow-hidden flex items-center justify-center">
                {currentAvatar ? (
                  <PhotoLightbox src={currentAvatar} alt="Foto profil Member" className="h-full w-full" imageClassName="h-full w-full object-cover" />
                ) : (
                  <UserRound className="w-10 h-10 text-purple-500" />
                )}
              </div>
              <label className="absolute -bottom-1 -right-1 w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-full bg-[#7024C9] sm:bg-[#53169D] text-white border-2 border-white flex items-center justify-center cursor-pointer hover:bg-purple-800 shadow-sm" title="Ubah foto profil">
                <Camera className="w-4 h-4" />
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarChange} className="sr-only" />
              </label>
            </div>
            <div className="text-center sm:text-left min-w-0">
              <h2 className="break-words font-extrabold text-lg text-slate-900">{displayName || 'Member YUKU'}</h2>
              <p className="text-xs text-slate-500 mt-1">Foto JPG, PNG, atau WEBP. Maksimal 2 MB.</p>
              {avatarFile && <p className="text-xs text-[#53169D] mt-2 break-all">Foto baru: {avatarFile.name}</p>}
            </div>
          </div>

          <div className="space-y-3.5 p-3.5 sm:space-y-5 sm:p-7">
            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed break-words">{errorMessage}</p>
              </div>
            )}
            {successMessage && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <p>{successMessage}</p>
              </div>
            )}

            <div>
              <label htmlFor="customer-display-name" className="block text-sm font-bold text-slate-700 mb-1.5">Nama Tampilan</label>
              <input id="customer-display-name" type="text" maxLength={100} required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="min-h-11 sm:min-h-12 w-full min-w-0 rounded-xl border border-[#E7E1EC] sm:border-[#E7E7EB] bg-[#FCFBFD] sm:bg-white px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm sm:text-base shadow-none sm:shadow-inner transition-all focus:border-[#7024C9] sm:focus:border-[#8B5CF6] focus:outline-none focus:ring-2 focus:ring-[#7024C9]/10 sm:focus:ring-[#8B5CF6]/15" placeholder="Nama yang ingin ditampilkan" />
            </div>

            <div>
              <label htmlFor="customer-city" className="block text-sm font-bold text-slate-700 mb-1.5">
                <MapPin className="inline w-4 h-4 mr-1 text-slate-400" />Kota
              </label>
              <input id="customer-city" type="text" maxLength={100} value={city} onChange={(e) => setCity(e.target.value)} className="min-h-12 w-full min-w-0 rounded-xl border border-[#E7E7EB] bg-white px-4 py-3 text-base shadow-inner transition-all focus:border-[#8B5CF6] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/15 sm:text-sm" placeholder="Contoh: Bogor" />
            </div>

            <div>
              <label htmlFor="customer-gender" className="block text-sm font-bold text-slate-700 mb-1.5">
                <VenusAndMars className="inline w-4 h-4 mr-1 text-slate-400" />Jenis Kelamin
              </label>
              <select id="customer-gender" value={gender} onChange={(e) => setGender(e.target.value as GenderType | '')} className="min-h-12 w-full min-w-0 rounded-xl border border-[#E7E7EB] bg-white px-4 py-3 text-base shadow-inner transition-all focus:border-[#8B5CF6] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/15 sm:text-sm">
                <option value="">Belum dipilih</option>
                {GENDER_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="customer-bio" className="block text-sm font-bold text-slate-700 mb-1.5">
                <FileText className="inline w-4 h-4 mr-1 text-slate-400" />Tentang Saya
              </label>
              <textarea id="customer-bio" rows={4} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full min-w-0 px-3.5 sm:px-4 py-3 rounded-xl sm:rounded-2xl border border-[#E7E1EC] sm:border-[#E7E7EB] bg-[#FCFBFD] sm:bg-white/90 shadow-none sm:shadow-inner text-sm transition-all focus:outline-none focus:border-[#7024C9] sm:focus:border-purple-400 focus:ring-2 focus:ring-[#7024C9]/10 sm:focus:ring-purple-100 resize-y" placeholder="Ceritakan sedikit tentang diri Anda (opsional)." />
              <p className="text-right text-xs text-slate-400 mt-1">{bio.length}/500</p>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 sm:gap-4">
              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF8FC] sm:bg-[#F8F8F9] border border-[#EEE8F4] sm:border-[#E7E7EB]/80 min-w-0">
                <p className="text-xs font-bold text-slate-500 mb-1"><Mail className="inline w-3.5 h-3.5 mr-1" />Email Akun</p>
                <p className="text-sm text-slate-700 break-all">{user.email || 'Tidak tersedia'}</p>
                <p className="text-[11px] text-slate-400 mt-1">Hubungi bantuan YUKU untuk mengubah email.</p>
              </div>
              <div className="p-4 rounded-2xl bg-[#F8F8F9] border border-[#E7E7EB]/80 shadow-[0_8px_22px_-18px_rgba(76,29,149,0.3)] min-w-0">
                <p className="text-xs font-bold text-slate-500 mb-1"><Phone className="inline w-3.5 h-3.5 mr-1" />Nomor WhatsApp</p>
                <p className="text-sm text-slate-700 break-words">{phoneNumber || 'Belum tersedia'}</p>
                <p className="text-[11px] text-slate-400 mt-1">Informasi kontak tidak diubah dari halaman ini.</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#EEE8F4] bg-[#FAF8FC] p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-white text-[#6819C8] ring-1 ring-purple-100 flex items-center justify-center shadow-sm">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#1E0938]">Keamanan Akun</p>
                  <p className="text-xs text-slate-500 mt-0.5">Perbarui kata sandi untuk menjaga akun tetap aman.</p>
                </div>
              </div>
              <button type="button" onClick={() => onNavigate('/ganti-sandi')} className="min-h-11 w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#53169D] ring-1 ring-purple-200 shadow-sm transition hover:bg-[#6819C8] hover:text-white">
                Ganti Sandi
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <button type="button" onClick={() => setIsEditing(false)} className="min-h-11 w-full rounded-xl border border-[#E7E1EC] bg-white px-6 py-3 text-sm font-bold text-[#5B476D] sm:hidden">Batal</button>
              <button type="submit" disabled={isSaving} className="w-full sm:w-auto sm:min-w-48 min-h-11 sm:min-h-12 px-6 py-3 sm:py-3.5 rounded-xl bg-[#7024C9] hover:bg-[#5F17B7] active:scale-[0.98] text-white text-sm font-bold shadow-[0_8px_18px_-10px_rgba(112,36,201,0.75)] sm:shadow-sm transition-all disabled:opacity-60 disabled:translate-y-0 flex items-center justify-center gap-2">
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
    </>
  );
};
