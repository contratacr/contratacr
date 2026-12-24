// A whole conversation against the real route, without a model: what the browser sends back each time (as conversar.mjs does).
import {rutaLocal} from './_ruta-local.mjs';
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
/** What the person sees, and the facts kept in the open form: not the raw messages it keeps to read them again. */
const visto=q=>{const {dichos:_,charla:__,sin_leer:___,...datos}=q.flujo?.estado?.datos??q.card?.flujo?.datos??{};
 return [q.text,q.card?`${q.card.title} ${q.card.fields.map(f=>`${f.label}: ${f.value}`).join(' | ')}`:'',...(q.items??[]).map((x,i)=>`${i+1}. ${x.title} · ${x.subtitle??''}`),q.chips?.length?`[${q.chips.map(x=>x.label??x).join('] [')}]`:'',q.href?`-> ${q.ctaLabel}: ${q.href}`:'',Object.keys(datos).length?JSON.stringify(datos):'',q.flujo?.estado?.fila?JSON.stringify(q.flujo.estado.fila):''].filter(Boolean).join('\n');};
export async function rutaSinModelo(){const r=await rutaLocal({guiada:true});if(r.llamadas.length)throw Error('modelo');return r;}
export async function charlaLocal(ruta,textos,locale='es'){
 const msgs=[],salida=[];let flujo=null;
 for(const text of textos){
  const abierto=flujo&&!flujo.hecho;
  const r=await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),lista:memoriaDelChat(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   history:msgs.filter(m=>!m.deFlujo&&!m.flujo).slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())}),j=await r.json();
  msgs.push({role:'user',body:text,...(abierto?{deFlujo:true}:{})});
  for(const q of j.replies??[]){const e=q.flujo?.estado??q.card?.flujo;if(e)flujo=e;msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco,...(e?{flujo:{estado:e}}:{})});}
  if(j.finDeFlujo)flujo=null;
  salida.push((j.replies??[]).map(visto).join('\n')||j.error||'');
 }
 return salida;
}
