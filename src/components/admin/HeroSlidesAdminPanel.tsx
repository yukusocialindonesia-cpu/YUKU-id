import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { HeroSlideRow } from '../../types/database';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];
const BUCKET = 'hero';

const extOf = (file: File) =>
  (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';

function validate(file: File) {
  const extension = extOf(file);
  const allowedExtension = ['png', 'jpg', 'jpeg', 'webp'].includes(extension);
  const allowedMime = !file.type || ALLOWED.includes(file.type) || file.type === 'application/octet-stream';
  if (!allowedExtension || !allowedMime) throw new Error('Format gambar harus PNG, JPG, atau WebP.');
  if (file.size > MAX_BYTES) throw new Error('Ukuran gambar maksimal 5 MB.');
}

/** Detect real alpha pixels on PNG/WebP, including Android browsers without createImageBitmap. */
async function hasTransparentPixels(file: File): Promise<boolean> {
  const extension = extOf(file);
  const isAlphaFormat = extension === 'png' || extension === 'webp'
    || file.type === 'image/png' || file.type === 'image/webp';
  if (!isAlphaFormat) return false;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.src = objectUrl;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'));
      });
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }

    const scale = Math.min(1, 256 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 250) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function uploadTo(folder: string, file: File) {
  validate(file);
  const isPopout = await hasTransparentPixels(file);
  const popoutSuffix = isPopout ? '-popout' : '';
  const path = `${folder}/${Date.now()}-${crypto.randomUUID()}${popoutSuffix}.${extOf(file)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type && file.type !== 'application/octet-stream'
      ? file.type
      : extOf(file) === 'png' ? 'image/png' : extOf(file) === 'webp' ? 'image/webp' : 'image/jpeg',
  });
  if (error) throw new Error(`Gagal mengunggah gambar: ${error.message}`);
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  return { path, url };
}

export const HeroSlidesAdminPanel: React.FC = () => {
  const [slides, setSlides] = useState<HeroSlideRow[]>([]);
  const [heroMode, setHeroMode] = useState<'homepage' | 'slide'>('homepage');
  const [savingHeroMode, setSavingHeroMode] = useState(false);
  const loadRequestIdRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [desktopPreview, setDesktopPreview] = useState('');
  const [mobilePreview, setMobilePreview] = useState('');

  const load = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setLoading(true);
    const { data: branding } = await (supabase as any).from('site_branding').select('hero_mode').eq('id', true).maybeSingle();
    if (requestId === loadRequestIdRef.current && branding?.hero_mode) setHeroMode(branding.hero_mode === 'slide' ? 'slide' : 'homepage');
    const { data, error: err } = await supabase
      .from('hero_slides')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    if (requestId !== loadRequestIdRef.current) return;
    if (err) {
      setMigrationMissing(err.code === '42P01' || err.message.includes('hero_slides'));
      setSlides([]);
    } else {
      setMigrationMissing(false);
      setSlides((data as HeroSlideRow[]) || []);
    }
    if (requestId === loadRequestIdRef.current) setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!desktopFile) return setDesktopPreview('');
    const url = URL.createObjectURL(desktopFile);
    setDesktopPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [desktopFile]);

  useEffect(() => {
    if (!mobileFile) return setMobilePreview('');
    const url = URL.createObjectURL(mobileFile);
    setMobilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [mobileFile]);

  const run = async (task: () => Promise<void>, okText: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task();
      await load();
      setMessage(okText);
    } catch (e: any) {
      setError(e?.message || 'Terjadi kesalahan.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desktopFile && !mobileFile) {
      setError('Pilih minimal satu gambar: desktop atau mobile.');
      return;
    }
    const trimmedLink = link.trim();
    if (trimmedLink && !trimmedLink.startsWith('/') && !/^https?:\/\//i.test(trimmedLink)) {
      setError('Tautan harus diawali "/" (halaman YUKU, mis. /talent) atau "https://".');
      return;
    }
    run(async () => {
      let desktop: Awaited<ReturnType<typeof uploadTo>> | null = null;
      let mobile: Awaited<ReturnType<typeof uploadTo>> | null = null;
      try {
        const { data: auth } = await supabase.auth.getUser();
        desktop = desktopFile ? await uploadTo('desktop', desktopFile) : null;
        mobile = mobileFile ? await uploadTo('mobile', mobileFile) : null;
        const primaryImage = desktop || mobile;
        if (!primaryImage) throw new Error('Pilih minimal satu gambar banner.');
        // Place every newly published banner at the top so it is visible immediately, including when auto-rotation is reduced/disabled.
        const nextOrder = slides.length ? Math.min(...slides.map((s) => s.sort_order)) - 1 : 0;
        const { error: insErr } = await supabase.from('hero_slides').insert({
          title: title.trim() || 'Slide YUKU',
          image_url: primaryImage.url,
          storage_path: primaryImage.path,
          mobile_image_url: mobile?.url ?? null,
          mobile_storage_path: mobile?.path ?? null,
          link_url: trimmedLink || null,
          sort_order: nextOrder,
          is_active: true,
          created_by: auth.user?.id ?? null,
        });
        if (insErr) throw new Error(`Gagal menyimpan slide: ${insErr.message}`);
      } catch (error) {
        const uploadedPaths = [desktop?.path, mobile?.path].filter(Boolean) as string[];
        if (uploadedPaths.length) {
          const { error: cleanupError } = await supabase.storage.from(BUCKET).remove(uploadedPaths);
          if (cleanupError) console.warn('YUKU: file banner gagal dibersihkan setelah upload/database gagal', cleanupError);
        }
        throw error;
      }
      setTitle('');
      setLink('');
      setDesktopFile(null);
      setMobileFile(null);
    }, 'Slide baru berhasil ditambahkan ke Beranda.');
  };

  const saveHeroMode = async (mode: 'homepage' | 'slide') => {
    setSavingHeroMode(true);
    setError('');
    setMessage('');
    try {
      const { data, error: updateError } = await (supabase as any)
        .from('site_branding')
        .update({ hero_mode: mode, updated_at: new Date().toISOString() })
        .eq('id', true)
        .select('id');
      if (updateError) throw updateError;
      if (!data?.length) throw new Error('Pengaturan gagal disimpan. Pastikan akun memiliki akses Admin dan migrasi terbaru sudah dijalankan.');
      setHeroMode(mode);
      setMessage(mode === 'slide' ? 'Slide Hero dipilih. Kotak hero homepage versi lama di HP akan disembunyikan.' : 'Hero Homepage dipilih. Kotak homepage versi lama di HP akan ditampilkan kembali.');
    } catch (e: any) {
      setError(e?.message || 'Gagal menyimpan pilihan tampilan.');
    } finally {
      setSavingHeroMode(false);
    }
  };

  const toggleActive = (s: HeroSlideRow) =>
    run(async () => {
      const { error: err } = await supabase.from('hero_slides').update({ is_active: !s.is_active }).eq('id', s.id);
      if (err) throw new Error(err.message);
    }, s.is_active ? 'Slide disembunyikan dari Beranda.' : 'Slide ditampilkan di Beranda.');

  const move = (index: number, delta: number) => {
    const other = slides[index + delta];
    const current = slides[index];
    if (!other || !current) return;
    run(async () => {
      // Tukar urutan; jika nilainya sama, pakai indeks agar tetap bergeser.
      const a = index + delta;
      const b = index;
      const r1 = await supabase.from('hero_slides').update({ sort_order: a }).eq('id', current.id);
      const r2 = await supabase.from('hero_slides').update({ sort_order: b }).eq('id', other.id);
      if (r1.error || r2.error) throw new Error((r1.error || r2.error)!.message);
    }, 'Urutan slide diperbarui.');
  };

  const handleDelete = (s: HeroSlideRow) =>
    run(async () => {
      const paths = [s.storage_path, s.mobile_storage_path].filter(Boolean) as string[];
      // Keep the database row until Storage confirms removal; otherwise the slide remains recoverable.
      if (paths.length) {
        const { error: storageError } = await supabase.storage.from(BUCKET).remove(paths);
        if (storageError) throw new Error(`Gagal menghapus file slide: ${storageError.message}`);
      }
      const { error: err } = await supabase.from('hero_slides').delete().eq('id', s.id);
      if (err) {
        // Best-effort restoration is not safe here because Storage deletion has already succeeded.
        throw new Error(`File slide sudah dihapus, tetapi record database gagal dihapus: ${err.message}. Muat ulang dan periksa slide ini.`);
      }
      setConfirmDeleteId(null);
    }, 'Slide dihapus.');

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div>
          <h3 className="font-extrabold text-slate-900">Tampilan Hero Homepage</h3>
          <p className="text-xs text-slate-600">Pilih satu tampilan utama. Saat Slide Hero dipilih, kotak hero homepage versi lama di HP otomatis dimatikan, sehingga tidak ada dua kotak bertumpuk.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={savingHeroMode} onClick={() => saveHeroMode('homepage')} className={`rounded-xl border p-3 text-left transition ${heroMode === 'homepage' ? 'border-purple-700 bg-white ring-2 ring-purple-200' : 'border-slate-200 bg-white/70'}`}>
            <span className="block text-sm font-bold text-slate-900">Hero Homepage</span>
            <span className="mt-1 block text-xs text-slate-600">Pakai kotak homepage lama di HP.</span>
            {heroMode === 'homepage' && <span className="mt-2 inline-block text-[11px] font-bold text-purple-700">Sedang dipilih</span>}
          </button>
          <button type="button" disabled={savingHeroMode} onClick={() => saveHeroMode('slide')} className={`rounded-xl border p-3 text-left transition ${heroMode === 'slide' ? 'border-purple-700 bg-white ring-2 ring-purple-200' : 'border-slate-200 bg-white/70'}`}>
            <span className="block text-sm font-bold text-slate-900">Slide Hero / 3D Pop-Out</span>
            <span className="mt-1 block text-xs text-slate-600">Matikan kotak homepage lama di HP dan tampilkan Slide Hero.</span>
            {heroMode === 'slide' && <span className="mt-2 inline-block text-[11px] font-bold text-purple-700">Sedang dipilih</span>}
          </button>
        </div>
        {savingHeroMode && <p className="text-xs text-slate-500">Menyimpan pilihan…</p>}
      </section>

      {migrationMissing && (
        <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
          <strong>Tabel slide hero belum aktif.</strong> Jalankan{' '}
          <code className="font-mono">supabase/migrations/38_hero_slides.sql</code> di SQL Editor Supabase.
        </p>
      )}

      <form onSubmit={handleAdd} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div>
          <h3 className="font-extrabold text-slate-900 flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-purple-700" /> Upload Banner Beranda
          </h3>
          <p className="text-xs text-slate-500">
            Khusus untuk halaman Beranda. Banner Beranda memakai pengaturan dan penyimpanan terpisah dari Banner Jelajah. PNG transparan otomatis memakai efek 3D Pop-Out; JPG, WebP, dan PNG tanpa transparansi ditampilkan sebagai gambar normal. Unggah gambar desktop dan/atau mobile dengan rasio bebas; tampilan mobile akan membaca dimensi asli file dan menyesuaikan tinggi area secara otomatis tanpa memaksa gambar menjadi kotak atau memotongnya. Minimal pilih satu gambar; jika hanya mengunggah mobile, gambar itu juga dipakai sebagai cadangan desktop. Rasio 12:5 desktop dan 6:5 mobile hanya rekomendasi, bukan kewajiban.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold text-slate-700 space-y-1">
            Gambar Beranda desktop (opsional) — 1920×800 px (rasio 12:5). PNG transparan = 3D Pop-Out
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setDesktopFile(e.target.files?.[0] || null)}
              className="block w-full text-xs font-normal"
            />
          </label>
          <label className="block text-xs font-bold text-slate-700 space-y-1">
            Gambar Beranda mobile (opsional) — rasio bebas, otomatis mengikuti ukuran file. PNG transparan = 3D Pop-Out
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setMobileFile(e.target.files?.[0] || null)}
              className="block w-full text-xs font-normal"
            />
          </label>
        </div>

        {(desktopPreview || mobilePreview) && (
          <div className="grid grid-cols-2 gap-3">
            {desktopPreview && (
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold text-slate-600">Pratinjau desktop · 12:5</p>
                <img src={desktopPreview} alt="Pratinjau banner desktop" className="w-full aspect-[12/5] rounded-lg border border-slate-200 object-cover bg-slate-100" />
              </div>
            )}
            {mobilePreview && (
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold text-slate-600">Pratinjau mobile · 6:5</p>
                <img src={mobilePreview} alt="Pratinjau banner mobile" className="w-full max-h-64 rounded-lg border border-slate-200 object-contain bg-slate-100" />
              </div>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold text-slate-700 space-y-1">
            Judul (untuk aksesibilitas)
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              placeholder="Mis. Temukan Teman Terbaik di YUKU"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal"
            />
          </label>
          <label className="block text-xs font-bold text-slate-700 space-y-1">
            Tautan saat diklik (opsional)
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="/talent atau https://..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy || (!desktopFile && !mobileFile)}
          className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Terbitkan Slide
        </button>
      </form>

      {message && <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{message}</p>}
      {error && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-extrabold text-slate-900">
          Banner Beranda saat ini ({slides.filter((s) => s.is_active).length} aktif dari {slides.length})
        </h3>
        {loading ? (
          <p className="text-xs text-slate-500">Memuat…</p>
        ) : slides.length === 0 ? (
          <p className="text-xs text-slate-500">
            Belum ada slide. Beranda memakai hero bawaan sampai Anda menambahkan slide pertama.
          </p>
        ) : (
          <ul className="space-y-3">
            {slides.map((s, i) => (
              <li
                key={s.id}
                className={`flex flex-col sm:flex-row gap-3 rounded-xl border p-3 ${
                  s.is_active ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'
                }`}
              >
                <img src={s.image_url} alt={s.title} className="w-full sm:w-56 h-24 rounded-lg object-cover bg-slate-100" />
                <div className="flex-1 min-w-0 text-xs space-y-0.5">
                  <p className="font-bold text-slate-900 truncate">
                    {i + 1}. {s.title}
                  </p>
                  <p className="text-slate-500 truncate">{s.link_url || 'Tanpa tautan'}</p>
                  <p className="text-slate-500">
                    {s.mobile_image_url ? 'Ada versi mobile' : 'Tanpa versi mobile'} ·{' '}
                    {s.is_active ? 'Aktif' : 'Disembunyikan'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    disabled={busy || i === 0}
                    onClick={() => move(i, -1)}
                    aria-label="Geser ke atas"
                    className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || i === slides.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label="Geser ke bawah"
                    className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleActive(s)}
                    className="px-3 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {s.is_active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    {s.is_active ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                  {confirmDeleteId === s.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(s)}
                        className="px-3 h-9 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Ya, hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 h-9 rounded-lg bg-slate-100 text-xs font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(s.id)}
                      aria-label="Hapus slide"
                      className="w-9 h-9 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
