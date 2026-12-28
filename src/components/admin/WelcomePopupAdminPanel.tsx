import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, Save, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';

type PopupSettings = {
  welcome_popup_enabled: boolean;
  welcome_popup_image_path: string | null;
  welcome_popup_title: string;
  welcome_popup_description: string;
  welcome_popup_cta_text: string;
  welcome_popup_frequency: 'once' | 'daily' | 'every_open';
  welcome_popup_audience: 'new_install' | 'everyone';
  welcome_popup_platform: 'both' | 'android' | 'web';
  welcome_popup_starts_at: string | null;
  welcome_popup_ends_at: string | null;
};

const DEFAULTS: PopupSettings = {
  welcome_popup_enabled: false,
  welcome_popup_image_path: null,
  welcome_popup_title: 'Selamat datang di YUKU!',
  welcome_popup_description: 'Temukan teman aktivitas, komunitas, dan jasa profesional dalam satu aplikasi.',
  welcome_popup_cta_text: 'Mulai Jelajahi YUKU',
  welcome_popup_frequency: 'daily',
  welcome_popup_audience: 'new_install',
  welcome_popup_platform: 'both',
  welcome_popup_starts_at: null,
  welcome_popup_ends_at: null,
};
const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const label = 'block text-xs font-bold text-slate-700';

export const WelcomePopupAdminPanel: React.FC = () => {
  const [settings, setSettings] = useState<PopupSettings>(DEFAULTS);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const imageUrl = useMemo(() => preview || (settings.welcome_popup_image_path
    ? supabase.storage.from('branding').getPublicUrl(settings.welcome_popup_image_path).data.publicUrl
    : ''), [preview, settings.welcome_popup_image_path]);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error: loadError } = await (supabase as any).from('site_branding')
        .select('welcome_popup_enabled,welcome_popup_image_path,welcome_popup_title,welcome_popup_description,welcome_popup_cta_text,welcome_popup_frequency,welcome_popup_audience,welcome_popup_platform,welcome_popup_starts_at,welcome_popup_ends_at')
        .eq('id', true).maybeSingle();
      if (!active) return;
      if (loadError) setError('Pengaturan pop-up belum tersedia. Pastikan migrasi welcome popup sudah diterapkan.');
      else setSettings({ ...DEFAULTS, ...(data || {}) });
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const update = <K extends keyof PopupSettings>(key: K, value: PopupSettings[K]) =>
    setSettings(current => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true); setError(''); setMessage('');
    let uploadedPath: string | null = null;
    try {
      let next = { ...settings };
      if (file) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Gunakan gambar JPG, PNG, atau WebP.');
        if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 5 MB.');
        uploadedPath = `welcomePopup/${Date.now()}-${crypto.randomUUID()}.${file.name.split('.').pop() || 'webp'}`;
        const { error: uploadError } = await supabase.storage.from('branding').upload(uploadedPath, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
        if (uploadError) throw uploadError;
        next.welcome_popup_image_path = uploadedPath;
      }
      if (next.welcome_popup_enabled && !next.welcome_popup_image_path) throw new Error('Unggah gambar pop-up sebelum mengaktifkannya.');
      if (next.welcome_popup_starts_at && next.welcome_popup_ends_at &&
          new Date(next.welcome_popup_ends_at) <= new Date(next.welcome_popup_starts_at)) {
        throw new Error('Tanggal berakhir harus setelah tanggal mulai.');
      }
      next = { ...next, welcome_popup_updated_at: new Date().toISOString() } as PopupSettings & { welcome_popup_updated_at: string };
      const { data: auth } = await supabase.auth.getUser();
      const { data, error: saveError } = await (supabase as any).from('site_branding')
        .upsert({ id: true, ...next, updated_by: auth.user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'id' })
        .select('id');
      if (saveError) throw saveError;
      if (!data?.length) throw new Error('Akses ditolak. Pengaturan ini hanya dapat diubah Super Admin.');
      setSettings(next); setFile(null); setMessage('Pengaturan pop-up berhasil disimpan dan akan berlaku online.');
    } catch (e: any) {
      if (uploadedPath) await supabase.storage.from('branding').remove([uploadedPath]);
      setError(e?.message || 'Gagal menyimpan pengaturan pop-up.');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /></div>;

  return <div className="space-y-3">
    <div className="rounded-2xl border border-blue-100 bg-blue-50 p-3">
      <h2 className="text-base font-black text-slate-900">Pop-up Sambutan Pengguna</h2>
      <p className="mt-1 text-xs leading-relaxed text-slate-600">Atur gambar dan pesan sambutan yang muncul saat aplikasi pertama kali dibuka. Perubahan tidak memerlukan pembaruan APK.</p>
      <label className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-sm font-bold text-slate-800">
        Aktifkan pop-up
        <input type="checkbox" checked={settings.welcome_popup_enabled} onChange={e => update('welcome_popup_enabled', e.target.checked)} className="h-5 w-5 accent-blue-600" />
      </label>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
        <h3 className="text-sm font-extrabold text-slate-900">Konten pop-up</h3>
        <label className={label}>Gambar (JPG, PNG, WebP · maks. 5 MB)
          <input className={`${field} file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-blue-700`} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} />
        </label>
        {imageUrl && <img src={imageUrl} alt="Pratinjau pop-up YUKU" className="max-h-56 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain" />}
        <label className={label}>Judul<input className={field} maxLength={90} value={settings.welcome_popup_title} onChange={e => update('welcome_popup_title', e.target.value)} /></label>
        <label className={label}>Deskripsi<textarea className={field} rows={3} maxLength={240} value={settings.welcome_popup_description} onChange={e => update('welcome_popup_description', e.target.value)} /></label>
        <label className={label}>Teks tombol utama<input className={field} maxLength={40} value={settings.welcome_popup_cta_text} onChange={e => update('welcome_popup_cta_text', e.target.value)} /></label>
      </section>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-extrabold text-slate-900">Penayangan</h3>
        <label className={label}>Frekuensi tampil
          <select className={field} value={settings.welcome_popup_frequency} onChange={e => update('welcome_popup_frequency', e.target.value as PopupSettings['welcome_popup_frequency'])}>
            <option value="once">Sekali saja</option><option value="daily">Maksimal sekali sehari</option><option value="every_open">Setiap aplikasi dibuka</option>
          </select>
        </label>
        <label className={label}>Siapa yang melihat
          <select className={field} value={settings.welcome_popup_audience} onChange={e => update('welcome_popup_audience', e.target.value as PopupSettings['welcome_popup_audience'])}>
            <option value="new_install">Pengguna baru / instalasi baru</option><option value="everyone">Semua pengguna (saat periode aktif)</option>
          </select>
        </label>
        <label className={label}>Platform
          <select className={field} value={settings.welcome_popup_platform} onChange={e => update('welcome_popup_platform', e.target.value as PopupSettings['welcome_popup_platform'])}>
            <option value="both">Android dan web mobile</option><option value="android">Android saja</option><option value="web">Web saja</option>
          </select>
        </label>
        <label className={label}>Mulai tayang (opsional)<input className={field} type="datetime-local" value={settings.welcome_popup_starts_at ? new Date(settings.welcome_popup_starts_at).toISOString().slice(0,16) : ''} onChange={e => update('welcome_popup_starts_at', e.target.value ? new Date(e.target.value).toISOString() : null)} /></label>
        <label className={label}>Akhir tayang (opsional)<input className={field} type="datetime-local" value={settings.welcome_popup_ends_at ? new Date(settings.welcome_popup_ends_at).toISOString().slice(0,16) : ''} onChange={e => update('welcome_popup_ends_at', e.target.value ? new Date(e.target.value).toISOString() : null)} /></label>
        <div className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600"><Eye className="mr-1 inline h-4 w-4" />Pengguna menutup pop-up dengan tombol X atau “Mungkin Nanti”. Pilihan mereka disimpan di perangkat agar tidak terus muncul.</div>
      </section>
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{message}</p>}
    <button type="button" onClick={save} disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Simpan Pengaturan Pop-up
    </button>
  </div>;
};
