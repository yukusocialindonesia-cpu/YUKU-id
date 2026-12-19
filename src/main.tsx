import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { supabase } from './lib/supabase';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { AuthProvider } from './contexts/AuthContext';
import './index.css';

if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('YUKU: service worker belum dapat didaftarkan.', error);
    });
  }, { once: true });
}

// Native-only marker: lets the Android/iOS shell use app-specific layout without changing the website.
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add('native-app');
  document.body.classList.add('native-app');
}
if (Capacitor.getPlatform() === 'android') {
  // Keep the app's layout viewport stable while Android resizes the WebView
  // for the soft keyboard. Update only on orientation changes, never on the
  // keyboard's resize events.
  const setStableAppHeight = () => {
    document.documentElement.style.setProperty('--yuku-native-stable-height', `${window.innerHeight}px`);
  };
  setStableAppHeight();
  window.addEventListener('orientationchange', setStableAppHeight);

  document.documentElement.classList.add('native-android');
  document.body.classList.add('native-android');

  // Match the native status-bar surface during the launch-to-first-frame
  // handoff so no gray or legacy brand color flashes behind the WebView.
  document.documentElement.style.backgroundColor = '#FFFFFF';
  document.body.style.backgroundColor = '#FFFFFF';
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', '#FFFFFF');
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root tidak ditemukan');


function NativeAuthDeepLinkHandler() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let removeListener: (() => void) | undefined;

    const handleAuthUrl = async (rawUrl: string) => {
      try {
        const url = new URL(rawUrl);
        if (
          url.protocol !== 'yuku:' ||
          url.hostname !== 'auth' ||
          (url.pathname !== '/callback' && url.pathname !== '/callback/talent')
        ) return;

        const query = url.searchParams;
        const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
        const authError = query.get('error_description') || hash.get('error_description');
        if (authError) {
          console.error('YUKU: verifikasi email gagal:', authError);
          return;
        }

        const code = query.get('code') || hash.get('code');
        const accessToken = hash.get('access_token') || query.get('access_token');
        const refreshToken = hash.get('refresh_token') || query.get('refresh_token');

        let error: Error | null = null;
        if (code) {
          const result = await supabase.auth.exchangeCodeForSession(code);
          error = result.error;
        } else if (accessToken && refreshToken) {
          const result = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          error = result.error;
        } else {
          console.warn('YUKU: tautan verifikasi tidak berisi kredensial sesi yang dikenali.');
          return;
        }

        if (error) {
          console.error('YUKU: gagal memproses sesi dari verifikasi email:', error.message);
          return;
        }

        const nextPath = url.pathname === '/callback/talent' ? '/daftar-talent' : '/';
        window.history.replaceState(null, '', nextPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch (error) {
        console.error('YUKU: tautan verifikasi email tidak dapat diproses.', error);
      }
    };

    const setup = async () => {
      const listener = await CapacitorApp.addListener('appUrlOpen', ({ url }) => {
        void handleAuthUrl(url);
      });
      if (!active) {
        await listener.remove();
        return;
      }
      removeListener = () => { void listener.remove(); };

      const launch = await CapacitorApp.getLaunchUrl();
      if (active && launch?.url) {
        await handleAuthUrl(launch.url);
      }
    };

    void setup().catch((error) => {
      console.error('YUKU: gagal menyiapkan penerimaan tautan verifikasi.', error);
    });

    return () => {
      active = false;
      removeListener?.();
    };
  }, []);

  return null;
}

function NativeUpdateReady() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void CapacitorUpdater.notifyAppReady().catch((error) => {
        console.error('YUKU: gagal menandai aplikasi siap untuk live update.', error);
      });
    }
  }, []);
  return null;
}

// Render React immediately. The native launch theme and WebView canvas
// share a white top surface; MainLayout applies the matching status-bar icon
// appearance after React has mounted.
createRoot(rootElement).render(
  <AppErrorBoundary>
    <NativeUpdateReady />
    <NativeAuthDeepLinkHandler />
    <AuthProvider>
      <App />
    </AuthProvider>
  </AppErrorBoundary>,
);
