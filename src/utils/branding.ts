import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export const DEFAULT_LOGO = '/yuku-logo-transparent.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';

export interface Branding {
  logoUrl: string;
  iconUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Bump this key whenever the canonical brand assets change.
// This prevents devices from briefly rendering a logo saved by an older app build.
const BRANDING_CACHE_KEY = 'yuku_branding_cache_v2';

function readCachedBranding(): Branding | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Branding>;
    if (typeof parsed.logoUrl !== 'string' || typeof parsed.iconUrl !== 'string') return null;
    return { logoUrl: parsed.logoUrl, iconUrl: parsed.iconUrl };
  } catch {
    return null;
  }
}

const cachedBranding = readCachedBranding();
let current: Branding = cachedBranding ?? { logoUrl: DEFAULT_LOGO, iconUrl: DEFAULT_ICON };
let loaded = Boolean(cachedBranding);
let inflight: Promise<void> | null = null;
const listeners = new Set<(branding: Branding, isLoaded: boolean) => void>();

const toUrl = (path: string | null | undefined, fallback: string) =>
  path ? supabase.storage.from('branding').getPublicUrl(path).data.publicUrl : fallback;

export async function refreshBranding(): Promise<void> {
  try {
    const { data, error } = await (supabase as any)
      .from('site_branding')
      .select('logo_path, icon_path')
      .eq('id', true)
      .maybeSingle();
    if (error || !data) return;
    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON),
    };
    loaded = true;
    try {
      window.localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(current));
    } catch {
      // Cache browser opsional; branding tetap tampil dari hasil Supabase.
    }
    listeners.forEach((listener) => listener(current, true));
  } catch {
    // Jika jaringan gagal, pertahankan branding yang valid; jangan tampilkan cache versi lama.
    if (loaded) listeners.forEach((listener) => listener(current, true));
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
    if (!loaded && !inflight) inflight = refreshBranding();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return state;
}
