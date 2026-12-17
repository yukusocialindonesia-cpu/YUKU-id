import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Do not restore persisted branding before the current Admin value is verified.
export const DEFAULT_LOGO = '/yuku-logo-horizontal.png';
export const DEFAULT_ICON = '/yuku-app-icon-transparent.png';

export interface Branding {
  logoUrl: string;
  iconUrl: string;
}

export interface BrandingState extends Branding {
  isLoaded: boolean;
}

// Empty URLs keep the logo hidden until a valid Admin asset is available.
let current: Branding = { logoUrl: '', iconUrl: '' };
let loaded = false;
let inflight: Promise<void> | null = null;
const listeners = new Set<(branding: Branding, isLoaded: boolean) => void>();

const toUrl = (path: string | null | undefined, version?: string | null) => {
  if (!path) return '';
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

    // Fail closed: never reveal a stale WebView cache or a bundled legacy logo.
    if (error || !data) {
      current = { logoUrl: '', iconUrl: '' };
      loaded = false;
      notifyBranding();
      return;
    }

    current = {
      logoUrl: toUrl(data.logo_path, data.updated_at),
      iconUrl: toUrl(data.icon_path, data.updated_at),
    };
    loaded = true;
    notifyBranding();
  } catch {
    current = { logoUrl: '', iconUrl: '' };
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
