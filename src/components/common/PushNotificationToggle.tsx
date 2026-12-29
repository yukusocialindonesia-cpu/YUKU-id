import React, { useEffect, useRef, useState } from 'react';
import { BellRing, BellOff, Loader2 } from 'lucide-react';
import { disableYukuPush, enableYukuPush, getYukuPushStatus } from '../../lib/webPush';
import { disableNativeYukuPush, enableNativeYukuPush, getNativePushStatus, isNativePushPlatform } from '../../lib/nativePush';
import { useAuth } from '../../contexts/AuthContext';

type PushStatus = 'checking' | 'unsupported' | 'enabled' | 'disabled' | 'permission-denied';

export const PushNotificationToggle: React.FC = () => {
  const { user, isAuthenticated, isAuthLoading } = useAuth();
  const [status, setStatus] = useState<PushStatus>('checking');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState('');
  const currentUserIdRef = useRef<string | null>(user?.id ?? null);
  const statusRequestRef = useRef(0);
  currentUserIdRef.current = user?.id ?? null;

  useEffect(() => {
    const requestId = ++statusRequestRef.current;
    const accountId = user?.id ?? null;
    setMessage('');
    setIsBusy(false);

    if (isAuthLoading || !isAuthenticated || !accountId) {
      setStatus('checking');
      return;
    }

    let active = true;
    setStatus('checking');
    void (isNativePushPlatform() ? getNativePushStatus() : getYukuPushStatus()).then((next) => {
      if (
        active &&
        statusRequestRef.current === requestId &&
        currentUserIdRef.current === accountId
      ) {
        setStatus(next);
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthLoading, isAuthenticated, user?.id]);

  const handleToggle = async () => {
    const accountId = user?.id;
    if (isBusy || !accountId) return;

    const requestId = ++statusRequestRef.current;
    setIsBusy(true);
    setMessage('');
    try {
      const result = isNativePushPlatform()
        ? (status === 'enabled' ? await disableNativeYukuPush() : await enableNativeYukuPush())
        : (status === 'enabled' ? await disableYukuPush() : await enableYukuPush());
      const nextStatus = isNativePushPlatform() ? await getNativePushStatus() : await getYukuPushStatus();

      // A slow device/server response from the previous account must never
      // overwrite the notification state shown for the newly active account.
      if (statusRequestRef.current !== requestId || currentUserIdRef.current !== accountId) return;
      setStatus(nextStatus);
      setMessage(
        result.ok
          ? (result.message.includes('dinonaktifkan')
              ? 'Notifikasi di HP ini sudah dimatikan.'
              : 'Notifikasi berhasil diaktifkan. HP ini siap menerima pemberitahuan dari YUKU.')
          : result.message,
      );
    } catch (error) {
      if (statusRequestRef.current === requestId && currentUserIdRef.current === accountId) {
        setMessage(error instanceof Error ? error.message : 'Terjadi kesalahan. Coba lagi.');
      }
    } finally {
      if (statusRequestRef.current === requestId && currentUserIdRef.current === accountId) {
        setIsBusy(false);
      }
    }
  };

  const unavailable = status === 'unsupported' || status === 'permission-denied';

  if (isAuthLoading || !isAuthenticated) return null;

  return (
    <div className="yuku-push-notification-toggle mx-3 my-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_12px_30px_-22px_rgba(76,29,149,0.4)] ring-1 ring-slate-200/70 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900">Notifikasi di HP</p>
          <p className="mt-0.5 text-[11px] text-slate-600">
            {status === 'checking' ? 'Memeriksa perangkat...' :
              status === 'enabled' ? 'Notifikasi aktif di HP ini' :
              status === 'permission-denied' ? 'Izin diblokir di pengaturan browser' :
              status === 'unsupported' ? 'Browser ini belum mendukung push' :
              'Terima kabar meski YUKU tidak sedang dibuka'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleToggle()}
          disabled={isBusy || status === 'checking' || unavailable}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-700 to-fuchsia-700 px-3.5 py-2.5 text-[11px] font-bold text-white shadow-[0_8px_18px_-10px_rgba(126,34,206,0.8)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_22px_-10px_rgba(126,34,206,0.75)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy || status === 'checking'
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : status === 'enabled'
              ? <BellOff className="h-3.5 w-3.5" />
              : <BellRing className="h-3.5 w-3.5" />}
          {isBusy ? 'Tunggu...' : status === 'enabled' ? 'Nonaktifkan' : 'Aktifkan'}
        </button>
      </div>
      {message && <p role="status" className="mt-2 text-[11px] text-slate-600">{message}</p>}
    </div>
  );
};
