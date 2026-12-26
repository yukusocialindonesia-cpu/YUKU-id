const PUBLIC_VAPID_KEY = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim();

function decodeBase64Url(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
  if (bytes.length !== 65 || bytes[0] !== 4) {
    throw new Error('Kunci notifikasi YUKU tidak valid. Periksa kunci publik VAPID (harus 65 byte dan diawali 04).');
  }
  return bytes;
}

export type PushSetupResult =
  | { ok: true; message: string }
  | { ok: false; message: string };

export async function enableYukuPush(): Promise<PushSetupResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, message: 'Browser ini belum mendukung notifikasi push.' };
  }
  if (!PUBLIC_VAPID_KEY) {
    return { ok: false, message: 'Notifikasi push belum dikonfigurasi oleh YUKU.' };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, message: 'Izin notifikasi belum diberikan. Periksa pengaturan browser/HP.' };
    }

    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeBase64Url(PUBLIC_VAPID_KEY).buffer as ArrayBuffer,
    });

    const { data, error } = await (await import('./supabase')).supabase.functions.invoke('yuku-push', {
      body: { action: 'subscribe', subscription: subscription.toJSON() },
    });

    if (error || !data?.ok) {
      if (!existing) await subscription.unsubscribe().catch(() => false);
      return { ok: false, message: data?.message || error?.message || 'Gagal mendaftarkan perangkat.' };
    }

    return { ok: true, message: 'Notifikasi YUKU sudah diaktifkan di perangkat ini.' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Terjadi kesalahan saat mengaktifkan notifikasi.';
    return { ok: false, message };
  }
}

export async function disableYukuPush(): Promise<PushSetupResult> {
  if (!('serviceWorker' in navigator)) {
    return { ok: false, message: 'Browser ini belum mendukung service worker.' };
  }

  let serverError: string | null = null;
  let subscription: PushSubscription | null = null;
  try {
    const registration = await navigator.serviceWorker.ready;
    subscription = await registration.pushManager.getSubscription();
    if (!subscription) return { ok: true, message: 'Notifikasi push sudah tidak aktif.' };

    const { data, error } = await (await import('./supabase')).supabase.functions.invoke('yuku-push', {
      body: { action: 'unsubscribe', endpoint: subscription.endpoint },
    });
    if (error || data?.ok !== true) {
      serverError = data?.message || error?.message || 'Server YUKU belum mengonfirmasi pelepasan langganan.';
    }
  } catch (error) {
    serverError = error instanceof Error ? error.message : 'Server YUKU gagal melepas langganan push.';
  }

  // Disable the browser subscription even when the server cannot be reached.
  // This prevents this browser from continuing to receive pushes after logout.
  try {
    if (subscription) {
      const removed = await subscription.unsubscribe();
      if (!removed) {
        return { ok: false, message: [serverError, 'Browser tidak mengonfirmasi pelepasan langganan lokal.'].filter(Boolean).join(' ') };
      }
    }
  } catch (error) {
    const localError = error instanceof Error ? error.message : 'Browser gagal melepas langganan lokal.';
    return { ok: false, message: [serverError, localError].filter(Boolean).join(' ') };
  }

  if (serverError) return { ok: false, message: serverError };
  return { ok: true, message: 'Notifikasi YUKU dinonaktifkan di perangkat ini.' };
}

export async function getYukuPushStatus(): Promise<'unsupported' | 'enabled' | 'disabled' | 'permission-denied'> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'permission-denied';
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return 'disabled';

    const { data, error } = await (await import('./supabase')).supabase.functions.invoke('yuku-push', {
      body: { action: 'status', endpoint: subscription.endpoint },
    });
    if (error || !data?.ok) return 'disabled';
    return data.enabled === true ? 'enabled' : 'disabled';
  } catch {
    return 'disabled';
  }
}
