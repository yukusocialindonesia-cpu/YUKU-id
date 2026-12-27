import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type FixedOrderSchedule = { pricing_unit: 'per_session' | 'per_hour' | 'per_day'; units: number; rate_amount: number; start_at: string; end_at: string; timezone: string; };
type ProjectOrder = {
  fixed_order?: FixedOrderSchedule | null;
  id: string; customer_id: string; provider_id: string; customer_brief: string;
  agreed_amount: number; project_deliverables: string[]; included_revisions: number;
  acceptance_criteria: string | null; status: string;
  payment: { status: string } | null;
  latest_deliverable: { id: string; version: number; status: string; customer_feedback: string | null } | null;
};

export const ProfessionalProjectProviderOrders: React.FC = () => {
  const { user } = useAuth();
  const [orders,setOrders]=useState<ProjectOrder[]>([]);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [files,setFiles]=useState<Record<string,File[]>>({});
  const [busyId,setBusyId]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  const load=useCallback(async()=>{
    if(!user){setOrders([]);setLoading(false);return;}
    setLoading(true);setError('');
    try {
      const {data,error:loadError}=await (supabase as any).rpc('get_my_professional_project_orders');
      if(loadError)throw loadError;
      const rows=Array.isArray(data)?data:[];
      setOrders(rows.filter((row:ProjectOrder)=>row.provider_id===user.id));
    } catch(loadError) {
      console.error('Failed to load professional project orders:',loadError);
      setOrders([]);
      setError(loadError instanceof Error ? loadError.message : 'Pesanan proyek belum dapat dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  },[user?.id]);

  useEffect(()=>{void load();},[load]);

  const submit=async(order:ProjectOrder)=>{
    if(!user||busyId)return;
    const note=(notes[order.id]||'').trim();
    const selected=files[order.id]||[];
    if(note.length<10){setError('Ringkasan hasil minimal 10 karakter.');return;}
    if(selected.length>10){setError('Maksimal 10 file bukti.');return;}
    setBusyId(order.id);setError('');setMessage('');
    const paths:string[]=[];
    try{
      for(const file of selected){
        if(file.size>20*1024*1024||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))
          throw new Error('Bukti harus JPG, PNG, WebP, atau PDF maksimal 20 MB per file.');
        const safe=file.name.replace(/[^A-Za-z0-9._-]/g,'_').slice(-100)||'evidence';
        const path=user.id+'/'+order.id+'/'+crypto.randomUUID()+'-'+safe;
        const {error:uploadError}=await supabase.storage.from('professional-project-deliverables').upload(path,file,{upsert:false,contentType:file.type});
        if(uploadError)throw uploadError;
        paths.push(path);
      }
      const {data,error}=await (supabase as any).rpc('submit_professional_project_order_deliverable',{
        p_project_order_id:order.id,p_provider_note:note,p_evidence_paths:paths
      });
      if(error)throw error;
      if(!data?.success)throw new Error(data?.message||'Hasil proyek belum berhasil dikirim.');
      setNotes(v=>({...v,[order.id]:''}));setFiles(v=>({...v,[order.id]:[]}));
      setMessage('Hasil proyek terkirim. Customer memiliki waktu 24 jam untuk merespons; dana tetap ditahan sampai keputusan Finance.');
      await load();
    }catch(e){
      if(paths.length)await supabase.storage.from('professional-project-deliverables').remove(paths);
      setError(e instanceof Error?e.message:'Hasil proyek gagal dikirim.');
    }finally{setBusyId(null);}
  };

  if(loading)return <section className="rounded-2xl border border-slate-100 bg-white p-4 text-xs text-slate-500">Memuat pesanan Jasa Profesional…</section>;
  if(!orders.length&&!error)return null;
  return <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-2">
      <div><h2 className="text-sm font-extrabold text-slate-900">Pesanan Jasa Profesional</h2>
      <p className="mt-1 text-[10px] text-slate-500">Kirim hasil layanan setelah pembayaran disetujui Finance.</p></div>
      <button type="button" onClick={()=>void load()} className="rounded-lg border border-slate-200 p-2" aria-label="Muat ulang"><RefreshCw className="h-4 w-4"/></button>
    </div>
    {error&&<p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-800"><AlertCircle className="mr-1 inline h-3.5 w-3.5"/>{error}</p>}
    {message&&<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[10px] text-emerald-800">{message}</p>}
    <div className="mt-3 space-y-3">{orders.map(order=><article key={order.id} className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-extrabold">{order.fixed_order ? 'Layanan ' + (order.fixed_order.pricing_unit === 'per_hour' ? 'per jam' : order.fixed_order.pricing_unit === 'per_session' ? 'per sesi' : 'per hari') : 'Proyek'} · {order.id.slice(0,8).toUpperCase()}</p><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold">{({awaiting_payment_activation:'Menunggu pembayaran',payment_pending:'Menunggu pembayaran',in_progress:'Sedang dikerjakan',customer_review:'Menunggu Customer',completion_review:'Pemeriksaan Finance',admin_review_required:'Pemeriksaan Admin',disputed_hold:'Dana ditahan',completed:'Selesai',cancelled:'Dibatalkan',refunded:'Refund selesai'} as Record<string,string>)[order.status]||order.status}</span></div>
      <p className="mt-2 whitespace-pre-wrap text-[11px] text-slate-600">{order.customer_brief}</p>
      {order.fixed_order && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-600">Jadwal: {new Date(order.fixed_order.start_at).toLocaleString('id-ID', { timeZone: order.fixed_order.timezone, dateStyle: 'medium', timeStyle: 'short' })} – {new Date(order.fixed_order.end_at).toLocaleString('id-ID', { timeZone: order.fixed_order.timezone, timeStyle: 'short' })} ({order.fixed_order.timezone.replace('Asia/','')}) · {order.fixed_order.units} {order.fixed_order.pricing_unit === 'per_hour' ? 'jam' : order.fixed_order.pricing_unit === 'per_session' ? 'sesi' : 'hari'}</p>}
      <p className="mt-2 text-sm font-extrabold text-violet-900">Rp {Number(order.agreed_amount).toLocaleString('id-ID')}</p>
      {order.project_deliverables?.length>0&&<ul className="mt-2 list-disc pl-5 text-[10px] text-slate-600">{order.project_deliverables.map((item,i)=><li key={i}>{item}</li>)}</ul>}
      {order.acceptance_criteria&&<p className="mt-2 text-[10px] text-slate-500">Kriteria: {order.acceptance_criteria}</p>}
      {order.latest_deliverable&&<p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-600">Versi hasil terakhir: {order.latest_deliverable.version} · {order.latest_deliverable.status}{order.latest_deliverable.customer_feedback?' · Catatan Customer: '+order.latest_deliverable.customer_feedback:''}</p>}
      {order.status==='in_progress'&&order.payment?.status==='settled_held'&&<div className="mt-3 space-y-2">
        <label className="block text-[10px] font-bold text-slate-700">Ringkasan hasil layanan<textarea value={notes[order.id]||''} onChange={e=>setNotes(v=>({...v,[order.id]:e.target.value}))} maxLength={4000} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" placeholder="Jelaskan layanan yang telah diselesaikan…"/></label>
        <label className="block text-[10px] font-bold text-slate-700">Bukti hasil (opsional, maksimal 10 file)<input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={e=>setFiles(v=>({...v,[order.id]:Array.from(e.target.files||[])}))} className="mt-1 block w-full text-[10px]"/></label>
        <button type="button" disabled={busyId===order.id} onClick={()=>void submit(order)} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#6819C8] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Upload className="h-4 w-4"/>{busyId===order.id?'Mengirim…':'Kirim hasil layanan'}</button>
      </div>}
    </article>)}</div>
  </section>;
};
