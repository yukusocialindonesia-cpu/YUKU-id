import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { NativeHomeHero } from '../home/NativeHomeHero';

const MAX_BYTES = 5 * 1024 * 1024;
const TARGET_BYTES = 1 * 1024 * 1024;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1920;

async function prepareHomeBackgroundImage(source: File): Promise<File> {
  const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!supportedTypes.includes(source.type)) {
    throw new Error('Format foto belum didukung. Pilih JPG, PNG, atau WebP.');
  }
  if (source.size > MAX_SOURCE_BYTES) {
    throw new Error('Ukuran foto asli terlalu besar (maksimal 20 MB). Pilih foto lain atau kecilkan ukurannya.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new Error('Foto tidak bisa dibaca. Ubah foto ke JPG, PNG, atau WebP lalu coba lagi.');
  }

  try {
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Browser tidak dapat memproses foto. Coba gunakan JPG.');

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const toBlob = (type: string, quality: number) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Foto gagal dikompres. Coba pilih foto lain.')), type, quality);
    });

    let blob: Blob | null = null;
    let type = 'image/webp';
    let extension = 'webp';
    for (const quality of [0.86, 0.78, 0.70, 0.62, 0.55]) {
      blob = await toBlob('image/webp', quality);
      if (blob.size <= TARGET_BYTES) break;
    }

    if (!blob || blob.type !== 'image/webp' || blob.size > TARGET_BYTES) {
      type = 'image/jpeg';
      extension = 'jpg';
      for (const quality of [0.82, 0.74, 0.66, 0.58]) {
        blob = await toBlob('image/jpeg', quality);
        if (blob.size <= TARGET_BYTES) break;
      }
    }

    if (!blob || blob.size > MAX_BYTES) {
      throw new Error('Foto masih lebih dari 5 MB setelah dikompres. Pilih foto lain dengan resolusi atau ukuran file lebih kecil.');
    }

    // Use the browser's actual output MIME type in case WebP encoding is unavailable.
    if (blob.type === 'image/jpeg') { type = 'image/jpeg'; extension = 'jpg'; }
    else { type = 'image/webp'; extension = 'webp'; }

    const baseName = source.name.replace(/\.[^.]+$/, '') || 'yuku-home-banner';
    return new File([blob], baseName + '.' + extension, { type, lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}
const DEFAULTS = {
  home_bg_mode: 'color',
  home_bg_color: '#6819C8',
  home_bg_image_path: null as string | null,
  home_bg_position: 'center',
  home_bg_x: 50,
  home_bg_y: 50,
  home_bg_zoom: 100,
  home_bg_overlay: 48,
  home_eyebrow: '',
  home_title: 'Cari teman untuk setiap momen',
  home_description: '',
  home_cta_text: 'Mulai jelajah Teman Aktivitas',
  home_search_placeholder: 'Cari aktivitas atau kota',
  home_text_color: '#FFFFFF',
  home_text_align: 'left' as 'left' | 'center',
  home_text_width: 420,
  home_title_size: 32,
  home_description_size: 12,
  home_content_offset_y: 0,
};
type Settings = typeof DEFAULTS;

const fieldClass = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100';
const labelClass = 'block text-xs font-bold text-slate-700';

export const HomeAppearanceAdminPanel: React.FC = () => {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [savedSettings, setSavedSettings] = useState<Settings>(DEFAULTS);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const imageUrl = useMemo(() => {
    if (imagePreview) return imagePreview;
    if (settings.home_bg_image_path) {
      return supabase.storage.from('branding').getPublicUrl(settings.home_bg_image_path).data.publicUrl;
    }
    return '';
  }, [imagePreview, settings.home_bg_image_path]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview('');
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: loadError } = await (supabase as any)
      .from('site_branding')
      .select('home_bg_mode, home_bg_color, home_bg_image_path, home_bg_position, home_bg_x, home_bg_y, home_bg_zoom, home_bg_overlay, home_eyebrow, home_title, home_description, home_cta_text, home_search_placeholder, home_text_color, home_text_align, home_text_width, home_title_size, home_description_size, home_content_offset_y')
      .eq('id', true)
      .maybeSingle();
    if (loadError) {
      setError(loadError.message.includes('home_bg_') || loadError.message.includes('home_title')
        ? 'Pengaturan belum tersedia. Jalankan migrasi database terbaru terlebih dahulu.'
        : loadError.message);
    } else {
      const next = { ...DEFAULTS, ...(data || {}) } as Settings;
      setSettings(next);
      setSavedSettings(next);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((current) => ({ ...current, [key]: value }));

  // Direct-manipulation editor: one finger pans, two fingers pinch to zoom.
  const editorRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const updatePointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = editorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const previous = pointersRef.current.get(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length >= 2) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (!pinchRef.current) pinchRef.current = { distance, zoom: settings.home_bg_zoom };
      if (pinchRef.current.distance > 0) {
        update('home_bg_zoom', Math.max(100, Math.min(200,
          Math.round(pinchRef.current.zoom * distance / pinchRef.current.distance))));
      }
      return;
    }
    if (previous) {
      update('home_bg_x', Math.max(0, Math.min(100,
        Math.round(settings.home_bg_x - (event.clientX - previous.x) / rect.width * 100))));
      update('home_bg_y', Math.max(0, Math.min(100,
        Math.round(settings.home_bg_y - (event.clientY - previous.y) / rect.height * 100))));
    }
  };
  const startPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      pinchRef.current = {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
        zoom: settings.home_bg_zoom,
      };
    }
  };
  const endPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    pinchRef.current = null;
  };

  const save = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    let uploadedPath: string | null = null;
    try {
      let next = { ...settings, home_title: 'Cari teman untuk setiap momen', home_eyebrow: '', home_description: '' };
      if (settings.home_bg_mode === 'image' && imageFile) {
        const preparedImage = await prepareHomeBackgroundImage(imageFile);
        const ext = preparedImage.name.split('.').pop() || 'webp';
        uploadedPath = `homeBackground/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from('branding').upload(uploadedPath, preparedImage, {
          upsert: false, contentType: preparedImage.type, cacheControl: '3600',
        });
        if (uploadError) {
          const message = uploadError.message || 'Upload foto gagal.';
          if (/row-level security|permission denied|not authorized|unauthorized/i.test(message)) {
            throw new Error('Upload ditolak oleh izin Supabase. Pastikan akun yang digunakan adalah Super Admin aktif.');
          }
          if (/size|payload|too large/i.test(message)) {
            throw new Error('Foto melewati batas ukuran penyimpanan. Pilih foto yang lebih kecil.');
          }
          throw new Error('Upload foto gagal: ' + message);
        }
        next = { ...next, home_bg_mode: 'image', home_bg_image_path: uploadedPath };
      }
      if (next.home_bg_mode === 'image' && !next.home_bg_image_path) throw new Error('Pilih foto background terlebih dahulu.');
      if (next.home_bg_mode === 'color') next.home_bg_image_path = null;
      const { data: auth } = await supabase.auth.getUser();
      const { data, error: saveError } = await (supabase as any)
        .from('site_branding')
        .upsert({ id: true, ...next, updated_by: auth.user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'id' })
        .select('id');
      if (saveError) throw saveError;
      if (!data?.length) throw new Error('Tidak ada izin menyimpan pengaturan. Pastikan akun Super Admin.');
      // Keep old public images so cached clients on other devices do not lose their background.
      setSettings(next);
      setSavedSettings(next);
      setImageFile(null);
      setMessage('Tampilan Beranda berhasil disimpan.');
    } catch (e: any) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from('branding').remove([uploadedPath]);
        if (cleanupError) console.warn('YUKU: foto background baru belum terhapus', cleanupError);
      }
      const rawMessage = e?.message || 'Gagal menyimpan tampilan Beranda.';
      setError(/row-level security|permission denied|not authorized|unauthorized/i.test(rawMessage)
        ? 'Akses ditolak Supabase. Pengaturan background hanya bisa diubah oleh Super Admin aktif.'
        : rawMessage);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error: resetError } = await (supabase as any)
        .from('site_branding')
        .upsert({ id: true, ...DEFAULTS, updated_by: auth.user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'id' })
        .select('id');
      if (resetError) throw resetError;
      if (!data?.length) throw new Error('Tidak ada izin mengembalikan tampilan bawaan.');
      // Keep old public images so cached clients on other devices do not lose their background.
      setSettings({ ...DEFAULTS, home_bg_mode: 'image', home_title: 'Cari teman untuk setiap momen', home_eyebrow: '', home_description: '' });
      setSavedSettings({ ...DEFAULTS, home_bg_mode: 'image', home_title: 'Cari teman untuk setiap momen', home_eyebrow: '', home_description: '' });
      setImageFile(null);
      setMessage('Tampilan Beranda dikembalikan ke bawaan YUKU.');
    } catch (e: any) {
      setError(e?.message || 'Gagal mengembalikan tampilan bawaan.');
    } finally {
      setBusy(false);
    }
  };

  const previewBackground = settings.home_bg_mode === 'image' && imageUrl
    ? `linear-gradient(rgba(20, 5, 40, ${settings.home_bg_overlay / 100}), rgba(20, 5, 40, ${settings.home_bg_overlay / 100})), url("${imageUrl}")`
    : settings.home_bg_color;

  const previewStageStyle = {
    '--yuku-home-background': previewBackground,
    '--yuku-home-background-position': settings.home_bg_x + '% ' + settings.home_bg_y + '%',
    '--yuku-home-background-zoom': String(settings.home_bg_zoom / 100),
    margin: 0,
    padding: '12px 0 0',
    display: 'block',
    position: 'relative',
    isolation: 'isolate',
    overflow: 'visible',
    background: previewBackground,
    backgroundColor: settings.home_bg_color,
  } as React.CSSProperties;

  const previewSettings = {
    ...settings,
    home_title: 'Cari teman untuk setiap momen',
    home_eyebrow: '',
    home_description: '',
  };

  const livePreview = (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-3">
        <p className="text-sm font-extrabold text-slate-900">Preview Beranda</p>
        <p className="text-xs text-slate-500">Geser foto untuk mengatur posisi. Gunakan dua jari untuk zoom.</p>
      </div>
      <div ref={editorRef} role="application" aria-label="Preview Beranda dan pengatur posisi foto" onPointerDown={startPointer} onPointerMove={updatePointer} onPointerUp={endPointer} onPointerCancel={endPointer} className="mx-auto w-full max-w-[390px] select-none overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-inner" style={{ touchAction: 'none' }}>
        <div className="native-android yuku-home-appearance-preview" style={{ '--yuku-native-safe-top': '0px' } as React.CSSProperties}>
          <div className="yuku-app-home">
            <div className="yuku-home-purple-stage" style={previewStageStyle}>
              <NativeHomeHero
                settings={previewSettings}
                searchValue=""
                onSearchValueChange={() => undefined}
                onSearch={() => undefined}
                backgroundImageUrl={settings.home_bg_mode === 'image' ? imageUrl : null}
                backgroundPosition={settings.home_bg_x + '% ' + settings.home_bg_y + '%'}
              />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
        <span>Zoom foto: {settings.home_bg_zoom}%</span>
        <button type="button" onClick={() => { update('home_bg_x', 50); update('home_bg_y', 50); update('home_bg_zoom', 100); }} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700">Reset posisi</button>
      </div>
    </section>
  );
  return (
    <div className="space-y-3">
      {livePreview}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">1. Foto banner</h3>
          <p className="mt-1 text-xs text-slate-500">Upload satu foto. Foto yang sama digunakan oleh Beranda web dan aplikasi Android.</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          Disarankan 1920 × 1080 px (16:9), JPG, PNG, atau WebP. Maksimal foto asli 20 MB. Foto otomatis diperkecil dan dikompres saat disimpan.
        </div>
        <label className={labelClass}>Pilih foto dari galeri
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { setError(''); setMessage(''); setImageFile(e.target.files?.[0] || null); if (e.target.files?.[0]) update('home_bg_mode', 'image'); }} className="mt-2 block w-full text-xs font-normal" />
        </label>
        {imageFile && <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">Foto dipilih: <strong>{imageFile.name}</strong> · {(imageFile.size / 1024 / 1024).toFixed(2)} MB.</p>}
        {settings.home_bg_mode === 'image' && imageUrl && (
          <div className="space-y-3">
            <label className={labelClass}>Kegelapan foto: {settings.home_bg_overlay}%
              <input type="range" min="0" max="85" value={settings.home_bg_overlay} onChange={(e) => update('home_bg_overlay', Number(e.target.value))} className="mt-2 w-full accent-blue-700" />
            </label>
            <p className="text-xs text-slate-500">Atur posisi dan zoom langsung pada preview di atas.</p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">2. Teks dan pencarian</h3>
          <p className="mt-1 text-xs text-slate-500">Slogan banner dikunci agar tampil sama di Admin, web, dan Android.</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-500">Slogan tetap</p>
          <p className="mt-1 text-base font-extrabold text-slate-900">Cari teman untuk setiap momen</p>
        </div>
        <label className={labelClass}>Teks tombol
          <input className={fieldClass} maxLength={60} value={settings.home_cta_text} onChange={(e) => update('home_cta_text', e.target.value)} />
        </label>
        <label className={labelClass}>Placeholder pencarian
          <input className={fieldClass} maxLength={60} value={settings.home_search_placeholder} onChange={(e) => update('home_search_placeholder', e.target.value)} />
        </label>
      </section>

      {loading && <p className="text-xs text-slate-500">Memuat pengaturan…</p>}
      {message && <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{message}</p>}
      {error && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
      <div className="sticky bottom-2 z-40 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-xl backdrop-blur sm:flex-row">
        <button type="button" disabled={busy || loading} onClick={() => void save()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Simpan Tampilan
        </button>
        <button type="button" disabled={busy || loading} onClick={() => void reset()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">
          <RotateCcw className="h-4 w-4" /> Kembali ke Bawaan
        </button>
      </div>
    </div>
  );
};
