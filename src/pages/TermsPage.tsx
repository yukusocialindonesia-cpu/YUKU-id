import React from 'react';
import { ShieldCheck, Ban, FileText, CheckCircle2, AlertOctagon } from 'lucide-react';
import { YUKU_BUSINESS_RULES } from '../utils/businessRules';
import { formatRupiah } from '../utils/formatters';

export const TermsPage: React.FC = () => {
  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#EEE5FF] via-[#F6F1FF] to-white py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8 rounded-[2rem] border border-white/80 bg-white/70 p-6 shadow-[0_24px_70px_-35px_rgba(76,29,149,0.35)] backdrop-blur-xl sm:p-8">
          <div className="flex items-center gap-2 text-xs font-bold text-[#6C1DC9] uppercase tracking-wider mb-2">
            <FileText className="w-4 h-4" />
            <span>Dokumen Ketentuan Layanan</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-[#1E0938] tracking-tight mb-2">
            Syarat dan Ketentuan Penggunaan YUKU
          </h1>
          <p className="text-xs text-slate-500">
            Terakhir Diperbarui: November 2026 · Berlaku untuk seluruh pengguna di Indonesia
          </p>
        </div>

        {/* Highlight Alert */}
        <div className="mb-8 space-y-2 rounded-3xl border border-violet-800/70 bg-gradient-to-br from-[#251044] via-purple-950 to-[#4c1d75] p-5 text-sm leading-relaxed text-white shadow-[0_24px_55px_-25px_rgba(46,16,101,0.55)] sm:p-6">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>Prinsip Fundamental Platform YUKU</span>
          </div>
          <p className="text-violet-100/90">
            YUKU adalah platform Social Experience & Paid Companionship Marketplace. YUKU secara tegas <strong>BUKAN aplikasi kencan (dating app)</strong> dan <strong>BUKAN penyedia layanan seksual dalam bentuk apa pun</strong>. Seluruh pengguna wajib berusia minimal <strong>18 tahun</strong>.
          </p>
        </div>

        {/* Terms Articles */}
        <div className="space-y-8 rounded-[2rem] border border-white/80 bg-white/80 p-6 text-sm leading-relaxed text-slate-700 shadow-[0_28px_75px_-38px_rgba(76,29,149,0.4)] backdrop-blur-xl sm:p-10 sm:text-sm">
          {/* Pasal 1 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              1. Definisi dan Ruang Lingkup Layanan
            </h2>
            <p>
              1.1 <strong>YUKU</strong> adalah platform marketplace yang mempertemukan pengguna (Customer) dengan mitra penyedia jasa pertemanan sosial (Talent) untuk menemani aktivitas seperti ngopi, kulineran, jalan santai, menonton film, menghadiri acara sosial/formal, atau berdiskusi secara daring (online).
            </p>
            <p>
              1.2 Fitur pembayaran dan pemesanan dapat digunakan sesuai ketersediaan yang ditampilkan di aplikasi. Untuk metode pembayaran manual, status transaksi harus diperiksa dan diverifikasi sebelum booking dianggap dibayar. Jangan menganggap dana telah diterima hanya karena bukti pembayaran diunggah.
            </p>
          </section>

          {/* Pasal 2 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              2. Kriteria Pengguna & Verifikasi Usia 18+
            </h2>
            <p>
              2.1 Pengguna (baik Customer maupun Talent) wajib berusia <strong>minimal 18 (delapan belas) tahun</strong> pada saat pendaftaran akun.
            </p>
            <p>
              2.2 Customer wajib menyelesaikan verifikasi identitas sebelum mengajukan booking. Talent wajib menyelesaikan verifikasi identitas dan persyaratan layanan sebelum tampil di katalog atau menerima booking.
            </p>
          </section>

          {/* Pasal 3 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              3. Batasan Etika, Larangan Kencan & Layanan Seksual
            </h2>
            <p>
              3.1 Dilarang keras meminta, menawarkan, memfasilitasi, atau melakukan kontak fisik intim, aktivitas bernuansa asmara, atau segala bentuk layanan prostitusi/seksual.
            </p>
            <p>
              3.2 Pertemuan offline (tatap muka) <strong>hanya diizinkan di tempat umum / ruang publik terbuka</strong> (contoh: kafe, restoran, pusat perbelanjaan, bioskop, atau tempat acara publik). Dilarang keras melakukan pertemuan di kamar hotel tertutup, indekos, apartemen privat, atau kediaman pribadi.
            </p>
            <p>
              3.3 Pelanggaran terhadap pasal ini akan berakibat pemblokiran permanen serta pelaporan kepada pihak berwajib jika mengandung unsur pidana.
            </p>
          </section>

          {/* Pasal 4 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              4. Ketentuan Finansial & Pencairan Pendapatan
            </h2>
            <p>
              4.1 <strong>Kompensasi Talent:</strong> Talent berhak menerima kompensasi atas setiap sesi aktivitas sosial yang diselesaikan secara valid dan profesional sesuai ketentuan platform.
            </p>
            <p>
              4.2 <strong>Layanan Platform:</strong> YUKU mengelola platform, keamanan, dan dukungan teknis untuk menjamin kelancaran transaksi dan interaksi antara Customer dan Talent.
            </p>
            <p>
              4.3 <strong>Program Komunitas:</strong> Pengguna atau Talent yang mengajak rekan berkualitas berhak menerima apresiasi atau bonus komunitas atas transaksi yang memenuhi syarat sesuai kebijakan internal platform.
            </p>
            <p>
              4.4 <strong>Ketentuan Komunitas:</strong> Apresiasi komunitas hanya berlaku untuk transaksi yang valid, selesai, dan pembayarannya terverifikasi. Apresiasi tidak berlaku untuk transaksi pembatalan, pengembalian dana (refund), maupun rujukan diri sendiri.
            </p>
            <p>
              4.5 <strong>Batas Minimum Pencairan Dana:</strong> Pengajuan pencairan saldo Talent memiliki batas minimum <strong>{formatRupiah(YUKU_BUSINESS_RULES.minPayoutAmount)}</strong>, harus tersedia dalam saldo yang dapat dicairkan, dan tetap melalui pemeriksaan tim Finance YUKU.
            </p>
          </section>

          {/* Pasal 5 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              5. Pembatalan dan Pengembalian Dana
            </h2>
            <p>
              5.1 Pengembalian dana hanya diproses jika memenuhi kebijakan pembatalan dan hasil pemeriksaan YUKU. Status refund mengikuti proses verifikasi dan tidak dianggap selesai sebelum statusnya diperbarui di aplikasi.
            </p>
            <p>
              5.2 Talent berhak menolak atau menghentikan sesi sewaktu-waktu jika Customer melanggar batas kenyamanan atau etika ruang publik.
            </p>
          </section>

          {/* Pasal 6 */}
          <section className="space-y-3 rounded-2xl border border-violet-100/80 bg-gradient-to-br from-white/90 to-violet-50/50 p-4 transition hover:border-violet-200 sm:p-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              6. Ketersediaan Layanan & Pembaruan Sistem
            </h2>
            <p>
              6.1 Fitur yang dapat digunakan mengikuti status dan ketersediaan yang ditampilkan di aplikasi. Metode pembayaran dan proses booking dapat berubah sesuai kesiapan operasional dan mitra pembayaran.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
