'use client';
import {SELECT_CLASS,SELECT_STYLE} from './select-style';
import {useEffect,useId,useRef,useState} from 'react';
import {FileText,FileUp,Loader2} from 'lucide-react';
import {CLAIM_DOCUMENT_KINDS} from '@/lib/directory/claim-schemas';
import {CLAIM_DOCUMENT_LABELS} from '@/lib/directory/moderation-schemas';

/**
 * LOCAL PRO ONLY (multivertical M1): staff-reviewed ways to claim a place (inside «¿Es su negocio?»).
 * - Cédula jurídica: the server looks it up at Hacienda (mock adapter in this build) and checks that the legal name
 *   typed here matches the official one; the request then waits for the ContrataCR team.
 * - Documents: photos or PDF (up to 4 MB, at most 5). Photos lose their EXIF/GPS data on the server before being stored
 *   privately; only the ContrataCR team can open them. The request then waits for the team.
 * The claim id is created once in the browser and reused for every upload and retry of this request.
 *
 * Owner test 2026-12-21 (mobile Safari):
 *  - A Hacienda answer is shown UNDER the field it is about (cédula or legal name), with the next step: check the number
 *    or send a document for manual review (opens and scrolls to the documents option). «Hacienda no responde» reads
 *    differently from «no está registrada» and offers the same way out.
 *  - Documents work on their own, whatever Hacienda said: choosing a file uploads it at once (no second «Subir» button),
 *    the picker looks like the app's buttons (the real <input type=file> stays, visually hidden, for accessibility and
 *    tests), the chosen file shows its name and a thumbnail, and «Enviar documentos a revisión» is enabled as soon as a
 *    valid file is chosen (a file whose upload failed is uploaded again by that button before sending).
 *  Every request still goes to the ContrataCR team: nothing here approves a claim.
 */
const field='min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543] aria-[invalid=true]:border-red-600';
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const btn=`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-semibold disabled:opacity-60 ${ring}`;
const ACCEPT=['image/jpeg','image/png','image/webp','application/pdf'];
const MAX_DOCS=5,MAX_BYTES=4*1024*1024;
const REASONS:Record<string,[string,string]>={
 cedula_invalid:['Escriba una cédula jurídica válida (10 dígitos, empieza con 3).','Enter a valid corporate ID (10 digits, starting with 3).'],
 hacienda_not_found:['Hacienda no tiene registrada esa cédula jurídica.','Hacienda has no record of that corporate ID.'],
 hacienda_mismatch:['El nombre legal no coincide con el registrado en Hacienda para esa cédula.','The legal name does not match the one registered at Hacienda for that ID.'],
 hacienda_not_juridica:['Esa identificación no es una cédula jurídica.','That ID is not a corporate ID.'],
 hacienda_unavailable:['Hacienda no responde en este momento, así que no pudimos consultar la cédula.','Hacienda is not responding right now, so we could not check the ID.'],
 claim_pending:['Ya hay un reclamo en curso para este negocio.','A claim for this business is already in progress.'],
 place_already_claimed:['Este negocio ya tiene responsable.','This business already has a manager.'],
 claim_cap:['Alcanzó el máximo de reclamos por hoy. Intente mañana.','You reached the daily limit of claims. Please try tomorrow.'],
 file_format:['Use una foto JPG, PNG o WebP, o un PDF.','Use a JPG, PNG or WebP photo, or a PDF.'],
 file_too_large:['El archivo supera 4 MB.','The file is larger than 4 MB.'],
 file_metadata:['No pudimos limpiar los datos ocultos de la foto. Pruebe con otra foto o un PDF.','We could not clean the hidden data of the photo. Try another photo or a PDF.'],
 claim_upload_cap:['Alcanzó el máximo de documentos.','You reached the maximum number of documents.'],
 claim_evidence:['Adjunte al menos un documento válido.','Attach at least one valid document.'],
 unavailable:['No disponible en este momento. Intente de nuevo.','Not available right now. Please try again.'],
};
/** Which Hacienda answers belong under which field. */
const CEDULA_REASONS=new Set(['cedula_invalid','hacienda_not_found','hacienda_not_juridica']);
const HACIENDA_REASONS=new Set([...CEDULA_REASONS,'hacienda_mismatch','hacienda_unavailable']);
type Doc={kind:string;path:string;name:string;thumb:string|null};
type Pending={file:File;kind:string;thumb:string|null};

export function ClaimReviewed({slug,locale,afterCode=true,onDone}:{slug:string;locale:string;afterCode?:boolean;/** The claim page shows its own «Paso 3 de 3» confirmation. */onDone?:(officialName:string)=>void}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,msg=(r:unknown)=>(REASONS[String(r)]??REASONS.unavailable)![en?1:0];
 const ids=useRef({claim:'',action:''}),uid=useId();
 const [done,setDone]=useState<string|null>(null),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false);
 // Hacienda answers go under their field; everything else (documents, pending claim, caps) is a general message.
 const [hzReason,setHzReason]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[docError,setDocError]=useState<string|null>(null);
 const [docs,setDocs]=useState<Doc[]>([]),[pending,setPending]=useState<Pending|null>(null),[kind,setKind]=useState<string>(CLAIM_DOCUMENT_KINDS[0]);
 const docsBox=useRef<HTMLDetailsElement>(null),fileInput=useRef<HTMLInputElement>(null),thumbs=useRef<string[]>([]);
 useEffect(()=>()=>{for(const u of thumbs.current)URL.revokeObjectURL(u);},[]);
 const claimId=()=>{if(!ids.current.claim)ids.current.claim=crypto.randomUUID();return ids.current.claim;};
 const actionId=()=>{if(!ids.current.action)ids.current.action=crypto.randomUUID();return ids.current.action;};
 const thumbOf=(file:File)=>{if(!file.type.startsWith('image/'))return null;const u=URL.createObjectURL(file);thumbs.current.push(u);return u;};
 /** «Envíe un documento»: opens the documents option and brings it into view (the Hacienda form stays as it was). */
 const openDocs=()=>{const d=docsBox.current;if(!d)return;d.open=true;requestAnimationFrame(()=>{d.scrollIntoView({behavior:'smooth',block:'start'});d.querySelector<HTMLElement>('summary')?.focus({preventScroll:true});});};
 const open=async(body:Record<string,unknown>,hacienda:boolean)=>{
  setBusy(true);setError(null);setHzReason(null);setDocError(null);
  try{
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/reclamo`,{method:'POST',headers:{'content-type':'application/json','accept-language':en?'en':'es'},body:JSON.stringify({actionId:actionId(),claimId:claimId(),...body})});
   const j=await r.json().catch(()=>({})) as {reason?:string;officialName?:string};
   if(r.ok){if(onDone)onDone(j.officialName??'');else setDone(j.officialName??'');return true;}
   if(r.status!==503)ids.current.action='';
   const reason=String(j.reason??(hacienda&&r.status>=500?'hacienda_unavailable':'unavailable'));
   if(hacienda&&HACIENDA_REASONS.has(reason))setHzReason(reason);else if(hacienda)setError(msg(reason));else setDocError(msg(reason));
  }catch{if(hacienda)setHzReason('hacienda_unavailable');else setDocError(msg('unavailable'));}finally{setBusy(false);}
  return false;
 };
 /** Uploads one file for THIS claim; returns the stored document, or null (the reason is shown). */
 const upload=async(p:Pending):Promise<Doc|null>=>{
  setUploading(true);setDocError(null);
  try{
   const body=new FormData();body.set('claimId',claimId());body.set('kind',p.kind);body.set('file',p.file);
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/reclamo/documentos`,{method:'POST',body});
   const j=await r.json().catch(()=>({})) as {reason?:string;path?:string;kind?:string;name?:string};
   if(r.ok&&j.path){const d:Doc={kind:String(j.kind??p.kind),path:j.path,name:String(j.name??p.file.name),thumb:p.thumb};setDocs(x=>x.some(y=>y.path===d.path)?x:[...x,d]);setPending(null);return d;}
   setDocError(msg(j.reason));
  }catch{setDocError(msg('unavailable'));}finally{setUploading(false);}
  return null;
 };
 const choose=(file:File|undefined)=>{
  if(fileInput.current)fileInput.current.value='';// the same file can be chosen again
  if(!file)return;
  if(file.type&&!ACCEPT.includes(file.type)){setDocError(msg('file_format'));return;}
  if(file.size>MAX_BYTES){setDocError(msg('file_too_large'));return;}
  const p={file,kind,thumb:thumbOf(file)};setPending(p);void upload(p);
 };
 const send=async()=>{
  let all=docs;
  if(pending){const d=await upload(pending);if(!d)return;all=[...docs.filter(x=>x.path!==d.path),d];}
  if(!all.length){setDocError(msg('claim_evidence'));return;}
  await open({method:'document_review',documents:all.map(d=>({kind:d.kind,path:d.path}))},false);
 };
 if(done!==null)return <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900" data-claim-review-sent>
  {done?t(`Recibimos su solicitud. Hacienda registra la cédula a nombre de "${done}". El equipo de ContrataCR la revisará.`,`We received your request. Hacienda lists the ID under "${done}". The ContrataCR team will review it.`)
   :t('Recibimos su solicitud y sus documentos. El equipo de ContrataCR los revisará.','We received your request and documents. The ContrataCR team will review them.')}</p>;
 const cedulaErr=hzReason&&CEDULA_REASONS.has(hzReason),nameErr=hzReason==='hacienda_mismatch',down=hzReason==='hacienda_unavailable';
 const hzHelp=hzReason&&<div id={`${uid}-hz`} role="alert" className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-claim-hacienda-error={hzReason}>
  <p className="font-semibold">{msg(hzReason)}</p>
  <p>{down?t('Puede intentarlo más tarde o enviar ahora un documento (patente, permiso o recibo) para revisión manual.','You can try again later or send a document now (license, permit or bill) for manual review.')
   :t('Revise el número o envíe un documento (patente, permiso o recibo) para revisión manual.','Check the number or send a document (license, permit or bill) for manual review.')}</p>
  <button type="button" onClick={openDocs} className={`${btn} border border-red-300 bg-white text-[#162543]`} data-claim-use-documents>{t('Enviar un documento','Send a document')}</button>
 </div>;
 const canSend=!busy&&!uploading&&(docs.length>0||!!pending);
 return <div className="space-y-2" data-claim-reviewed>
  <p className="text-sm font-semibold">{afterCode?t('¿No puede recibir el código? Otras formas de reclamar (las revisa nuestro equipo):','Cannot receive the code? Other ways to claim (reviewed by our team):')
   :t('Reclame con la cédula jurídica o con documentos (los revisa nuestro equipo):','Claim with the corporate ID or with documents (reviewed by our team):')}</p>
  <details className="rounded-xl border border-slate-200 bg-white p-3" data-claim-method="hacienda_juridica">
   <summary className={`cursor-pointer font-semibold ${ring}`}>{t('Con la cédula jurídica de la empresa','With the company corporate ID (cédula jurídica)')}</summary>
   <form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void open({method:'hacienda_juridica',cedula:String(f.get('cedula')??''),legalName:String(f.get('legalName')??'')},true);}} onChange={()=>{ids.current.action='';}}>
    <label className="flex flex-col gap-1 text-sm font-medium">{t('Cédula jurídica','Corporate ID')}<input name="cedula" required inputMode="numeric" autoComplete="off" placeholder="3-101-000000" maxLength={14} className={field}
     aria-invalid={cedulaErr||down||undefined} aria-describedby={cedulaErr||down?`${uid}-hz`:undefined}/></label>
    {(cedulaErr||down)&&hzHelp}
    <label className="flex flex-col gap-1 text-sm font-medium">{t('Nombre legal, como aparece en Hacienda','Legal name, as registered at Hacienda')}<input name="legalName" required maxLength={300} autoComplete="organization" className={field}
     aria-invalid={nameErr||undefined} aria-describedby={nameErr?`${uid}-hz`:undefined}/></label>
    {nameErr&&hzHelp}
    <button type="submit" disabled={busy} className={`${btn} bg-[#162543] text-white`}>{t('Consultar y enviar a revisión','Check and send for review')}</button>
   </form>
  </details>
  <details ref={docsBox} className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-3" data-claim-method="document_review">
   <summary className={`cursor-pointer font-semibold ${ring}`}>{t('Con documentos (patente, permiso, recibo)','With documents (license, permit, bill)')}</summary>
   <div className="mt-3 space-y-3">
    <label className="flex flex-col gap-1 text-sm font-medium">{t('Tipo de documento','Document type')}<select name="kind" value={kind} onChange={e=>setKind(e.target.value)} aria-label={t('Tipo de documento','Document type')} className={`${field} ${SELECT_CLASS}`} style={SELECT_STYLE}>{CLAIM_DOCUMENT_KINDS.map(k=><option key={k} value={k}>{CLAIM_DOCUMENT_LABELS[k][en?1:0]}</option>)}</select></label>
    {(docs.length>0||pending)&&<ul className="space-y-2" data-claim-docs={docs.length}>
     {docs.map(d=><DocRow key={d.path} thumb={d.thumb} name={d.name} label={CLAIM_DOCUMENT_LABELS[d.kind as keyof typeof CLAIM_DOCUMENT_LABELS]?.[en?1:0]??''} state={t('Listo','Ready')}/>)}
     {pending&&<DocRow thumb={pending.thumb} name={pending.file.name} label={CLAIM_DOCUMENT_LABELS[pending.kind as keyof typeof CLAIM_DOCUMENT_LABELS]?.[en?1:0]??''} state={uploading?t('Subiendo…','Uploading…'):t('Sin subir','Not uploaded')} busy={uploading}/>}
    </ul>}
    {docs.length<MAX_DOCS&&<div>
     {/* The real file input stays in the page (visually hidden, not display:none: iOS Safari needs it) and the label is the button. */}
     <input ref={fileInput} id={`${uid}-file`} name="file" type="file" accept={ACCEPT.join(',')} className="sr-only" disabled={uploading||busy} onChange={e=>choose(e.currentTarget.files?.[0])}/>
     <label htmlFor={`${uid}-file`} data-claim-file-picker className={`${btn} cursor-pointer border border-[#162543] bg-white text-[#162543] ${uploading||busy?'pointer-events-none opacity-60':''}`}>
      <FileUp aria-hidden="true" className="h-4 w-4"/>{docs.length||pending?t('Agregar otro documento','Add another document'):t('Elegir foto o PDF','Choose a photo or PDF')}</label>
     <p className="mt-1 text-xs text-slate-600">{t('Foto o PDF, máximo 4 MB. Se sube apenas lo elige.','Photo or PDF, up to 4 MB. It uploads as soon as you choose it.')}</p>
    </div>}
    <p className="text-xs text-slate-600">{t('Las fotos se guardan sin datos de ubicación ni del teléfono. Solo el equipo de ContrataCR puede verlas.','Photos are stored without location or phone data. Only the ContrataCR team can see them.')}</p>
    {docError&&<p role="alert" className="text-sm font-semibold text-red-800" data-claim-docs-error>{docError}</p>}
    <button type="button" disabled={!canSend} onClick={()=>void send()} data-claim-send-documents className={`${btn} bg-[#162543] text-white`}>{t('Enviar documentos a revisión','Send documents for review')}</button>
   </div>
  </details>
  {error&&<p role="alert" className="text-sm font-semibold text-red-800" data-claim-review-error>{error}</p>}
 </div>;
}

function DocRow({thumb,name,label,state,busy=false}:{thumb:string|null;name:string;label:string;state:string;busy?:boolean}){
 return <li className="flex items-center gap-3 rounded-xl border border-slate-200 bg-[#F7FAFC] p-2 text-sm" data-claim-doc>
  {thumb
   // eslint-disable-next-line @next/next/no-img-element -- local preview of the file the person just chose (object URL)
   ?<img src={thumb} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover"/>
   :<span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white text-[#162543]"><FileText className="h-5 w-5"/></span>}
  <span className="min-w-0 flex-1"><span className="block break-words font-semibold [overflow-wrap:anywhere]">{name}</span><span className="block text-[#52627a]">{label}</span></span>
  <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-[#007fae]">{busy&&<Loader2 aria-hidden="true" className="h-4 w-4 animate-spin"/>}{state}</span>
 </li>;
}
