// Loads the assistant's TypeScript in node without a build: «@/…» and relative imports, and no server modules.
import './_json.mjs';
import {existsSync,readFileSync} from 'node:fs';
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
// The whole catalogue of the site as fixed data: the code only has the first list of services, and with it alone the assistant said that there was nobody for
// elevators (round 79). VISIBLES = the public list, with the names of today; NOMBRES = every name of the table `categories` on 27-Dec-2026, hidden
// duplicates included. Every test runs with it, like the site; CATALOGO_COMPLETO=no runs them with the first list, as when the catalogue could not be read.
const lee=f=>JSON.parse(readFileSync(new URL(f,import.meta.url),'utf8'));
export const NOMBRES=lee('./catalogo-completo.json'),VISIBLES=lee('../../tests/fixtures/catalogo-servicios.json').map(c=>({...c,label:NOMBRES[c.id]??c.label}));
const {setCustomCategories}=await cargar(new URL('../../',import.meta.url))('lib/data/categories.ts');
export const conCatalogo=()=>setCustomCategories(VISIBLES,[],true),sinCatalogo=()=>setCustomCategories([],[],true);
if(process.env.CATALOGO_COMPLETO!=='no')conCatalogo();
