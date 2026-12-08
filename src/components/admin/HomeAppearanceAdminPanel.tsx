import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { BrandLogo } from '../common/BrandLogo';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];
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
        const ext = (imageFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const validExtension = ['png', 'jpg', 'jpeg', 'webp'].includes(ext);
        const validMime = !imageFile.type || ALLOWED.includes(imageFile.type) || imageFile.type === 'application/octet-stream';
        if (!validExtension || !validMime) throw new Error('Pilih gambar PNG, JPG, atau WebP.');
        if (imageFile.size > MAX_BYTES) throw new Error('Ukuran foto maksimal 5 MB.');
        const contentType = ALLOWED.includes(imageFile.type)
          ? imageFile.type
          : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        uploadedPath = `homeBackground/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from('branding').upload(uploadedPath, imageFile, {
          upsert: false, contentType,
        });
        if (uploadError) throw uploadError;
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
      setError(e?.message || 'Gagal menyimpan tampilan Beranda.');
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

  const livePreview = (
    <section className="rounded-2xl border border-purple-200 bg-white p-3 shadow-lg">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div><p className="text-xs font-extrabold text-slate-900">Pratinjau Beranda Asli</p><p className="text-[10px] text-slate-500">Simulasi area layar HP dengan susunan dan gaya hero Android YUKU.</p></div>
        <span className="rounded-full bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-700">Live</span>
      </div>
      <div className="mx-auto w-full max-w-[340px] rounded-[30px] border-[5px] border-slate-900 bg-slate-900 p-[3px] shadow-xl">
        <div className="overflow-hidden rounded-[23px] bg-white">
          <div className="flex h-6 items-center justify-between bg-slate-950 px-4 text-[9px] font-semibold text-white">
            <span>09:41</span><span>● ● ● ▰</span>
          </div>
          <div className="yuku-app-home native-android relative min-h-[540px] overflow-hidden bg-white text-[#24212A]">
            <div className="flex h-11 items-center justify-between gap-3 px-4" style={{ background: settings.home_bg_mode === 'image' && imageUrl ? 'transparent' : settings.home_bg_color }}>
              <BrandLogo size="md" showTagline={false} className="[&>img]:!h-[32px]" onClick={() => undefined} />
              <span className="grid h-9 w-9 place-items-center rounded-full border border-white/30 bg-white/15 text-sm text-white">♧</span>
            </div>
            <div className="yuku-home-purple-stage relative"
              style={{
                '--yuku-home-background': previewBackground,
                '--yuku-home-text-color': settings.home_text_color,
                '--yuku-home-background-position': settings.home_bg_x + '% ' + settings.home_bg_y + '%',
                '--yuku-home-background-zoom': settings.home_bg_zoom + '%',
                '--yuku-home-text-align': settings.home_text_align,
                '--yuku-home-text-width': settings.home_text_width + 'px',
                '--yuku-home-title-size': settings.home_title_size + 'px',
                '--yuku-home-description-size': settings.home_description_size + 'px',
                '--yuku-home-content-offset-y': settings.home_content_offset_y + 'px',
                background: previewBackground,
                backgroundSize: '100% 100%, max(100%, ' + settings.home_bg_zoom + '%) auto',
                backgroundPosition: 'center center, ' + settings.home_bg_x + '% ' + settings.home_bg_y + '%',
                padding: '14px 18px 62px',
                color: settings.home_text_color,
              } as React.CSSProperties}>
              <section className="yuku-android-home-hero relative z-10" style={{ color: settings.home_text_color, textAlign: settings.home_text_align }}>
                <div className="yuku-android-home-copy" style={{ width: 'min(100%, ' + settings.home_text_width + 'px)', margin: settings.home_text_align === 'center' ? '0 auto' : '0', transform: 'translateY(' + settings.home_content_offset_y + 'px)' }}>
                  <p className="yuku-android-home-eyebrow mb-2 text-[10px] font-extrabold tracking-[.15em] opacity-80">{settings.home_eyebrow}</p>
                  <h1 className="mb-2 whitespace-pre-line font-extrabold leading-[1.08] tracking-[-.045em]" style={{ color: settings.home_text_color, fontSize: settings.home_title_size + 'px' }}>{settings.home_title}</h1>
                  <p className="yuku-android-home-description mb-3 font-medium leading-[1.4] opacity-90" style={{ color: settings.home_text_color, fontSize: settings.home_description_size + 'px' }}>{settings.home_description}</p>
                </div>
                <div className="flex min-h-[46px] items-center gap-2 rounded-[14px] border border-white/70 bg-white px-3 text-purple-700 shadow-sm">
                  <span aria-hidden="true" className="text-lg">⌕</span>
                  <span className="text-[13px] text-slate-500">{settings.home_search_placeholder}</span>
                </div>
                <p className="mt-2 inline-flex min-h-[38px] items-center gap-2 text-xs font-extrabold" style={{ color: settings.home_text_color }}>{settings.home_cta_text} <span>→</span></p>
              </section>
            </div>
            <div className="relative z-10 -mt-1 rounded-t-[45%] bg-white px-4 pb-5 pt-5">
              <p className="mb-1 text-[9px] font-extrabold tracking-wide text-purple-700">TEMUKAN AKTIVITAS</p>
              <p className="text-sm font-extrabold text-slate-900">Pilih cara menikmati momen</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-purple-100 bg-purple-50 p-3"><span className="text-xs font-bold text-purple-800">Online</span></div>
                <div className="rounded-xl border border-purple-100 bg-purple-50 p-3"><span className="text-xs font-bold text-purple-800">Offline</span></div>
              </div>
              <p className="mt-3 text-center text-[9px] text-slate-400">Pratinjau fokus pada area Beranda yang sedang diedit</p>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500"><span>Geser area background untuk mengatur posisi foto · Zoom {settings.home_bg_zoom}%</span>
        <button type="button" onClick={() => { update('home_bg_x', 50); update('home_bg_y', 50); update('home_bg_zoom', 100); }} className="rounded-lg border border-purple-200 px-2 py-1 font-bold text-purple-800">Reset posisi</button>
      </div>
      {settings.home_bg_mode === 'image' && <div ref={editorRef} onPointerDown={startPointer} onPointerMove={updatePointer} onPointerUp={endPointer} onPointerCancel={endPointer} className="mt-2 hidden h-1 w-full touch-none" aria-hidden="true" />}
    </section>
  );

  return (
    <div className="space-y-3">
      {livePreview}
      <details className="rounded-2xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer list-none font-extrabold text-sm text-slate-900">Foto dan Warna Background <span className="float-right text-purple-700">＋</span></summary><div className="mt-4 space-y-4">
        <div>
          <h3 className="font-extrabold text-slate-900">Foto dan Warna Background</h3>
          <p className="mt-1 text-xs text-slate-500">Khusus area ungu besar di Beranda Android. Tidak mengubah banner, logo, kapsul putih, atau navbar.</p>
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
            <label className={labelClass}>Upload foto background (JPG, PNG, WebP · maksimal 5 MB)
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] || null)} className="mt-2 block w-full text-xs font-normal" />
            </label>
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
