import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { NativeHomeHero } from '../home/NativeHomeHero';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

async function prepareHomeBackgroundImage(source: File): Promise<File> {
  if (!source.type.startsWith('image/')) {
    throw new Error('File yang dipilih bukan gambar. Pilih foto JPG, PNG, atau WebP.');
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
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Browser tidak dapat memproses foto. Coba gunakan JPG.');

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const toBlob = (type: string, quality: number) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Foto gagal dikompres. Coba pilih foto lain.')), type, quality);
    });

    let blob = await toBlob('image/webp', 0.86);
    let type = 'image/webp';
    let extension = 'webp';
    if (blob.size > MAX_BYTES) {
      blob = await toBlob('image/jpeg', 0.78);
      type = 'image/jpeg';
      extension = 'jpg';
    }
    if (blob.size > MAX_BYTES) {
      throw new Error('Foto masih lebih dari 5 MB setelah dikompres. Pilih foto lain.');
    }

    const baseName = source.name.replace(/\\.[^.]+$/, '') || 'yuku-home-banner';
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
  home_eyebrow: 'REAL FRIENDS. REAL MOMENTS.',
  home_title: 'Cari teman untuk setiap momen.',
  home_description: 'Aktivitas offline dan online, dengan teman pilihan.',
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
      let next = { ...settings };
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
      setSettings(DEFAULTS);
      setSavedSettings(DEFAULTS);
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
    '--yuku-home-text-color': settings.home_text_color,
    '--yuku-home-text-align': settings.home_text_align,
    '--yuku-home-text-width': settings.home_text_width + 'px',
    '--yuku-home-title-size': settings.home_title_size + 'px',
    '--yuku-home-description-size': settings.home_description_size + 'px',
    '--yuku-home-content-offset-y': settings.home_content_offset_y + 'px',
    margin: 0,
    padding: '44px 0 0',
    display: 'block',
    position: 'relative',
    isolation: 'isolate',
    overflow: 'visible',
    background: previewBackground,
    backgroundColor: settings.home_bg_color,
  } as React.CSSProperties;

  const livePreview = (
    <section className="sticky top-2 z-30 rounded-2xl border border-purple-200 bg-white p-3 shadow-lg">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-slate-900">Preview Pengaturan Background</p>
          <p className="text-[10px] text-slate-500">Preview HP ditampilkan di bawah; desktop memakai satu foto penuh di belakang konten.</p>
        </div>
        <span className="rounded-full bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-700">Live</span>
      </div>
      <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
        <div className="relative flex h-[260px] items-center overflow-hidden sm:h-[300px]" style={{ backgroundColor: settings.home_bg_color }}>
          {settings.home_bg_mode === 'image' && imageUrl && (
            <div aria-hidden="true" className="absolute inset-0" style={{
              background: previewBackground,
              backgroundSize: 'cover',
              backgroundPosition: settings.home_bg_x + '% ' + settings.home_bg_y + '%',
              backgroundRepeat: 'no-repeat',
              transform: 'scale(' + settings.home_bg_zoom / 100 + ')',
            }} />
          )}
          <div className="relative z-10 w-full px-6 pb-8 pt-14 sm:px-10" style={{
            color: settings.home_text_color,
            textAlign: settings.home_text_align,
            transform: 'translateY(' + settings.home_content_offset_y + 'px)',
          }}>
            <div style={{ maxWidth: settings.home_text_width + 'px', marginInline: settings.home_text_align === 'center' ? 'auto' : undefined }}>
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.16em] opacity-85">{settings.home_eyebrow}</p>
              <h3 className="font-black leading-[1.04]" style={{ fontSize: 'clamp(24px, 3vw, ' + settings.home_title_size + 'px)' }}>{settings.home_title}</h3>
              <p className="mt-3 leading-relaxed opacity-90" style={{ fontSize: settings.home_description_size + 'px' }}>{settings.home_description}</p>
            </div>
          </div>
        </div>
        <div className="max-w-[760px] px-6 py-4 sm:px-10">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-left text-slate-700 shadow-sm">
            <div className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs">{settings.home_search_placeholder}</div>
            <span className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-bold text-white">Cari</span>
          </div>
          <span className="mt-3 inline-flex rounded-lg bg-purple-700 px-4 py-2 text-xs font-bold text-white">{settings.home_cta_text}</span>
        </div>
        <p className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold text-slate-600">Preview desktop · foto dan teks di area hero; pencarian berada tepat di bawah foto.</p>
      </div>
      <div ref={editorRef} role="application" aria-label="Preview Beranda dan editor posisi foto" onPointerDown={startPointer} onPointerMove={updatePointer} onPointerUp={endPointer} onPointerCancel={endPointer} className="mx-auto w-full max-w-[390px] select-none overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-inner" style={{ touchAction: 'none' }}>
        <div className="native-android yuku-home-appearance-preview" style={{ '--yuku-native-safe-top': '0px' } as React.CSSProperties}>
          <div className="yuku-app-home">
            <div className="yuku-home-purple-stage" style={previewStageStyle}>
              <NativeHomeHero
                settings={settings}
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
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
        <span>Geser untuk atur posisi foto · Zoom {settings.home_bg_zoom}%</span>
        <button type="button" onClick={() => { update('home_bg_x', 50); update('home_bg_y', 50); update('home_bg_zoom', 100); }} className="rounded-lg border border-purple-200 px-2 py-1 font-bold text-purple-800">Reset posisi</button>
      </div>
    </section>
  );

  return (
    <div className="space-y-3">
      {livePreview}
      <details className="rounded-2xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer list-none font-extrabold text-sm text-slate-900">Foto dan Warna Background <span className="float-right text-purple-700">＋</span></summary><div className="mt-4 space-y-4">
        <div>
          <h3 className="font-extrabold text-slate-900">Foto dan Warna Background</h3>
          <p className="mt-1 text-xs text-slate-500">Mengatur background utama Beranda. Pada desktop, foto menjadi satu lapisan di belakang judul, pencarian, dan tombol. Posisi X/Y serta zoom mengikuti pengaturan ini. Komposisi HP/Android tetap terpisah.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => update('home_bg_mode', 'color')} className={`rounded-xl border p-3 text-left text-sm font-bold ${settings.home_bg_mode === 'color' ? 'border-purple-600 bg-purple-50 text-purple-800 ring-2 ring-purple-100' : 'border-slate-200'}`}>Warna / gradasi bawaan</button>
          <button type="button" onClick={() => update('home_bg_mode', 'image')} className={`rounded-xl border p-3 text-left text-sm font-bold ${settings.home_bg_mode === 'image' ? 'border-purple-600 bg-purple-50 text-purple-800 ring-2 ring-purple-100' : 'border-slate-200'}`}>Foto dari galeri</button>
        </div>
        {settings.home_bg_mode === 'color' ? (
          <label className={labelClass}>Pilih warna background
            <div className="mt-2 flex items-center gap-3">
              <input type="color" value={settings.home_bg_color} onChange={(e) => update('home_bg_color', e.target.value)} className="h-11 w-16 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
              <span className="text-xs font-mono text-slate-500">{settings.home_bg_color}</span>
            </div>
          </label>
        ) : (
          <div className="space-y-3">
            <label className={labelClass}>Pilih foto background dari galeri (JPG, PNG, WebP)
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { setError(''); setMessage(''); setImageFile(e.target.files?.[0] || null); }} className="mt-2 block w-full text-xs font-normal" />
            </label>
            {imageFile && (
              <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
                Foto dipilih: <strong>{imageFile.name}</strong> · {(imageFile.size / 1024 / 1024).toFixed(2)} MB.
                Foto akan otomatis diperkecil maksimal 1920 px dan dikompres saat disimpan (maksimal 5 MB).
              </p>
            )}
            <div className="rounded-xl border border-purple-100 bg-purple-50/60 p-3 space-y-2">
              <p className="text-xs text-slate-600">Preview selalu tampil di atas. Geser area preview untuk mengatur posisi foto; gunakan dua jari untuk zoom.</p>
              <label className={labelClass}>Kegelapan lapisan foto: {settings.home_bg_overlay}%
                <input type="range" min="0" max="85" value={settings.home_bg_overlay} onChange={(e) => update('home_bg_overlay', Number(e.target.value))} className="mt-2 w-full accent-purple-700" />
              </label>
            </div>
          </div>
        )}
        <label className={labelClass}>Warna tulisan
          <div className="mt-2 flex items-center gap-3">
            <input type="color" value={settings.home_text_color} onChange={(e) => update('home_text_color', e.target.value)} className="h-11 w-16 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
            <span className="text-xs font-mono text-slate-500">{settings.home_text_color}</span>
          </div>
        </label>
      </div></details>

      <details className="rounded-2xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer list-none font-extrabold text-sm text-slate-900">Atur Posisi dan Ukuran Tulisan <span className="float-right text-purple-700">＋</span></summary><div className="mt-4 space-y-4">
        <h3 className="font-extrabold text-slate-900">Atur Posisi dan Ukuran Tulisan</h3>
        <label className={labelClass}>Perataan tulisan
          <select className={fieldClass} value={settings.home_text_align} onChange={(e) => update("home_text_align", e.target.value as Settings["home_text_align"])}>
            <option value="left">Rata kiri</option><option value="center">Tengah</option>
          </select>
        </label>
        <label className={labelClass}>Lebar area tulisan: {settings.home_text_width}px
          <input type="range" min="240" max="520" step="10" value={settings.home_text_width} onChange={(e) => update("home_text_width", Number(e.target.value))} className="mt-2 w-full accent-purple-700" />
        </label>
        <label className={labelClass}>Ukuran judul: {settings.home_title_size}px
          <input type="range" min="24" max="44" value={settings.home_title_size} onChange={(e) => update("home_title_size", Number(e.target.value))} className="mt-2 w-full accent-purple-700" />
        </label>
        <label className={labelClass}>Ukuran deskripsi: {settings.home_description_size}px
          <input type="range" min="10" max="18" value={settings.home_description_size} onChange={(e) => update("home_description_size", Number(e.target.value))} className="mt-2 w-full accent-purple-700" />
        </label>
        <label className={labelClass}>Posisi vertikal tulisan: {settings.home_content_offset_y}px
          <input type="range" min="-24" max="48" step="2" value={settings.home_content_offset_y} onChange={(e) => update("home_content_offset_y", Number(e.target.value))} className="mt-2 w-full accent-purple-700" />
        </label>
      </div></details>
      <details className="rounded-2xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer list-none font-extrabold text-sm text-slate-900">Edit Tulisan Beranda <span className="float-right text-purple-700">＋</span></summary><div className="mt-4 space-y-4">
        <h3 className="font-extrabold text-slate-900">Edit Tulisan Beranda</h3>
        <label className={labelClass}>Tulisan kecil di atas judul
          <input className={fieldClass} maxLength={70} value={settings.home_eyebrow} onChange={(e) => update('home_eyebrow', e.target.value)} />
        </label>
        <label className={labelClass}>Judul utama
          <textarea className={fieldClass} rows={2} maxLength={100} value={settings.home_title} onChange={(e) => update('home_title', e.target.value)} />
        </label>
        <label className={labelClass}>Deskripsi
          <textarea className={fieldClass} rows={2} maxLength={180} value={settings.home_description} onChange={(e) => update('home_description', e.target.value)} />
        </label>
        <label className={labelClass}>Tulisan tombol
          <input className={fieldClass} maxLength={60} value={settings.home_cta_text} onChange={(e) => update('home_cta_text', e.target.value)} />
        </label>
        <label className={labelClass}>Placeholder kolom pencarian
          <input className={fieldClass} maxLength={60} value={settings.home_search_placeholder} onChange={(e) => update('home_search_placeholder', e.target.value)} />
        </label>
      </div></details>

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
