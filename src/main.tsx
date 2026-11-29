import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { NativeUpdateNotice } from './components/NativeUpdateNotice';
import './index.css';

// Register the service worker on HTTPS so supported browsers can receive Web Push.
if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('YUKU: service worker belum dapat didaftarkan.', error);
    });
  }, { once: true });
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root tidak ditemukan');
}

// Mark a native update as healthy only after React has mounted the app.
// This lets the updater roll back a broken bundle instead of accepting it too early.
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
