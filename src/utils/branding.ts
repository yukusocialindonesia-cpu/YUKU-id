import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// The currently approved Admin upload is used immediately on cold start.
// Supabase branding is still refreshed in the background so future Admin uploads take effect.
export const DEFAULT_LOGO = '/yuku-logo-transparent.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';
const BRANDING_CACHE_KEY = 'yuku_branding_cache_v2';

function readBrandingCache(): Branding | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const cached = value as Partial<Branding>;
    if (
      typeof cached.logoUrl !== 'string' ||
      typeof cached.iconUrl !== 'string' ||
      typeof cached.androidHeaderLogoUrl !== 'string'
    ) return null;
    return {
      logoUrl: cached.logoUrl,
      iconUrl: cached.iconUrl,
      androidHeaderLogoUrl: cached.androidHeaderLogoUrl,
    };
  } catch {
    return null;
  }
}

function writeBrandingCache(value: Branding) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(value));
    }
  } catch {
    // Branding cache is optional; Supabase remains the source of truth.
  }
}

export interface Branding {
  logoUrl: string;
  iconUrl: string;
  androidHeaderLogoUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Render the latest Admin-uploaded Android header logo immediately, without waiting for Supabase.
let current: Branding = readBrandingCache() ?? {
  logoUrl: DEFAULT_LOGO,
  iconUrl: DEFAULT_ICON,
  androidHeaderLogoUrl: DEFAULT_LOGO,
};
let loaded = true;
let inflight: Promise<void> | null = null;
const listeners = new Set<(branding: Branding, isLoaded: boolean) => void>();

const toUrl = (path: string | null | undefined, fallback: string) =>
  path ? supabase.storage.from('branding').getPublicUrl(path).data.publicUrl : fallback;

function notifyBranding() {
  listeners.forEach((listener) => listener(current, loaded));
}

export async function refreshBranding(): Promise<void> {
  try {
    const { data, error } = await (supabase as any)
      .from('site_branding')
      .select('logo_path, icon_path, android_header_logo_path')
      .eq('id', true)
      .maybeSingle();

    if (error || !data) {
      // Keep the latest known Admin logo visible if branding cannot be fetched.
      loaded = true;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON),
      // Always use the current Admin database path. Never fall back to a
      // hard-coded historical upload when the setting is empty.
      androidHeaderLogoUrl: toUrl(data.android_header_logo_path, DEFAULT_LOGO),
    };
    writeBrandingCache(current);
    loaded = true;
    notifyBranding();
  } catch {
    // Keep the latest known Admin logo visible if branding cannot be fetched.
    loaded = true;
    notifyBranding();
  } finally {
    inflight = null;
  }
}

export function useBranding(): BrandingState {
  const [state, setState] = useState<BrandingState>({
    ...current,
    isLoaded: loaded,
  });

  useEffect(() => {
    const listener = (branding: Branding, isLoaded: boolean) => {
      setState({ ...branding, isLoaded });
    };
    listeners.add(listener);
    setState({ ...current, isLoaded: loaded });
    if (!inflight) inflight = refreshBranding();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return state;
}
