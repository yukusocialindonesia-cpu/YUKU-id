import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type CompletionRow = { project_order_id:string; customer_brief:string; agreed_amount:number; status:string; latest_deliverable:{id:string;version:number;provider_note:string;evidence_paths:string[];status:string;customer_feedback:string|null}|null; };
type DisputeRow = { resolution_id:string; project_order_id:string; customer_brief:string; agreed_amount:number; customer_refund_amount:number; customer_refund_percent:number; resolution_note:string; decision_status:string; refund_transfer_reference:string|null; refund_transfer_recorded_at:string|null; };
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
  const [disputeRows,setDisputeRows]=useState<DisputeRow[]>([]);
  const [refundAmounts,setRefundAmounts]=useState<Record<string,string>>({});
  const [refundReferences,setRefundReferences]=useState<Record<string,string>>({});
  const [proofUrls,setProofUrls]=useState<Record<string,string>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busyId,setBusyId]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  const load=useCallback(async()=>{
    if(!canFinance){
      setRows([]);setCompletionRows([]);setDisputeRows([]);setProofUrls([]);
      setLoading(false);return;
    }
    setLoading(true);setError('');
    try {
      const safeRpc=async(name:string)=>{
        try { return await (supabase as any).rpc(name); }
        catch(error) { return {data:null,error}; }
      };
      const [paymentResult,completionResult,disputeResult]=await Promise.all([
        safeRpc('admin_list_professional_project_order_payments'),
        safeRpc('admin_list_professional_project_order_completions'),
        safeRpc('admin_list_professional_project_order_disputes'),
      ]);
      const failures=[paymentResult,completionResult,disputeResult].filter(result=>result.error);
      const list=(Array.isArray(paymentResult.data)?paymentResult.data:[]) as PaymentRow[];
      setRows(paymentResult.error?[]:list);
      setCompletionRows(completionResult.error?[]:(Array.isArray(completionResult.data)?completionResult.data:[]) as CompletionRow[]);
      setDisputeRows(disputeResult.error?[]:(Array.isArray(disputeResult.data)?disputeResult.data:[]) as DisputeRow[]);
      if(failures.length){
        const first=failures[0].error;
        setError(first instanceof Error ? first.message : 'Sebagian antrean Finance belum dapat dimuat. Coba perbarui kembali.');
      }
      const urls:Record<string,string>={};
      await Promise.all(list.map(async row=>{
        if(!row.proof_storage_path)return;
        try {
          const result=await supabase.storage.from('professional-project-payment-proofs').createSignedUrl(row.proof_storage_path,300);
          if(result.data?.signedUrl)urls[row.payment_id]=result.data.signedUrl;
        } catch(error) {
          console.warn('Failed to create Professional project payment proof URL:',error);
        }
      }));
      setProofUrls(urls);
    } catch(error) {
      console.error('Failed to load Professional Finance queues:',error);
      setError(error instanceof Error ? error.message : 'Antrean Finance belum dapat dimuat. Coba lagi.');
    } finally {
      setLoading(false);
    }
  },[canFinance]);

  useEffect(()=>{if(!isAuthLoading)void load();},[isAuthLoading,load]);

  const review=async(row:PaymentRow,decision:'approve'|'reject')=>{
    const note=(notes[row.payment_id]||'').trim();
    if(note.length<5){setError('Catatan Finance minimal 5 karakter.');return;}
    setBusyId(row.payment_id);setError('');setSuccess('');
    try {
      const {error}=await (supabase as any).rpc('admin_review_professional_project_order_payment',{
        p_payment_id:row.payment_id,p_decision:decision,p_admin_note:note,
      });
      if(error)throw error;
      setSuccess(decision==='approve'?'Pembayaran disetujui. Saldo penyedia tetap ditahan sampai proyek selesai dan Finance melepas escrow.':'Bukti ditolak. Customer dapat mengirim bukti yang benar.');
      await load();
    } catch(error) {
      setError(error instanceof Error ? error.message : 'Keputusan Finance gagal disimpan.');
    } finally { setBusyId(null); }
  };

  const reviewCompletion=async(row:CompletionRow,decision:'release'|'hold')=>{
    const note=(notes[row.project_order_id]||'').trim();
    if(note.length<5){setError('Catatan Finance minimal 5 karakter.');return;}
    setBusyId(row.project_order_id);setError('');setSuccess('');
    try {
      const {error}=await (supabase as any).rpc('admin_review_professional_project_order_completion',{
        p_project_order_id:row.project_order_id,p_decision:decision,p_admin_note:note,
      });
      if(error)throw error;
      setSuccess(decision==='release'?'Escrow dilepas dan saldo kini tersedia untuk proses pencairan.':'Dana proyek tetap ditahan untuk pemeriksaan lanjutan.');
      await load();
    } catch(error) {
      setError(error instanceof Error ? error.message : 'Keputusan escrow gagal disimpan.');
    } finally { setBusyId(null); }
  };

  const recordDisputeResolution=async(row:CompletionRow)=>{
    const rawAmount=refundAmounts[row.project_order_id]||'';
    const amount=Number(rawAmount);
    const note=(notes['dispute-'+row.project_order_id]||'').trim();
    if(rawAmount.trim()===''||!Number.isSafeInteger(amount)||amount<0||amount>row.agreed_amount){setError('Nominal refund harus rupiah bulat antara Rp 0 dan nilai proyek.');return;}
    if(note.length<5){setError('Alasan keputusan sengketa minimal 5 karakter.');return;}
    setBusyId(row.project_order_id);setError('');setSuccess('');
    try {
      const {error}=await (supabase as any).rpc('admin_record_professional_project_order_dispute_resolution',{p_project_order_id:row.project_order_id,p_customer_refund_amount:amount,p_resolution_note:note,p_refund_transfer_reference:null});
      if(error)throw error;
      setSuccess(amount===0?'Keputusan tanpa refund tercatat dan escrow dilepas oleh Finance.':'Keputusan refund tercatat; dana tetap ditahan sampai transfer dan rekonsiliasi selesai.');
      await load();
    } catch(error) {
      setError(error instanceof Error ? error.message : 'Keputusan sengketa gagal disimpan.');
    } finally { setBusyId(null); }
  };

  const confirmRefundTransfer=async(row:DisputeRow)=>{
    const reference=(refundReferences[row.resolution_id]||'').trim();
    if(reference.length<3){setError('Masukkan referensi transfer refund yang sudah dilakukan.');return;}
    setBusyId(row.resolution_id);setError('');setSuccess('');
    try {
      const {error}=await (supabase as any).rpc('admin_confirm_professional_project_order_refund_transfer',{p_resolution_id:row.resolution_id,p_transfer_reference:reference});
      if(error)throw error;
      setSuccess(Number(row.customer_refund_amount)===Number(row.agreed_amount)?'Transfer refund penuh tercatat.':'Transfer refund parsial tercatat; porsi refund sudah dikurangkan dari saldo penyedia sebelum sisa saldo tersedia untuk pencairan.');
      await load();
    } catch(error) {
      setError(error instanceof Error ? error.message : 'Konfirmasi transfer refund gagal.');
    } finally { setBusyId(null); }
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
      {row.status==='disputed_hold'&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-800">Dana tetap ditahan. Gunakan antrean Sengketa Proyek di bawah untuk mencatat keputusan refund dan transfer.</p>}{row.latest_deliverable&&<div className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px]"><p className="font-bold">Hasil versi {row.latest_deliverable.version}</p><p className="mt-1 whitespace-pre-wrap">{row.latest_deliverable.provider_note}</p>{row.latest_deliverable.customer_feedback&&<p className="mt-1 text-amber-800">Catatan Customer: {row.latest_deliverable.customer_feedback}</p>}{row.latest_deliverable.evidence_paths?.map((path,index)=><button key={path} type="button" onClick={async()=>{const {data,error}=await supabase.storage.from('professional-project-deliverables').createSignedUrl(path,300);if(error||!data?.signedUrl){setError('Bukti hasil tidak dapat dibuka.');return;}window.open(data.signedUrl,'_blank','noopener,noreferrer');}} className="mt-1 block text-violet-700 underline">Buka bukti hasil {index+1}</button>)}</div>}
      <textarea value={notes[row.project_order_id]||''} onChange={e=>setNotes(current=>({...current,[row.project_order_id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Catatan keputusan Finance (minimal 5 karakter)" className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-xs"/>
      <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={busyId===row.project_order_id || row.status==='disputed_hold'} onClick={()=>void reviewCompletion(row,'hold')} className="rounded-lg border border-amber-200 px-3 py-2 text-[10px] font-bold text-amber-800 disabled:opacity-50">Tetap tahan dana</button><button type="button" disabled={busyId===row.project_order_id || row.status==='disputed_hold'} onClick={()=>void reviewCompletion(row,'release')} className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">Lepas escrow</button></div>
    </article>)}</div>}</div>
    <div><h3 className="text-xs font-extrabold text-slate-800">Sengketa proyek · keputusan refund</h3>
      {completionRows.filter(row=>row.status==='disputed_hold'&&!disputeRows.some(item=>item.project_order_id===row.project_order_id)).map(row=><article key={row.project_order_id} className="mt-2 rounded-xl border border-rose-200 p-3">
        <p className="text-xs font-extrabold text-slate-900">Sengketa {row.project_order_id.slice(0,8).toUpperCase()}</p><p className="mt-1 text-[11px] text-slate-600">{row.customer_brief}</p>
        <p className="mt-1 text-sm font-extrabold text-violet-900">Nilai proyek Rp {Number(row.agreed_amount).toLocaleString('id-ID')}</p>
        <label className="mt-3 block text-[10px] font-bold text-slate-700">Nominal refund Customer (Rp 0–{Number(row.agreed_amount).toLocaleString('id-ID')})</label>
        <input type="number" min="0" max={row.agreed_amount} step="1" value={refundAmounts[row.project_order_id]||''} onChange={e=>setRefundAmounts(current=>({...current,[row.project_order_id]:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" placeholder="Isi nominal rupiah"/>
        <textarea value={notes['dispute-'+row.project_order_id]||''} onChange={e=>setNotes(current=>({...current,['dispute-'+row.project_order_id]:e.target.value}))} rows={2} maxLength={2000} placeholder="Alasan keputusan Finance (minimal 5 karakter)" className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-xs"/>
        <button type="button" disabled={busyId===row.project_order_id} onClick={()=>void recordDisputeResolution(row)} className="mt-2 w-full rounded-lg bg-violet-700 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">{busyId===row.project_order_id?'Menyimpan…':'Catat keputusan refund'}</button>
        <p className="mt-2 text-[10px] text-amber-800">Keputusan refund belum berarti transfer telah dikirim. Dana tetap ditahan.</p>
      </article>)}
      {disputeRows.map(row=><article key={row.resolution_id} className="mt-2 rounded-xl border border-amber-200 p-3">
        <p className="text-xs font-extrabold text-slate-900">Refund {row.project_order_id.slice(0,8).toUpperCase()}</p><p className="mt-1 text-[11px] text-slate-600">{row.customer_brief}</p>
        <p className="mt-1 text-sm font-extrabold text-violet-900">Refund Rp {Number(row.customer_refund_amount).toLocaleString('id-ID')} ({Number(row.customer_refund_percent).toLocaleString('id-ID')}%)</p>
        <p className="mt-1 text-[10px] text-slate-600">Nilai proyek Rp {Number(row.agreed_amount).toLocaleString('id-ID')} · {row.decision_status==='partial_refund_reconciliation_pending'?'Menunggu rekonsiliasi refund parsial':'Menunggu transfer refund penuh'}</p>
        <p className="mt-1 text-[10px] text-slate-600">Alasan: {row.resolution_note}</p>
        {row.refund_transfer_recorded_at?<p className="mt-2 text-[10px] font-bold text-emerald-700">Transfer tercatat: {row.refund_transfer_reference} · {new Date(row.refund_transfer_recorded_at).toLocaleString('id-ID')}</p>:<>
          <input value={refundReferences[row.resolution_id]||''} onChange={e=>setRefundReferences(current=>({...current,[row.resolution_id]:e.target.value}))} className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-xs" placeholder="Referensi transfer yang sudah dilakukan"/>
          <button type="button" disabled={busyId===row.resolution_id} onClick={()=>void confirmRefundTransfer(row)} className="mt-2 w-full rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">{busyId===row.resolution_id?'Menyimpan…':'Konfirmasi transfer refund'}</button>
        </>}
        {Number(row.customer_refund_amount)<Number(row.agreed_amount)&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-800">Refund parsial: dana tetap ditahan sampai penyesuaian ledger selesai. Belum dapat dicairkan.</p>}
      </article>)}
      {disputeRows.length===0&&completionRows.every(row=>row.status!=='disputed_hold')&&<p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Tidak ada sengketa menunggu keputusan.</p>}
    </div></div>}
  </section>;
};
