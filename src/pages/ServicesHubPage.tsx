import React from 'react';
import { ArrowRight, BriefcaseBusiness, Handshake, UsersRound } from 'lucide-react';
import { AppRoute } from '../types/navigation';

interface ServicesHubPageProps {
  onNavigate: (path: AppRoute) => void;
}

const services = [
  {
    title: 'Talent Aktivitas',
    description: 'Temukan teman untuk menemani aktivitas online maupun bertemu langsung.',
    action: 'Jelajahi Talent',
    path: '/talent' as AppRoute,
    icon: UsersRound,
    accent: 'from-[#6819C8] to-[#8B42DE]',
  },
  {
    title: 'Jasa Profesional',
    description: 'Temukan layanan dan keahlian profesional sesuai kebutuhanmu.',
    action: 'Lihat Jasa Profesional',
    path: '/jasa-profesional' as AppRoute,
    icon: BriefcaseBusiness,
    accent: 'from-[#7B35C9] to-[#A14BDB]',
  },
  {
    title: 'Mitra YUKU',
    description: 'Jelajahi bisnis mitra atau daftarkan usahamu untuk dikenal komunitas YUKU.',
    action: 'Jelajahi Mitra',
    path: '/merchant-partner' as AppRoute,
    icon: Handshake,
    accent: 'from-[#A43BC1] to-[#D34E9B]',
  },
];

export const ServicesHubPage: React.FC<ServicesHubPageProps> = ({ onNavigate }) => (
  <main className="mx-auto w-full max-w-5xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8 lg:px-8">
    <header className="mb-6 sm:mb-8">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7928CA]">Temukan yang kamu butuhkan</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#200650] sm:text-3xl">Layanan YUKU</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#71677D]">
        Tiga cara untuk terhubung, mendapatkan bantuan profesional, dan mendukung bisnis lokal dalam satu tempat.
      </p>
    </header>

    <section aria-label="Pilihan layanan YUKU" className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
      {services.map(({ title, description, action, path, icon: Icon, accent }) => (
        <article key={path} className="flex min-w-0 flex-col rounded-2xl border border-[#EAE3F2] bg-white p-5 shadow-[0_8px_28px_-22px_rgba(32,6,80,0.35)] sm:p-6">
          <div className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${accent} text-white shadow-sm`}>
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-lg font-extrabold text-[#200650]">{title}</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-[#71677D]">{description}</p>
          <button
            type="button"
            onClick={() => onNavigate(path)}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#53169D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8] focus-visible:ring-offset-2"
          >
            {action}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </article>
      ))}
    </section>

    <p className="mt-6 rounded-xl border border-[#EEE8F5] bg-[#FAF8FC] px-4 py-3 text-xs leading-relaxed text-[#71677D]">
      Setiap layanan memiliki halaman, persyaratan, dan dashboard pengelolaan masing-masing. Pilih layanan untuk melanjutkan.
    </p>
  </main>
);
