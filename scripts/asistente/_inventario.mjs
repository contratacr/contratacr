// The whole inventory of what the assistant offers, without a model: each answer, its addresses and what happens when each of its
// options is tapped, in both languages, signed out, as a client and as a professional, with and without results and place.
import {memoriaDelChat} from '../../src/lib/asistente/memoria-del-chat.ts';
const G=globalThis.__asistente,CUENTAS={visitante:null,cliente:{id:'00000000-0000-4000-8000-000000000001',cliente:true},profesional:{id:'00000000-0000-4000-8000-000000000002'}};
const lee=(await import('./_destinos.mjs')).lee,{enlacesDe,opcionesDe}=await import('./_destinos.mjs');
export const COPIA={es:JSON.parse(lee('messages/es.json')).asistenteApi,en:JSON.parse(lee('messages/en.json')).asistenteApi};
/** One posting of each board, for the answers with results. */
const base={location_label:'Heredia, Heredia',created_at:new Date().toISOString()};
const TABLERO={empleos:[{...base,id:'cajera-heredia-0a1b2c3d',title:'Cajera',employer_name:'Tienda',workplace_type:'onsite',employment_type:'full_time'}],proyectos:[{...base,id:'pintar-sala-0a1b2c3d',title:'Pintar la sala',category_name:'Pintura'}],promociones:[{...base,id:'corte-0a1b2c3d',title:'Corte',professional_name:'Ana Mora',price_now:5000,currency:'CRC'}]};
export const conCuenta=async(quien,f)=>{G.user=CUENTAS[quien];try{return await f();}finally{G.user=null;}};
/** `vacio`: nobody anywhere, neither profiles nor places nor postings. */
export const conResultados=async(hay,f)=>{const {perfiles,lugares}=G;G.tablero=hay?(s=>({items:TABLERO[s],total:1,facets:{categorias:[]}})):undefined;if(!hay)Object.assign(G,{perfiles:()=>[],lugares:()=>[]});try{return await f();}finally{Object.assign(G,{perfiles,lugares,tablero:undefined});}};
/** A conversation as the browser keeps it (ai-concierge.tsx). `path`: the page where it is open. */
export const nueva=(locale,path='/asistente')=>({locale,path,msgs:[],flujo:null});
export async function decir(ruta,c,text){
 const {msgs,flujo}=c,abierto=flujo&&!flujo.hecho,r=await ruta.pedir({action:'propose',text,...(flujo?{flujo}:{}),lista:memoriaDelChat(msgs),locale:c.locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:c.path},
  history:msgs.filter(m=>!m.deFlujo&&!m.flujo).slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())}),j=await r.json();
 const n={...c,msgs:[...msgs,{role:'user',body:text,...(abierto?{deFlujo:true}:{})}]};
 for(const q of j.replies??[]){const e=q.flujo?.estado??q.card?.flujo;if(e)n.flujo=e;n.msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco,...(e?{flujo:{estado:e}}:{})});}
 if(j.finDeFlujo)n.flujo=null;
 return {c:n,estado:r.status,replies:j.replies??[]};
}
const NO_ENTIENDE=l=>[COPIA[l].noEntendiOpciones,COPIA[l].noEntendi,COPIA[l].error,COPIA[l].falloOpciones,COPIA[l].vacio,COPIA[l].queBuscaOtra,COPIA[l].queBusca];
/** What is wrong with the answer to a tapped option. */
export function malDelToque(antes,opcion,d,llamadas){
 const mal=[],l=antes.locale,textos=d.replies.map(r=>r.text??''),previa=antes.msgs.findLast(m=>m.role==='assistant')?.body??'',otraCosa=['es','en'].some(x=>COPIA[x].otraCosa===opcion.text);
 if(d.estado!==200||!d.replies.length)return [`responde ${d.estado}`];
 if(llamadas)mal.push('le preguntó al modelo');
 if(['es','en'].some(x=>textos.some(t=>NO_ENTIENDE(x).slice(0,otraCosa?5:7).includes(t))))mal.push('no le entendí');
 if(textos.some(t=>t&&t===previa&&!d.replies.some(r=>r.items?.length)))mal.push('repite la misma respuesta');
 if(/^(?:Abiertos ahora|Open now)$/.test(opcion.label)&&!d.replies.some(r=>/openNow=1/.test(r.href??'')||/horario abierto|open now/i.test(r.text??'')))mal.push('no muestra los abiertos');
 // The name of one of the list: that one.
 const uno=antes.msgs.flatMap(m=>m.items??[]).find(x=>x.title===opcion.text);if(uno&&!textos.some(t=>t.includes(uno.title)))mal.push('no habla de quien se tocó');
 return mal;
}
/** Walks an answer and taps everything it offers, `hondo` answers down. `ver(texto, respuesta, conversación)` sees each one. */
export async function recorrer(ruta,c,text,{hondo=2,ver,toque,vistas=new Set(),antes=null,opcion=null}={}){
 ruta.contadas=0;const d=await decir(ruta,c,text);
 if(opcion)toque?.(c,opcion,d,ruta.contadas);
 for(const r of d.replies)ver?.(text,r,d.c);
 if(!hondo)return;
 for(const r of d.replies)for(const o of opcionesDe(r)){
  // The same option after the same kind of answer is one case, whoever is on the list.
  const k=JSON.stringify([c.locale,(r.text??'').replace(/"[^"]*"|\d+/g,'*').slice(0,60),o.text]);if(vistas.has(k))continue;vistas.add(k);
  await recorrer(ruta,d.c,o.text,{hondo:hondo-1,ver,toque,vistas,opcion:o});
 }
}
export {enlacesDe,opcionesDe,CUENTAS};
