'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ImagePlus} from 'lucide-react';
import {PUBLIC_IMAGE_OPTIONS,prepareImageForUpload} from '@/lib/client-image-upload';
import {makePlaceVariants} from '@/lib/client-image-variants';
import {PLACE_PHOTO_ACCEPT,checkPhotoPick,photoReasonText} from '@/lib/directory/place-photos';
import {BusinessAvatar} from './business-avatar';

/**
 * «Mi negocio › Fotos › Logo» (2026-12-10): the owner's own logo replaces the imported one or the initials everywhere
 * (<BusinessAvatar>). Same pipeline, limits, rights confirmation and moderation as the business's photos
 * (/api/lugar/<slug>/fotos with purpose=logo). The browser first centres it on a white 800 px square, so a small or
 * wide logo is never cropped and passes the photo size rules.
 */
const SIDE=800;
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const btn=`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-50 ${ring}`;

async function squareLogo(original:File):Promise<File|null>{
 const decode=(f:Blob)=>createImageBitmap(f,{imageOrientation:'from-image'}).catch(()=>null);
 // A source this browser cannot decode directly (HEIC) is converted first.
 const bitmap=await decode(original)??await prepareImageForUpload(original,PUBLIC_IMAGE_OPTIONS).then(decode,()=>null);
 if(!bitmap)return null;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=SIDE;
 const ctx=canvas.getContext('2d');if(!ctx){bitmap.close();return null;}
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,SIDE,SIDE);ctx.imageSmoothingQuality='high';
 const scale=SIDE*0.92/Math.max(bitmap.width,bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
 ctx.drawImage(bitmap,(SIDE-w)/2,(SIDE-h)/2,w,h);bitmap.close();
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
 return blob?new File([blob],'logo.png',{type:'image/png'}):null;
}

export function BusinessLogoEditor({slug,name,vertical,logo,ownLogoId,locale}:{slug:string;name:string;vertical:string;logo:string|null;ownLogoId:string|null;locale:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const id=useId(),router=useRouter();
 const [picked,setPicked]=useState<{file:File;preview:string}|null>(null),[rights,setRights]=useState(false),[busy,setBusy]=useState(false),[confirming,setConfirming]=useState(false);
 const [message,setMessage]=useState<{ok:boolean;text:string}|null>(null);
 // One id per chosen file (a retry does not upload it twice) and one per removal.
 const uploadId=useRef(''),removeId=useRef('');
 useEffect(()=>{const url=picked?.preview;return()=>{if(url)URL.revokeObjectURL(url);};},[picked]);
 const pick=async(original:File)=>{
  setMessage(null);
  const check=checkPhotoPick(original);if(!check.ok){setMessage({ok:false,text:photoReasonText(check.reason,en)});return;}
  setBusy(true);
  const file=await squareLogo(original).catch(()=>null);
  setBusy(false);
  if(!file){setMessage({ok:false,text:photoReasonText('format',en)});return;}
  uploadId.current=crypto.randomUUID();setRights(false);setConfirming(false);setPicked({file,preview:URL.createObjectURL(file)});
 };
 const save=async()=>{
  if(!picked)return;setBusy(true);setMessage(null);
  try{
   const variants=await makePlaceVariants(picked.file).catch(()=>null);
   const form=new FormData();form.set('file',variants?.v1600??picked.file);if(variants){form.set('v800',variants.v800);form.set('v320',variants.v320);}
   form.set('uploadId',uploadId.current);form.set('purpose','logo');
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/fotos`,{method:'POST',body:form,headers:{'accept-language':en?'en':'es'}});
   const j=await r.json().catch(()=>({})) as {reason?:string;error?:string};
   if(r.ok){setPicked(null);setMessage({ok:true,text:t('Su logo ya está publicado.','Your logo is published.')});router.refresh();}
   else setMessage({ok:false,text:j.reason?.startsWith('photo_')&&j.error?j.error:j.reason==='duplicate'?t('Esa imagen ya está en su negocio.','That image is already on your business.'):photoReasonText(r.status===429&&!j.reason?'limit':j.reason,en)});
  }catch{setMessage({ok:false,text:photoReasonText('unavailable',en)});}
  setBusy(false);
 };
 const remove=async()=>{
  if(!ownLogoId)return;if(!removeId.current)removeId.current=crypto.randomUUID();setBusy(true);setMessage(null);
  try{
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/fotos`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'remove',actionId:removeId.current,mediaId:ownLogoId})});
   if(r.ok){removeId.current='';setConfirming(false);setMessage({ok:true,text:t('Se quitó su logo.','Your logo was removed.')});router.refresh();}
   else setMessage({ok:false,text:t('No se pudo quitar el logo. Reintente.','Could not remove the logo. Please retry.')});
  }catch{setMessage({ok:false,text:t('No se pudo comprobar. Reintente: no se duplicará.','Could not confirm. Retry: it will not be duplicated.')});}
  setBusy(false);
 };
 return <section aria-labelledby={`${id}-title`} data-business-logo={ownLogoId?'own':logo?'imported':'none'} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
  <div className="flex items-start gap-4">
   {picked
    // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
    ?<img src={picked.preview} alt={t('Vista previa del logo','Logo preview')} data-business-logo-preview className="h-20 w-20 shrink-0 rounded-[22%] border border-[#e5e9ee] bg-white object-contain"/>
    :<BusinessAvatar name={name} verticalId={vertical} logo={logo} eager className="h-20 w-20"/>}
   <div className="min-w-0 space-y-1">
    <h2 id={`${id}-title`} className="text-lg font-bold">Logo</h2>
    <p className="text-sm text-[#52627a]">{ownLogoId?t('Este logo identifica su negocio en ContrataCR.','This logo identifies your business on ContrataCR.')
     :logo?t('Puede reemplazar este logo por el suyo.','You can replace this logo with your own.')
     :t('Todavía no tiene logo: se muestran las iniciales del negocio.','No logo yet: the initials of the business are shown.')}</p>
   </div>
  </div>
  <input id={id} type="file" accept={PLACE_PHOTO_ACCEPT} disabled={busy} className="sr-only" data-business-logo-input
   onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void pick(f);}}/>
  {picked?<>
   <label className="flex items-start gap-2.5 text-sm text-[#334155]">
    <input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)} disabled={busy} data-business-logo-rights className="mt-0.5 h-5 w-5 shrink-0 accent-[#009FD9]"/>
    <span>{t('Confirmo que este es el logo de mi negocio y que tengo permiso para publicarlo.','I confirm this is the logo of my business and that I have permission to publish it.')}</span>
   </label>
   <div className="flex flex-wrap gap-2">
    <button type="button" data-business-logo-save disabled={busy||!rights} onClick={()=>void save()} className={`${btn} bg-[#162543] text-white`}>{busy?t('Subiendo…','Uploading…'):t('Guardar logo','Save logo')}</button>
    <label htmlFor={id} className={`${btn} cursor-pointer border border-slate-300 bg-white text-[#162543]`}>{t('Elegir otra imagen','Choose another image')}</label>
    <button type="button" disabled={busy} onClick={()=>{setPicked(null);setMessage(null);}} className={`${btn} text-[#162543] underline`}>{t('Cancelar','Cancel')}</button>
   </div>
  </>:confirming?<div className="flex flex-wrap items-center gap-2">
    <span className="w-full text-sm">{t('¿Quitar su logo? Su ficha volverá a mostrar el que tenía antes o las iniciales.','Remove your logo? Your page will show the previous one or the initials again.')}</span>
    <button type="button" data-business-logo-remove-confirm disabled={busy} onClick={()=>void remove()} className={`${btn} border border-slate-300 bg-white text-[#162543]`}>{t('Sí, quitar','Yes, remove')}</button>
    <button type="button" disabled={busy} onClick={()=>setConfirming(false)} className={`${btn} text-[#162543] underline`}>{t('Cancelar','Cancel')}</button>
   </div>:<div className="flex flex-wrap gap-2">
    <label htmlFor={id} data-business-logo-choose className={`${btn} cursor-pointer border border-[#162543] bg-white text-[#162543] hover:bg-[#F7FAFC] ${busy?'pointer-events-none opacity-50':''}`}><ImagePlus aria-hidden className="h-4 w-4 shrink-0"/>{ownLogoId?t('Cambiar logo','Change logo'):t('Subir mi logo','Upload my logo')}</label>
    {ownLogoId&&<button type="button" data-business-logo-remove disabled={busy} onClick={()=>{setMessage(null);setConfirming(true);}} className={`${btn} border border-slate-300 bg-white text-[#162543]`}>{t('Quitar logo','Remove logo')}</button>}
   </div>}
  {message&&<p role={message.ok?'status':'alert'} className={`text-sm font-semibold ${message.ok?'text-emerald-700':'text-red-700'}`}>{message.text}</p>}
 </section>;
}
