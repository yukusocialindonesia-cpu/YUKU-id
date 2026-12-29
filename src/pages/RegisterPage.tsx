import React, { useState } from 'react';
import { BrandLogo } from '../components/common/BrandLogo';
import { User, Mail, Lock, Phone, ArrowRight, CheckCircle2, ShieldCheck, AlertCircle } from 'lucide-react';
import { AppRoute } from '../types/navigation';
import { supabase } from '../lib/supabase';
import { getEmailConfirmationRedirect } from '../lib/authRedirect';
import { translateAuthError } from '../lib/authErrors';
import { ResendConfirmation } from '../components/auth/ResendConfirmation';

interface RegisterPageProps {
  onNavigate: (path: AppRoute) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onNavigate }) => {
  const [onboardingIntent] = useState(() => {
    try {
      const intent = localStorage.getItem('yuku_onboarding_intent');
      return intent === 'professional_provider' || intent === 'merchant_partner' ? intent : 'customer';
    } catch { return null; }
  });
  const isProfessionalOnboarding = onboardingIntent === 'professional_provider';
  const isMerchantOnboarding = onboardingIntent === 'merchant_partner';
  const role = 'customer' as const;
  const [name, setName] = useState('');
  const [merchantBusinessName, setMerchantBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [agreeAge, setAgreeAge] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (isMerchantOnboarding && !merchantBusinessName.trim()) {
      setErrorMsg('Nama bisnis wajib diisi.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Kata sandi minimal 8 karakter');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name,
            phone_number: phone,
            user_role: role,
            yuku_terms_accepted: agreeTerms,
            yuku_age18_declared: agreeAge,
            yuku_terms_version: '2026-11',
            yuku_privacy_version: '2026-11',
            ...(onboardingIntent ? { onboarding_intent: onboardingIntent } : {}),
            ...(isMerchantOnboarding ? { merchant_business_name: merchantBusinessName.trim() } : {}),
          },
          emailRedirectTo: getEmailConfirmationRedirect(isMerchantOnboarding ? '/merchant-center' : isProfessionalOnboarding ? '/daftar-jasa-profesional' : '/'),
        },
      });

      if (error) {
        setErrorMsg(translateAuthError(error));
      } else {
        // Simpan pilihan onboarding sampai benar-benar dikonsumsi setelah login
        // atau konfirmasi email. Ini penting bila konfirmasi email tidak membuat sesi
        // otomatis; pengguna tetap kembali ke formulir yang dipilih, bukan dashboard umum.
        // Pendaftaran biasa tidak membawa intent khusus.
        try {
          if (onboardingIntent === 'customer') {
            localStorage.removeItem('yuku_onboarding_intent');
          }
        } catch {
          // Metadata akun tetap menjadi penanda navigasi cadangan.
        }
        setIsRegistered(true);
      }
    } catch (err: any) {
      setErrorMsg(translateAuthError(err) || 'Terjadi kesalahan saat pendaftaran.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="yuku-auth-page yuku-register-page relative isolate flex w-full min-w-0 items-center justify-center bg-white px-4 py-6 sm:py-12">
      <div className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_20px_55px_-32px_rgba(65,31,97,0.16)] ring-1 ring-slate-200/70 backdrop-blur-2xl sm:p-8 space-y-4">
        {/* Brand Header */}
        <div className="text-center space-y-1.5">
          <BrandLogo size="md" showTagline={false} />
          <h1 className="text-2xl font-black text-[#292333] tracking-tight">
            {isMerchantOnboarding ? 'Daftar Mitra YUKU' : isProfessionalOnboarding ? 'Daftar Penyedia Jasa' : 'Buat Akun Customer'}
          </h1>
          <p className="text-xs text-slate-500">
            {isProfessionalOnboarding
              ? 'Buat satu akun YUKU untuk melanjutkan pendaftaran sebagai Penyedia Jasa Profesional.'
              : isMerchantOnboarding
              ? 'Buat satu akun YUKU untuk mendaftarkan tempat atau usaha sebagai Mitra YUKU.'
              : 'Daftar untuk menemukan teman dan menikmati berbagai aktivitas bersama.'}
          </p>
        </div>

        {/* Halaman /register khusus untuk pendaftaran Pelanggan. Jalur Talent dan Jasa Profesional memiliki halaman masing-masing. */}
        {(isProfessionalOnboarding || isMerchantOnboarding) && (
          <div className="rounded-2xl border border-purple-100 bg-[#F8F5FC] p-4 text-xs leading-relaxed text-slate-700">
            <p className="font-extrabold">{isMerchantOnboarding ? 'Pendaftaran Mitra YUKU' : 'Pendaftaran Jasa Profesional'}</p>
            <p className="mt-1">{isMerchantOnboarding ? 'Buat satu akun YUKU terlebih dahulu. Setelah email dikonfirmasi dan Anda masuk, kami akan mengarahkan Anda ke Merchant Center untuk membuat profil bisnis sebagai Owner.' : 'Buat satu akun YUKU terlebih dahulu. Setelah email dikonfirmasi dan Anda masuk, kami akan mengarahkan Anda kembali ke formulir Jasa Profesional. Akun YUKU yang sama digunakan; setelah masuk, Anda akan diarahkan ke formulir Jasa Profesional.'}</p>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200/80 text-rose-900 text-xs flex items-start gap-2.5 shadow-sm">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{errorMsg}</p>
          </div>
        )}

        {!isRegistered ? (
          <>
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            {isMerchantOnboarding && (
              <div>
                <label className="mb-1 block font-bold text-slate-700">Nama Bisnis / Usaha *</label>
                <input type="text" required value={merchantBusinessName} onChange={(e) => setMerchantBusinessName(e.target.value)} placeholder="Contoh: Kopi Senja" className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs focus:border-[#6819C8] focus:outline-none" />
                <p className="mt-1 text-[11px] text-slate-500">Nama ini akan dibawa ke formulir pembuatan profil bisnis setelah email diverifikasi.</p>
              </div>
            )}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nama Lengkap *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 w-full pl-9 pr-3 py-3 bg-white/80 border border-slate-200/80 rounded-2xl shadow-inner shadow-purple-950/[0.025] focus:outline-none focus:border-[#6819C8] focus:ring-4 focus:ring-[#B78AE6]/15 text-xs transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Email Aktif *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-11 w-full pl-9 pr-3 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
                />
              </div>
            </div>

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
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-11 w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kata Sandi *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimal 8 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
                />
              </div>
            </div>

            {/* Checkboxes */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={agreeAge}
                  onChange={(e) => setAgreeAge(e.target.checked)}
                  className="accent-[#6819C8] rounded mt-0.5"
                />
                <span>
                  Saya menyatakan telah <strong>berusia minimal 18 tahun</strong> dan bersedia
                  verifikasi identitas.
                </span>
              </label>

              <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="accent-[#6819C8] rounded mt-0.5"
                />
                <span>
                  Saya memahami YUKU <strong>bukan platform kencan/seksual</strong> dan menyetujui
                  Syarat & Ketentuan serta Kebijakan Privasi.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full py-3 bg-[#6819C8] hover:bg-[#53169D] text-white font-bold text-xs rounded-2xl shadow-md shadow-purple-900/10 ring-1 ring-white/20 transition-all hover:-translate-y-0.5 hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-50 disabled:hover:translate-y-0"
            >
              <span>{loading ? 'Memproses...' : isMerchantOnboarding ? 'Daftar Mitra YUKU' : 'Buat Akun'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          </>
        ) : (
          <div className="rounded-3xl border border-emerald-100 bg-emerald-50/50 px-4 py-6 text-center space-y-3 shadow-inner shadow-emerald-950/[0.025]">
            <div className="w-14 h-14 bg-white text-emerald-600 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-emerald-900/10 ring-1 ring-emerald-100">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-base">
              {isMerchantOnboarding ? 'Satu langkah lagi: verifikasi akun Mitra' : isProfessionalOnboarding ? 'Satu langkah lagi: konfirmasi email Penyedia Jasa' : 'Satu langkah lagi: konfirmasi email'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Kami mengirim link konfirmasi ke <strong className="text-slate-800">{email.trim()}</strong>.
              {isMerchantOnboarding ? 'Klik link tersebut (cek juga folder Spam). Setelah verifikasi dan login, Anda akan melanjutkan pendaftaran bisnis di Merchant Center.' : isProfessionalOnboarding ? 'Klik link tersebut (cek juga folder Spam). Setelah email terverifikasi dan Anda masuk, YUKU akan membawa Anda kembali ke formulir pendaftaran Jasa Profesional.' : 'Klik link tersebut (cek juga folder Spam) sebelum masuk ke YUKU.'}
            </p>
            <ResendConfirmation email={email} startCooldown />
            <button
              onClick={() => onNavigate('/login')}
              className="px-5 py-2.5 bg-[#6819C8] text-white text-xs font-semibold rounded-xl shadow-md shadow-purple-900/10 hover:-translate-y-0.5 hover:shadow-lg transition-all"
            >
              {isMerchantOnboarding ? 'Lanjutkan Pendaftaran Merchant' : 'Masuk ke Halaman Login'}
            </button>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-[#E9DDF3] bg-[#FAF7FD] px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6819C8]" />
          <p>YUKU mengutamakan ruang pertemanan yang aman, di ruang publik, dan saling menghormati.</p>
        </div>

        {/* Footer Link */}
        <div className="text-center pt-2 border-t border-slate-100 text-xs text-slate-500">
          {isMerchantOnboarding ? 'Sudah punya akun YUKU?' : 'Sudah punya akun?'}{' '}
          <button
            onClick={() => onNavigate('/login')}
            className="text-[#6819C8] font-bold hover:text-[#53169D] hover:underline transition-colors"
          >
            Masuk di Sini
          </button>
        </div>
      </div>
    </div>
  );
};
