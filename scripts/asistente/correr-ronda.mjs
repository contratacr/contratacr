// Whole conversations as the site runs them today: the assistant only guides, and each message goes with what the browser sends (`charla`, `history`, `lista`).
//   node scripts/asistente/correr-ronda.mjs charlas/ronda104-2026-12-28.json [--orden 1] [--ia wrangler:<config.json>] [--tope 3000] [--salida <file.json>] [--solo a01,b02]
// With `--ia`, set CACHE_IA=<folder outside the repository>: a request that did not change costs nothing the second time. Without it no model is asked.
// Several files at once, separated by commas, run in that order under one cap; each id then carries the name of its file.
// `--de <commit>` runs the code of src/ as it was in that commit, read from git in memory (no copy, no checkout): the «before» of a comparison.
// `--esperado <file>` marks each answer that lacks what it should say ({id, debe:[pattern|null]}).
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2),op=n=>{const i=args.indexOf('--'+n);return i<0?null:args[i+1]??'';};
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'1000'});
if(op('orden')==='1')process.env.ASISTENTE_ORDEN='1';else delete process.env.ASISTENTE_ORDEN;
if(op('de')){
 const raiz=new URL('../../',import.meta.url),src=new URL('src/',raiz).href,cwd=fileURLToPath(raiz),commit=execFileSync('git',['rev-parse','--verify',`${op('de')}^{commit}`],{cwd,encoding:'utf8'}).trim();
 registerHooks({load(url,ctx,next){
  if(!url.startsWith(src))return next(url,ctx);
  const source=execFileSync('git',['show',`${commit}:src/${decodeURIComponent(url.slice(src.length))}`],{cwd,encoding:'utf8',maxBuffer:1<<26});
  return url.endsWith('.json')?{format:'module',source:`export default ${source};`,shortCircuit:true}:{format:url.endsWith('.ts')?'module-typescript':'module',source,shortCircuit:true};
 }});
}
const {rutaLocal}=await import('./_ruta-local.mjs'),{memoriaDelChat}=await import('../../src/lib/asistente/memoria-del-chat.ts');
const lee=f=>JSON.parse(readFileSync(new URL(f,import.meta.url),'utf8')),solo=op('solo')?.split(','),tope=Number(op('tope')??Infinity);
const archivos=args[0].split(','),charlas=archivos.flatMap(f=>lee(f).map(c=>archivos.length>1?{...c,id:`${f.replace(/^.*\/|\.json$/g,'')}:${c.id}`}:c)).filter(c=>!solo||solo.includes(c.id)),debe=Object.fromEntries((op('esperado')?lee(op('esperado')):[]).map(e=>[e.id,e.debe]));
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
