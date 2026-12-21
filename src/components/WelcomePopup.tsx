import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type PopupConfig = {
  welcome_popup_enabled: boolean;
  welcome_popup_image_path: string | null;
  welcome_popup_title: string;
  welcome_popup_description: string;
  welcome_popup_cta_text: string;
  welcome_popup_frequency: 'once' | 'daily' | 'every_open';
  welcome_popup_audience: 'new_install' | 'everyone';
  welcome_popup_platform: 'both' | 'android' | 'web';
  welcome_popup_starts_at: string | null;
  welcome_popup_ends_at: string | null;
  welcome_popup_updated_at: string;
};

const SEEN_KEY = 'yuku_welcome_popup_seen_v2';
const isAndroidApp = () => Boolean((window as any).Capacitor?.isNativePlatform?.());

export const WelcomePopup: React.FC<{ onClose: () => void; onContinue: () => void }> = ({ onClose, onContinue }) => {
  const [config, setConfig] = useState<PopupConfig | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await (supabase as any).from('site_branding')
        .select('welcome_popup_enabled,welcome_popup_image_path,welcome_popup_title,welcome_popup_description,welcome_popup_cta_text,welcome_popup_frequency,welcome_popup_audience,welcome_popup_platform,welcome_popup_starts_at,welcome_popup_ends_at,welcome_popup_updated_at')
        .eq('id', true).maybeSingle();
      if (!active || error || !data?.welcome_popup_enabled || !data.welcome_popup_image_path) return;
      const now = Date.now();
      if (data.welcome_popup_starts_at && now < new Date(data.welcome_popup_starts_at).getTime()) return;
      if (data.welcome_popup_ends_at && now > new Date(data.welcome_popup_ends_at).getTime()) return;
      if (data.welcome_popup_platform === 'android' && !isAndroidApp()) return;
      if (data.welcome_popup_platform === 'web' && isAndroidApp()) return;
      try {
        const seen = window.localStorage.getItem(SEEN_KEY);
        const lastSeen = seen ? JSON.parse(seen) : null;
        const sameCampaign = lastSeen?.campaign === data.welcome_popup_updated_at;
        const today = new Date().toLocaleDateString('en-CA');
        if (data.welcome_popup_frequency === 'once' && data.welcome_popup_audience === 'new_install' && sameCampaign) return;
        if (data.welcome_popup_frequency === 'daily' && sameCampaign && lastSeen?.date === today) return;
      } catch { /* If storage is unavailable, show once for this app session. */ }
      setConfig(data as PopupConfig);
      setVisible(true);
    })();
    return () => { active = false; };
  }, []);

  const dismiss = () => {
    try { if (config && config.welcome_popup_frequency !== 'every_open') window.localStorage.setItem(SEEN_KEY, JSON.stringify({ campaign: config.welcome_popup_updated_at, date: new Date().toLocaleDateString('en-CA') })); } catch { /* Storage may be unavailable. */ }
    setVisible(false);
    onClose();
  };

  if (!visible || !config) return null;
  const imageUrl = supabase.storage.from('branding').getPublicUrl(config.welcome_popup_image_path || '').data.publicUrl;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="yuku-welcome-title">
    <div className="relative max-h-[78dvh] w-full max-w-[340px] overflow-y-auto rounded-[28px] bg-white shadow-2xl">
      <button type="button" onClick={dismiss} aria-label="Tutup pop-up" className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-xl font-bold text-slate-600 shadow">×</button>
      <img src={imageUrl} alt="" className="max-h-[27dvh] w-full bg-blue-50 object-contain" />
      <div className="space-y-2.5 p-4 text-center sm:p-5">
        <h2 id="yuku-welcome-title" className="text-lg font-black tracking-tight text-slate-900">{config.welcome_popup_title}</h2>
        <p className="text-sm leading-relaxed text-slate-600">{config.welcome_popup_description}</p>
        <button type="button" onClick={() => { dismiss(); onContinue(); }} className="w-full rounded-full bg-gradient-to-r from-blue-700 to-sky-500 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-blue-200">{config.welcome_popup_cta_text}</button>
        <button type="button" onClick={dismiss} className="px-4 py-2 text-sm font-semibold text-blue-700">Mungkin Nanti</button>
      </div>
    </div>
  </div>;
};
