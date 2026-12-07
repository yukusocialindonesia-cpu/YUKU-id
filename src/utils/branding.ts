import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// No legacy bundled fallback: show only the active logo/icon configured in site_branding.
export const DEFAULT_LOGO = '';
export const DEFAULT_ICON = '';

export interface Branding {
  logoUrl: string;
  iconUrl: string;
  androidHeaderLogoUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Never render a previously cached admin logo at startup.
// The current logo is fetched from site_branding before BrandLogo displays it.
let current: Branding = { logoUrl: '', iconUrl: '', androidHeaderLogoUrl: '' };
let loaded = false;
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
      // Never reuse an old Admin upload. If branding cannot be read, show the
      // current bundled YUKU mark in the Android header instead of a blank capsule.
      current = {
        ...current,
        androidHeaderLogoUrl: '/yuku-logo-transparent.png',
      };
      loaded = true;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, DEFAULT_LOGO),
      iconUrl: toUrl(data.icon_path, DEFAULT_ICON),
      androidHeaderLogoUrl: toUrl(data.android_header_logo_path, '/yuku-logo-transparent.png'),
    };
    loaded = true;
    notifyBranding();
  } catch {
    // If the network is unavailable, use the bundled default rather than stale local branding.
    current = {
      ...current,
      androidHeaderLogoUrl: '/yuku-logo-transparent.png',
    };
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
    if (!loaded && !inflight) inflight = refreshBranding();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return state;
}
