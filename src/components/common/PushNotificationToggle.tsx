import React, { useEffect, useState } from 'react';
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

  const refreshStatus = async () => {
    const next = isNativePushPlatform() ? await getNativePushStatus() : await getYukuPushStatus();
    setStatus(next);
  };

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated || !user?.id) {
      setStatus('checking');
      return;
    }
    let active = true;
    setStatus('checking');
    void (isNativePushPlatform() ? getNativePushStatus() : getYukuPushStatus()).then((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
    };
  }, [isAuthLoading, isAuthenticated, user?.id]);

  const handleToggle = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setMessage('');
    try {
      const result = isNativePushPlatform()
        ? (status === 'enabled' ? await disableNativeYukuPush() : await enableNativeYukuPush())
        : (status === 'enabled' ? await disableYukuPush() : await enableYukuPush());
      await refreshStatus();
      setMessage(
        result.ok
          ? (result.message.includes('dinonaktifkan')
              ? 'Notifikasi di HP ini sudah dimatikan.'
              : 'Notifikasi berhasil diaktifkan. HP ini siap menerima pemberitahuan dari YUKU.')
          : result.message,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Terjadi kesalahan. Coba lagi.');
    } finally {
      setIsBusy(false);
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
