// The rules of rounds 64 to 67 that answer before the model or in its place (REGLAS below), compared in three ways with the model on:
//   sin       without them; the model gets what they would have answered
//   con       with them, as they are now
//   respaldo  without them, and only if the model was asked and did not answer (error, limit, too late), the same message again with them
//   leida     only the conversations of sums: with them, and before them the model reads the lines and the code adds them up (cuenta-leida.ts)
// What stays in all of them: danger and health, no-es-cuenta.ts (what is not a sum) and the small corrections of those rounds inside older files.
// The same question to the model, in the same conversation, is paid once: the other ways get the same answer after the same wait.
//
//   node scripts/asistente/comparar-reglas.mjs --simulado                                   no model, 0 neurons: only that the script works
//   node scripts/asistente/comparar-reglas.mjs --ia wrangler:<config.json> --gastadas 1200 --tope 6000 --salida <folder outside the repository>
//
// --gastadas: neurons already spent today (calendar day of Costa Rica), as the panel of Cloudflare says. With --tope it cannot go over 60 000.
// --formas con,leida: only those ways. --formas leida alone is the assistant as it is today, with every conversation: to compare two versions of the
// code, run it once with each one and the same CACHE_IA=<folder>, so that they differ only where their questions to the model do.
// It stops by itself before a conversation that could go over --tope. Each conversation is run in all its ways before the next one, so that all
// of them have the same ones wherever it stops. It writes lectura.json (A, B, C and D in another order each time, for a reader who must not know which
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
const src=new URL('../../src/lib/asistente/',import.meta.url).href,VARIANTES=opcion('formas','sin,con,respaldo,leida').split(','),formasDe=c=>VARIANTES.filter(v=>v!=='leida'||c.tipo==='cuentas'||VARIANTES.length===1);
globalThis.__reglas='con';globalThis.__conto=0;globalThis.__cuenta=x=>{if(x)globalThis.__conto++;return x;};
// Each module as it is, with a switch: nothing of the application changes for this. Off, each one says what it says when it knows nothing.
const REGLAS={
 'por-asunto':{porAsunto:'null',docDe:'null',esDeAsunto:'false'},
 'cuenta-corrida':{cuentaCorrida:'null'},
 'cuenta-de-la-charla':{cuentaDeLaCharla:'null',montosQueFaltan:'0',montoAMedias:'false',conPorcentajes:'a[0]',conAclaraciones:`{dichos:[...a[0].filter(h=>h.role==='user').map(h=>h.content),a[1]],aclaro:false,abierta:null}`},
 'cuenta-de-una-parte':{deUnaParte:'null'},
 'sigue-lo-abierto':{sigueLoAbierto:'null',sigoCon:'null',loNuevo:'null',loAbierto:'null'},
 'documento-en-curso':{documentoEnCurso:'null',sigueElDocumentoEnCurso:'null',anotaEnCurso:'null',abreElDocumento:'null',cuentaLoSuyo:'false',trozoDe:'false'},
 'sin-desviar':{sinDesviar:'null'},
},CONTESTA=/^(?:porAsunto|cuentaCorrida|cuentaDeLaCharla|deUnaParte|sigueLoAbierto|sigoCon|sigueElDocumentoEnCurso|anotaEnCurso|sinDesviar)$/;
const otros={};for(const [m,apagada] of Object.entries(REGLAS)){const son=[...readFileSync(new URL(`${src}${m}.ts`),'utf8').matchAll(/^export (?:const|function) (\w+)/gm)].map(x=>x[1]);for(const n of Object.keys(apagada))if(!son.includes(n))throw Error(`${m}.ts ya no tiene ${n}`);
 otros[`@/lib/asistente/${m}`]=`import * as r from '${src}${m}.ts';`+son.map(n=>n in apagada?`export const ${n}=(...a)=>globalThis.__reglas==='con'?${CONTESTA.test(n)?`globalThis.__cuenta(r.${n}(...a))`:`r.${n}(...a)`}:(${apagada[n]});`:`export const ${n}=r.${n};`).join('');}
const {rutaLocal}=await import('./_ruta-local.mjs');
// Without a model: every third message finds it down, so that the third way is used too.
let turno=0;const falso=async()=>{const G=globalThis.__asistente,falla=turno%3===0;G.llamadas.push({model:'simulado',ms:1,in:0,out:0,neuronas:falla?0:20,...(falla?{error:'simulado'}:{})});if(falla)throw Error('simulado');return {response:'{}'};};
const ruta=await rutaLocal({ia:simulado?falso:ia,guiada:true,otros}),G=globalThis.__asistente,real=G.ia;
// Every question to the model: how it ended, and the answer kept for the other ways of the same conversation.
const espera=ms=>new Promise(f=>setTimeout(f,ms));let preguntas=[],guardadas=new Map(),veces=new Map();
const modelo={run:async(model,inputs)=>{
 const k0=createHash('sha256').update(JSON.stringify([model,inputs])).digest('hex'),n=(veces.get(k0)??0)+1,k=k0+n;veces.set(k0,n);
 const q={estado:'espera'},de=performance.now();preguntas.push(q);let g=guardadas.get(k);
 if(!g){g={};g.p=Promise.resolve(real.run(model,inputs)).then(x=>({x}),e=>({e})).then(o=>{g.ms=performance.now()-de;return o;});guardadas.set(k,g);}
 q.fin=(async()=>{const o=await g.p;await espera(Math.max(0,g.ms-(performance.now()-de)));q.estado=o.e?'error':'bien';return o;})();
 const o=await q.fin;if(o.e)throw o.e;return o.x;}};G.ia=modelo;
const {memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const decir=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:decir(...a);console.warn=console.error=()=>{};
/** What a call cost; when the answer does not say it, it counts as a full reading, never as nothing. */
const costo=ls=>ls.reduce((n,x)=>n+(x.guardada?0:x.error?0:x.neuronas||25),0),gasto=()=>costo(ruta.llamadas);
const visto=q=>[q.text,q.ctaLabel&&`[${q.ctaLabel}]`,...(q.items??[]).map((x,i)=>`${i+1}. ${x.title}`),...(q.chips??[]).map(c=>`(${c.label??c})`)].filter(Boolean).join('\n');
async function charla(c,variante){
 veces=new Map();const msgs=[],turnos=[],tiempos=[];let regla=0,respaldo=0,preguntados=0,sinRespuesta=0;const de=ruta.llamadas.length;let ms=0;
 for(const text of c.t){
  const cuerpo=()=>({action:'propose',text,lista:memoriaDelChat(msgs),locale:c.l??'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:msgs.slice(-40).map(m=>({role:m.role,content:m.body.slice(0,400)})).filter(m=>m.content.trim()),history:msgs.slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())});
  const pide=async()=>(await ruta.pedir(cuerpo())).json(),t0=performance.now();turno++;preguntas=[];globalThis.__conto=0;
  globalThis.__reglas=variante==='con'||variante==='leida'?'con':'sin';process.env.ASISTENTE_CUENTA_LEIDA=variante==='leida'?'on':'off';let j=await pide();
  const usadas=preguntas,fallo=usadas.length>0&&usadas.every(x=>x.estado!=='bien');if(usadas.length)preguntados++;if(fallo)sinRespuesta++;
  if(variante==='respaldo'&&fallo){globalThis.__reglas='con';G.ia=null;j=await pide();G.ia=modelo;respaldo++;}
  if(globalThis.__conto)regla++;const tardo=performance.now()-t0;ms+=tardo;tiempos.push(Math.round(tardo));/* One that came late is also paid. */await Promise.all(usadas.map(x=>x.fin));
  msgs.push({role:'user',body:text});for(const q of j.replies??[])msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco});
  turnos.push({persona:text,asistente:(j.replies??[]).map(visto).join('\n')||j.error||''});
 }
 const ls=ruta.llamadas.slice(de);return {turnos,tiempos,preguntados,sinRespuesta,regla,respaldo,ms:Math.round(ms),llamadas:ls.length,errores:ls.filter(x=>x.error).length,neuronas:costo(ls)};
}
const archivos=args.flatMap((a,i)=>a==='--charlas'?[args[i+1]]:[]),lista=(archivos.length?archivos:['charlas/ronda68-2026-12-27.json']).flatMap(f=>JSON.parse(readFileSync(new URL(f,import.meta.url),'utf8')));
// In an order that is not that of the file, and always the same: wherever it stops there is some of everything.
const orden=x=>createHash('sha256').update('65'+x).digest('hex'),charlas=lista.map(c=>({c,k:orden(JSON.stringify(c.t))})).sort((a,b)=>a.k<b.k?-1:1).map(x=>x.c).slice(0,simulado?12:undefined);
const CUENTAN=['preguntados','sinRespuesta','regla','respaldo','llamadas','errores','neuronas','ms'],lectura=[],clave=[],tiempos={},suma=Object.fromEntries(VARIANTES.map(v=>[v,{charlas:0,mensajes:0,...Object.fromEntries(CUENTAN.map(k=>[k,0]))}]));let mayor=0,paro='';
for(const [i,c] of charlas.entries()){
 // Half more than the most expensive so far, and in the first ten 60 for each message and way: it is never known only after going over.
 const falta=Math.max(mayor*1.5,i<10?c.t.length*formasDe(c).length*60:0);if(!simulado&&gasto()+falta>tope){paro=`tope: van ${Math.round(gasto())} de ${tope}`;break;}
 guardadas=new Map();const de=gasto(),r={};for(const v of formasDe(c).sort((a,b)=>orden(i+a)<orden(i+b)?-1:1)){r[v]=await charla(c,v);const s=suma[v];s.charlas++;s.mensajes+=c.t.length;for(const k of CUENTAN)s[k]+=r[v][k];((tiempos[c.tipo??'todas']??={})[v]??=[]).push(...r[v].tiempos);}
 mayor=Math.max(mayor,gasto()-de);
 const letras=formasDe(c).sort((a,b)=>orden(a+i+c.t[0])<orden(b+i+c.t[0])?-1:1);
 lectura.push({n:i+1,idioma:c.l??'es',espera:c.e??c.por??'',...(c.bien?{monto:c.bien}:{}),...Object.fromEntries(letras.map((v,k)=>['ABCD'[k],r[v].turnos]))});clave.push({n:i+1,id:c.id,tipo:c.tipo,...Object.fromEntries(letras.map((v,k)=>['ABCD'[k],v])),uso:Object.fromEntries(formasDe(c).map(v=>[v,Object.fromEntries(CUENTAN.map(k=>[k,r[v][k]]))]))});if(!simulado&&(i+1)%6===0)decir(`${i+1} de ${charlas.length}, ${Math.round(gasto())} neuronas`);
}
const salida=opcion('salida')||mkdtempSync(`${tmpdir()}/reglas-`);mkdirSync(salida,{recursive:true});
const parte=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.min(xs.length-1,Math.floor(xs.length*p))],porTipo=Object.fromEntries(Object.entries(tiempos).map(([t,x])=>[t,Object.fromEntries(Object.entries(x).map(([v,xs])=>[v,{mitad:parte(xs,.5),noventa:parte(xs,.9),mayor:Math.max(...xs)}]))]));
const resumen={simulado,tope,gastadas:simulado?0:gastadas,neuronas:Math.round(gasto()),paro:paro||'todas',de:charlas.length,...suma,tiempos:porTipo};
for(const [n,x] of [['lectura',lectura],['clave',clave],['resumen',resumen]])writeFileSync(`${salida}/${n}.json`,JSON.stringify(x,null,1));
decir(JSON.stringify(resumen,null,1));decir(`\nEscrito en ${salida}. Para calificar: lectura.json a un lector que no vea clave.json; de 0 a 4 cada letra de cada conversación.`);
await ruta.cerrar();process.exit(0);
