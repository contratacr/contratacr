// Loads the assistant's TypeScript in node without a build: «@/…» and relative imports, and no server modules.
import {registerHooks} from 'node:module';
export function cargar(raiz){
 const src=new URL('src/',raiz).href;
 registerHooks({resolve(spec,ctx,next){
  if(spec==='server-only')return {url:'data:text/javascript,',shortCircuit:true};
  const conTs=s=>/\.(ts|mjs|js|json)$/.test(s)?s:s+'.ts';
  if(spec.startsWith('@/'))return next(src+conTs(spec.slice(2)),ctx);
  if(/^\.\.?\//.test(spec)&&ctx.parentURL?.startsWith(src))return next(conTs(spec),ctx);
  return next(spec,ctx);
 }});
 return modulo=>import(src+modulo);
}
