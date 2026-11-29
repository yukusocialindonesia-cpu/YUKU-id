import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { CheckCircle2, Download, RefreshCw, X } from 'lucide-react';

type Notice = {
  kind: 'downloading' | 'ready' | 'failed' | 'native';
  version?: string;
};

export function NativeUpdateNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    void (async () => {
      try {
        const listeners = await Promise.all([
          CapacitorUpdater.addListener('updateAvailable', (event) => {
            if (active) setNotice({ kind: 'downloading', version: event.bundle?.version });
          }),
          CapacitorUpdater.addListener('downloadComplete', (event) => {
            if (active) setNotice({ kind: 'ready', version: event.bundle?.version });
          }),
          CapacitorUpdater.addListener('downloadFailed', (event) => {
            if (active) setNotice({ kind: 'failed', version: event.version });
          }),
          CapacitorUpdater.addListener('updateFailed', () => {
            if (active) setNotice({ kind: 'failed' });
          }),
          CapacitorUpdater.addListener('majorAvailable', (event) => {
            if (active) setNotice({ kind: 'native', version: event.version });
          }),
        ]);

        if (active) handles.push(...listeners);
        else await Promise.all(listeners.map((listener) => listener.remove()));
      } catch (error) {
        console.warn('YUKU: gagal memasang pemantau pembaruan aplikasi.', error);
      }
    })();

    return () => {
      active = false;
      void Promise.all(handles.map((listener) => listener.remove()));
    };
  }, []);

  if (!notice) return null;

  const content = {
    downloading: {
      title: 'Pembaruan YUKU tersedia',
      message: 'Versi baru sedang diunduh otomatis. Kamu tetap bisa menggunakan aplikasi.',
      Icon: Download,
    },
    ready: {
      title: 'Pembaruan siap diterapkan',
      message: 'Pembaruan sudah diunduh. Tutup lalu buka kembali YUKU agar versi terbaru aktif.',
      Icon: CheckCircle2,
    },
    failed: {
      title: 'Pembaruan belum berhasil',
      message: 'YUKU tetap menggunakan versi yang sekarang. Coba lagi saat koneksi internet stabil.',
      Icon: RefreshCw,
    },
    native: {
      title: 'Pembaruan aplikasi diperlukan',
      message: 'Versi ini memerlukan APK YUKU terbaru. Perbarui aplikasi melalui sumber instalasi resmi.',
      Icon: RefreshCw,
    },
  }[notice.kind];

  if (!content) return null;
  const Icon = content.Icon;

  return (
    <div className="fixed inset-x-3 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-[100] mx-auto max-w-lg" role="status" aria-live="polite">
      <div className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-white p-4 shadow-[0_12px_40px_rgba(45,20,75,0.22)]">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
          <Icon size={21} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#24133D]">{content.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{content.message}</p>
          {notice.version && <p className="mt-1 text-[11px] font-semibold text-violet-700">Versi {notice.version}</p>}
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="mt-3 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-800"
          >
            Mengerti
          </button>
        </div>
        <button
          type="button"
          onClick={() => setNotice(null)}
          aria-label="Tutup pemberitahuan pembaruan"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
