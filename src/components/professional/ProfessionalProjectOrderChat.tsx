import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Send, X, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type ProjectOrderMessage = {
  id: string;
  project_order_id: string;
  sender_id: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

interface Props {
  orderId: string;
  partnerName: string;
  orderStatus: string;
}

const READABLE_STATUSES = new Set([
  'in_progress', 'customer_review', 'admin_review_required',
  'completion_review', 'disputed_hold', 'completed', 'cancelled', 'refunded', 'partially_refunded',
]);
const SENDABLE_STATUSES = new Set([
  'in_progress', 'customer_review', 'admin_review_required',
  'completion_review', 'disputed_hold',
]);

export const ProfessionalProjectOrderChat: React.FC<Props> = ({ orderId, partnerName, orderStatus }) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ProjectOrderMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const canRead = READABLE_STATUSES.has(orderStatus);
  const canSend = SENDABLE_STATUSES.has(orderStatus);

  const loadMessages = useCallback(async () => {
    if (!user || !canRead) { setMessages([]); return; }
    setLoading(true);
    setError('');
    try {
      const { data, error: queryError } = await (supabase as any)
        .from('professional_project_order_messages')
        .select('id,project_order_id,sender_id,message,is_read,created_at')
        .eq('project_order_id', orderId)
        .order('created_at', { ascending: true })
        .limit(300);
      if (queryError) throw queryError;
      const rows = (data || []) as ProjectOrderMessage[];
      setMessages(rows);
      const unreadIds = rows.filter((row) => row.sender_id !== user.id && !row.is_read).map((row) => row.id);
      if (unreadIds.length) {
        const { error: readError } = await (supabase as any)
          .from('professional_project_order_messages')
          .update({ is_read: true })
          .in('id', unreadIds);
        if (readError) throw readError;
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Percakapan belum dapat dimuat.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, orderId, canRead]);

  useEffect(() => {
    if (!open) return;
    void loadMessages();
    const channel = supabase
      .channel(`professional-project-chat-${orderId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'professional_project_order_messages',
        filter: `project_order_id=eq.${orderId}`,
      }, () => { void loadMessages(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [open, orderId, loadMessages]);

  const sendMessage = async () => {
    const message = draft.trim();
    if (!user || !canSend || !message || sending || message.length > 4000) return;
    setSending(true);
    setError('');
    try {
      const { error: insertError } = await (supabase as any)
        .from('professional_project_order_messages')
        .insert({ project_order_id: orderId, sender_id: user.id, message });
      if (insertError) throw insertError;
      setDraft('');
      await loadMessages();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Pesan belum berhasil dikirim.');
    } finally {
      setSending(false);
    }
  };

  if (!canRead) return null;

  return <>
    <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-violet-200 px-3 py-2 text-[11px] font-bold text-violet-800 hover:bg-violet-50">
      <MessageSquare className="h-4 w-4" /> Chat {partnerName}
    </button>
    {open && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Chat pesanan proyek dengan ${partnerName}`}>
      <section className="flex h-[min(82dvh,680px)] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div><p className="text-sm font-extrabold text-slate-900">Chat pesanan proyek</p><p className="mt-0.5 text-[10px] text-slate-500">{partnerName} · Proyek {orderId.slice(0,8).toUpperCase()}</p></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Tutup chat" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3">
          {loading && messages.length===0 && <div className="flex justify-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin"/></div>}
          {!loading && messages.length===0 && <p className="py-8 text-center text-xs text-slate-500">Belum ada pesan. Mulai percakapan untuk membahas ruang lingkup dan hasil proyek.</p>}
          {messages.map((item) => {
            const mine = item.sender_id === user?.id;
            return <div key={item.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[86%] rounded-2xl px-3 py-2 ${mine ? 'rounded-br-sm bg-violet-700 text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'}`}>
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{item.message}</p>
                <p className={`mt-1 text-[9px] ${mine ? 'text-violet-100' : 'text-slate-400'}`}>{new Date(item.created_at).toLocaleString('id-ID',{dateStyle:'short',timeStyle:'short'})}{mine && item.is_read ? ' · Dibaca' : ''}</p>
              </div>
            </div>;
          })}
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">{error}</p>}
        </div>
        <div className="border-t border-slate-100 bg-white p-3">
          {canSend ? <div className="flex items-end gap-2">
            <textarea value={draft} onChange={(event)=>setDraft(event.target.value)} maxLength={4000} rows={2} placeholder="Tulis pesan tentang proyek…" className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-violet-400"/>
            <button type="button" disabled={!draft.trim() || sending} onClick={()=>void sendMessage()} aria-label="Kirim pesan" className="rounded-xl bg-violet-700 p-3 text-white disabled:opacity-40">{sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}</button>
          </div> : <p className="text-center text-[10px] text-slate-500">Pesanan telah ditutup. Percakapan hanya dapat dibaca.</p>}
          <button type="button" onClick={()=>void loadMessages()} className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500"><RefreshCw className="h-3 w-3"/> Perbarui pesan</button>
        </div>
      </section>
    </div>}
  </>;
};
