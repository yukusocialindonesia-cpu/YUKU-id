import React, { useState } from 'react';
import { BrandLogo } from '../components/common/BrandLogo';
import { Lock, Mail, ArrowRight, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { AppRoute } from '../types/navigation';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { isEmailNotConfirmed, translateAuthError } from '../lib/authErrors';
import { ResendConfirmation } from '../components/auth/ResendConfirmation';

interface LoginPageProps {
  onNavigate: (path: AppRoute) => void;
  onLoginSuccessNavigate: (path: AppRoute) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate, onLoginSuccessNavigate }) => {
  const { refreshRole } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setNeedsConfirmation(false);
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(translateAuthError(error));
        setNeedsConfirmation(isEmailNotConfirmed(error));
      } else if (data.user) {
        const { data: userRow, error: userRowError } = await supabase
          .from('users')
          .select('role,account_status,registration_type')
          .eq('id', data.user.id)
          .maybeSingle();

        if (userRowError || !userRow) {
          // A transient profile-read failure must not revoke sessions on other devices.
          await supabase.auth.signOut({ scope: 'local' });
          setErrorMsg('Data akun belum dapat diverifikasi. Silakan coba lagi.');
          return;
        }
        if (userRow.account_status !== 'active' && userRow.account_status !== 'pending_verification') {
          await supabase.auth.signOut({ scope: 'global' });
          setErrorMsg('Status akun belum memenuhi syarat untuk masuk. Hubungi tim Support jika menurut Anda ini keliru.');
          return;
        }

        // Jangan menganggap role yang kosong/tidak dikenal sebagai Customer.
        // Sesi lokal dihentikan sampai role akun dapat diverifikasi dengan benar.
        if (userRow.role !== 'admin' && userRow.role !== 'talent' && userRow.role !== 'customer') {
          await supabase.auth.signOut({ scope: 'local' });
          setErrorMsg('Role akun belum dapat diverifikasi. Silakan hubungi Support YUKU.');
          return;
        }

        // Jika ada isian pendaftaran talent yang tersimpan (dibuat sebelum konfirmasi email),
        // lanjutkan langsung ke formulir agar pengguna tidak tersesat di dashboard kosong.
        let hasTalentDraft = false;
        if (userRow.registration_type === 'legacy') {
          try {
            const rawDraft = localStorage.getItem('yuku_talent_registration_draft');
            if (rawDraft) {
              const draft = JSON.parse(rawDraft) as { email?: unknown };
              hasTalentDraft =
                typeof draft.email === 'string' &&
                draft.email.trim().toLowerCase() === (data.user.email || email).trim().toLowerCase();
            }
          } catch {
            // Draf rusak atau penyimpanan browser tidak tersedia: jangan gunakan draf.
          }
        }

        // Metadata dan localStorage hanya menjadi penanda tujuan navigasi onboarding,
        // bukan sumber otorisasi. Hak akses tetap diperiksa oleh database/RLS.
        // Baca metadata untuk semua akun agar alur tetap pulih ketika konfirmasi email
        // tidak membuat sesi otomatis atau penyimpanan lokal tidak tersedia.
        const isLegacyRegistration = userRow.registration_type === 'legacy';
        const requestedTalentOnboarding =
          userRow.registration_type === 'talent' ||
          (isLegacyRegistration && data.user.user_metadata?.user_role === 'talent' && userRow.role === 'customer');

        // Penanda pilihan halaman hanya dipakai untuk melanjutkan pengajuan kemampuan
        // tambahan (mis. Customer lama mendaftar Merchant). Ini bukan sumber otorisasi.
        let transientOnboardingIntent: string | null = null;
        try {
          transientOnboardingIntent = localStorage.getItem('yuku_onboarding_intent');
          localStorage.removeItem('yuku_onboarding_intent');
        } catch { /* storage optional */ }

        const requestedMerchantOnboarding =
          userRow.registration_type === 'merchant_partner' ||
          data.user.user_metadata?.onboarding_intent === 'merchant_partner' ||
          transientOnboardingIntent === 'merchant_partner';
        const requestedProfessionalOnboarding =
          userRow.registration_type === 'professional_provider' ||
          data.user.user_metadata?.onboarding_intent === 'professional_provider' ||
          transientOnboardingIntent === 'professional_provider';

        const targetRoute: AppRoute =
          userRow.role === 'admin'
            ? '/admin'
            : requestedMerchantOnboarding && (userRow.role === 'customer' || userRow.role === 'talent')
            ? '/merchant-center'
            : requestedProfessionalOnboarding && (userRow.role === 'customer' || userRow.role === 'talent')
            ? '/daftar-jasa-profesional'
            : userRow.role === 'customer' && (hasTalentDraft || requestedTalentOnboarding)
            ? '/daftar-talent'
            : userRow.role === 'talent'
            ? '/dashboard-talent'
            : '/talent';

        if (requestedMerchantOnboarding) {
          try { localStorage.removeItem('yuku_onboarding_intent'); } catch {}
          if (data.user.user_metadata?.onboarding_intent === 'merchant_partner') {
            try {
              const { error: metadataError } = await supabase.auth.updateUser({ data: { onboarding_intent: null } });
              if (metadataError) console.warn('YUKU: penanda pendaftaran Merchant belum dapat dibersihkan.', metadataError);
            } catch (metadataError) {
              console.warn('YUKU: penanda pendaftaran Merchant belum dapat dibersihkan.', metadataError);
            }
          }
        }

        if (requestedProfessionalOnboarding) {
          try { localStorage.removeItem('yuku_onboarding_intent'); } catch {}
          if (data.user.user_metadata?.onboarding_intent === 'professional_provider') {
            // Login sudah berhasil. Kegagalan membersihkan metadata tidak boleh
            // membatalkan navigasi ke formulir Jasa Profesional.
            try {
              const { error: metadataError } = await supabase.auth.updateUser({ data: { onboarding_intent: null } });
              if (metadataError) console.warn('YUKU: penanda pendaftaran profesional belum dapat dibersihkan.', metadataError);
            } catch (metadataError) {
              console.warn('YUKU: penanda pendaftaran profesional belum dapat dibersihkan.', metadataError);
            }
          }
        }

        await refreshRole();

        setSuccessMsg(`Selamat datang kembali, ${data.user.email}!`);
        // Ganti entri login agar tombol Back tidak membuka form login lagi.
        onLoginSuccessNavigate(targetRoute);
      }
    } catch (err: any) {
      setErrorMsg(translateAuthError(err) || 'Gagal masuk ke akun.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="yuku-auth-page yuku-login-page relative isolate flex w-full min-w-0 items-center justify-center bg-white px-4 py-8 sm:py-12">
      <div className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-[#E7E7EB] bg-white p-5 shadow-[0_18px_48px_-28px_rgba(36,33,42,0.14)] ring-1 ring-[#E7E7EB] backdrop-blur-2xl sm:p-8 space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <BrandLogo size="md" showTagline={false} />
          <h1 className="text-2xl font-black text-[#1E0938] tracking-tight">
            Masuk ke Akun YUKU
          </h1>
          <p className="text-xs text-slate-500">
            Masuk untuk mengakses akun dan melanjutkan aktivitasmu di YUKU.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200/80 text-rose-900 text-xs flex items-start gap-2.5 shadow-sm">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{errorMsg}</p>
          </div>
        )}

        {needsConfirmation && <ResendConfirmation email={email} />}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-emerald-900 text-xs flex items-start gap-2.5 shadow-sm">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{successMsg}</p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Alamat Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-11 w-full pl-9 pr-3 py-3 bg-white/80 border border-slate-200/80 rounded-2xl shadow-inner shadow-purple-950/[0.025] focus:outline-none focus:border-[#6819C8] focus:ring-4 focus:ring-[#8B5CF6]/15 text-xs transition-all"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Kata Sandi</label>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? "text" : "password"}
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-11 w-full pl-9 pr-12 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-purple-50 hover:text-[#6819C8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex justify-end mt-1.5">
              <button
                type="button"
                onClick={() => onNavigate('/lupa-sandi')}
                className="min-h-11 inline-flex items-center text-[11px] font-bold text-[#6819C8] hover:text-[#53169D] hover:underline transition-colors cursor-pointer"
              >
                Lupa kata sandi?
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5" aria-label="YUKU hanya untuk pengguna berusia minimal 18 tahun">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#6819C8]" />
              Khusus pengguna berusia 18+
            </span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-12 py-3.5 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-2xl shadow-[0_8px_18px_-8px_rgba(104,25,200,0.45)] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>{loading ? 'Memproses...' : 'Masuk Akun'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Footer Link */}
        <div className="text-center pt-1 border-t border-slate-100 text-xs text-slate-500">
          Belum punya akun YUKU?{' '}
          <button
            onClick={() => {
              // Jalur Daftar Sekarang adalah pendaftaran Pelanggan biasa.
              // Hapus penanda onboarding khusus yang mungkin tertinggal dari kunjungan sebelumnya.
              try { localStorage.removeItem('yuku_onboarding_intent'); } catch { /* storage optional */ }
              onNavigate('/register');
            }}
            className="text-[#6819C8] font-bold hover:text-[#53169D] hover:underline transition-colors"
          >
            Daftar Sekarang
          </button>
        </div>
      </div>
    </div>
  );
};
