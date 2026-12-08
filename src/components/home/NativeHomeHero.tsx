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
}

interface NativeHomeHeroProps {
  settings: NativeHomeHeroSettings;
  searchValue: string;
  onSearchValueChange: (value: string) => void;
  onSearch: () => void;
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
}) => (
  <section
    className="yuku-android-home-hero"
    aria-label="Cari teman aktivitas"
    style={{ color: settings.home_text_color, textAlign: settings.home_text_align }}
  >
    <div
      className="yuku-android-home-copy"
      style={{
        maxWidth: settings.home_text_width + 'px',
        margin: settings.home_text_align === 'center' ? '0 auto' : '0',
        transform: 'translateY(' + settings.home_content_offset_y + 'px)',
      }}
    >
      <p className="yuku-android-home-eyebrow">{settings.home_eyebrow}</p>
      <h1>{settings.home_title}</h1>
      <p className="yuku-android-home-description">{settings.home_description}</p>
    </div>
    <form
      className="yuku-android-home-search"
      role="search"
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
      />
    </form>
    <button type="button" className="yuku-android-home-cta" onClick={onSearch}>
      {settings.home_cta_text} <span aria-hidden="true">→</span>
    </button>
  </section>
);
