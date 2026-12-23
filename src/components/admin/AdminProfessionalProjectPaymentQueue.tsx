import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type CompletionRow = { project_order_id:string; customer_brief:string; agreed_amount:number; status:string; latest_deliverable:{id:string;version:number;provider_note:string;evidence_paths:string[];status:string;customer_feedback:string|null}|null; };
type PaymentRow = {
  payment_id: string; project_order_id: string; customer_user_id: string; provider_user_id: string;
  amount: number; status: string; proof_storage_path: string | null; transfer_reference: string | null;
  customer_message: string | null; submitted_at: string | null; customer_brief: string;
};

export const AdminProfessionalProjectPaymentQueue: React.FC = () => {
  const { role, adminAccess, isAuthLoading } = useAuth();
  const canFinance = role==='admin' && !!adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.includes('finance'));
  const [rows,setRows]=useState<PaymentRow[]>([]);
  const [completionRows,setCompletionRows]=useState<CompletionRow[]>([]);
  const [proofUrls,setProofUrls]=useState<Record<string,string>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busyId,setBusyId]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  const load=useCallback(async()=>{
    if(!canFinance){setRows([]);setLoading(false);return;}
    setLoading(true);setError('');
    const [paymentResult,completionResult]=await Promise.all([
      (supabase as any).rpc('admin_list_professional_project_order_payments'),
      (supabase as any).rpc('admin_list_professional_project_order_completions'),
    ]);
    if(paymentResult.error||completionResult.error){setRows([]);setCompletionRows([]);setError(paymentResult.error?.message||completionResult.error?.message||'Antrean proyek gagal dimuat.');setLoading(false);return;}
    const list=(Array.isArray(paymentResult.data)?paymentResult.data:[]) as PaymentRow[];
    setCompletionRows((Array.isArray(completionResult.data)?completionResult.data:[]) as CompletionRow[]);
    setRows(list);
    const urls:Record<string,string>={};
    await Promise.all(list.map(async row=>{
      if(!row.proof_storage_path)return;
      const result=await supabase.storage.from('professional-project-payment-proofs').createSignedUrl(row.proof_storage_path,300);
      if(result.data?.signedUrl)urls[row.payment_id]=result.data.signedUrl;
    }));
    setProofUrls(urls);setLoading(false);
  },[canFinance]);

  useEffect(()=>{if(!isAuthLoading)void load();},[isAuthLoading,load]);

  const review=async(row:PaymentRow,decision:'approve'|'reject')=>{
    const note=(notes[row.payment_id]||'').trim();
    if(note.length<5){setError('Catatan Finance minimal 5 karakter.');return;}
    setBusyId(row.payment_id);setError('');setSuccess('');
    const {error}=await (supabase as any).rpc('admin_review_professional_project_order_payment',{
      p_payment_id:row.payment_id,p_decision:decision,p_admin_note:note,
    });
    if(error)setError(error.message||'Keputusan Finance gagal disimpan.');
    else {setSuccess(decision==='approve'?'Pembayaran disetujui. Saldo penyedia tetap ditahan sampai proyek selesai dan Finance melepas escrow.':'Bukti ditolak. Customer dapat mengirim bukti yang benar.');await load();}
    setBusyId(null);
  };

  const reviewCompletion=async(row:CompletionRow,decision:'release'|'hold')=>{
    const note=(notes[row.project_order_id]||'').trim();
    if(note.length<5){setError('Catatan Finance minimal 5 karakter.');return;}
    setBusyId(row.project_order_id);setError('');setSuccess('');
    const {error}=await (supabase as any).rpc('admin_review_professional_project_order_completion',{
      p_project_order_id:row.project_order_id,p_decision:decision,p_admin_note:note,
    });
    if(error)setError(error.message||'Keputusan escrow gagal disimpan.');
    else{setSuccess(decision==='release'?'Escrow dilepas dan saldo kini tersedia untuk proses pencairan.':'Dana proyek tetap ditahan untuk pemeriksaan lanjutan.');await load();}
    setBusyId(null);
  };

  if(!canFinance)return null;
  return <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-extrabold text-slate-900">Verifikasi QRIS proyek Profesional</h2><p className="mt-1 text-[10px] text-slate-500">Persetujuan hanya mencatat pembayaran dan menahan dana di escrow.</p></div><button type="button" onClick={()=>void load()} className="rounded-lg border border-slate-200 p-2 text-slate-600"><RefreshCw className="h-4 w-4"/></button></div>
    {error&&<p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-800"><AlertCircle className="mr-1 inline h-3.5 w-3.5"/>{error}</p>}
    {success&&<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[10px] text-emerald-800"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>{success}</p>}
    {loading?<p className="mt-3 text-xs text-slate-500">Memuat antrean Finance…</p>:<div className="mt-3 space-y-4">
    <div><h3 className="text-xs font-extrabold text-slate-800">Bukti pembayaran menunggu verifikasi</h3>{rows.length===0?<p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Tidak ada bukti pembayaran menunggu verifikasi.</p>:<div className="mt-2 space-y-3">{rows.map(row=><article key={row.payment_id} className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-900">Proyek {row.project_order_id.slice(0,8).toUpperCase()}</p><span className="rounded-full bg-amber-50 px-2 py-1 text-[9px] font-bold text-amber-800">Menunggu Finance</span></div>
      <p className="mt-2 text-[11px] text-slate-600">{row.customer_brief}</p><p className="mt-1 text-sm font-extrabold text-violet-900">Rp {Number(row.amount).toLocaleString('id-ID')}</p>
      {row.submitted_at&&<p className="mt-1 text-[10px] text-slate-500">Dikirim {new Date(row.submitted_at).toLocaleString('id-ID')}</p>}
      {row.transfer_reference&&<p className="mt-1 text-[10px] text-slate-600">Referensi: {row.transfer_reference}</p>}
      {row.customer_message&&<p className="mt-1 text-[10px] text-slate-600">Catatan Customer: {row.customer_message}</p>}
      {proofUrls[row.payment_id]?<a href={proofUrls[row.payment_id]} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-[11px] font-bold text-violet-700 underline">Buka bukti pembayaran</a>:<p className="mt-2 text-[10px] text-rose-700">Bukti belum dapat dibuka.</p>}
      <textarea value={notes[row.payment_id]||''} onChange={e=>setNotes(current=>({...current,[row.payment_id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Catatan keputusan Finance (minimal 5 karakter)" className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-xs"/>
      <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={busyId===row.payment_id} onClick={()=>void review(row,'reject')} className="rounded-lg border border-rose-200 px-3 py-2 text-[10px] font-bold text-rose-700 disabled:opacity-50">{busyId===row.payment_id?'Memproses…':'Tolak bukti'}</button><button type="button" disabled={busyId===row.payment_id} onClick={()=>void review(row,'approve')} className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">{busyId===row.payment_id?'Memproses…':'Setujui pembayaran'}</button></div>
    </article>)}</div>}</div>
    <div><h3 className="text-xs font-extrabold text-slate-800">Penyelesaian proyek · keputusan escrow</h3>{completionRows.length===0?<p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Tidak ada proyek menunggu keputusan Finance.</p>:<div className="mt-2 space-y-3">{completionRows.map(row=><article key={row.project_order_id} className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-900">Proyek {row.project_order_id.slice(0,8).toUpperCase()}</p><span className="rounded-full bg-amber-50 px-2 py-1 text-[9px] font-bold text-amber-800">{row.status==='admin_review_required'?'Timeout · Admin':row.status==='disputed_hold'?'Sengketa':'Customer menerima hasil'}</span></div>
      <p className="mt-2 text-[11px] text-slate-600">{row.customer_brief}</p><p className="mt-1 text-sm font-extrabold text-violet-900">Rp {Number(row.agreed_amount).toLocaleString('id-ID')}</p>
      {row.status==='disputed_hold'&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-800">Dana tetap ditahan. Penyelesaian sengketa dan refund belum dapat diputuskan oleh layar ini.</p>}{row.latest_deliverable&&<div className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px]"><p className="font-bold">Hasil versi {row.latest_deliverable.version}</p><p className="mt-1 whitespace-pre-wrap">{row.latest_deliverable.provider_note}</p>{row.latest_deliverable.customer_feedback&&<p className="mt-1 text-amber-800">Catatan Customer: {row.latest_deliverable.customer_feedback}</p>}{row.latest_deliverable.evidence_paths?.map((path,index)=><button key={path} type="button" onClick={async()=>{const {data,error}=await supabase.storage.from('professional-project-deliverables').createSignedUrl(path,300);if(error||!data?.signedUrl){setError('Bukti hasil tidak dapat dibuka.');return;}window.open(data.signedUrl,'_blank','noopener,noreferrer');}} className="mt-1 block text-violet-700 underline">Buka bukti hasil {index+1}</button>)}</div>}
      <textarea value={notes[row.project_order_id]||''} onChange={e=>setNotes(current=>({...current,[row.project_order_id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Catatan keputusan Finance (minimal 5 karakter)" className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-xs"/>
      <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={busyId===row.project_order_id || row.status==='disputed_hold'} onClick={()=>void reviewCompletion(row,'hold')} className="rounded-lg border border-amber-200 px-3 py-2 text-[10px] font-bold text-amber-800 disabled:opacity-50">Tetap tahan dana</button><button type="button" disabled={busyId===row.project_order_id || row.status==='disputed_hold'} onClick={()=>void reviewCompletion(row,'release')} className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">Lepas escrow</button></div>
    </article>)}</div>}</div></div>}
  </section>;
};
