import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface AuditLogRow {
  id: string;
  admin_user_id: string;
  action_type: string;
  target_table: string;
  target_id: string;
  created_at: string;
}

interface ActorRow {
  id: string;
  email: string | null;
  full_name: string | null;
}

const PAGE_SIZE = 25;

const formatAction = (value: string) =>
  value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatTimestamp = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

export const AdminAuditLogPanel: React.FC = () => {
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [actors, setActors] = useState<Record<string, ActorRow>>({});
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actorWarning, setActorWarning] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setActorWarning(null);
    try {
      const from = (page - 1) * PAGE_SIZE;
      const { data, error: queryError, count } = await supabase
        .from('admin_audit_logs')
        .select('id,admin_user_id,action_type,target_table,target_id,created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (queryError) throw queryError;
      const auditRows = (data || []) as AuditLogRow[];
      setRows(auditRows);
      setTotal(count || 0);

      const actorIds = Array.from(new Set(auditRows.map((row) => row.admin_user_id)));
      if (actorIds.length > 0) {
        const { data: actorRows, error: actorError } = await supabase
          .from('users')
          .select('id,email,full_name')
          .in('id', actorIds);
        if (actorError) {
          setActors({});
          setActorWarning('Nama Admin tidak dapat dimuat. ID pelaku tetap ditampilkan.');
        } else {
          setActors(Object.fromEntries(((actorRows || []) as ActorRow[]).map((actor) => [actor.id, actor])));
        }
      } else {
        setActors({});
      }
    } catch (err: any) {
      setError(err?.message || 'Riwayat aktivitas gagal dimuat.');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-700">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Riwayat Aktivitas Admin</h3>
              <p className="text-xs text-slate-500">Jejak tindakan administratif yang tercatat di database.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
            Segarkan
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
          <p className="text-xs text-slate-500">Total catatan: <strong className="text-slate-800">{total.toLocaleString('id-ID')}</strong></p>
          <p className="text-[10px] text-slate-400">Halaman {page} dari {totalPages}</p>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {actorWarning && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{actorWarning}</p>}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">Memuat riwayat aktivitas...</div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">Belum ada catatan aktivitas pada halaman ini.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => {
            const actor = actors[row.admin_user_id];
            return (
              <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-extrabold text-slate-900">{formatAction(row.action_type)}</p>
                    <p className="mt-1 break-all text-[11px] text-slate-500">
                      {row.target_table} · {row.target_id}
                    </p>
                  </div>
                  <time className="shrink-0 text-[10px] text-slate-500">{formatTimestamp(row.created_at)}</time>
                </div>
                <div className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                  Pelaku: <strong className="font-semibold text-slate-800">{actor?.full_name || actor?.email || row.admin_user_id}</strong>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <button
          type="button"
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          disabled={loading || page <= 1}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-700 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" /> Sebelumnya
        </button>
        <span className="text-[11px] text-slate-500">{page} / {totalPages}</span>
        <button
          type="button"
          onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
          disabled={loading || page >= totalPages}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-700 disabled:opacity-40"
        >
          Berikutnya <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
