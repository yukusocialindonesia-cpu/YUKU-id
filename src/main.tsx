import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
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
    <NativeUpdateReady />
    <AuthProvider>
      <App />
      <NativeUpdateNotice />
    </AuthProvider>
  </>,
);
