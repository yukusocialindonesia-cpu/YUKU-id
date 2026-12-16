import { Capacitor } from '@capacitor/core';
import { PushNotifications, type Token, type ActionPerformed } from '@capacitor/push-notifications';
import { supabase } from './supabase';

const TOKEN_STORAGE_KEY = 'yuku.native.push.token';
let listenersReady: Promise<void> | null = null;

async function registerListeners(): Promise<void> {
  if (listenersReady) return listenersReady;
  listenersReady = (async () => {
    await PushNotifications.addListener('registration', async (token: Token) => {
      localStorage.setItem(TOKEN_STORAGE_KEY, token.value);
      const { error } = await supabase.functions.invoke('yuku-push', {
        body: { action: 'native_register', token: token.value },
      });
      if (error) console.error('YUKU FCM token registration failed:', error.message);
    });
    await PushNotifications.addListener('registrationError', (error) => {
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
    await PushNotifications.register();
    return { ok: true, message: 'Permintaan aktivasi dikirim. Perangkat akan terdaftar setelah token Firebase diterima.' };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Gagal mengaktifkan notifikasi Android.' };
  }
}

export async function disableNativeYukuPush(): Promise<{ ok: boolean; message: string }> {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      const { error } = await supabase.functions.invoke('yuku-push', {
        body: { action: 'native_unregister', token },
      });
      if (error) return { ok: false, message: error.message };
    }
    await PushNotifications.unregister();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return { ok: true, message: 'Notifikasi Android dinonaktifkan pada akun ini.' };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Gagal menonaktifkan notifikasi Android.' };
  }
}
