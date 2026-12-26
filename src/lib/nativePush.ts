import { Capacitor } from '@capacitor/core';
import { PushNotifications, type Token, type ActionPerformed } from '@capacitor/push-notifications';
import { supabase } from './supabase';

const TOKEN_STORAGE_KEY = 'yuku.native.push.token';
let listenersReady: Promise<void> | null = null;
let registrationWaiter: { resolve: () => void; reject: (error: Error) => void } | null = null;

function waitForTokenRegistration(timeoutMs = 25000): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      registrationWaiter = null;
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(
      () => finish(new Error('Firebase belum mengirim token perangkat. Periksa koneksi internet dan coba lagi.')),
      timeoutMs,
    );
    registrationWaiter = {
      resolve: () => finish(),
      reject: (error) => finish(error),
    };
  });
}

async function registerListeners(): Promise<void> {
  if (listenersReady) return listenersReady;
  listenersReady = (async () => {
    await PushNotifications.addListener('registration', async (token: Token) => {
      try {
        const { data, error } = await supabase.functions.invoke('yuku-push', {
          body: { action: 'native_register', token: token.value },
        });
        if (error || data?.ok !== true) {
          throw new Error(error?.message || data?.message || 'Token Firebase gagal didaftarkan ke server YUKU.');
        }
        localStorage.setItem(TOKEN_STORAGE_KEY, token.value);
        registrationWaiter?.resolve();
      } catch (error) {
        registrationWaiter?.reject(error instanceof Error ? error : new Error('Pendaftaran token Firebase gagal.'));
        console.error('YUKU FCM token registration failed:', error);
      }
    });
    await PushNotifications.addListener('registrationError', (error) => {
      const message = error instanceof Error ? error.message : 'Firebase gagal menerbitkan token perangkat.';
      registrationWaiter?.reject(new Error(message));
      console.error('YUKU FCM registration error:', error);
    });
    await PushNotifications.addListener('pushNotificationActionPerformed', (event: ActionPerformed) => {
      const target = event.notification.data?.url;
      if (typeof target === 'string' && target.startsWith('/')) {
        window.history.pushState(null, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    });
  })();
  return listenersReady;
}

export function isNativePushPlatform(): boolean {
  return Capacitor.getPlatform() === 'android';
}

export async function getNativePushStatus(): Promise<'unsupported' | 'enabled' | 'disabled' | 'permission-denied'> {
  if (!isNativePushPlatform()) return 'unsupported';
  try {
    const permission = await PushNotifications.checkPermissions();
    if (permission.receive === 'denied') return 'permission-denied';
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return 'disabled';
    const { data, error } = await supabase.functions.invoke('yuku-push', {
      body: { action: 'native_status', token },
    });
    return !error && data?.ok && data?.enabled === true ? 'enabled' : 'disabled';
  } catch {
    return 'disabled';
  }
}

export async function enableNativeYukuPush(): Promise<{ ok: boolean; message: string }> {
  if (!isNativePushPlatform()) return { ok: false, message: 'Notifikasi Android tidak tersedia di perangkat ini.' };
  try {
    const current = await PushNotifications.checkPermissions();
    const permission = current.receive === 'granted'
      ? current
      : await PushNotifications.requestPermissions();
    if (permission.receive !== 'granted') {
      return { ok: false, message: 'Izin notifikasi ditolak. Aktifkan melalui pengaturan aplikasi Android.' };
    }

    await registerListeners();
    await PushNotifications.createChannel({
      id: 'yuku_notifications',
      name: 'Notifikasi YUKU',
      description: 'Pembaruan booking dan aktivitas akun YUKU',
      importance: 4,
      visibility: 1,
      vibration: true,
    });

    const tokenRegistration = waitForTokenRegistration();
    try {
      await PushNotifications.register();
      await tokenRegistration;
    } catch (error) {
      registrationWaiter?.reject(error instanceof Error ? error : new Error('Registrasi Firebase gagal.'));
      throw error;
    }

    const status = await getNativePushStatus();
    if (status !== 'enabled') {
      return { ok: false, message: 'Token Firebase diterima, tetapi status perangkat belum terkonfirmasi oleh server YUKU. Coba aktifkan kembali.' };
    }
    return { ok: true, message: 'Notifikasi aktif. Perangkat ini sudah terdaftar di YUKU.' };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Gagal mengaktifkan notifikasi Android.' };
  }
}

export async function disableNativeYukuPush(): Promise<{ ok: boolean; message: string }> {
  let serverError: string | null = null;
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      const { data, error } = await supabase.functions.invoke('yuku-push', {
        body: { action: 'native_unregister', token },
      });
      if (error || data?.ok !== true) {
        serverError = error?.message || data?.message || 'Server YUKU belum mengonfirmasi pelepasan token.';
      }
    }
  } catch (error) {
    serverError = error instanceof Error ? error.message : 'Server YUKU gagal melepas token perangkat.';
  }

  // Always stop local delivery on this device, even if the server is temporarily
  // unavailable. Keep the result visible in logs so stale server rows can be investigated.
  let localError: string | null = null;
  try {
    await PushNotifications.unregister();
  } catch (error) {
    localError = error instanceof Error ? error.message : 'Firebase gagal melepas registrasi lokal.';
  } finally {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }

  if (serverError || localError) {
    return {
      ok: false,
      message: [serverError, localError].filter(Boolean).join(' '),
    };
  }
  return { ok: true, message: 'Notifikasi Android dinonaktifkan pada akun ini.' };
}
