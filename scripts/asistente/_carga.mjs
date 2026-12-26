// Loads the assistant's TypeScript in node without a build: «@/…» and relative imports, and no server modules.
import './_json.mjs';
import {existsSync} from 'node:fs';
import {registerHooks} from 'node:module';
// The tests written for the flows and drafts keep exercising that code, which is still there (a-la-herramienta.ts). What the
// assistant does by default, only guiding, is asked for with ASISTENTE_FLUJOS='' (solo_guia.test.mjs).
process.env.ASISTENTE_FLUJOS??='on';
/** `dobles`: { '@/lib/…': 'source of the module' } replaces a server module in a test. */
export function cargar(raiz,dobles={}){
 const src=new URL('src/',raiz).href;
 registerHooks({resolve(spec,ctx,next){
  if(spec==='server-only')return {url:'data:text/javascript,',shortCircuit:true};
  if(dobles[spec])return {url:'data:text/javascript,'+encodeURIComponent(dobles[spec]),shortCircuit:true};
  const conTs=s=>/\.(ts|mjs|js|json)$/.test(s)?s:s+'.ts';
  if(spec.startsWith('@/')){const url=src+conTs(spec.slice(2));return next(existsSync(new URL(url))?url:src+spec.slice(2)+'/index.ts',ctx);}
  if(/^\.\.?\//.test(spec)&&ctx.parentURL?.startsWith(src))return next(conTs(spec),ctx);
  return next(spec,ctx);
 }});
 return modulo=>import(src+modulo);
}
