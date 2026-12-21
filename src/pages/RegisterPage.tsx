import React, { useState } from 'react';
import { BrandLogo } from '../components/common/BrandLogo';
import { User, Mail, Lock, Phone, ArrowRight, CheckCircle2, ShieldCheck, AlertCircle, BriefcaseBusiness } from 'lucide-react';
import { AppRoute } from '../types/navigation';
import { supabase } from '../lib/supabase';
import { getEmailConfirmationRedirect } from '../lib/authRedirect';
import { translateAuthError } from '../lib/authErrors';
import { ResendConfirmation } from '../components/auth/ResendConfirmation';

interface RegisterPageProps {
  onNavigate: (path: AppRoute) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onNavigate }) => {
  const [isProfessionalOnboarding] = useState(() => {
    try { return localStorage.getItem('yuku_onboarding_intent') === 'professional_provider'; }
    catch { return false; }
  });
  const [role, setRole] = useState<'customer' | 'talent'>('customer');
  const [name, setName] = useState('');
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
            ...( (() => {
              try {
                return localStorage.getItem('yuku_onboarding_intent') === 'professional_provider'
                  ? { onboarding_intent: 'professional_provider' }
                  : {};
              } catch {
                return {};
              }
            })() ),
          },
          emailRedirectTo: getEmailConfirmationRedirect('/'),
        },
      });

      if (error) {
        setErrorMsg(translateAuthError(error));
      } else {
        // Penanda ini hanya diperlukan selama proses menuju formulir profesional.
        // Hapus setelah akun berhasil dibuat agar kunjungan berikutnya ke /register
        // tetap menampilkan pilihan Member, Teman Aktivitas, dan Jasa Profesional.
        try {
          if (isProfessionalOnboarding) localStorage.removeItem('yuku_onboarding_intent');
        } catch {
          // Penyimpanan lokal mungkin tidak tersedia; metadata akun tetap membawa niat onboarding.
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
    <div className="yuku-auth-page yuku-register-page relative isolate flex w-full min-w-0 items-center justify-center bg-white px-4 py-12 sm:py-16">
      <div className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-slate-200 bg-white p-6 shadow-[0_28px_80px_-30px_rgba(76,29,149,0.32)] ring-1 ring-slate-200/70 backdrop-blur-2xl sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <BrandLogo size="md" showTagline={false} />
          <h1 className="text-2xl font-black text-[#1E0938] tracking-tight">
            Buat Akun YUKU
          </h1>
          <p className="text-xs text-slate-500">
            {isProfessionalOnboarding
              ? 'Buat satu akun YUKU untuk melanjutkan pendaftaran sebagai Penyedia Jasa Profesional.'
              : 'Daftar untuk menikmati pengalaman sosial teman aktivitas berbayar yang aman dan terpercaya.'}
          </p>
        </div>

        {/* Pendaftar profesional tidak perlu memilih jalur Member atau Talent. */}
        {isProfessionalOnboarding ? (
          <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-4 text-xs leading-relaxed text-violet-900">
            <p className="font-extrabold">Pendaftaran Jasa Profesional</p>
            <p className="mt-1">Buat satu akun YUKU terlebih dahulu. Setelah email dikonfirmasi dan Anda masuk, kami akan mengarahkan Anda kembali ke formulir Jasa Profesional. Anda tidak perlu mendaftar sebagai Talent atau memilih jalur Member.</p>
          </div>
        ) : (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-800">Pilih cara bergabung</p>
          <div className="grid grid-cols-1 gap-3">
            <button
              type="button"
              onClick={() => setRole('customer')}
              className={`rounded-2xl border p-4 text-left transition-all ${
                role === 'customer'
                  ? 'border-[#6819C8] bg-white ring-2 ring-[#6819C8]/10'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="block text-sm font-extrabold text-[#35105F]">Saya ingin menjadi Member</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-slate-600">Buat akun untuk mencari Talent, menjelajahi aktivitas, dan melakukan pemesanan.</span>
              <span className="mt-2 block text-[11px] font-bold text-[#6819C8]">Pendaftaran akun sederhana · sekitar 1 menit</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/daftar-talent')}
              className="rounded-2xl border border-violet-200 bg-white p-4 text-left transition-all hover:border-[#6819C8] hover:bg-slate-50"
            >
              <span className="block text-sm font-extrabold text-[#35105F]">Saya ingin menjadi Teman Aktivitas (Talent)</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-slate-600">Daftar sebagai penyedia Teman Aktivitas YUKU. Buat akun, lengkapi profil dan aktivitas, lalu verifikasi identitas.</span>
              <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#6819C8]">Lanjut ke pendaftaran Talent <ArrowRight className="h-3.5 w-3.5" /></span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/daftar-jasa-profesional')}
              className="rounded-2xl border border-violet-200 bg-white p-4 text-left transition-all hover:border-[#6819C8] hover:bg-slate-50"
            >
              <span className="flex items-center gap-2 text-sm font-extrabold text-[#35105F]"><BriefcaseBusiness className="h-4 w-4 text-[#6819C8]" />Saya ingin menjadi Penyedia Jasa Profesional</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-slate-600">Daftarkan keahlian profesional seperti fotografi, desain, atau layanan lainnya. Profil dan jasa akan melalui proses verifikasi terpisah.</span>
              <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#6819C8]">Lanjut ke pendaftaran Jasa Profesional <ArrowRight className="h-3.5 w-3.5" /></span>
            </button>
          </div>
        </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200/80 text-rose-900 text-xs flex items-start gap-2.5 shadow-sm">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{errorMsg}</p>
          </div>
        )}

        {!isRegistered ? (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nama Lengkap (sesuai KTP) *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 w-full pl-9 pr-3 py-3 bg-white/80 border border-slate-200/80 rounded-2xl shadow-inner shadow-purple-950/[0.025] focus:outline-none focus:border-[#6819C8] focus:ring-4 focus:ring-[#8B5CF6]/15 text-xs transition-all"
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
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#6819C8] text-xs"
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
              className="w-full py-3.5 bg-gradient-to-r from-[#53169D] via-[#6819C8] to-[#8B5CF6] hover:from-[#3D1174] hover:to-[#53169D] text-white font-bold text-xs rounded-2xl shadow-[0_12px_24px_-10px_rgba(126,34,206,0.7)] ring-1 ring-white/20 transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_30px_-12px_rgba(126,34,206,0.75)] flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-50 disabled:hover:translate-y-0"
            >
              <span>{loading ? 'Memproses...' : 'Daftar Akun'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <div className="rounded-3xl border border-emerald-100 bg-emerald-50/50 px-4 py-6 text-center space-y-3 shadow-inner shadow-emerald-950/[0.025]">
            <div className="w-14 h-14 bg-white text-emerald-600 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-emerald-900/10 ring-1 ring-emerald-100">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-base">
              Satu langkah lagi: konfirmasi email
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Kami mengirim link konfirmasi ke <strong className="text-slate-800">{email.trim()}</strong>.
              Klik link tersebut (cek juga folder Spam) sebelum masuk ke YUKU.
            </p>
            <ResendConfirmation email={email} startCooldown />
            <button
              onClick={() => onNavigate('/login')}
              className="px-5 py-2.5 bg-gradient-to-r from-[#53169D] to-[#6819C8] text-white text-xs font-semibold rounded-xl shadow-md shadow-[#53169D]/15 hover:-translate-y-0.5 hover:shadow-lg transition-all"
            >
              Masuk ke Halaman Login
            </button>
          </div>
        )}

        {/* Footer Link */}
        <div className="text-center pt-2 border-t border-slate-100 text-xs text-slate-500">
          Sudah memiliki akun?{' '}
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
