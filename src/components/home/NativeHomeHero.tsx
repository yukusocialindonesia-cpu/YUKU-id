import React from 'react';
import { Search } from 'lucide-react';

export interface NativeHomeHeroSettings {
  home_eyebrow: string;
  home_title: string;
  home_description: string;
  home_cta_text: string;
  home_search_placeholder: string;
  home_text_color: string;
  home_text_align: 'left' | 'center';
  home_text_width: number;
  home_title_size: number;
  home_description_size: number;
  home_content_offset_y: number;
  home_bg_overlay?: number;
}

interface NativeHomeHeroProps {
  settings: NativeHomeHeroSettings;
  searchValue: string;
  onSearchValueChange: (value: string) => void;
  onSearch: () => void;
  backgroundImageUrl?: string | null;
  backgroundPosition?: string;
}

/**
 * Shared native Android homepage hero.
 * The live homepage and Admin appearance preview intentionally render this
 * exact component so typography, search, CTA and layout cannot drift apart.
 */
export const NativeHomeHero: React.FC<NativeHomeHeroProps> = ({
  settings,
  searchValue,
  onSearchValueChange,
  onSearch,
  backgroundImageUrl,
  backgroundPosition = '50% 50%',
}) => (
  <>
  <section
    className="yuku-android-home-hero"
    aria-label="Cari teman aktivitas"
    style={{
      color: settings.home_text_color,
      textAlign: settings.home_text_align,
      position: 'relative',
      zIndex: 1,
      padding: '14px 18px 62px',
      transform: 'translateY(' + settings.home_content_offset_y + 'px)',
      width: '100%',
      margin: 0,
      borderRadius: 0,
      backgroundColor: '#6819C8',
      backgroundImage: backgroundImageUrl
        ? `linear-gradient(rgba(20, 5, 40, ${(settings.home_bg_overlay ?? 28) / 100}), rgba(20, 5, 40, ${(settings.home_bg_overlay ?? 28) / 100})), url("${backgroundImageUrl}")`
        : 'none',
      backgroundSize: 'cover',
      backgroundPosition,
      backgroundRepeat: 'no-repeat',
      boxSizing: 'border-box',
    }}
  >
    <div className="yuku-android-home-copy" style={{ width: 'min(100%, 420px)', marginBottom: 12, pointerEvents: 'none' }}>
      <h1 style={{ margin: 0, color: settings.home_text_color, fontSize: 'clamp(24px, 4vw, 36px)', fontWeight: 850, lineHeight: 1.08, letterSpacing: '-.04em', textShadow: '0 2px 12px rgba(20,5,45,.28)' }}>
        {(settings.home_title?.trim() || 'Cari teman untuk setiap momen').replace(/[.!?]+$/, '')}
      </h1>
    </div>
    <form
      className="yuku-android-home-search"
      role="search"
      style={{ display: 'flex', minHeight: 46, alignItems: 'center', gap: 10, padding: '0 13px', border: '1px solid rgba(255,255,255,.48)', borderRadius: 14, background: 'rgba(255,255,255,.20)', color: '#FFFFFF', boxShadow: '0 8px 22px rgba(20,5,45,.14)' }}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
      <input
        type="search"
        value={searchValue}
        onChange={(event) => onSearchValueChange(event.target.value)}
        placeholder={settings.home_search_placeholder}
        aria-label="Cari aktivitas atau kota"
        style={{ width: '100%', minWidth: 0, minHeight: 44, padding: 0, border: 0, outline: 0, background: 'transparent', color: '#FFFFFF', fontSize: 13, boxShadow: 'none' }}
      />
    </form>
  </section>
  <div className="yuku-android-home-cta-wrap" style={{ display: 'flex', justifyContent: settings.home_text_align === 'center' ? 'center' : 'flex-start', padding: '0 18px 12px', marginTop: 12, position: 'relative', zIndex: 7 }}>
    <button
      type="button"
      className="yuku-android-home-cta"
      onClick={onSearch}
      style={{ display: 'inline-flex', position: 'relative', minHeight: 36, alignItems: 'center', justifyContent: 'center', gap: 8, margin: 0, padding: '0 16px', border: 0, borderRadius: 999, background: '#6819C8', color: '#FFFFFF', fontSize: 12, fontWeight: 700, lineHeight: 1.25, boxShadow: '0 6px 16px rgba(30,10,50,.18)' }}
    >
      {settings.home_cta_text} <span aria-hidden="true">→</span>
    </button>
  </div>
  </>
);
