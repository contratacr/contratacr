// Conversations of several turns against the real route, without a model: each answer is compared with what was written before seeing it.
// «e», per turn: every expression has to be in the answer (texts, addresses, buttons); «!...» must not be; «@2» is the second name of the last list.
import {conNegocio} from './_negocios.mjs';
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
/* Two answers are two paragraphs. A «##» between them was read as a fault of the assistant by two readers (round 95). */
export const dicho=replies=>replies.map(q=>[q.text,q.ctaLabel,q.href,...(q.items??[]).map(i=>`${i.title}→${i.href}`),...(q.followUps??[]).map(f=>`(${f.label})`),...(q.chips??[]).map(c=>`[${c.label??c}]`)].filter(Boolean).join(' | ')).join('\n\n');
/** What the browser sends back each time, turn by turn (as charlaLocal does). */
export async function charla(ruta,textos,locale='es',quien='visita'){
 const msgs=[],salida=[];
 for(const text of textos){
  const history=msgs.slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim());
  const de=performance.now(),j=await conNegocio(quien,async()=>(await ruta.pedir({action:'propose',text,lista:memoriaDelChat(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:msgs.slice(-40).map(m=>({role:m.role,content:m.body.slice(0,900)})).filter(m=>m.content.trim()),history})).json()),ms=performance.now()-de;
  msgs.push({role:'user',body:text});
  for(const q of j.replies??[])msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco});
  salida.push({replies:j.replies??[],texto:dicho(j.replies??[])||`ERROR ${j.error??''}`,ms});
 }
 return salida;
}
export function fallos({t,e},salida){
 const mal=[];let lista=[];
 t.forEach((dice,i)=>{
  const r=salida[i].texto;
  for(const x of e[i]){
   const n=/^@(\d)$/.exec(x),ok=n?!!lista[n[1]-1]&&r.includes(lista[n[1]-1]):x.startsWith('!')?!new RegExp(x.slice(1),'is').test(r):new RegExp(x,'is').test(r);
   if(!ok)mal.push({turno:i+1,dice,espera:n?`${x} ${lista[n[1]-1]}`:x,dio:r});
  }
  const nombres=salida[i].replies.flatMap(q=>q.items??[]).filter(x=>x.subtitle!==undefined).map(x=>x.title);if(nombres.length)lista=nombres;
 });
 return mal;
}
