/**
 * ROUND 107 (28-Dec-2026). Resumes that did not finish and plain questions about the site: 40 conversations written before reading the code.
 * With no model: what is said comes from the rules.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw Error('sin cupo');}});
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const CHARLAS=Object.fromEntries(JSON.parse(readFileSync(new URL('./charlas/ronda107-2026-12-28.json',import.meta.url),'utf8')).map(c=>[c.id,c]));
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
/** `n`: which answer, from the end when negative. */
const cada=async(casos,revisa)=>{for(const o of AMBOS)for(const [id,n,...x] of casos){const r=await charlar(id,o);revisa(r.at(n),x,`${id} ${o} ${CHARLAS[id].t.at(n)} => ${r.at(n)}`);}};
const si=casos=>cada(casos,(t,x,m)=>{for(const re of x)assert.match(t,re,m);});
const no=casos=>cada(casos,(t,x,m)=>{for(const re of x)assert.doesNotMatch(t,re,m);});

test('with nothing to write, the resume closes and no question is left',async()=>{
 const casos=['a01','a02','a11','a16','a18','b20'].map(id=>[id,id==='b20'?-2:-1]);
 await no(casos.map(c=>[...c,/\?/]));
 await si(casos.map(c=>[...c,/lo dejamos aquí|leave it here/]));
});
test('with something told, the last word gives the text',async()=>{
 await si([['a05',-1,/Mesero 2 años/],['a07',-1,/Limpieza en casas 5 años/],['a08',-1,/Chofer\. Licencia B1/],['a12',-2,/Cashier 3 years/],['a14',-1,/Gardner/],['a03',3,/ayudante de construcción/]]);
 await no([['a12',-2,/did not get to put/],['a03',3,/ya le dije/]]);
});
test('tired of questions, or three «no»: it stops asking, and the same answer is not given twice',async()=>{
 await no([['a04',3,/\?/],['a06',1,/\?/],['a13',1,/\?/],['a09',2,/\?/],['a09',3,/\?/],['a17',1,/\?|mañana/]]);
 for(const o of AMBOS){const r=await charlar('a09',o);assert.equal(new Set(r.slice(1)).size,3,r.join('\n'));}
});
test('what is talk does not go into the paper',async()=>{
 await no([['a02',-1,/trabajado\./],['a08',-2,/Soy yo otra vez/],['a10',-1,/pos no se|no tengo telefono/],['a19',-2,/Experiencia": "Mejor busco/],['a17',-1,/"Sido/]]);
 await si([['a08',-2,/Licencia B1/],['a08',2,/aquí seguimos/],['a17',-1,/He sido niñera/],['a19',-2,/Empleos/]]);
});
test('a cost asked in the middle of the resume is never a price of the guide',async()=>{
 await no([['a07',3,/₡/],['a14',3,/₡|published prices/]]);
 await si([['a07',3,/no lo tengo verificado/],['a07',4,/Seguimos con su currículum/],['a14',3,/is free/]]);
});
test('plain questions about the site get an answer, not a search nor «I did not get it»',async()=>{
 const NADA=/No le entendí|I did not quite|no enciende|Corredor de seguros|¿Busca /;
 const casos=[['b02',0],['b03',1],['b06',0],['b06',1],['b07',0],['b10',0],['b11',1],['b14',2],['b16',-1],['b17',0],['b17',1],['b20',0],['a19',-1]];
 await no(casos.map(c=>[...c,NADA]));
 await si([['b03',1,/gratis/],['b11',1,/se borran/],['b16',-1,/Mi perfil/],['b17',0,/Mi perfil/],['b17',1,/soporte/],['a19',-1,/empleos/]]);
 await no([['a19',-1,/"veo"/]]);
});
/** With the model first and no quota, «seguro?» is left for the model: only the usual order answers it by rule. */
test('«seguro?» after «it is free» is about the price, never a list of insurance brokers',async()=>{
 const [r,m]=[await charlar('b05',false),await charlar('b05',true)];assert.match(r[2],/gratis/);assert.doesNotMatch(m[2],/Corredor/);
});
test('«¿Busca ...?» is not asked twice: what it costs is answered, with no amount',async()=>{
 await no([['b18',1,/¿Busca |₡/]]);await si([['b18',1,/propuestas con precio/]]);
});
test('after two «I did not get it», a way out and not the same menu',async()=>{
 await si([['b15',-1,/no le insisto|I will not insist|we leave it there/]]);
 for(const o of AMBOS){const r=await charlar('b15',o);assert.notEqual(r[1],r[2]);}
});
