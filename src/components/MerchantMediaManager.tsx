import React, { useCallback, useEffect, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

type MediaType = 'logo' | 'cover' | 'gallery';
type LocationOption = { id: string; location_name: string };
type MediaRow = { id: string; location_id: string | null; storage_path: string; media_type: MediaType; alt_text: string | null; signedUrl?: string };

interface Props {
  businessId: string;
  userId: string;
  role: string;
  membershipStatus: string;
  locations: LocationOption[];
}
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-600';
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-purple-400';

export const MerchantMediaManager: React.FC<Props> = ({ businessId, userId, role, membershipStatus, locations }) => {
  const [items, setItems] = useState<MediaRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<MediaType>('gallery');
  const [locationId, setLocationId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const canManage = ['owner', 'manager'].includes(role) && membershipStatus === 'active';

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    const result = await supabase.from('merchant_media')
      .select('id,location_id,storage_path,media_type,alt_text')
      .eq('business_id', businessId).order('created_at', { ascending: false }).limit(60);
    if (result.error) {
      setError('Galeri foto belum dapat dimuat. Coba muat ulang halaman.');
      setItems([]);
      setLoading(false);
      return;
    }
    const rows = (result.data || []) as MediaRow[];
    const withUrls = await Promise.all(rows.map(async (row) => {
      const signed = await supabase.storage.from('merchant-media').createSignedUrl(row.storage_path, 3600);
      return { ...row, signedUrl: signed.data?.signedUrl };
    }));
    setItems(withUrls);
    setLoading(false);
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  const upload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    const form = event.currentTarget;
    const input = form.elements.namedItem('merchant-media-file') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) { setError('Pilih foto terlebih dahulu.'); return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Format foto harus JPG, PNG, atau WebP.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Ukuran foto maksimal 5 MB.'); return; }
    if (kind === 'gallery' && !locationId) { setError('Pilih lokasi untuk foto galeri.'); return; }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = businessId + '/' + kind + '/' + crypto.randomUUID() + '.' + ext;
    setSaving(true); setError(''); setSuccess('');
    try {
      const uploaded = await supabase.storage.from('merchant-media').upload(path, file, { contentType: file.type, upsert: false });
      if (uploaded.error) throw uploaded.error;
      const inserted = await supabase.from('merchant_media').insert({
        business_id: businessId, location_id: kind === 'gallery' ? locationId : null,
        storage_path: path, media_type: kind, alt_text: file.name.replace(/\.[^.]+$/, '').slice(0, 160), created_by: userId,
      });
      if (inserted.error) {
        await supabase.storage.from('merchant-media').remove([path]);
        throw inserted.error;
      }
      setSuccess('Foto berhasil diunggah.');
      form.reset();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Foto gagal diunggah. Periksa koneksi dan akses akun.');
    } finally { setSaving(false); }
  };

  const remove = async (item: MediaRow) => {
    if (!canManage || !window.confirm('Hapus foto ini dari galeri bisnis?')) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      const deleted = await supabase.from('merchant_media').delete().eq('id', item.id).eq('business_id', businessId);
      if (deleted.error) throw deleted.error;
      const file = await supabase.storage.from('merchant-media').remove([item.storage_path]);
      if (file.error) console.warn('YUKU: file foto perlu pembersihan manual.', file.error);
      setSuccess('Foto berhasil dihapus.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Foto belum berhasil dihapus.');
    } finally { setSaving(false); }
  };

  return <section className="rounded-2xl border border-[#E7E7EB] bg-white p-5 shadow-sm">
    <div className="mb-4 flex items-center gap-3"><ImagePlus className="h-5 w-5 text-[#53169D]" /><div><h2 className="text-base font-extrabold text-slate-900">Foto bisnis & lokasi</h2><p className="mt-1 text-[11px] text-slate-500">Logo, sampul, dan galeri lokasi · JPG, PNG, WebP · Maksimal 5 MB.</p></div></div>
    {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
    {success && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{success}</p>}
    {canManage ? <form onSubmit={upload} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
      <label><span className={labelClass}>Jenis foto</span><select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as MediaType)}><option value="logo">Logo bisnis</option><option value="cover">Foto sampul</option><option value="gallery">Galeri lokasi</option></select></label>
      {kind === 'gallery' && <label><span className={labelClass}>Lokasi</span><select className={inputClass} value={locationId} onChange={(e) => setLocationId(e.target.value)} required><option value="">Pilih lokasi</option>{locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.location_name}</option>)}</select></label>}
      <label className="sm:col-span-2"><span className={labelClass}>Pilih foto</span><input name="merchant-media-file" type="file" accept="image/jpeg,image/png,image/webp" required className={inputClass} /></label>
      <button type="submit" disabled={saving || (kind === 'gallery' && locations.length === 0)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-purple-800 px-4 py-3 text-xs font-bold text-white disabled:opacity-50 sm:col-span-2"><ImagePlus className="h-4 w-4" />{saving ? 'Mengunggah...' : 'Unggah Foto'}</button>
      {kind === 'gallery' && locations.length === 0 && <p className="text-[10px] text-amber-700 sm:col-span-2">Tambahkan lokasi usaha terlebih dahulu.</p>}
    </form> : <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">Hanya Owner dan Manager aktif yang dapat mengelola foto.</p>}
    {loading ? <p className="mt-4 text-xs text-slate-500">Memuat foto...</p> : items.length ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{items.map((item) => <div key={item.id} className="overflow-hidden rounded-xl border border-slate-200">
      {item.signedUrl ? <img src={item.signedUrl} alt={item.alt_text || 'Foto Mitra YUKU'} className="h-32 w-full object-cover" loading="lazy" /> : <div className="flex h-32 items-center justify-center bg-slate-100 text-xs text-slate-500">Foto tidak tersedia</div>}
      <div className="p-2"><p className="text-[10px] font-bold text-slate-800">{item.media_type === 'logo' ? 'Logo bisnis' : item.media_type === 'cover' ? 'Foto sampul' : 'Galeri lokasi'}</p><p className="mt-1 truncate text-[9px] text-slate-500">{locations.find((loc) => loc.id === item.location_id)?.location_name || 'Profil bisnis'}</p>{canManage && <button type="button" onClick={() => void remove(item)} disabled={saving} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[10px] font-bold text-rose-700 disabled:opacity-50"><Trash2 className="h-3 w-3" /> Hapus</button>}</div>
    </div>)}</div> : <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada foto bisnis atau lokasi.</p>}
    <p className="mt-3 text-[10px] leading-5 text-slate-500">Foto disimpan secara privat dan dapat diakses oleh anggota bisnis yang berwenang. Penayangan kepada pengunjung memerlukan proses publikasi tersendiri.</p>
  </section>;
};
