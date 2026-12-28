// Whole conversations as the site runs them today: the assistant only guides, and each message goes with what the browser sends (`charla`, `history`, `lista`).
//   node scripts/asistente/correr-ronda.mjs charlas/ronda104-2026-12-28.json [--orden 1] [--ia wrangler:<config.json>] [--tope 3000] [--salida <file.json>] [--solo a01,b02]
// With `--ia`, set CACHE_IA=<folder outside the repository>: a request that did not change costs nothing the second time. Without it no model is asked.
// `--esperado <file>` marks each answer that lacks what it should say ({id, debe:[pattern|null]}).
import {readFileSync,writeFileSync} from 'node:fs';
const args=process.argv.slice(2),op=n=>{const i=args.indexOf('--'+n);return i<0?null:args[i+1]??'';};
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
if(op('orden')==='1')process.env.ASISTENTE_ORDEN='1';else delete process.env.ASISTENTE_ORDEN;
const {rutaLocal}=await import('./_ruta-local.mjs'),{memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const lee=f=>JSON.parse(readFileSync(new URL(f,import.meta.url),'utf8')),solo=op('solo')?.split(','),tope=Number(op('tope')??Infinity);
const charlas=lee(args[0]).filter(c=>!solo||solo.includes(c.id)),debe=Object.fromEntries((op('esperado')?lee(op('esperado')):[]).map(e=>[e.id,e.debe]));
const ruta=await rutaLocal({ia:op('ia')||undefined,guiada:true}),gasto=()=>ruta.llamadas.reduce((n,x)=>n+x.neuronas,0),di=console.log,salida=[];let camino='';
console.log=(...a)=>{const m=/"path":"([^"]+)"/.exec(a.join(' '));if(m)camino=m[1];};
let faltan=0,total=0,paro=false;
for(const c of charlas){
 if(gasto()>=tope){paro=true;break;}
 const msgs=[],turnos=[],locale=c.l??'es';di(`\n=== ${c.id}`);
 for(const [i,text] of c.t.entries()){
  camino='';const r=await ruta.pedir({action:'propose',text,lista:memoriaDelChat(msgs),locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},
   charla:msgs.slice(-40).map(m=>({role:m.role,content:m.body.slice(0,900)})).filter(m=>m.content.trim()),
   history:msgs.slice(-8).flatMap(m=>m.hilo?[{role:'user',body:m.hilo},m]:[m]).map(m=>({role:m.role,content:m.body,serviceId:null})).filter(m=>m.content.trim())}),j=await r.json();
  msgs.push({role:'user',body:text});
  const dice=[];for(const q of j.replies??[]){msgs.push({role:'assistant',body:q.text??'',hilo:q.hilo,items:q.items,busqueda:q.busqueda,foco:q.foco});
   dice.push([q.text,...(q.items??[]).slice(0,3).map(x=>`  - ${x.title}`),q.chips?.length?`  [${q.chips.map(x=>x.label??x).join('] [')}]`:'',q.href?`  -> ${q.ctaLabel}: ${q.href}`:''].filter(Boolean).join('\n'));}
  const dijo=dice.join('\n')||`ERROR ${j.error??r.status}`,p=debe[c.id]?.[i],mal=!!p&&!new RegExp(p,'i').test(dijo);if(p){total++;if(mal)faltan++;}
  di(`> ${text}   {${camino}}${mal?`   FALTA ${p}`:''}\n${dijo.replace(/^/gm,'  ')}`);turnos.push({pide:text,dice:dijo,camino});
 }
 salida.push({id:c.id,l:locale,turnos});
}
if(op('salida'))writeFileSync(op('salida'),JSON.stringify(salida,null,1));
di(`\n${salida.length} de ${charlas.length} conversaciones${paro?' (tope de neuronas)':''}, faltan ${faltan} de ${total}, ${ruta.llamadas.length} llamadas, ${gasto().toFixed(0)} neuronas`);
await ruta.cerrar();
