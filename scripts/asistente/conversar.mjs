// Whole conversations against /api/asistente, with everything the browser sends: the open flow, the history and the last list.
//   node scripts/asistente/conversar.mjs charlas/qa-2026-12-23.json --url https://test.contratacr.com [--solo 3]
//   node scripts/asistente/conversar.mjs charlas/qa-2026-12-23.json --local [--ia http://127.0.0.1:48731 | wrangler:<config.json>]
import {appendFileSync,readFileSync} from 'node:fs';
import {cargar} from './_carga.mjs';
/** A deployment in between drops a request or answers 502-504: wait and repeat, it says nothing about the assistant. */
async function insistir(pedir){for(let i=0;;i++){const r=await pedir().catch(e=>{if(i>=4)throw e;return null;});if(r&&(![502,503,504].includes(r.status)||i>=4))return r;await new Promise(s=>setTimeout(s,20000));}}
const args=process.argv.slice(2),opcion=n=>{const i=args.indexOf('--'+n);return i<0?null:args[i+1]??'';};
const url=opcion('url'),local=args.includes('--local'),solo=opcion('solo');
if(!url&&!local){console.error('Falta --url <sitio> o --local');process.exit(1);}
const {memoriaDelChat}=local?{}:await cargar(new URL('../../',import.meta.url))('lib/asistente/memoria-del-chat.ts');
const ruta=local?await (await import('./_ruta-local.mjs')).rutaLocal({ia:opcion('ia'),guiada:true}):null;
const memoria=memoriaDelChat??(await import('../../src/lib/asistente/memoria-del-chat.ts')).memoriaDelChat;
const charlas=JSON.parse(readFileSync(new URL(args[0],import.meta.url),'utf8')),espera=ms=>new Promise(r=>setTimeout(r,ms));
if(local)console.log=(p=>(...a)=>String(a[0]).startsWith('[asistente] interpret')?process.env.VER&&p('   ·',...a):String(a[0]).startsWith('[asistente]')?process.env.VER==='todo'?p('   ·',...a):undefined:p(...a))(console.log);
let turnos=0;
for(const [i,c] of charlas.entries()){
 if(solo&&!solo.split(',').includes(String(i+1)))continue;
 // TOPE_NEURONAS: a comparison of models stops by itself before the next conversation.
 if(ruta&&process.env.TOPE_NEURONAS&&ruta.llamadas.reduce((n,x)=>n+x.neuronas,0)>=Number(process.env.TOPE_NEURONAS)){console.log('\nTope de neuronas');break;}
 const locale=c.l??'es',path=c.p??'/asistente',msgs=[],tiempos=[],antes=ruta?.llamadas.length??0;let flujo=null;
 console.log(`\n=== ${i+1}. ${locale}${c.p?` ${c.p}`:''}`);
 for(const text of c.t){
  turnos++;const abierto=flujo&&!flujo.hecho,t0=Date.now();
  const cuerpo={action:'propose',text,...(flujo?{flujo}:{}),lista:memoria(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path},
   history:msgs.filter(m=>!m.deFlujo&&!m.flujo).slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())};
  const r=local?await ruta.pedir(cuerpo):await insistir(()=>fetch(url+'/api/asistente',{method:'POST',headers:{'content-type':'application/json',origin:url},body:JSON.stringify(cuerpo)})),j=await r.json().catch(()=>({}));
  tiempos.push(Date.now()-t0);console.log(`> ${text}   [${r.status} ${Date.now()-t0} ms]${j.error?` ERROR ${j.error}`:''}`);
  const hechos=new Set(msgs.flatMap(m=>m.hecho??[]));msgs.push({role:'user',body:text,...(abierto?{deFlujo:true}:{})});
  for(const q of j.replies??[]){
   const e=q.flujo?.estado??q.card?.flujo;if(e)flujo=e;for(const h of q.hecho??[])hechos.add(h);
   const sig=(q.followUps??[]).filter(x=>!hechos.has(x.clave)).slice(0,3);
   console.log(`  ${q.text??''}${q.card?`[${q.card.title}] ${q.card.fields.map(f=>`${f.label}: ${f.value}`).join(' | ')}`:''}${(q.items??[]).map((x,n)=>`\n     ${n+1}. ${x.title} · ${x.subtitle??''}`).join('')}${q.chips?.length?`\n     [${q.chips.map(x=>x.label??x).join('] [')}]`:''}${q.href?`\n     -> ${q.ctaLabel}: ${q.href}`:''}${sig.length?`\n     (${sig.map(x=>x.label).join(') (')})`:''}${process.env.VER&&e?`\n     F ${e.id}.${e.campo} ${JSON.stringify(e.datos)}`:''}`);
   msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,hecho:q.hecho,items:q.items,busqueda:q.busqueda,foco:q.foco,...(e?{flujo:{estado:e}}:{})});
  }
  if(j.finDeFlujo)flujo=null;
  if(!local)await espera(abierto?2500:4300);
 }
 if(ruta){const u=ruta.llamadas.slice(antes);console.log(`   = ${c.t.length} mensajes, ${u.length} llamadas al modelo, ${u.reduce((n,x)=>n+x.neuronas,0).toFixed(1)} neuronas, ${u.length?Math.round(u.reduce((n,x)=>n+x.ms,0)/u.length):0} ms de media`);if(process.env.LLAMADAS)appendFileSync(process.env.LLAMADAS,JSON.stringify({n:i+1,a:c.a,mensajes:c.t.length,tiempos,llamadas:u})+'\n');}
}
if(ruta){const u=ruta.llamadas;console.log(`\nTOTAL ${turnos} mensajes, ${u.length} llamadas, ${u.reduce((n,x)=>n+x.neuronas,0).toFixed(0)} neuronas`);}
await ruta?.cerrar();
