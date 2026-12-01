import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Save, Tag, ToggleLeft, ToggleRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface ActivityCategoryRow {
  id: string;
  title: string;
  description: string;
  icon_name: string;
  examples: string[];
  is_online_available: boolean;
  is_offline_available: boolean;
  is_active: boolean;
}

const emptyForm = {
  title: '',
  description: '',
  icon_name: 'Users',
  examples: '',
  is_online_available: false,
  is_offline_available: true,
};

const slugify = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 48);

export const ActivityCategoryAdminPanel: React.FC = () => {
  const [categories, setCategories] = useState<ActivityCategoryRow[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: queryError } = await supabase
      .from('activity_categories')
      .select('id,title,description,icon_name,examples,is_online_available,is_offline_available,is_active')
      .order('title', { ascending: true });
    if (queryError) {
      setError('Gagal memuat kategori: ' + queryError.message);
      setCategories([]);
    } else {
      setCategories((data || []) as ActivityCategoryRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void loadCategories(); }, [loadCategories]);

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const editCategory = (category: ActivityCategoryRow) => {
    setEditingId(category.id);
    setForm({
      title: category.title,
      description: category.description || '',
      icon_name: category.icon_name || 'Users',
      examples: (category.examples || []).join(', '),
      is_online_available: category.is_online_available,
      is_offline_available: category.is_offline_available,
    });
    setSuccess(null);
    setError(null);
  };

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const title = form.title.trim();
    const description = form.description.trim();
    const examples = form.examples.split(',').map((item) => item.trim()).filter(Boolean);
    if (title.length < 3 || title.length > 60) {
      setError('Nama kategori harus 3–60 karakter.');
      return;
    }
    if (description.length < 10 || description.length > 300) {
      setError('Deskripsi kategori harus 10–300 karakter.');
      return;
    }
    if (!form.is_online_available && !form.is_offline_available) {
      setError('Pilih minimal satu mode layanan: Online atau Offline (IRL).');
      return;
    }
    if (examples.length > 8) {
      setError('Maksimal 8 contoh aktivitas.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    const payload = {
      title,
      description,
      icon_name: form.icon_name.trim() || 'Users',
      examples,
      is_online_available: form.is_online_available,
      is_offline_available: form.is_offline_available,
    };

    let saveError: { message: string } | null = null;
    if (editingId) {
      const { error: updateError } = await supabase.from('activity_categories').update(payload).eq('id', editingId);
      saveError = updateError;
    } else {
      const baseId = slugify(title) || 'kategori-aktivitas';
      let id = baseId;
      let suffix = 2;
      while (categories.some((category) => category.id === id)) {
        id = baseId + '-' + suffix;
        suffix += 1;
      }
      const { error: insertError } = await supabase.from('activity_categories').insert({ id, ...payload, is_active: true });
      saveError = insertError;
    }

    if (saveError) {
      setError('Gagal menyimpan kategori: ' + saveError.message);
    } else {
      setSuccess(editingId ? 'Kategori berhasil diperbarui.' : 'Kategori baru berhasil ditambahkan.');
      resetForm();
      await loadCategories();
    }
    setSaving(false);
  };

  const toggleCategory = async (category: ActivityCategoryRow) => {
    setError(null);
    setSuccess(null);
    const { error: updateError } = await supabase
      .from('activity_categories')
      .update({ is_active: !category.is_active })
      .eq('id', category.id);
    if (updateError) {
      setError('Gagal mengubah status kategori: ' + updateError.message);
      return;
    }
    setSuccess(category.is_active ? 'Kategori dinonaktifkan. Riwayat dan layanan lama tetap tersimpan.' : 'Kategori diaktifkan kembali.');
    await loadCategories();
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">Kategori Teman Aktivitas</h3>
            <p className="mt-1 text-xs text-slate-500">Kelola kategori yang dipilih Talent dan ditampilkan kepada Member. Menonaktifkan kategori tidak menghapus layanan atau riwayat booking.</p>
          </div>
          <button type="button" onClick={() => void loadCategories()} disabled={loading} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-purple-200 px-3 text-xs font-bold text-purple-800 disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat ulang
          </button>
        </div>
        {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
        {success && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{success}</p>}
        <form onSubmit={saveCategory} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            Nama kategori
            <input required minLength={3} maxLength={60} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Jalan-Jalan & Wisata" className="min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-purple-500" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            Nama ikon
            <input value={form.icon_name} onChange={(e) => setForm({ ...form, icon_name: e.target.value })} placeholder="Users" className="min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-purple-500" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700 sm:col-span-2">
            Deskripsi
            <textarea required minLength={10} maxLength={300} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Jelaskan jenis pendampingan yang termasuk dalam kategori ini." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-purple-500" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700 sm:col-span-2">
            Contoh aktivitas (pisahkan dengan koma)
            <input value={form.examples} onChange={(e) => setForm({ ...form, examples: e.target.value })} placeholder="City walk, wisata santai, rekreasi" className="min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-purple-500" />
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="text-xs font-semibold text-slate-700">Mode layanan yang tersedia</legend>
            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_online_available} onChange={(e) => setForm({ ...form, is_online_available: e.target.checked })} /> Online</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_offline_available} onChange={(e) => setForm({ ...form, is_offline_available: e.target.checked })} /> Offline (IRL)</label>
            </div>
            {!form.is_online_available && !form.is_offline_available && <p role="alert" className="text-[11px] text-rose-600">Pilih minimal satu mode layanan.</p>}
            <p className="text-[11px] text-slate-500">Pilih Online, Offline (IRL), atau keduanya. Talent dan Member hanya akan melihat mode yang tersedia.</p>
          </fieldset>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#6C1DC9] px-4 text-xs font-bold text-white disabled:opacity-50">
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editingId ? 'Simpan perubahan' : 'Tambah kategori'}
            </button>
            {editingId && <button type="button" onClick={resetForm} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-700">Batal</button>}
          </div>
        </form>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">Daftar kategori</h3>
          <span className="text-xs text-slate-500">{categories.filter((category) => category.is_active).length} aktif · {categories.length} total</span>
        </div>
        {loading ? <div className="rounded-xl bg-white p-6 text-center text-xs text-slate-500">Memuat kategori...</div> : categories.map((category) => (
          <article key={category.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Tag className="h-4 w-4 text-purple-700" />
                <span className="text-sm font-bold text-slate-900">{category.title}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${category.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{category.is_active ? 'Aktif' : 'Nonaktif'}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{category.description}</p>
              <p className="mt-1 text-[10px] text-slate-400">ID: {category.id} · {category.is_online_available && category.is_offline_available ? 'Online & Offline (IRL)' : category.is_online_available ? 'Online' : category.is_offline_available ? 'Offline (IRL)' : 'Tidak tersedia'}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={() => editCategory(category)} className="min-h-9 rounded-lg border border-purple-200 px-3 text-xs font-bold text-purple-800">Edit</button>
              <button type="button" onClick={() => void toggleCategory(category)} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-xs font-bold ${category.is_active ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-800'}`}>
                {category.is_active ? <ToggleLeft className="h-4 w-4" /> : <ToggleRight className="h-4 w-4" />}
                {category.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
};
