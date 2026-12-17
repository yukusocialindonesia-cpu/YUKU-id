import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Admin branding is the source of truth. Do not restore a persisted logo before
// the current server value has been verified: Android WebView storage can outlive APK updates.
export const DEFAULT_LOGO = '/yuku-logo-horizontal.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';

export interface Branding {
  logoUrl: string;
  iconUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Start with placeholders only. BrandLogo keeps them hidden until the server responds.
let current: Branding = {
  logoUrl: DEFAULT_LOGO,
  iconUrl: DEFAULT_ICON,
};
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

    // Fail closed: never reveal a logo left in WebView storage when the current
    // Admin branding cannot be verified. A later explicit refresh can retry.
    if (error || !data) {
      loaded = false;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO, data.updated_at),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON, data.updated_at),
    };
    loaded = true;
    notifyBranding();
  } catch {
    // Keep branding hidden rather than briefly showing an unverified old asset.
    loaded = false;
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
