// The rules that answer before the model (por-asunto.ts and cuenta-corrida.ts, rounds 64 and 65), compared in three ways with the model on:
//   sin       without them; the model gets what they would have answered
//   con       with them, as they are now
//   respaldo  without them, and only if the model was asked and did not answer (error, limit, no model), the same message again with them
//
//   node scripts/asistente/comparar-reglas.mjs --simulado                                   no model, 0 neurons: only that the script works
//   node scripts/asistente/comparar-reglas.mjs --ia wrangler:<config.json> --gastadas 1200 --tope 6000 --salida <folder outside the repository>
//
// --gastadas: neurons already spent today (calendar day of Costa Rica), as the panel of Cloudflare says. With --tope it cannot go over 60 000.
// It stops by itself before a conversation that could go over --tope. Each conversation is run in the three ways before the next one, so that all
// three have the same ones wherever it stops. It writes lectura.json (A, B and C in another order each time, for a reader who must not know which
// is which), clave.json (which is which: not for the reader) and resumen.json.
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),opcion=(n,d='')=>{const i=args.indexOf('--'+n);return i<0?d:args[i+1]??d;},simulado=args.includes('--simulado');
const DIA=60000,tope=Number(opcion('tope','0')),gastadas=Number(opcion('gastadas','NaN')),ia=opcion('ia');
if(!simulado){
 if(!ia){console.error('Falta --ia (o --simulado)');process.exit(1);}
 if(!(tope>0)||!(gastadas>=0)){console.error('Faltan --tope y --gastadas: cuántas neuronas puede usar y cuántas van hoy');process.exit(1);}
 if(gastadas+tope>DIA){console.error(`${gastadas} + ${tope} pasa de ${DIA}: baje --tope`);process.exit(1);}
}
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const src=new URL('../../src/lib/asistente/',import.meta.url).href,VARIANTES=['sin','con','respaldo'];
globalThis.__reglas='con';globalThis.__conto=0;globalThis.__cuenta=x=>{if(x)globalThis.__conto++;return x;};
// The two modules as they are, with a switch: nothing of the application changes for this.
const otros={
 '@/lib/asistente/por-asunto':`import * as r from '${src}por-asunto.ts';const con=()=>globalThis.__reglas==='con';export const ABIERTO=r.ABIERTO,preguntaAlgo=r.preguntaAlgo,porAsunto=(...a)=>con()?globalThis.__cuenta(r.porAsunto(...a)):null,docDe=(...a)=>con()?r.docDe(...a):null,esDeAsunto=(...a)=>con()&&r.esDeAsunto(...a);`,
 '@/lib/asistente/cuenta-corrida':`import * as r from '${src}cuenta-corrida.ts';export const cuentaCorrida=(...a)=>globalThis.__reglas==='con'?globalThis.__cuenta(r.cuentaCorrida(...a)):null;`,
};
const {rutaLocal}=await import('./_ruta-local.mjs');
// Without a model: every third message finds it down, so that the third way is used too.
let turno=0;const falso=async()=>{const G=globalThis.__asistente,falla=turno%3===0;G.llamadas.push({model:'simulado',ms:1,in:0,out:0,neuronas:falla?0:20,...(falla?{error:'simulado'}:{})});if(falla)throw Error('simulado');return {response:'{}'};};
const ruta=await rutaLocal({ia:simulado?falso:ia,guiada:true,otros}),G=globalThis.__asistente,modelo=G.ia;
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const decir=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:decir(...a);console.warn=console.error=()=>{};
/** What a call cost; when the answer does not say it, it counts as a full reading, never as nothing. */
const costo=ls=>ls.reduce((n,x)=>n+(x.guardada?0:x.error?0:x.neuronas||25),0),gasto=()=>costo(ruta.llamadas);
const visto=q=>[q.text,q.ctaLabel&&`[${q.ctaLabel}]`,...(q.items??[]).map((x,i)=>`${i+1}. ${x.title}`),...(q.chips??[]).map(c=>`(${c.label??c})`)].filter(Boolean).join('\n');
async function charla(c,variante){
 const msgs=[],turnos=[];let regla=0,respaldo=0;const de=ruta.llamadas.length;let ms=0;
 for(const text of c.t){
  const cuerpo=()=>({action:'propose',text,lista:memoriaDelChat(msgs),locale:c.l??'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())});
  const pide=async()=>(await ruta.pedir(cuerpo())).json(),t0=performance.now(),antes=ruta.llamadas.length;turno++;globalThis.__conto=0;
  globalThis.__reglas=variante==='con'?'con':'sin';let j=await pide();
  const usadas=ruta.llamadas.slice(antes);
  if(variante==='respaldo'&&usadas.length&&usadas.every(x=>x.error)){globalThis.__reglas='con';G.ia=null;j=await pide();G.ia=modelo;respaldo++;}
  if(globalThis.__conto)regla++;ms+=performance.now()-t0;
  msgs.push({role:'user',body:text});for(const q of j.replies??[])msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco});
  turnos.push({persona:text,asistente:(j.replies??[]).map(visto).join('\n')||j.error||''});
 }
 const ls=ruta.llamadas.slice(de);return {turnos,regla,respaldo,ms:Math.round(ms),llamadas:ls.length,errores:ls.filter(x=>x.error).length,neuronas:costo(ls)};
}
const archivos=args.flatMap((a,i)=>a==='--charlas'?[args[i+1]]:[]),lista=(archivos.length?archivos:['charlas/ronda65-2026-12-26.json','charlas/ronda65-trampas-2026-12-26.json']).flatMap(f=>JSON.parse(readFileSync(new URL(f,import.meta.url),'utf8')));
// In an order that is not that of the file, and always the same: wherever it stops there is some of everything.
const orden=x=>createHash('sha256').update('65'+x).digest('hex'),charlas=lista.map(c=>({c,k:orden(JSON.stringify(c.t))})).sort((a,b)=>a.k<b.k?-1:1).map(x=>x.c).slice(0,simulado?12:undefined);
const lectura=[],clave=[],suma=Object.fromEntries(VARIANTES.map(v=>[v,{charlas:0,mensajes:0,regla:0,respaldo:0,llamadas:0,errores:0,neuronas:0,ms:0}]));let mayor=0,paro='';
for(const [i,c] of charlas.entries()){
 // The most expensive so far, and at the start 60 for each message and way: it is never known only after going over.
 const falta=Math.max(mayor,c.t.length*3*60);if(!simulado&&gasto()+falta>tope){paro=`tope: van ${Math.round(gasto())} de ${tope}`;break;}
 const de=gasto(),r={};for(const v of [...VARIANTES].sort((a,b)=>orden(i+a)<orden(i+b)?-1:1)){r[v]=await charla(c,v);const s=suma[v];s.charlas++;s.mensajes+=c.t.length;for(const k of ['regla','respaldo','llamadas','errores','neuronas','ms'])s[k]+=r[v][k];}
 mayor=Math.max(mayor,gasto()-de);
 const letras=[...VARIANTES].sort((a,b)=>orden(a+i+c.t[0])<orden(b+i+c.t[0])?-1:1);
 lectura.push({n:i+1,idioma:c.l??'es',espera:c.e??c.por??'',...(c.bien?{monto:c.bien}:{}),...Object.fromEntries(letras.map((v,k)=>['ABC'[k],r[v].turnos]))});clave.push({n:i+1,...Object.fromEntries(letras.map((v,k)=>['ABC'[k],v]))});
}
const salida=opcion('salida')||mkdtempSync(`${tmpdir()}/reglas-`);mkdirSync(salida,{recursive:true});
const resumen={simulado,tope,gastadas:simulado?0:gastadas,neuronas:Math.round(gasto()),paro:paro||'todas',de:charlas.length,...suma};
for(const [n,x] of [['lectura',lectura],['clave',clave],['resumen',resumen]])writeFileSync(`${salida}/${n}.json`,JSON.stringify(x,null,1));
decir(JSON.stringify(resumen,null,1));decir(`\nEscrito en ${salida}. Para calificar: lectura.json a un lector que no vea clave.json; de 0 a 4 cada letra de cada conversación.`);
await ruta.cerrar();process.exit(0);
