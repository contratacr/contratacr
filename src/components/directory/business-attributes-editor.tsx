'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {attrValueText} from '@/lib/directory/place-questions';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {tellPlaceRevision,useBusinessDirty,usePlaceRevision} from './business-unsaved';

/**
 * Yelp parity Y35 (migration 582): «Mi negocio › Contacto, horario y descripción › Comodidades». The owner states the
 * yes/no facts of the section (the same keys the community questions ask: reservas, parqueo, wifi, SINPE Móvil…).
 * "Sin indicar" leaves it to the community answers. The place's own value always wins on the public page.
 * CAS by the place revision (409 reloads), idempotent action while the same change is retried.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
type State={revision:number;keys:string[];values:Record<string,boolean|null>};
export function BusinessAttributesEditor({locale,expectedActor,placeId}:{locale:string;expectedActor:string;placeId:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [data,setData]=useState<State|null>(null),[values,setValues]=useState<Record<string,boolean|null>>({}),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null),[nonce,setNonce]=useState(0);
 const action=useRef<{id:string;key:string}|null>(null);
 useEffect(()=>{let alive=true;
  fetch(`/api/negocio/perfil?placeId=${placeId}&parte=atributos`,{cache:'no-store',headers:{'x-pro-expected-actor':expectedActor}}).then(r=>r.ok?r.json():Promise.reject())
   .then((j:State)=>{if(!alive)return;setData(j);setValues(j.values);})
   .catch(()=>{if(alive)setMsg({ok:false,text:t('No se pudieron cargar las comodidades. Recargue la página.','Could not load the amenities. Please reload.')});});
  return ()=>{alive=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[placeId,nonce,expectedActor]);
 useBusinessDirty('attributes',!!data&&data.keys.some(k=>(values[k]??null)!==(data.values[k]??null)));
 usePlaceRevision(placeId,useCallback((from,to)=>setData(d=>d&&d.revision===from?{...d,revision:to}:d),[]));
 if(data&&data.keys.length===0)return null;
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!data)return;
  const changed=Object.fromEntries(data.keys.filter(k=>values[k]!==data.values[k]).map(k=>[k,values[k]??null]));
  if(!Object.keys(changed).length){setMsg({ok:true,text:t('No hay cambios que guardar.','There are no changes to save.')});return;}
  const key=JSON.stringify(changed);if(!action.current||action.current.key!==key)action.current={id:crypto.randomUUID(),key};
  setBusy(true);setMsg(null);
  try{
   const r=await fetch('/api/negocio/perfil',{method:'POST',headers:{'content-type':'application/json','x-pro-expected-actor':expectedActor},
    body:JSON.stringify({action:'attributes',actionId:action.current.id,placeId,revision:data.revision,attributes:changed})});
   if(r.ok){const j=await r.json() as {revision:number};setData({...data,revision:j.revision,values:{...data.values,...changed}});tellPlaceRevision({placeId,from:data.revision,to:j.revision});action.current=null;
    setMsg({ok:true,text:t('Guardado. Ya se ve en su ficha pública.','Saved. It already shows on your public page.')});return;}
   if(r.status===409){action.current=null;setNonce(n=>n+1);setMsg({ok:false,text:t('La ficha cambió mientras editaba. Cargamos la versión actual: revise y guarde de nuevo.','The page changed while you were editing. We loaded the current version: check it and save again.')});return;}
   setMsg({ok:false,text:r.status===403?t('Solo el dueño o los administradores de este negocio pueden editarlo.','Only the owner or managers of this business can edit it.'):t('No se pudo guardar. Reintente.','Could not save. Please retry.')});
  }catch{setMsg({ok:false,text:t('No se pudo comprobar el guardado. Reintente: no se duplicará.','Could not confirm the save. Retry: it will not be duplicated.')});}finally{setBusy(false);}
 };
 const opt=(k:string,v:boolean|null,label:string)=><label className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm ${values[k]===v?'border-[#162543] bg-[#162543] text-white':'border-slate-300 bg-white text-[#162543]'}`}>
  <input type="radio" className="sr-only" name={`attr-${k}`} checked={values[k]===v} onChange={()=>setValues(s=>({...s,[k]:v}))} data-business-attr-option={`${k}:${v===null?'none':v?'yes':'no'}`}/>{label}</label>;
 return <form onSubmit={save} data-business-attributes-form data-ready={data?'':undefined} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
  <h2 className="text-lg font-bold">{t('Servicios y facilidades','Services and amenities')}</h2>
  <p className="text-sm text-slate-700">{t('Lo que indique aquí se muestra en "Servicios y facilidades" de su ficha y tiene prioridad sobre las respuestas de los clientes. "Sin indicar" deja que respondan los clientes.','What you state here shows under "Services and amenities" on your page and takes priority over customer answers. "Not stated" lets customers answer.')}</p>
  {!data?(msg?null:<PanelListSkeleton compacto rows={3}/>)
  :<fieldset className="space-y-3"><legend className="sr-only">{t('Servicios y facilidades','Services and amenities')}</legend>{data.keys.map(k=><div key={k} data-business-attr={k} className="space-y-1.5">
   <p className="text-[15px] font-semibold">{attrValueText(k,true,en)}</p>
   <div className="flex flex-wrap gap-2">{opt(k,true,t('Sí','Yes'))}{opt(k,false,t('No','No'))}{opt(k,null,t('Sin indicar','Not stated'))}</div></div>)}</fieldset>}
  {msg&&<p role={msg.ok?'status':'alert'} data-business-attributes-msg={msg.ok?'ok':'error'} className={`text-sm font-semibold ${msg.ok?'text-emerald-700':'text-red-700'}`}>{msg.text}</p>}
  <button type="submit" disabled={busy||!data} className={primary}>{t('Guardar comodidades','Save amenities')}</button>
 </form>;
}
