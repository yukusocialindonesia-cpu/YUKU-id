import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock3, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type FixedOrderSchedule = { pricing_unit: 'per_session' | 'per_hour' | 'per_day'; units: number; rate_amount: number; start_at: string; end_at: string; timezone: string; };
type ProjectOrder = {
  fixed_order?: FixedOrderSchedule | null;
  id: string; customer_id: string; customer_brief: string; agreed_amount: number;
  project_deliverables: string[]; included_revisions: number; acceptance_criteria: string | null;
  status: string; customer_response_deadline: string | null;
  payment: { id: string; status: string; amount: number; admin_note?: string | null } | null;
  latest_deliverable: { id: string; version: number; provider_note: string; evidence_paths: string[]; status: string; customer_feedback: string | null; submitted_at: string } | null;
};

export const ProfessionalProjectCustomerOrders: React.FC = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<ProjectOrder[]>([]);
  const [qris, setQris] = useState<any>(null);
  const [files, setFiles] = useState<Record<string,File | null>>({});
  const [references, setReferences] = useState<Record<string,string>>({});
  const [feedback, setFeedback] = useState<Record<string,string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setOrders([]); setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const { data, error: ordersError } = await (supabase as any).rpc('get_my_professional_project_orders');
      if (ordersError) throw ordersError;
      const rows = Array.isArray(data) ? data : [];
      setOrders(rows.filter((row: ProjectOrder) => row.customer_id === user.id));

      // QRIS is an optional payment capability: a settings read failure must not
      // hide the customer's existing orders or project history.
      const { data: qrisData, error: qrisError } = await (supabase as any)
        .from('qris_payment_settings')
        .select('is_active,image_path,merchant_name,instructions')
        .eq('id', true)
        .maybeSingle();
      if (qrisError) {
        console.warn('Professional project orders loaded without QRIS settings:', qrisError);
        setQris(null);
      } else {
        setQris(qrisData);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pesanan proyek belum dapat dimuat.');
    } finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    window.addEventListener('yuku-professional-project-orders-refresh', refresh);
    return () => window.removeEventListener('yuku-professional-project-orders-refresh', refresh);
  }, [load]);

  const startPayment = async (order: ProjectOrder) => {
    setBusyId(order.id); setError(''); setMessage('');
    try {
      const { error } = await (supabase as any).rpc('create_professional_project_order_payment', { p_project_order_id: order.id });
      if (error) throw error;
      setMessage('Instruksi pembayaran berhasil disiapkan.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Pembayaran belum dapat dimulai.'); }
    finally { setBusyId(null); }
  };

  const submitProof = async (order: ProjectOrder) => {
    if (!user || !order.payment || busyId) return;
    const file = files[order.id];
    if (!file) { setError('Pilih bukti pembayaran terlebih dahulu.'); return; }
    if (file.size > 10 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)) {
      setError('Bukti harus JPG, PNG, WebP, atau PDF maksimal 10 MB.'); return;
    }
    setBusyId(order.id); setError(''); setMessage('');
    const path = user.id + '/' + crypto.randomUUID() + '-' + file.name.replace(/[^A-Za-z0-9._-]/g,'_').slice(-100);
    try {
      const { error: uploadError } = await supabase.storage.from('professional-project-payment-proofs').upload(path,file,{upsert:false,contentType:file.type});
      if (uploadError) throw uploadError;
      const { error: submitError } = await (supabase as any).rpc('submit_professional_project_order_payment_proof',{
        p_payment_id:order.payment.id,p_proof_storage_path:path,
        p_transfer_reference:references[order.id]?.trim() || null,p_customer_message:null,
      });
      if (submitError) {
        await supabase.storage.from('professional-project-payment-proofs').remove([path]);
        throw submitError;
      }
      setFiles((current)=>({...current,[order.id]:null}));
      setMessage('Bukti pembayaran terkirim. Pesanan belum dianggap lunas sampai Finance menyetujuinya.');
      await load();
    } catch(e) { setError(e instanceof Error ? e.message : 'Bukti pembayaran gagal dikirim.'); }
    finally { setBusyId(null); }
  };

  const decide = async (order: ProjectOrder, decision: 'accept' | 'request_revision') => {
    if (!order.latest_deliverable || busyId) return;
    const note = feedback[order.id] || '';
    if (decision === 'request_revision' && note.trim().length < 5) { setError('Tuliskan catatan revisi minimal 5 karakter.'); return; }
    setBusyId(order.id); setError(''); setMessage('');
    try {
      const { error } = await (supabase as any).rpc('customer_decide_professional_project_order_deliverable',{
        p_deliverable_id:order.latest_deliverable.id,p_decision:decision,p_feedback:note.trim() || null,
      });
      if (error) throw error;
      setMessage(decision === 'accept'
        ? 'Hasil diterima dan diteruskan ke pemeriksaan Finance. Dana tetap ditahan sampai Finance memutuskan.'
        : 'Permintaan revisi terkirim ke penyedia.');
      await load();
    } catch(e) { setError(e instanceof Error ? e.message : 'Keputusan belum berhasil dikirim.'); }
    finally { setBusyId(null); }
  };

  const statusLabel = (status: string) => ({
    awaiting_payment_activation:'Menunggu pembayaran', payment_pending:'Menunggu pembayaran',
    in_progress:'Sedang dikerjakan', customer_review:'Menunggu keputusan Anda',
    admin_review_required:'Pemeriksaan Admin', completion_review:'Pemeriksaan Finance',
    disputed_hold:'Dana ditahan · pemeriksaan sengketa', completed:'Selesai',
    cancelled:'Dibatalkan', refunded:'Dikembalikan', partially_refunded:'Refund sebagian dikirim',
  }[status] || status);

  if (loading) return <section className="rounded-2xl border border-slate-100 bg-white p-4 text-xs text-slate-500">Memuat pesanan proyek Profesional…</section>;
  if (orders.length === 0 && !error) return null;

  return <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
    <h2 className="text-sm font-extrabold text-slate-900">Pesanan Jasa Profesional</h2>
    <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Pembayaran QRIS diverifikasi Finance. Penyedia mengirim hasil layanan; Anda dapat menerima atau meminta revisi. Dana tidak otomatis dicairkan.</p>
    {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-800"><AlertCircle className="mr-1 inline h-3.5 w-3.5"/>{error}</p>}
    {message && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[10px] text-emerald-800">{message}</p>}
    <div className="mt-3 space-y-3">{orders.map((order)=> {
      const paymentStatus=order.payment?.status || 'unpaid';
      const canStart=['awaiting_payment_activation','payment_pending'].includes(order.status) && !order.payment;
      const showQris=Boolean(order.payment && ['awaiting_proof','rejected'].includes(paymentStatus));
      const imageUrl=qris?.image_path ? supabase.storage.from('qris-payment-display').getPublicUrl(qris.image_path).data.publicUrl : '';
      const latest=order.latest_deliverable;
      const deadline=order.customer_response_deadline ? new Date(order.customer_response_deadline) : null;
      const expired=deadline ? deadline.getTime()<=Date.now() : false;
      return <article key={order.id} className="rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-900">{order.fixed_order ? 'Layanan ' + (order.fixed_order.pricing_unit === 'per_hour' ? 'per jam' : order.fixed_order.pricing_unit === 'per_session' ? 'per sesi' : 'per hari') : 'Proyek'} · {order.id.slice(0,8).toUpperCase()}</p><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{statusLabel(order.status)}</span></div>
        <p className="mt-2 whitespace-pre-wrap text-[11px] text-slate-600">{order.customer_brief}</p>
        {order.fixed_order && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-600">Jadwal: {new Date(order.fixed_order.start_at).toLocaleString('id-ID', { timeZone: order.fixed_order.timezone, dateStyle: 'medium', timeStyle: 'short' })} – {new Date(order.fixed_order.end_at).toLocaleString('id-ID', { timeZone: order.fixed_order.timezone, timeStyle: 'short' })} ({order.fixed_order.timezone.replace('Asia/','')}) · {order.fixed_order.units} {order.fixed_order.pricing_unit === 'per_hour' ? 'jam' : order.fixed_order.pricing_unit === 'per_session' ? 'sesi' : 'hari'}</p>}

        <p className="mt-2 text-sm font-extrabold text-violet-900">Rp {Number(order.agreed_amount).toLocaleString('id-ID')}</p>
        {order.project_deliverables?.length>0 && <ul className="mt-2 list-disc pl-5 text-[10px] text-slate-600">{order.project_deliverables.map((item,index)=><li key={index}>{item}</li>)}</ul>}
        {order.acceptance_criteria && <p className="mt-2 text-[10px] text-slate-500">Kriteria penerimaan: {order.acceptance_criteria}</p>}
        {canStart && <button type="button" disabled={busyId===order.id || !qris?.is_active || !qris?.image_path} onClick={()=>void startPayment(order)} className="mt-3 w-full rounded-lg bg-[#6819C8] px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busyId===order.id?'Menyiapkan…':!qris?.is_active || !qris?.image_path?'QRIS belum tersedia':'Lanjutkan pembayaran QRIS'}</button>}
        {showQris && <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
          {paymentStatus==='rejected' && <p className="text-[10px] text-rose-700">Bukti sebelumnya ditolak: {order.payment?.admin_note || 'Silakan unggah bukti yang benar.'}</p>}
          {qris?.is_active && imageUrl ? <div className="flex flex-col items-center gap-2"><img src={imageUrl} alt="QRIS YUKU" className="w-full max-w-[230px] rounded-lg object-contain"/>{qris.merchant_name && <p className="text-xs font-bold text-slate-700">{qris.merchant_name}</p>}<p className="text-xl font-black text-violet-900">Rp {Number(order.agreed_amount).toLocaleString('id-ID')}</p>{qris.instructions && <p className="text-center text-[10px] text-slate-500">{qris.instructions}</p>}</div> : <p className="text-[10px] text-amber-800">QRIS belum tersedia. Hubungi Admin YUKU.</p>}
          <label className="block text-[10px] font-bold text-slate-700">Bukti pembayaran (JPG/PNG/WebP/PDF, maksimal 10 MB)<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e)=>setFiles((current)=>({...current,[order.id]:e.target.files?.[0] || null}))} className="mt-2 block w-full text-[10px]"/></label>
          <label className="block text-[10px] font-bold text-slate-700">Nomor referensi (opsional)<input value={references[order.id] || ''} onChange={(e)=>setReferences((current)=>({...current,[order.id]:e.target.value}))} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"/></label>
          <button type="button" disabled={busyId===order.id || !files[order.id] || !qris?.is_active || !imageUrl} onClick={()=>void submitProof(order)} className="w-full rounded-lg bg-[#6819C8] px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busyId===order.id?'Mengirim…':'Kirim bukti pembayaran'}</button>
          <p className="text-[10px] text-slate-500">Bukti belum dianggap lunas sampai Finance memeriksa dan menyetujui pembayaran.</p>
        </div>}
        {paymentStatus==='pending_review' && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-[10px] text-amber-900"><Clock3 className="mr-1 inline h-3.5 w-3.5"/>Bukti QRIS menunggu pemeriksaan Finance. Jangan membayar ulang.</p>}
        {paymentStatus==='settled_held' && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-[10px] text-emerald-800"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>Pembayaran diverifikasi. Dana ditahan sampai hasil proyek diperiksa.</p>}
        {latest && <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-[11px] font-bold text-slate-800">{order.fixed_order ? 'Hasil layanan' : 'Hasil proyek'} · versi {latest.version}</p><p className="mt-2 whitespace-pre-wrap text-[11px] text-slate-600">{latest.provider_note}</p>{latest.evidence_paths?.length>0 && <div className="mt-2 space-y-1">{latest.evidence_paths.map((path,index)=><button key={path} type="button" onClick={async()=>{const {data,error}=await supabase.storage.from('professional-project-deliverables').createSignedUrl(path,60);if(error||!data?.signedUrl){setError('Bukti hasil belum dapat dibuka.');return;}window.open(data.signedUrl,'_blank','noopener,noreferrer');}} className="block text-[10px] font-bold text-violet-700 underline">Buka bukti hasil {index+1}</button>)}</div>}{latest.customer_feedback && <p className="mt-2 text-[10px] text-amber-800">Catatan sebelumnya: {latest.customer_feedback}</p>}</div>}
        {order.status==='customer_review' && latest?.status==='submitted' && <div className="mt-3 space-y-2"><p className="text-[10px] text-slate-600">{expired?'Batas respons sudah lewat. Kasus akan ditangani Admin; dana tetap ditahan.':deadline?'Batas respons: '+deadline.toLocaleString('id-ID'):'Silakan periksa hasil.'}</p><textarea value={feedback[order.id] || ''} onChange={(e)=>setFeedback((current)=>({...current,[order.id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Catatan revisi (wajib jika meminta revisi)" className="w-full rounded-lg border border-slate-200 p-2 text-xs"/><div className={order.fixed_order ? '' : 'grid grid-cols-2 gap-2'}>{!order.fixed_order && <button type="button" disabled={busyId===order.id || expired} onClick={()=>void decide(order,'request_revision')} className="rounded-lg border border-slate-300 px-2 py-2 text-[10px] font-bold text-slate-700 disabled:opacity-50">Minta revisi</button>}<button type="button" disabled={busyId===order.id || expired} onClick={()=>void decide(order,'accept')} className="w-full rounded-lg bg-emerald-600 px-2 py-2 text-[10px] font-bold text-white disabled:opacity-50">Terima hasil</button></div></div>}
        {order.status==='admin_review_required' && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-[10px] text-amber-900">Anda tidak merespons dalam 24 jam. Pesanan telah diarahkan ke Admin/Support dan dana tetap ditahan.</p>}
        {order.status==='completion_review' && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-[10px] text-blue-900">Hasil diterima. Finance sedang memeriksa pelepasan escrow; dana belum tersedia untuk pencairan penyedia.</p>}
      </article>;
    })}</div>
    <button type="button" onClick={()=>void load()} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700">Perbarui pesanan</button>
  </section>;
};
