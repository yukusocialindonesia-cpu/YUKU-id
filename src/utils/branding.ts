import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// The single primary logo and the small app icon are loaded from Admin branding.
export const DEFAULT_LOGO = '/yuku-logo-horizontal.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';
const BRANDING_CACHE_KEY = 'yuku_branding_cache_v4';

// Remove the obsolete branding cache left by previous app versions.
// Android WebView localStorage survives APK updates, so this must run on startup.
try {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem('yuku_branding_cache_v3');
  }
} catch {
  // Storage may be unavailable; the versioned cache key prevents stale reads.
}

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
      typeof cached.iconUrl !== 'string'
    ) return null;
    return {
      logoUrl: cached.logoUrl,
      iconUrl: cached.iconUrl,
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
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Render the latest Admin-uploaded Android header logo immediately, without waiting for Supabase.
let current: Branding = readBrandingCache() ?? {
  logoUrl: DEFAULT_LOGO,
  iconUrl: DEFAULT_ICON,
};
// Do not reveal a persisted logo before the current Admin branding has been checked.
// APK updates do not clear WebView localStorage, so older cache entries can survive installs.
let loaded = false;
let inflight: Promise<void> | null = null;
const listeners = new Set<(branding: Branding, isLoaded: boolean) => void>();

const toUrl = (path: string | null | undefined, fallback: string, version?: string | null) => {
  if (!path) return fallback;
  const publicUrl = supabase.storage.from('branding').getPublicUrl(path).data.publicUrl;
  if (!version) return publicUrl;
  const url = new URL(publicUrl);
  url.searchParams.set('v', version);
  return url.toString();
};

function notifyBranding() {
  listeners.forEach((listener) => listener(current, loaded));
}

export async function refreshBranding(): Promise<void> {
  try {
    const { data, error } = await (supabase as any)
      .from('site_branding')
      .select('logo_path, icon_path, updated_at')
      .eq('id', true)
      .maybeSingle();

    if (error || !data) {
      // Keep the latest known Admin logo visible if branding cannot be fetched.
      loaded = true;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO, data.updated_at),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON, data.updated_at),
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
