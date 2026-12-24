import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Send, X, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type MessageRow = { id: string; booking_id: string; sender_id: string; message: string; is_read: boolean; created_at: string };

interface Props { bookingId: string; bookingCode: string; partnerLabel: string; status: string; }

const READABLE = new Set(['paid_held_in_escrow','confirmed_by_talent','in_progress','completed','disputed_hold']);
const SENDABLE = new Set(['paid_held_in_escrow','confirmed_by_talent','in_progress']);

export const ProfessionalBookingChat: React.FC<Props> = ({ bookingId, bookingCode, partnerLabel, status }) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const canRead = READABLE.has(status);
  const canSend = SENDABLE.has(status);

  const load = useCallback(async () => {
    if (!user || !canRead) { setMessages([]); return; }
    setLoading(true); setError('');
    try {
      const { data, error: queryError } = await (supabase as any)
        .from('booking_messages')
        .select('id,booking_id,sender_id,message,is_read,created_at')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true })
        .limit(300);
      if (queryError) throw queryError;
      const rows = (data || []) as MessageRow[];
      setMessages(rows);
      const unreadIds = rows.filter((row) => row.sender_id !== user.id && !row.is_read).map((row) => row.id);
      if (unreadIds.length) {
        const { error: readError } = await (supabase as any)
          .from('booking_messages')
          .update({ is_read: true })
          .in('id', unreadIds);
        if (readError) throw readError;
        setMessages((current) => current.map((row) => unreadIds.includes(row.id) ? { ...row, is_read: true } : row));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Percakapan belum dapat dimuat.');
    } finally { setLoading(false); }
  }, [user?.id, bookingId, canRead]);

  useEffect(() => {
    if (!open) return;
    void load();
    const channel = supabase.channel(`professional-booking-chat-${bookingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_messages', filter: `booking_id=eq.${bookingId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [open, bookingId, load]);

  const send = async () => {
    const message = draft.trim();
    if (!user || !canSend || !message || message.length > 4000 || sending) return;
    setSending(true); setError('');
    try {
      const { error: insertError } = await (supabase as any).from('booking_messages')
        .insert({ booking_id: bookingId, sender_id: user.id, message });
      if (insertError) throw insertError;
      setDraft('');
      await load();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Pesan belum berhasil dikirim.');
    } finally { setSending(false); }
  };

  if (!canRead) return null;
  return <>
    <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-violet-200 px-3 py-2 text-[11px] font-bold text-violet-800 hover:bg-violet-50">
      <MessageSquare className="h-4 w-4" /> Chat {partnerLabel}
    </button>
    {open && <div className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Chat booking ${bookingCode}`}>
      <section className="flex h-[min(82dvh,680px)] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div><p className="text-sm font-extrabold text-slate-900">Chat booking Professional</p><p className="mt-0.5 text-[10px] text-slate-500">{partnerLabel} · {bookingCode}</p></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Tutup chat" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3">
          {loading && messages.length===0 && <div className="flex justify-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin"/></div>}
          {!loading && messages.length===0 && <p className="py-8 text-center text-xs text-slate-500">Belum ada pesan. Gunakan chat ini untuk membahas pesanan.</p>}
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
            <textarea value={draft} onChange={(event)=>setDraft(event.target.value)} maxLength={4000} rows={2} placeholder="Tulis pesan…" className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-violet-400"/>
            <button type="button" disabled={!draft.trim() || sending} onClick={()=>void send()} aria-label="Kirim pesan" className="rounded-xl bg-violet-700 p-3 text-white disabled:opacity-40">{sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}</button>
          </div> : <p className="text-center text-[10px] text-slate-500">Booking ini hanya dapat dibaca melalui chat.</p>}
          <button type="button" onClick={()=>void load()} className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500"><RefreshCw className="h-3 w-3"/> Perbarui pesan</button>
        </div>
      </section>
    </div>}
  </>;
};
