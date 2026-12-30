/**
 * ROUND 108 (28-Dec-2026). Three things round 107 left open: «curriculun», «y después» / «ya lo intenté, no sirve», and «no tengo estudios» under the text.
 * With no model: what is said comes from the rules.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
import {sinFaltas} from '../../src/lib/asistente/faltas.ts';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const CHARLAS=Object.fromEntries(JSON.parse(readFileSync(new URL('./charlas/ronda108-2026-12-28.json',import.meta.url),'utf8')).map(c=>[c.id,c]));
const NADA=/No le entendí|I did not quite|No pude responder|I could not answer|no identifiqué|have not identified/;
const AMBOS=[false,true],dichas=new Map();
/** Each answer of a conversation, as the site sends each message. */
async function charlar(id,orden){
 const k=`${id}${orden}`;if(dichas.has(k))return dichas.get(k);
 if(orden)process.env.ASISTENTE_ORDEN='1';else delete process.env.ASISTENTE_ORDEN;
 const {l,t}=CHARLAS[id],msgs=[],out=[];
 for(const text of t){const j=await(await ruta.pedir({action:'propose',text,lista:memoriaDelChat(msgs),locale:l,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   charla:msgs.map(m=>({role:m.role,content:m.body.slice(0,900)})).filter(m=>m.content.trim()),history:msgs.slice(-8).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())})).json();
  msgs.push({role:'user',body:text});for(const q of j.replies??[])msgs.push({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco});
  out.push((j.replies??[]).map(q=>q.text).join('\n'));}
 dichas.set(k,out);return out;
}
const cada=async(ids,revisa)=>{for(const o of AMBOS)for(const id of ids){const r=await charlar(id,o);revisa(r,`${id} ${o} ${CHARLAS[id].t.join(' | ')} => ${r.join('\n---\n')}`);}};

test('a slip in «currículum» is read as the word, and other words stay',async()=>{
 for(const x of ['curriculun','Curiculum','curricullum','curriculm','currículun','curriculim','curiculo','currilum','curriculumn'])assert.match(sinFaltas(`mi ${x} por favor`),/^mi [Cc]urrículum por favor$/,x);
 for(const x of ['curriculum','Currículum','currículo','curriculo','curricular','currículums','currículo vitae','cubículo','https://x.cr/curiculum','juan@curiculum.cr'])assert.equal(sinFaltas(x),x);
 await cada(['a01','a02','a03','a05'],(r,m)=>{assert.match(r[0],/Currículum|Resume/,m);assert.doesNotMatch(r[0],NADA,m);});
 await cada(['a04'],(r,m)=>{assert.match(r[0],/Currículum/,m);assert.doesNotMatch(r[0],NADA,m);});
});
test('«y después» after how to register gives the next step',async()=>{
 await cada(['b01','b02'],(r,m)=>assert.match(r[1],/elija su servicio.*publique una solicitud/s,m));
 await cada(['b03'],(r,m)=>assert.match(r[1],/Mi negocio/,m));
 await cada(['b04'],(r,m)=>assert.match(r[1],/pick your service.*post a request/s,m));
});
test('«ya lo intenté, no sirve» gives a way out, with nothing made up',async()=>{
 await cada(['b05','b06'],(r,m)=>{assert.match(r[1],/soporte/,m);assert.doesNotMatch(r[1],NADA,m);assert.doesNotMatch(r[1],/₡|\d/,m);});
 await cada(['b07'],(r,m)=>{assert.match(r[1],/support/i,m);assert.doesNotMatch(r[1],NADA,m);});
});
test('and it still gives a way out one turn later, after the next step',async()=>{
 await cada(['b08','b09'],(r,m)=>{assert.match(r[2],/soporte/,m);assert.doesNotMatch(r[2],NADA,m);});
 await cada(['b10'],(r,m)=>{assert.match(r[2],/support/i,m);assert.doesNotMatch(r[2],NADA,m);});
});
test('«no tengo estudios» is not quoted under the text, and nothing is added to it',async()=>{
 await cada(['c01','c02'],(r,m)=>{const x=r.at(-1);assert.match(x,/No puse nada de estudios/,m);assert.doesNotMatch(x,/Tampoco|"no tengo estudios"|"no estudié"|Primaria|Secundaria/,m);});
 await cada(['c03'],(r,m)=>{const x=r.at(-1);assert.match(x,/I left studies out/,m);assert.doesNotMatch(x,/either|"i have no degree"/,m);});
});
