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
  home_bg_color?: string;
  home_bg_zoom?: number;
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
 * Canonical YUKU homepage hero. The same markup is used on Android,
 * mobile web, desktop web and the Admin appearance preview.
 */
export const NativeHomeHero: React.FC<NativeHomeHeroProps> = ({
  settings,
  searchValue,
  onSearchValueChange,
  onSearch,
  backgroundImageUrl,
  backgroundPosition = '50% 50%',
}) => (
  <section className="yuku-unified-home-hero" aria-label="Cari teman aktivitas">
    <div className="yuku-unified-home-actions">
      <form
        className="yuku-unified-home-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <Search aria-hidden="true" />
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchValueChange(event.target.value)}
          placeholder={settings.home_search_placeholder || 'Cari aktivitas atau kota'}
          aria-label="Cari aktivitas atau kota"
        />
      </form>
      <div className="yuku-unified-home-cta-row" style={{ justifyContent: settings.home_text_align === 'center' ? 'center' : 'flex-start' }}>
        <button type="button" className="yuku-unified-home-cta" onClick={onSearch}>
          {settings.home_cta_text || 'Mulai jelajah Teman Aktivitas'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>

    <div
      className="yuku-unified-home-banner"
      style={{
        color: settings.home_text_color,
        textAlign: settings.home_text_align,
        backgroundColor: settings.home_bg_color || '#6819C8',
        backgroundImage: backgroundImageUrl
          ? `linear-gradient(rgba(20, 5, 40, ${(settings.home_bg_overlay ?? 28) / 100}), rgba(20, 5, 40, ${(settings.home_bg_overlay ?? 28) / 100})), url("${backgroundImageUrl}")`
          : undefined,
        backgroundSize: (settings.home_bg_zoom ?? 100) > 100
          ? `${settings.home_bg_zoom}% auto`
          : 'cover',
        backgroundPosition,
        backgroundRepeat: 'no-repeat',
        '--yuku-home-content-offset-y': `${settings.home_content_offset_y || 0}px`,
        '--yuku-home-text-width': `${settings.home_text_width || 420}px`,
        '--yuku-home-title-size': `${settings.home_title_size || 32}px`,
      } as React.CSSProperties}
    >
      {(settings.home_eyebrow || settings.home_title || settings.home_description) && (
        <div
          className="yuku-unified-home-content w-full"
          style={{
            maxWidth: settings.home_text_width || 420,
            marginInline: settings.home_text_align === 'center' ? 'auto' : 0,
            textAlign: settings.home_text_align,
            transform: `translateY(var(--yuku-home-content-offset-y, 0px))`,
          }}
        >
          {settings.home_eyebrow && (
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.14em] opacity-90 sm:text-xs">
              {settings.home_eyebrow}
            </p>
          )}
          {settings.home_title && (
            <h1
              className="yuku-unified-home-title font-extrabold leading-[1.08] tracking-[-0.04em]"
              style={{ fontSize: settings.home_title_size || 32 }}
            >
              {settings.home_title}
            </h1>
          )}
          {settings.home_description && (
            <p
              className="mt-2 max-w-prose leading-relaxed opacity-95"
              style={{ fontSize: settings.home_description_size || 12 }}
            >
              {settings.home_description}
            </p>
          )}
        </div>
      )}
    </div>
  </section>
);
