// The real POST of /api/asistente in node: no database, an invented catalogue and, with `ia`, a real model behind a local URL.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cargar} from './_carga.mjs';
const raiz=new URL('../../',import.meta.url),NOMBRES=['Ana Mora','Beto Rojas','Carla Vega','Diego Solano','Elena Arce','Fabio Leiva','Gina Castro'],SITIOS=['La Esquina','El Mirador','Don Tito','Las Palmas','El Roble','Casa Verde','Tres Hermanos'];
const huella=t=>[...String(t)].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7);
const slug=t=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
globalThis.__asistente={ia:null,llamadas:[],vacios:(process.env.VACIOS??'').split(',').filter(Boolean),
 // One to three profiles by canton and up to eight by province; some without reviews; a few services have nobody.
 perfiles(f){const servicio=f.categoryId;if(this.vacios.includes(servicio)||!servicio&&!f.query||['clases_manejo','regalos'].includes(servicio)||f.query)return [];const h=huella(servicio),n=f.cantonId?h%3+(huella(f.cantonId)%2):f.provinceId?h%4+3:7;
  return Array.from({length:Math.min(n,7)},(_,i)=>{const fullName=NOMBRES[(h+i)%7],r=(h+i)%3;return {id:`${servicio}-${i}`,slug:`${slug(fullName)}-${slug(servicio)}`,fullName,businessName:null,ratingAvg:r?4+((h+i)%10)/10:null,reviewCount:r?(h+i)%9+1:0,verificationStatus:null,provinceName:'Heredia',cantonName:'Heredia'};});},
 lugares(section,o){if(this.vacios.includes(section))return [];const h=huella(section+JSON.stringify(o.filtro??{}));if(o.texto)return [];const n=o.canton?h%3+1:7;
  return Array.from({length:n},(_,i)=>{const name=`${section.charAt(0).toUpperCase()+section.slice(1)} ${SITIOS[(h+i)%7]}`,openNow=(h+i)%3!==0;return {kind:'place',slug:slug(name),name,rating:(h+i)%2?{average:4+((h+i)%9)/10,count:(h+i)%40+1}:{average:null,count:0},signals:{verificationStatus:null},address:{adminArea1:o.province??'San José',adminArea2:o.canton??o.province??'San José'},openNow};}).filter(x=>!o.abierto||x.openNow);},
 lugar(s){const h=huella(s);return {slug:s,name:s.split('-').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' '),status:'published',phone:h%4?'+506 2222 3333':null,hours:[1,2,3,4,5,6].map(weekday=>({weekday,opens:'08:00',closes:'20:00'})),address:{line:'100 m norte del parque',adminArea2:'Central',adminArea1:'Heredia'},rating:h%2?{count:12,average:4.4}:{count:0,average:null}};},
 ficha(s){const m=/^([a-z]+)-([a-z]+)-(.+)$/.exec(s);if(!m)return null;const id=m[3].replace(/-/g,'_'),fullName=`${m[1].charAt(0).toUpperCase()+m[1].slice(1)} ${m[2].charAt(0).toUpperCase()+m[2].slice(1)}`;return {businessName:null,fullName,professions:[id],categoryId:id,coverage:{country:false,cantones:['Heredia','Barva'],provincias:[]},workplaces:[],pricing:null,hourlyRate:null,reviewCount:huella(s)%3,ratingAvg:4.6};},
};
const mensajes=(l,n='asistenteApi')=>JSON.stringify(JSON.parse(readFileSync(new URL(`messages/${l}.json`,raiz),'utf8'))[n]);
const D={
 'next-intl/server':`const M={es:${mensajes('es')},en:${mensajes('en')}},A={es:${mensajes('es','aiAssistantApi')},en:${mensajes('en','aiAssistantApi')}};export const getTranslations=async({locale,namespace})=>(k,v={})=>{const t=(namespace==='aiAssistantApi'?A:M)[locale][k];if(!t)throw Error('sin texto '+k);return t.replace(/\\{(\\w+)\\}/g,(_,n)=>v[n]??'');};`,
 '@/i18n/routing':`export const routing={locales:['es','en'],defaultLocale:'es'};`,
 '@opennextjs/cloudflare':`export const getCloudflareContext=()=>({env:{AI:globalThis.__asistente.ia}});`,
 '@/lib/data/server-category-catalog':`export const catalogoAntesDeBuscar=async()=>{},ensureServerCategoryCatalog=async()=>{};`,
 '@/lib/rate-limit':`export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async k=>globalThis.__asistente.tope?.(k)?Response.json({error:'espere'},{status:429,headers:{'Retry-After':'60'}}):null;`,
 '@/lib/supabase/server':`export const createClient=async()=>({auth:{getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:globalThis.__asistente.user??null}})},from:()=>{const q=new Proxy({},{get:(_,k)=>k==='then'?undefined:k==='maybeSingle'||k==='single'?async()=>({data:null,error:null}):()=>q});return q;}});`,
 '@/lib/supabase/admin':`export const createAdminClient=()=>({from:t=>{const suya=globalThis.__asistente.tabla?.(t);if(suya)return suya;const q=new Proxy({},{get:(_,k)=>k==='then'?undefined:k==='maybeSingle'||k==='single'?async()=>({data:globalThis.__asistente.user?{role:'user',is_provider:!globalThis.__asistente.user.cliente,is_disabled:false}:null,error:null}):()=>q});return q;}});`,
 '@/lib/auth/admin':`export const getApiAdmin=async()=>globalThis.__asistente.user?.admin?{id:globalThis.__asistente.user.id}:null;`,'next/headers':`export const headers=async()=>new Headers(),cookies=async()=>({getAll:()=>[],get:()=>undefined});`,
 // `consentimiento`: whether that account authorized the AI of its business (Integraciones).
 '@/lib/pro/ai/service':`export const readSettings=async()=>({consent:!!globalThis.__asistente.consentimiento,consentVersion:'x'});`,'@/lib/pro/assistant/model':`export const consentCoversWorkersAi=()=>true;`,
 '@/lib/pro/access':`export const proBannedFlag=async()=>false;`,
 '@/lib/directory/assistant-tools-server':`export const directoryAssistantAnswer=async()=>null;export const directoryToolBackend={};`,
 '@/lib/marketplace/feed-server':`export const marketplacePage=async(s,f)=>globalThis.__asistente.tablero?.(s,f)??{items:[],total:0};`,
 '@/app/api/ai-assistant/route':`export const POST=async r=>{const b=await r.json();return Response.json({answer:'[respuesta guiada sobre ContrataCR]',understood:true});};`,
 '@/lib/queries/professionals':`export const searchProfessionals=async f=>globalThis.__asistente.perfiles(f);export const fichaEnCache=async s=>globalThis.__asistente.ficha(s);`,
 '@/lib/directory/assistant-places':`export const seccionesDelAsistente=()=>['restaurantes','cafes','belleza','ferreterias','farmacias','hospedaje','tours','tiendas','veterinarias','talleres','supermercados','mercados-y-carnicerias','parqueos','atracciones','bancos','gimnasios','salud','transporte','tramites'];export const lugaresDelAsistente=async(s,o)=>globalThis.__asistente.lugares(s,o);export const lugarPublico=async s=>globalThis.__asistente.lugar(s);`,
};
process.env.DIR_ENABLED??='true';process.env.ASISTENTE_COTIZACIONES??='on';
/** `ia`: URL of a worker that runs {model,inputs} on Workers AI, or a function in its place; without it there is no model, as on a day over the limit. */
export async function rutaLocal({ia,vacios,guiada,/** More modules replaced, as in D (comparar-reglas.mjs). */otros={}}={}){
 if(vacios)globalThis.__asistente.vacios=vacios;
 let cerrar=async()=>{};
 globalThis.__asistente.ia=typeof ia==='function'?{run:ia}:null;
 // `wrangler:<config.json with a remote "ai" binding>`: the same model inside this process, with no server.
 if(typeof ia==='string'&&ia.startsWith('wrangler:')){const {getPlatformProxy}=await import('wrangler'),p=await getPlatformProxy({configPath:ia.slice(9),persist:false,remoteBindings:true}),G=globalThis.__asistente;cerrar=()=>p.dispose();
  G.ia={run:async(model,inputs)=>{const t=Date.now();try{const x=await p.env.AI.run(model,inputs);G.llamadas.push({model,ms:Date.now()-t,in:x?.usage?.prompt_tokens??0,out:x?.usage?.completion_tokens??0,neuronas:x?.usage?.neurons??0});return x;}catch(e){G.llamadas.push({model,ms:0,in:0,out:0,neuronas:0,error:String(e).slice(0,120)});throw e;}}};
 }else if(typeof ia==='string'&&ia)globalThis.__asistente.ia={run:async(model,inputs)=>{const r=await fetch(ia,{method:'POST',body:JSON.stringify({model,inputs})}).then(x=>x.json());if(!r.ok){globalThis.__asistente.llamadas.push({model,ms:0,in:0,out:0,neuronas:0,error:String(r.error).slice(0,120)});throw Error(r.error);}globalThis.__asistente.llamadas.push({model,ms:r.ms,in:r.x?.usage?.prompt_tokens??0,out:r.x?.usage?.completion_tokens??0,neuronas:r.x?.usage?.neurons??0});return r.x;}};
 // CACHE_IA=<folder>: the same prompt gets the same answer and costs nothing, so two versions differ only where their prompts do.
 const G=globalThis.__asistente,run=G.ia?.run,cache=process.env.CACHE_IA;
 if(cache&&run){mkdirSync(cache,{recursive:true});G.ia.run=async(model,inputs)=>{const f=`${cache}/${createHash('sha256').update(JSON.stringify([model,inputs])).digest('hex')}.json`;if(existsSync(f)){G.llamadas.push({model,ms:0,in:0,out:0,neuronas:0,guardada:true});return JSON.parse(readFileSync(f,'utf8'));}const x=await run(model,inputs);writeFileSync(f,JSON.stringify(x));return x;};}
 // `guiada`: the real guided answers about ContrataCR in place of the mark the tests look for.
 const dobles=guiada?{...Object.fromEntries(Object.entries(D).filter(([k])=>k!=='@/app/api/ai-assistant/route')),'next/server':`export class NextResponse extends Response{};`,'@/lib/edge-cache/clean-cache':`export const cleanCache=f=>f;`,'@/lib/analytics/server-events':`export const recordServerInteraction=async()=>{};`,'@/lib/work-hours-server':`export const workHoursIndex=async()=>({});`}:D;
 const {POST}=await cargar(raiz,{...dobles,...otros})('app/api/asistente/route.ts');
 // CATALOGO=<file>: the answer of /api/categories/approved of a site; without it, only the built-in services.
 if(process.env.CATALOGO){const {setCustomCategories,setCategoryFeatureOverrides}=await import(new URL('src/lib/data/categories.ts',raiz).href),c=JSON.parse(readFileSync(process.env.CATALOGO,'utf8'));setCategoryFeatureOverrides(c.categoryFlags);setCustomCategories(c.categories,c.groups);}
 return {cerrar,llamadas:globalThis.__asistente.llamadas,pedir:cuerpo=>POST(new Request('http://localhost/api/asistente',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},body:JSON.stringify(cuerpo)}))};
}
