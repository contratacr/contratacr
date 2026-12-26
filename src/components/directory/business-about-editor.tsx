'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Skeleton} from '@/components/ui/content-loading';
import {useBusinessDirty} from './business-unsaved';

/**
 * Yelp parity Y35 (migration 581): «Mi negocio › Contacto, horario y descripción › Sobre el negocio». The owner or a
 * manager writes up to 1500 characters (no links) shown on the public page under «Información», marked as written by
 * the business. CAS by revision (409 reloads the current text), idempotent action while the same text is retried.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
export function BusinessAboutEditor({locale,expectedActor,placeId}:{locale:string;expectedActor:string;placeId:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [text,setText]=useState(''),[saved,setSaved]=useState(''),[revision,setRevision]=useState<number|null>(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null),[nonce,setNonce]=useState(0);
 const action=useRef<{id:string;text:string}|null>(null);
 useEffect(()=>{let alive=true;
  fetch(`/api/negocio/perfil?placeId=${placeId}&parte=descripcion`,{cache:'no-store',headers:{'x-pro-expected-actor':expectedActor}}).then(r=>r.ok?r.json():Promise.reject())
   .then((j:{about:string|null;revision:number})=>{if(!alive)return;setText(j.about??'');setSaved(j.about??'');setRevision(j.revision);})
   .catch(()=>{if(alive)setMsg({ok:false,text:t('No se pudo cargar la descripción. Recargue la página.','Could not load the description. Please reload.')});});
  return ()=>{alive=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[placeId,nonce,expectedActor]);
 useBusinessDirty('about',revision!==null&&text!==saved);
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(revision===null)return;
  if(!action.current||action.current.text!==text)action.current={id:crypto.randomUUID(),text};
  setBusy(true);setMsg(null);
  try{
   const r=await fetch('/api/negocio/perfil',{method:'POST',headers:{'content-type':'application/json','x-pro-expected-actor':expectedActor},
    body:JSON.stringify({action:'about',actionId:action.current.id,placeId,revision,about:text})});
   if(r.ok){const j=await r.json() as {revision:number};setRevision(j.revision);setSaved(text);action.current=null;
    setMsg({ok:true,text:text.trim()?t('Guardado. Ya se ve en su ficha pública.','Saved. It already shows on your public page.'):t('Descripción quitada de su ficha.','Description removed from your page.')});return;}
   if(r.status===409){action.current=null;setNonce(n=>n+1);setMsg({ok:false,text:t('La descripción cambió mientras editaba. Cargamos la versión actual: revise y guarde de nuevo.','The description changed while you were editing. We loaded the current version: check it and save again.')});return;}
   setMsg({ok:false,text:r.status===400?t('Revise el texto: hasta 1500 caracteres y sin enlaces (use el campo Sitio web).','Check the text: up to 1500 characters and no links (use the Website field).')
    :r.status===403?t('Solo el dueño o los administradores de este negocio pueden editarlo.','Only the owner or managers of this business can edit it.'):t('No se pudo guardar. Reintente.','Could not save. Please retry.')});
  }catch{setMsg({ok:false,text:t('No se pudo comprobar el guardado. Reintente: no se duplicará.','Could not confirm the save. Retry: it will not be duplicated.')});}finally{setBusy(false);}
 };
 return <form onSubmit={save} data-business-about-form data-ready={revision!==null||undefined} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
  <h2 className="text-lg font-bold">{t('Sobre el negocio','About the business')}</h2>
  <label htmlFor="business-about" className="block text-sm text-slate-700">{t('Cuente qué ofrece, desde cuándo y qué lo distingue. Aparece en "Información" de su ficha.','Tell what you offer, since when and what sets you apart. It shows under "Information" on your page.')}</label>
  {/* While the saved text is on its way: a skeleton with the box's own size (6 lines of 24 px, its padding and border), not
      an empty box that fills in later; the counter keeps its line. A failed load shows the box with the notice below. */}
  {revision===null&&!msg?<Skeleton className="h-[170px] w-full rounded-xl"/>
  :<textarea id="business-about" value={text} onChange={e=>setText(e.target.value)} maxLength={1500} rows={6} disabled={revision===null}
   className={`block h-[170px] w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-[#162543] ${ring}`}/>}
  <p className={`text-xs text-[#52627a] ${revision===null&&!msg?'invisible':''}`}>{text.length} / 1500</p>
  {msg&&<p role={msg.ok?'status':'alert'} data-business-about-msg={msg.ok?'ok':'error'} className={`text-sm font-semibold ${msg.ok?'text-emerald-700':'text-red-700'}`}>{msg.text}</p>}
  <button type="submit" disabled={busy||revision===null} className={primary}>{t('Guardar descripción','Save description')}</button>
 </form>;
}
