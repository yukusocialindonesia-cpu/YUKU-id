import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Bundled brand assets render immediately. The Android header logo is intentionally locked to the bundled asset.
export const DEFAULT_LOGO = '/yuku-logo-transparent.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';

export interface Branding {
  logoUrl: string;
  iconUrl: string;
  androidHeaderLogoUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Render the bundled logo immediately, then refresh optional Admin branding in the background.
let current: Branding = { logoUrl: DEFAULT_LOGO, iconUrl: DEFAULT_ICON, androidHeaderLogoUrl: DEFAULT_LOGO };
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
      // Keep the bundled YUKU logo visible if Admin branding is unavailable.
      current = { ...current, logoUrl: current.logoUrl || DEFAULT_LOGO, iconUrl: current.iconUrl || DEFAULT_ICON, androidHeaderLogoUrl: current.androidHeaderLogoUrl || DEFAULT_LOGO };
      loaded = true;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON),
      // Never allow stale Admin/Supabase branding to replace the Android header logo.
      androidHeaderLogoUrl: DEFAULT_LOGO,
    };
    loaded = true;
    notifyBranding();
  } catch {
    // Keep the bundled YUKU logo visible if Admin branding cannot be fetched.
    current = { ...current, logoUrl: current.logoUrl || DEFAULT_LOGO, iconUrl: current.iconUrl || DEFAULT_ICON, androidHeaderLogoUrl: current.androidHeaderLogoUrl || DEFAULT_LOGO };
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
