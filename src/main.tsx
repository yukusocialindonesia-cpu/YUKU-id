import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Keyboard } from '@capacitor/keyboard';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { NativeUpdateNotice } from './components/NativeUpdateNotice';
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

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root tidak ditemukan');

function NativeKeyboardManager() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const root = document.documentElement;
    let disposed = false;
    const listenerHandles: Array<{ remove: () => Promise<void> }> = [];

    const scrollFocusedFieldIntoView = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      if (!active.matches(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]), textarea, select, [contenteditable="true"], [role="textbox"]',
      )) return;

      const rect = active.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const safeTop = viewportTop + 20;
      const safeBottom = viewportBottom - 28;

      if (rect.top < safeTop || rect.bottom > safeBottom) {
        active.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      }
    };

    const scheduleFieldScroll = () => {
      window.requestAnimationFrame(() => {
        scrollFocusedFieldIntoView();
        window.setTimeout(scrollFocusedFieldIntoView, 180);
        window.setTimeout(scrollFocusedFieldIntoView, 420);
      });
    };

    const handleKeyboardShow = () => {
      root.classList.add('keyboard-open');
      scheduleFieldScroll();
    };
    const handleKeyboardHide = () => {
      root.classList.remove('keyboard-open');
    };
    const handleFocusIn = () => scheduleFieldScroll();

    document.addEventListener('focusin', handleFocusIn, true);
    window.visualViewport?.addEventListener('resize', scheduleFieldScroll);

    void Promise.all([
      Keyboard.addListener('keyboardWillShow', handleKeyboardShow),
      Keyboard.addListener('keyboardDidShow', handleKeyboardShow),
      Keyboard.addListener('keyboardWillHide', handleKeyboardHide),
      Keyboard.addListener('keyboardDidHide', handleKeyboardHide),
    ]).then((handles) => {
      if (disposed) {
        handles.forEach((handle) => void handle.remove());
      } else {
        listenerHandles.push(...handles);
      }
    }).catch((error) => {
      console.warn('YUKU: listener keyboard native tidak dapat dipasang.', error);
    });

    return () => {
      disposed = true;
      document.removeEventListener('focusin', handleFocusIn, true);
      window.visualViewport?.removeEventListener('resize', scheduleFieldScroll);
      root.classList.remove('keyboard-open');
      listenerHandles.forEach((handle) => void handle.remove());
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

createRoot(rootElement).render(
  <>
    <NativeKeyboardManager />
    <NativeUpdateReady />
    <AuthProvider>
      <App />
      <NativeUpdateNotice />
    </AuthProvider>
  </>,
);
