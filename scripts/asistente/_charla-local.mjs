// A whole conversation against the real route, without a model: what the browser sends back each time (as conversar.mjs does).
import {rutaLocal} from './_ruta-local.mjs';
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
/** The general options of an answer with no button of its own (salida.ts): not results. */
const OPCIONES=/^(?:\/en)?\/(?:servicios|publicar-solicitud|herramientas|soporte)$/;
/** What the person sees, and the facts kept in the open form: not the raw messages it keeps to read them again. */
const visto=q=>{const {dichos:_,charla:__,sin_leer:___,...datos}=q.flujo?.estado?.datos??q.card?.flujo?.datos??{};
 return [q.text,q.card?`${q.card.title} ${q.card.fields.map(f=>`${f.label}: ${f.value}`).join(' | ')}`:'',...(q.items??[]).map((x,i)=>x.subtitle===undefined&&OPCIONES.test(x.href)?`(${x.title})`:`${i+1}. ${x.title} · ${x.subtitle??''}`),q.chips?.length?`[${q.chips.map(x=>x.label??x).join('] [')}]`:'',q.href?`-> ${q.ctaLabel}: ${q.href}`:'',Object.keys(datos).length?JSON.stringify(datos):'',q.flujo?.estado?.fila?JSON.stringify(q.flujo.estado.fila):''].filter(Boolean).join('\n');};
export async function rutaSinModelo(){const r=await rutaLocal({guiada:true});if(r.llamadas.length)throw Error('modelo');return r;}
export async function charlaLocal(ruta,textos,locale='es',alFinal){
 const msgs=[],salida=[];let flujo=null,tarjeta=null;
 for(const text of textos){
  const abierto=flujo&&!flujo.hecho;
  const r=await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),lista:memoriaDelChat(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   history:msgs.filter(m=>!m.deFlujo&&!m.flujo).slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())}),j=await r.json();
  msgs.push({role:'user',body:text,...(abierto?{deFlujo:true}:{})});
  for(const q of j.replies??[]){const e=q.flujo?.estado??q.card?.flujo;if(e)flujo=e;msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco,...(e?{flujo:{estado:e}}:{})});}
  if(j.finDeFlujo)flujo=null;
  // The card counts while it is the last thing said about the form: a question after it means that something is missing.
  for(const q of j.replies??[])if(q.kind==='confirm')tarjeta=q.card;else if(q.flujo)tarjeta=null;
  salida.push((j.replies??[]).map(visto).join('\n')||j.error||'');
 }
 await alFinal?.(tarjeta);
 return salida;
}
/** A document from the first message to «Confirmar», with an account: `guardado` is exactly what would be saved. */
export async function documentoLocal(ruta,textos,locale='es'){
 const {servidorDeDocumentos:s}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');let guardado=null,confirma=null;
 Object.assign(s,{cuenta:async()=>({nombre:'Cuenta De Prueba',correo:'cuenta@example.com',telefono:'87770000',ubicacion:'',enlace:''}),ultimoCv:async()=>null,esSuyo:async()=>true,
  guardarDocumento:async o=>{guardado=o;return {ok:true};},guardarCotizacion:async o=>{guardado={tipo:'cotizacion',...o};return {ok:true,id:o.documentId,numero:'1',archivo:'x.pdf'};}});
 globalThis.__asistente.user={id:'00000000-0000-4000-8000-000000000001'};
 try{const salida=await charlaLocal(ruta,textos,locale,async tarjeta=>{if(tarjeta)confirma=await (await ruta.pedir({action:'confirm',card:{tool:tarjeta.tool,input:tarjeta.input},locale,platform:'web'})).json();});return {salida,guardado,confirma};}
 finally{globalThis.__asistente.user=null;}
}
