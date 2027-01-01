import type {Cambio} from '../decidir';
import {corta,derivado,entre,esPedido,olvidaRecibos,recibo,texto} from '../directorio';
import {Falla,NoSabe} from '../errores';
import {argumentos,type Area,type Fila} from '../tipos';
import {canonica,deMs,hora,intentaUuid} from '../valores';
import {md5} from '../../pro/core/md5';
import {acciones,bitacora,catalogo,eventos,grupos,lotes,observaciones,ofertas,productos,recibos,renglones,servicios} from './tablas';

// What writes the prices: price_item_upsert, price_catalog_upsert, price_record_internal and who calls it, price_try_promote, price_observation_moderate (276, 279), price_feed_load (761) and
// dir_admin_price_moderate (277). Everything that reads them stays in Supabase, over the mirror.
const DIA=86_400_000;
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const hay=(o:Fila,k:string)=>Object.hasOwn(o,k);
const izq=(s:string|null,n:number)=>s===null?null:[...s].slice(0,n).join('');
const limpio=(v:unknown)=>corta(v==null?'':typeof v==='string'?v:JSON.stringify(v))||null;
const sinNulos=(o:Fila):Fila=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==null&&v!==undefined));
const NOMBRE=/^[\w.:-]{1,80}$/;
/** dir_normalize */
const DE='áàäãéèëêíìïîóòöôõúùüûñçâ',A='aaaaeeeeiiiiooooouuuunca';
export const normaliza=(s:string)=>s.toLowerCase().replace(/[^\x00-\x7f]/g,x=>{const i=DE.indexOf(x);return i<0?x:A[i]!;}).replace(/[^a-z0-9]+/g,' ').replace(/^ +| +$/g,'');
const uuidOFalla=(v:unknown,mal:()=>Falla):string|null=>{if(v==null)return null;const u=intentaUuid(v);if(!u)throw mal();return u;};
const horaOFalla=(v:unknown,mal:()=>Falla):string|null=>{if(v==null)return null;try{return hora(v);}catch{throw mal();}};
const numero=(v:unknown):number|null=>typeof v==='number'?v:typeof v==='string'&&/^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(v)?Number(v):null;
const dos=(n:number)=>Math.sign(n)*Number(`${Math.round(Number(`${Math.abs(n)}e2`))}e-2`);
const repetido=()=>new Falla('22023','Action id reused');
/** The receipt of price_actions: what was answered to this same request. */
async function previo(c:Cambio,actor:string,aid:string,input:Fila):Promise<{r:unknown}|null>{
 const a=await c.una(acciones,{actor_id:actor,action_id:aid});if(!a)return null;
 if(canonica(a.input)!==canonica(input))throw repetido();return {r:a.result};
}
const anota=(c:Cambio,actor:string,aid:string,input:Fila,result:unknown)=>c.inserta(acciones,{actor_id:actor,action_id:aid,input,result});

// ---------------------------------------------------------------- what is asked of Supabase
const pide=(c:Cambio,tabla:string,filtros:Record<string,string>)=>c.fuera.lee(`${tabla}?${new URLSearchParams(filtros)}`);
async function fuente(c:Cambio,id:string):Promise<Fila|null>{
 return NOMBRE.test(id)?(await pide(c,'dir_data_sources',{select:'id,kind',id:`eq.${id}`,active:'is.true'}))[0]??null:null;
}
const COLS='id,slug,status,currency,country_code,vertical_id,verification_level';
/** The places, by id or by slug: from their table with `negocios` here, and asked of Supabase while it is not. */
async function lugares(c:Cambio,por:'id'|'slug',valores:string[]):Promise<Fila[]>{
 const l=[...new Set(valores.filter(v=>NOMBRE.test(v)||v.length<=200&&/^[a-z0-9-]+$/.test(v)))];if(!l.length)return [];
 const t=c.busca('dir_places')!;
 if(!t.copia)return c.filas(t,{sql:`t.${por} in(select value from json_each(?1))`,valores:[JSON.stringify(l)]});
 const out:Fila[]=[];for(let i=0;i<l.length;i+=100)out.push(...await pide(c,'dir_places',{select:COLS,[por]:`in.(${l.slice(i,i+100).join(',')})`}));return out;
}
const vertical=async(c:Cambio,id:unknown)=>(await pide(c,'dir_verticals',{select:'id,active,requires_license',id:`eq.${String(id)}`}))[0]??null;
/** price_place_visible */
async function visible(c:Cambio,p:Fila){const v=await vertical(c,p.vertical_id);return p.status==='published'&&!!v&&!!v.active&&(!v.requires_license||p.verification_level==='license_verified');}
/** `interval` as the API writes it. */
function dura(v:unknown):number{
 const s=String(v),m=/^(?:(\d+) years?\s*)?(?:(\d+) mons?\s*)?(?:(\d+) days?\s*)?(?:(\d+):(\d\d):(\d\d))?$/.exec(s);if(!m||m[1]||m[2])throw new NoSabe(`the age ${s} of a price rule`);
 return (+(m[3]??0))*DIA+((+(m[4]??0))*3600+(+(m[5]??0))*60+(+(m[6]??0)))*1000;
}
async function regla(c:Cambio,fuenteDe:string,clase:string):Promise<Fila|null>{
 const r=await pide(c,'price_staleness_rules',{select:'item_kind,mode,max_age,match_tolerance_pct',source_kind:`eq.${fuenteDe}`,item_kind:`in.(${clase},*)`});
 return r.find(x=>x.item_kind===clase)??r.find(x=>x.item_kind==='*')??null;
}
/** price_stale_after */
async function vence(c:Cambio,fuenteDe:string,clase:string,base:string,hasta:string|null):Promise<string|null>{
 const r=await regla(c,fuenteDe,clase);if(!r)return null;const tope=deMs(Date.parse(base)+dura(r.max_age));
 if(r.mode==='valid_to')return hasta??tope;return hasta!==null&&Date.parse(hasta)<Date.parse(tope)?hasta:tope;
}

// ---------------------------------------------------------------- items and catalogue
const malProducto=()=>new Falla('22023','Invalid item');
async function producto(c:Cambio,actor:string|null,input:unknown):Promise<{dio:Fila;fila:Fila|null}>{
 if(actor===null||!objeto(input))throw malProducto();
 const i=input,k=texto(i,'kind'),aid=uuidOFalla(texto(i,'actionId'),malProducto);if(!aid)throw malProducto();
 const antes=await previo(c,actor,aid,i);if(antes)return {dio:antes.r as Fila,fila:null};
 if((hay(i,'unitQty')&&typeof i.unitQty!=='number')||(hay(i,'rxRequired')&&typeof i.rxRequired!=='boolean')||(hay(i,'active')&&typeof i.active!=='boolean'))throw malProducto();
 const slug=texto(i,'slug'),viejo=slug===null?null:await c.una(productos,{slug});
 if(viejo&&k!==null&&k!==viejo.kind)throw new Falla('22023','The kind of an item cannot change');
 const nombre=texto(i,'name'),unidad=texto(i,'unitBase'),cuanto=i.unitQty as number|undefined,rx=i.rxRequired as boolean|undefined,activo=i.active as boolean|undefined;
 const datos:Fila=viejo?{name:nombre===null?viejo.name:corta(nombre),gtin:hay(i,'gtin')?texto(i,'gtin')||null:viejo.gtin,official_code:hay(i,'officialCode')?texto(i,'officialCode')||null:viejo.official_code,
   presentation:hay(i,'presentation')?limpio(i.presentation):viejo.presentation,unit_base:unidad??viejo.unit_base,unit_qty:cuanto??viejo.unit_qty,rx_required:rx??viejo.rx_required,active:activo??viejo.active,revision:Number(viejo.revision)+1,updated_at:c.ahora}
  :{slug,kind:k,gtin:texto(i,'gtin')||null,official_code:texto(i,'officialCode')||null,name:nombre===null?null:corta(nombre),presentation:limpio(i.presentation),unit_base:unidad,unit_qty:cuanto??null,rx_required:rx??(k===null?null:k==='medicine'),active:activo??true};
 let fila:Fila;
 try{
  // Before saving: the two other values that may not repeat. Their error is the one of the function too.
  for(const [nombreDe,cols] of [['price_items_gtin_key',['gtin']],['price_items_kind_official_code_key',['kind','official_code']]] as const){
   const v:Fila={...viejo,...datos};if(cols.some(x=>v[x]==null))continue;const otro=await c.filas(productos,Object.fromEntries(cols.map(x=>[x,v[x]])));
   if(otro.some(o=>o.id!==viejo?.id))throw new Falla('23505',`duplicate key value violates unique constraint "${nombreDe}"`);
  }
  fila=viejo?await c.cambia(productos,viejo,datos):await c.inserta(productos,datos);
 }catch(x){if(x instanceof Falla&&!(x instanceof NoSabe)&&x.code!=='22023')throw new Falla('22023',`Invalid item: ${x.message}`);throw x;}
 const dio={itemId:fila.id,slug:fila.slug,kind:fila.kind,revision:fila.revision,rxRequired:fila.rx_required,active:fila.active};
 await anota(c,actor,aid,i,dio);return {dio,fila};
}

const malCatalogo=()=>new Falla('22023','Invalid catalogue item');
const recetado=()=>new Falla('22023','Prescription medicine prices are never public',{hint:'price_rx_not_public'});
async function enCatalogo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input;
 if(actor===null||!objeto(i)||!['grocery','medicine','generic'].includes(texto(i,'kind')??'')||!/^[a-z][a-z0-9_]{1,39}$/.test(texto(i,'category')??'')
  ||(hay(i,'aliases')&&(!Array.isArray(i.aliases)||i.aliases.length>20))||(hay(i,'brand')&&i.brand!==null&&typeof i.brand!=='string'))throw malCatalogo();
 const aid=uuidOFalla(texto(i,'actionId'),malCatalogo);if(!aid)throw malCatalogo();
 const antes=await previo(c,actor,aid,i);if(antes)return antes.r;
 const src=texto(i,'sourceId')??'contratacr';if(!await fuente(c,src))throw new Falla('22023','Invalid source');
 const clase=texto(i,'kind')!;if(clase==='medicine'&&texto(i,'rxRequired')!=='false')throw recetado();
 const alias=((i.aliases??[]) as unknown[]).map(a=>a===null?'':corta(texto({a},'a')!)).filter(a=>a!=='');
 if(alias.some(a=>[...a].length>80))throw malCatalogo();
 const {dio}=await producto(c,actor,sinNulos({actionId:derivado(aid,'item'),slug:texto(i,'slug'),kind:clase,name:texto(i,'name'),gtin:i.gtin,officialCode:i.officialCode,presentation:i.presentation,unitBase:texto(i,'unitBase'),
  unitQty:i.unitQty,rxRequired:clase==='medicine'?false:i.rxRequired,active:i.active}));
 // The item as it is now: a receipt of before gives only its number, and then it is read.
 const fila=await despuesDe(c,String(dio.itemId),i,derivado(aid,'item'),actor);
 if(fila.rx_required)throw recetado();
 const marca=limpio(i.brand),busca=izq(normaliza([fila.name,fila.presentation,texto(i,'brand'),alias.join(' ')].filter(x=>x!=null).join(' ')),2000);
 const viejo=await c.una(catalogo,{item_id:fila.id});
 const datos={brand:marca,category:texto(i,'category'),aliases:alias,search_norm:busca,source_id:src};
 const fc=viejo?await c.cambia(catalogo,viejo,{...datos,revision:Number(viejo.revision)+1,updated_at:c.ahora}):await c.inserta(catalogo,{item_id:fila.id,...datos});
 const result={itemId:fila.id,slug:fila.slug,kind:fila.kind,gtin:fila.gtin,category:fc.category,revision:fc.revision};
 await anota(c,actor,aid,i,result);return result;
}
/** The item that `producto` has just saved (it may not be read again in this step) or, with a receipt of before, the one that is there. */
async function despuesDe(c:Cambio,id:string,i:Fila,aid:string,actor:string):Promise<Fila>{
 const puesto=c.cambiadas.find(p=>p.t===productos&&p.nueva?.id===id)?.nueva;if(puesto)return puesto;
 const f=await c.una(productos,{id});if(!f)throw new NoSabe(`the item of the receipt ${aid} of ${actor} for ${String(i.slug)}`);return f;
}

// ---------------------------------------------------------------- observations
const malPrecio=()=>new Falla('22023','Invalid observation');
const VIVAS=['pending','published'];
/** The observations of some items that still count: all of them are read before anything is written, and kept here as they change. */
const vivas=(c:Cambio,items:string[])=>c.filas(observaciones,{sql:`t.item_id in(select value from json_each(?1)) and t.moderation_status in('pending','published')`,valores:[JSON.stringify(items)]});
const pone=(l:Fila[],f:Fila)=>{const i=l.findIndex(x=>x.id===f.id);if(i<0)l.push(f);else l[i]=f;return f;};
const evento=(c:Cambio,o:Fila,actor:unknown,reason:string,a:string,confianza:unknown,note:string|null=null)=>
 c.inserta(eventos,{observation_id:o.id,actor_id:actor,reason,from_status:o.moderation_status,to_status:a,from_confidence:o.confidence,to_confidence:confianza,note});

/** price_try_promote */
async function promueve(c:Cambio,id:unknown,l:Fila[],clase:string):Promise<number>{
 const o=l.find(x=>x.id===id);if(!o||o.source_kind!=='user_report'||!VIVAS.includes(String(o.moderation_status)))return 0;
 const tol=Number((await regla(c,'user_report',clase))?.match_tolerance_pct??2),centimos=(x:unknown)=>Math.round(Number(x)*100),base=centimos(o.price),ahora=Date.parse(c.ahora);
 const iguales=l.filter(x=>x.item_id===o.item_id&&x.place_id===o.place_id&&x.source_kind==='user_report'&&x.currency===o.currency&&VIVAS.includes(String(x.moderation_status))&&Date.parse(String(x.stale_after))>ahora&&Math.abs(centimos(x.price)-base)*10_000<=base*Math.round(tol*100));
 if(new Set(iguales.map(x=>x.reporter_id)).size<2)return 0;
 let n=0;
 for(const x of iguales){
  if(x.moderation_status==='published'&&x.confidence==='community_verified')continue;
  await evento(c,x,null,'auto_promote','published','community_verified',`≥2 reportes independientes dentro de ${tol.toFixed(2)} %`);
  pone(l,await c.cambia(observaciones,x,{moderation_status:'published',confidence:'community_verified',moderated_at:c.ahora,moderation_note:x.moderation_note??'auto: reportes independientes coinciden'}));n++;
 }
 return n;
}
type Sabido={/** price_items by slug. */item:Fila|null;/** The live observations of the items. */previas:Fila[];/** How many reports of this person in the last day. */hoy:number};
/** price_record_internal */
async function registra(c:Cambio,actor:string,i:Fila,aid:string,s:Sabido):Promise<Fila>{
 const sk=texto(i,'sourceKind'),mal=malPrecio;
 if(sk===null||!['business','official_aresep','official_meic','user_report'].includes(sk)||typeof i.price!=='number'||(hay(i,'evidence')&&i.evidence!==null&&!objeto(i.evidence)))throw mal();
 const ev=objeto(i.evidence)?i.evidence:{};
 const oid=uuidOFalla(texto(i,'observationId'),mal)??derivado(aid,'observation'),obs=horaOFalla(texto(i,'observedAt'),mal),vf=horaOFalla(texto(i,'validFrom'),mal)??obs,vt=horaOFalla(texto(i,'validTo'),mal);
 const pr=i.price,evId=uuidOFalla(texto(ev,'mediaId'),mal),evSha=texto(ev,'sha256')?.toLowerCase()??null;
 if(obs===null||pr<=0||pr>=100_000_000||dos(pr)!==pr||Date.parse(obs)>Date.parse(c.ahora)+300_000||(vt!==null&&Date.parse(vt)<=Date.parse(vf!))||(evSha!==null&&!/^[a-f0-9]{64}$/.test(evSha))||(evId!==null&&evSha===null))throw mal();
 const src=texto(i,'sourceId')??({official_aresep:'aresep',official_meic:'meic',business:'owner',user_report:'community'} as Record<string,string>)[sk]!;
 const ds=await fuente(c,src);
 if(!ds||(sk.startsWith('official')&&ds.kind!=='official')||(sk==='business'&&!['owner','staff','partner'].includes(String(ds.kind)))||(sk==='user_report'&&ds.kind!=='user'))throw new Falla('22023','Invalid source for this observation');
 const it=s.item;if(!it||!it.active)throw new Falla('P0002','Item not found');
 if(it.rx_required)throw recetado();
 if((it.kind==='fuel'&&sk!=='official_aresep')||(sk==='official_aresep'&&!['fuel','lpg'].includes(String(it.kind))))throw new Falla('22023','Fuel prices are national (ARESEP)',{hint:'price_fuel_national'});
 let pl:Fila|null=null,cur:string;
 if(sk==='official_aresep'){
  if(hay(i,'placeId')||hay(i,'placeSlug'))throw new Falla('22023','Regulated prices are national');
  if(!corta(texto(i,'sourceRef')??''))throw new Falla('22023','Resolution number required');
  cur=texto(i,'currency')??'CRC';
 }else{
  if(hay(i,'placeId')){const id=uuidOFalla(texto(i,'placeId'),mal);pl=id?(await lugares(c,'id',[id]))[0]??null:null;}
  else{const slug=texto(i,'placeSlug');pl=slug===null?null:(await lugares(c,'slug',[slug]))[0]??null;}
  if(!pl||['removed','closed_permanently'].includes(String(pl.status))||(sk==='user_report'&&!await visible(c,pl)))throw new Falla('P0002','Place unavailable');
  const v=String(pl.vertical_id);
  if(it.kind==='medicine'&&!['pharmacy','grocery'].includes(v))throw new Falla('22023','Medicine prices only at pharmacies');
  if(v==='banking'||v==='health')throw new Falla('22023','No prices in this section',{hint:'price_section_off'});
  cur=texto(i,'currency')??String(pl.currency);
 }
 if(!/^[A-Z]{3}$/.test(cur))throw new Falla('22023','Invalid currency');
 if(sk==='user_report'&&s.hoy>=30)throw new Falla('54000','Too many price reports',{hint:'price_report_cap'});
 const vencido=await vence(c,sk,String(it.kind),sk==='official_aresep'?vf!:obs,vt);
 const o=await c.inserta(observaciones,{id:oid,item_id:it.id,place_id:pl?.id??null,country_code:pl?.country_code??it.country_code,currency:cur,price:pr,source_kind:sk,source_id:src,source_ref:corta(texto(i,'sourceRef')??'')||null,observed_at:obs,valid_from:vf,valid_to:vt,stale_after:vencido,
  evidence_media_id:evId,evidence_sha256:evSha,reporter_id:sk==='user_report'?actor:null,action_id:aid,actor_id:actor,moderation_status:sk==='user_report'?'pending':'published',confidence:sk.startsWith('official')?'official':sk==='business'?'business':'community'});
 if(sk==='user_report'&&Date.parse(String(o.stale_after))<=Date.parse(c.ahora))throw new Falla('22023','Observation already stale',{hint:'price_stale'});
 // A newer effective official or business price takes the place of the older ones of the same item, place and kind.
 if(sk!=='user_report'&&Date.parse(String(o.valid_from))<=Date.parse(c.ahora)){
  const antes=sk==='official_aresep'?'valid_from':'observed_at';
  for(const x of s.previas.filter(x=>x.item_id===o.item_id&&x.place_id===o.place_id&&x.source_kind===sk&&x.id!==o.id&&x.moderation_status==='published'&&Date.parse(String(x[antes]))<=Date.parse(String(o[antes])))){
   await evento(c,x,actor,'superseded','superseded',x.confidence);
   pone(s.previas,await c.cambia(observaciones,x,{moderation_status:'superseded',superseded_by:o.id}));
  }
 }
 pone(s.previas,o);
 const promoted=sk==='user_report'?await promueve(c,o.id,s.previas,String(it.kind)):0,f=s.previas.find(x=>x.id===o.id)!;
 return {observationId:f.id,itemSlug:it.slug,moderationStatus:f.moderation_status,confidence:f.confidence,staleAfter:f.stale_after,promoted};
}
const porSlug=async(c:Cambio,slugs:(string|null)[])=>new Map((await c.filas(productos,{sql:'t.slug in(select value from json_each(?1))',valores:[JSON.stringify(slugs.filter(x=>x!==null))]})).map(p=>[String(p.slug),p]));

async function reporta(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input;if(actor===null||!objeto(i))throw malPrecio();
 const aid=uuidOFalla(texto(i,'actionId'),malPrecio);if(!aid)throw malPrecio();
 const antes=await previo(c,actor,aid,i);if(antes)return antes.r;
 const slug=texto(i,'itemSlug'),item=slug===null?null:await c.una(productos,{slug});
 const hoy=texto(i,'sourceKind')==='user_report'?await c.cuenta(observaciones,'t.reporter_id=?1 and t.created_at>?2',actor,c.hace(DIA)):0;
 const result=await registra(c,actor,i,aid,{item,previas:item?await vivas(c,[String(item.id)]):[],hoy});
 await anota(c,actor,aid,i,result);return result;
}

const malJuego=()=>new Falla('22023','Invalid price set');
async function juego(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input;
 if(actor===null||!objeto(i)||!['official_aresep','official_meic'].includes(texto(i,'sourceKind')??'')||!Array.isArray(i.prices)||i.prices.length<1||i.prices.length>50)throw malJuego();
 const precios=i.prices as unknown[],slugs=precios.map(x=>objeto(x)?texto(x,'itemSlug'):null);
 if(new Set(slugs.filter(x=>x!==null)).size!==precios.length)throw malJuego();
 const aid=uuidOFalla(texto(i,'actionId'),malJuego);if(!aid)throw malJuego();
 const antes=await previo(c,actor,aid,i);if(antes)return antes.r;
 const {prices:_,actionId:__,...base}=i;void _;void __;
 const items=await porSlug(c,slugs),previas=await vivas(c,[...items.values()].map(x=>String(x.id))),out:Fila[]=[];
 for(const [n,x] of precios.entries()){
  if(!objeto(x))throw malJuego();const {observationId:___,...uno}=x;void ___;const entrada={...base,...uno};
  out.push(await registra(c,actor,entrada,derivado(aid,slugs[n]??''),{item:items.get(texto(entrada,'itemSlug')??'')??null,previas,hoy:0}));
 }
 const result={sourceKind:i.sourceKind,sourceRef:i.sourceRef??null,count:out.length,observations:out};
 await anota(c,actor,aid,i,result);return result;
}

const malImporte=()=>new Falla('22023','Invalid import');
/** How many rows of a file one step takes here: Postgres takes 5000. */
const RENGLONES=200;
async function importa(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input,src=objeto(i)?texto(i,'sourceId')??'meic':'meic';
 if(actor===null||!objeto(i)||!Array.isArray(i.rows)||i.rows.length<1||i.rows.length>5000||!/^[a-f0-9]{64}$/.test(texto(i,'fileSha256')??''))throw malImporte();
 const rows=i.rows as unknown[],pub=texto(i,'publicationDate'),aid=uuidOFalla(texto(i,'actionId'),malImporte),vt=horaOFalla(texto(i,'validTo'),malImporte);
 if(!aid||pub===null||!/^\d{4}-\d{2}-\d{2}$/.test(pub)||!horaOFalla(pub,malImporte))throw malImporte();
 const antes=await previo(c,actor,aid,i);if(antes)return antes.r;
 if(rows.length>RENGLONES)throw new NoSabe(`more than ${RENGLONES} rows in one import`);
 const sha=texto(i,'fileSha256')!;
 if((await c.filas(lotes,{source_id:src,file_sha256:sha})).length)throw new Falla('23505','This file was already imported',{hint:'price_import_duplicate'});
 const ds=await fuente(c,src);if(!ds||ds.kind!=='official'||src==='aresep')throw new Falla('22023','Invalid source');
 // Publication day at noon, Costa Rica time.
 const obs=hora(`${pub}T12:00:00-06:00`);
 if(Date.parse(obs)>Date.parse(c.ahora)+300_000)throw new Falla('22023','Publication date in the future');
 if(vt!==null&&Date.parse(vt)<=Date.parse(obs))throw new Falla('22023','Invalid validity');
 const bid=derivado(aid,'batch'),ref=texto(i,'surveyRef')===null?null:corta(texto(i,'surveyRef')!);
 const filas=rows.filter(objeto),items=await porSlug(c,filas.map(r=>texto(r,'itemSlug'))),previas=await vivas(c,[...items.values()].map(x=>String(x.id)));
 const sitios=new Map((await lugares(c,'slug',filas.map(r=>texto(r,'placeSlug')).filter(x=>x!==null))).map(p=>[String(p.slug),p]));
 try{await c.inserta(lotes,{id:bid,source_id:src,source_url:texto(i,'sourceUrl'),publication_date:pub,survey_ref:ref,file_name:texto(i,'fileName'),file_sha256:sha,file_format:texto(i,'fileFormat'),license_note:limpio(i.licenseNote),rows_total:rows.length,actor_id:actor,action_id:aid});}
 catch(x){if(x instanceof Falla&&!(x instanceof NoSabe)&&['23514','23502','22P02'].includes(x.code))throw new Falla('22023',`Invalid import: ${x.message}`);throw x;}
 const counts:Record<string,number>={},vistos=new Set<string>();
 for(const r of rows){
  if(!objeto(r)||typeof r.rowNo!=='number'||(hay(r,'status')&&r.status!==null&&!['invalid','unknown_item','rx_refused'].includes(texto(r,'status')!)))throw new Falla('22023','Invalid import row');
  let st:string|null=null,why:string|null=null,it:Fila|null=null,pl:Fila|null=null,pr:number|null=null,res:Fila|null=null;
  if(hay(r,'status')){st=texto(r,'status');why=izq(texto(r,'reason'),200);}
  else{
   it=items.get(texto(r,'itemSlug')??'')??null;
   if(!it||!it.active){st='unknown_item';why='item';}
   else if(it.rx_required){st='rx_refused';why='rx';}
   else{
    pr=numero(texto(r,'price'));
    if(typeof r.price!=='number'||pr===null||pr<=0||pr>=100_000_000||dos(pr)!==pr){st='invalid';why='price';pr=null;}
    else{
     const s=texto(r,'placeSlug'),p=s===null?null:sitios.get(s)??null;pl=p&&!['removed','closed_permanently'].includes(String(p.status))?p:null;
     if(!pl){st='unmatched_place';why='place';}
     else{
      const llave=`${String(it.id)}:${String(pl.id)}`;
      if(vistos.has(llave)){st='duplicate';why='same item and place in this file';}
      else{
       vistos.add(llave);
       // A refusal of the price leaves this row as invalid; nothing was saved for it.
       try{res=await registra(c,actor,sinNulos({sourceKind:'official_meic',sourceId:src,sourceRef:ref,observedAt:obs,validFrom:obs,validTo:vt,itemSlug:it.slug,placeId:pl.id,price:pr}),derivado(aid,`row:${String(r.rowNo)}`),{item:it,previas,hoy:0});st='recorded';}
       catch(x){if(!(x instanceof Falla)||x instanceof NoSabe||!['22023','P0002'].includes(x.code))throw x;st='invalid';why=izq(x.message,200);}
      }
     }
    }
   }
  }
  await c.inserta(renglones,{batch_id:bid,row_no:r.rowNo,status:st,product_label:izq(texto(r,'productLabel'),200),establishment:izq(texto(r,'establishment'),200),region:izq(texto(r,'region'),120),
   item_id:st!=='unknown_item'&&st!=='invalid'?it?.id??null:null,place_id:pl?.id??null,price:['recorded','unmatched_place','duplicate'].includes(st!)?pr:null,observation_id:res?.observationId??null,reason:why});
  counts[st!]=(counts[st!]??0)+1;
 }
 const result={batchId:bid,sourceId:src,surveyRef:ref,publicationDate:pub,fileSha256:sha,rows:rows.length,counts};
 await anota(c,actor,aid,i,result);return result;
}

const malModera=()=>new Falla('22023','Invalid moderation');
/** price_observation_moderate. `o`: already read. */
async function modera(c:Cambio,actor:string,i:Fila,o:Fila|null,aid:string,dec:string):Promise<Fila>{
 if(!o)throw new Falla('P0002','Observation not found');
 if((dec==='publish'&&(o.moderation_status!=='pending'||o.source_kind!=='user_report'))||(dec==='reject'&&!VIVAS.includes(String(o.moderation_status))))throw new Falla('PT409','Observation already decided');
 const nota=corta(texto(i,'note')??'')||null,item=(await c.una(productos,{id:o.item_id}))!,previas=await vivas(c,[String(o.item_id)]);
 const a=dec==='publish'?'published':'rejected';
 await evento(c,o,actor,'moderation',a,o.confidence,nota);
 const nueva=pone(previas,await c.cambia(observaciones,previas.find(x=>x.id===o.id)??o,{moderation_status:a,moderated_by:actor,moderated_at:c.ahora,moderation_note:nota}));
 const promoted=dec==='publish'?await promueve(c,nueva.id,previas,String(item.kind)):0,f=previas.find(x=>x.id===o.id)!;
 const result={observationId:o.id,moderationStatus:f.moderation_status,confidence:f.confidence,promoted};
 await anota(c,actor,aid,i,result);return result;
}
async function decideReporte(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input,dec=objeto(i)?texto(i,'decision'):null;
 if(actor===null||!objeto(i)||!dec||!['publish','reject'].includes(dec)||[...texto(i,'note')??''].length>1000)throw malModera();
 const aid=uuidOFalla(texto(i,'actionId'),malModera),oid=uuidOFalla(texto(i,'observationId'),malModera);if(!aid||!oid)throw malModera();
 const antes=await previo(c,actor,aid,i);if(antes)return antes.r;
 return modera(c,actor,i,await c.una(observaciones,{id:oid}),aid,dec);
}
/** dir_admin_price_moderate: the decision of the team, with its log. */
async function decideEquipo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,i=p_input;
 if(actor===null||!objeto(i)||!esPedido(i,'actionId','observationId','decision','reason','expectedStatus'))throw malModera();
 const aid=intentaUuid(texto(i,'actionId')),oid=intentaUuid(texto(i,'observationId')),dec=texto(i,'decision'),why=corta(texto(i,'reason')??'')||null;
 if(!aid||!oid||!dec||!['publish','reject'].includes(dec)||!['pending','published'].includes(texto(i,'expectedStatus')??'')||!(why===null?dec==='publish':entre(why,3,1000)))throw malModera();
 const antes=await recibo(c,recibos,actor,aid,i);if(antes)return antes;
 const o=await c.una(observaciones,{id:oid});
 if(!o||o.source_kind!=='user_report')throw new Falla('P0002','Observation not found');
 if(o.moderation_status!==texto(i,'expectedStatus'))throw new Falla('PT409','Observation changed');
 const dentro=derivado(aid,'price'),input=sinNulos({actionId:dentro,observationId:oid,decision:dec,note:why}),previo1=await previo(c,actor,dentro,input);
 const res=(previo1?previo1.r:await modera(c,actor,input,o,dentro,dec)) as Fila;
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind:'price',target_id:oid,place_id:o.place_id,decision:dec,reason:why,before:{status:o.moderation_status,confidence:o.confidence,price:o.price},after:res});
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result:res});return res;
}

// ---------------------------------------------------------------- the feed of the stores
const malFeed=()=>new Falla('22023','Invalid feed');
/** How many items and offers one step takes here: Postgres takes 2000. */
const DEL_FEED=100;
const esCheck=(x:unknown)=>x instanceof Falla&&!(x instanceof NoSabe)&&['23514','23502','22P02'].includes(x.code);
async function carga(c:Cambio,{p_input}:Fila):Promise<unknown>{
 const i=p_input,lista=(k:string)=>objeto(i)?i[k]??[]:null;
 if(!objeto(i)||!Array.isArray(lista('items'))||!Array.isArray(lista('offers'))||(lista('items') as unknown[]).length>2000||(lista('offers') as unknown[]).length>2000)throw malFeed();
 const nuevos=(lista('items') as unknown[]).map(x=>objeto(x)?x:{}),precios=(lista('offers') as unknown[]).map(x=>objeto(x)?x:{});
 const tienda=texto(i,'storeId'),st=tienda&&NOMBRE.test(tienda)?(await pide(c,'price_stores',{select:'id,pricing_scope,default_place_id,iva_included',id:`eq.${tienda}`,active:'is.true'}))[0]:undefined;
 if(!st)throw new Falla('P0002','Unknown store');
 const obs=horaOFalla(texto(i,'observedAt'),malFeed);
 if(obs===null)throw new Falla('22023','Invalid feed date');
 if(Date.parse(obs)>Date.parse(c.ahora)+300_000||Date.parse(obs)<Date.parse(c.ahora)-3*DIA)throw new Falla('22023','Invalid feed date');
 if(nuevos.length>DEL_FEED||precios.length>DEL_FEED)throw new NoSabe(`more than ${DEL_FEED} items or offers of a store in one call`);
 const slugs=[...nuevos.map(x=>texto(x,'slug')),...precios.map(x=>texto(x,'itemSlug'))].filter(x=>x!==null),codigos=[...nuevos,...precios].map(x=>texto(x,'gtin')||null).filter(x=>x!==null);
 const conocidos=await c.filas(productos,{sql:'(t.slug in(select value from json_each(?1)) or t.gtin in(select value from json_each(?2)))',valores:[JSON.stringify(slugs),JSON.stringify(codigos)]});
 const gs=nuevos.map(x=>texto(x,'groupSlug')||null).filter(x=>x!==null),grupo=new Map((await c.filas(grupos,{sql:'t.slug in(select value from json_each(?1))',valores:[JSON.stringify(gs)]})).map(g=>[String(g.slug),g]));
 const conCatalogo=texto(i,'withCatalog')!==null&&['true','t','1','yes','on'].includes(texto(i,'withCatalog')!.toLowerCase());
 const viejas=await c.filas(ofertas,{sql:'t.store_id=?1 and t.item_id in(select value from json_each(?2))',valores:[st.id,JSON.stringify(conocidos.map(x=>x.id))]});
 const unidad=(u:string|null)=>u==='g'?'kg':u==='ml'?'l':u;
 let nNuevos=0,nMetidas=0,nCambian=0,nIguales=0,nFuera=0;
 for(const x of nuevos){
  const g=texto(x,'gtin')||null,slug=texto(x,'slug');
  if(conocidos.some(p=>(g!==null&&p.gtin===g)||p.slug===slug))continue;
  const clase=texto(x,'kind')??'';
  if(!['grocery','medicine','generic','hardware'].includes(clase)||(clase==='medicine'&&texto(x,'otc')!=='true')){nFuera++;continue;}
  let gid:unknown=null;const gslug=texto(x,'groupSlug')||null;
  if(gslug!==null){
   const ya=grupo.get(gslug)??await c.inserta(grupos,{slug:gslug,name:texto(x,'groupName')||texto(x,'name'),category:texto(x,'category'),unit_base:unidad(texto(x,'unitBase'))});
   grupo.set(gslug,ya);gid=ya.id;
  }
  try{
   const cuanto=texto(x,'unitQty'),q=cuanto===null?null:numero(cuanto);if(cuanto!==null&&q===null)throw new Falla('22P02','invalid input syntax for type numeric');
   const datos={id:crypto.randomUUID(),slug,kind:clase,gtin:g,name:texto(x,'name')===null?null:corta(texto(x,'name')!),presentation:limpio(x.presentation),unit_base:texto(x,'unitBase'),unit_qty:q,rx_required:false,group_id:gid};
   // The row of the catalogue goes with its item or neither does: it is looked at first.
   const fc=conCatalogo?{item_id:datos.id,brand:limpio(x.brand),category:texto(x,'category'),aliases:[],search_norm:izq(normaliza([texto(x,'name'),texto(x,'presentation'),texto(x,'brand')].filter(y=>y!==null).join(' ')),2000),source_id:'store_web'}:null;
   if(fc){const mal=fc.category===null?'category':catalogo.revisa!({...fc,revision:1});if(mal)throw new Falla('23514',mal);}
   conocidos.push(await c.inserta(productos,datos));if(fc)await c.inserta(catalogo,fc);nNuevos++;
  }catch(e){if(!esCheck(e))throw e;nFuera++;}
 }
 const sucursal=st.pricing_scope==='branch';
 const dePrecio=(x:Fila)=>sucursal?uuidOFalla(texto(x,'placeId')||null,()=>new Falla('22P02',`invalid input syntax for type uuid: "${texto(x,'placeId')}"`))??(st.default_place_id as string|null):null;
 const sitios=new Set((await lugares(c,'id',precios.map(dePrecio).filter((x):x is string=>x!==null))).map(p=>String(p.id)));
 for(const x of precios){
  const slug=texto(x,'itemSlug'),g=texto(x,'gtin')||null;
  const vale=conocidos.filter(p=>(p.slug===slug||(g!==null&&p.gtin===g))&&p.active&&!p.rx_required),it=vale.find(p=>p.slug===slug)??vale[0];
  if(!it||typeof x.price!=='number'){nFuera++;continue;}
  const pr=dos(x.price);let rp=typeof x.regularPrice==='number'?dos(x.regularPrice):null;if(rp!==null&&rp<=pr)rp=null;
  const pid=dePrecio(x);if(pid!==null&&!sitios.has(pid))throw new Falla('23503','insert or update on table "price_offers_current" violates foreign key constraint "price_offers_current_place_id_fkey"');
  const llave=pid??'00000000-0000-0000-0000-000000000000',vieja=viejas.find(o=>o.item_id===it.id&&o.place_key===llave);
  try{
   if(vieja&&Date.parse(String(vieja.observed_at))>=Date.parse(obs)){nIguales++;continue;}
   // price_offer_guard
   if(it.kind==='fuel'||it.kind==='lpg')throw new Falla('23514','Fuel prices are national (ARESEP)');
   const iva=texto(x,'ivaIncluded'),datos={price:pr,regular_price:rp,iva_included:iva===null?st.iva_included:iva,store_sku:texto(x,'storeSku')||null,source_url:texto(x,'sourceUrl'),observed_at:obs,stale_after:await vence(c,'store_web',String(it.kind),obs,null)};
   if(!vieja){viejas.push(await c.inserta(ofertas,{item_id:it.id,store_id:st.id,place_id:pid,...datos,price_since:obs}));nMetidas++;}
   else{
    const antes=Number(vieja.price),antesR=vieja.regular_price===null?null:Number(vieja.regular_price);
    const f=await c.cambia(ofertas,vieja,{...datos,price_since:antes===pr?vieja.price_since:obs,updated_at:c.ahora});viejas[viejas.indexOf(vieja)]=f;
    if(antes===pr&&antesR===rp)nIguales++;else nCambian++;
   }
  }catch(e){if(!esCheck(e))throw e;nFuera++;}
 }
 return {storeId:st.id,newItems:nNuevos,inserted:nMetidas,changed:nCambian,unchanged:nIguales,skipped:nFuera};
}

// ---------------------------------------------------------------- account deletion
/** 830: its reports stay, with a mark in place of the account, one for each item and place. The key is not kept. */
async function olvida(c:Cambio,persona:string):Promise<void>{
 c.marcas.add('olvida');
 const clave=crypto.randomUUID()+crypto.randomUUID(),marca=(x:string)=>{const h=md5(clave+x);return `${h.slice(0,8)}-${h.slice(8,12)}-8${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
 const mias=await c.filas(observaciones,{reporter_id:persona}),recibidos=(await c.filas(acciones,{actor_id:persona})).filter(a=>objeto(a.input)&&a.input.sourceKind==='user_report');
 for(const o of mias){const m=marca(`${String(o.item_id)}${String(o.place_id??'')}`);await c.cambia(observaciones,o,{reporter_id:m,actor_id:m});}
 // Its key changes with whose it is: the row goes and another comes.
 for(const a of recibidos){await c.borra(acciones,a);await c.inserta(acciones,{...a,actor_id:marca(String(a.action_id))});}
 await olvidaRecibos(c,recibos,persona);
}

const SITIO=['service_role'] as const,conActor=argumentos('p_actor:uuid p_input:json');
export const precios:Area={
 nombre:'precios',tablas:[grupos,productos,catalogo,ofertas,observaciones,acciones,eventos,lotes,renglones,servicios,recibos,bitacora],
 funciones:{
  price_item_upsert:{args:conActor,pueden:SITIO,escribe:async(c,{p_actor,p_input})=>(await producto(c,p_actor as string|null,p_input)).dio},
  price_catalog_upsert:{args:conActor,pueden:SITIO,escribe:enCatalogo},
  price_observation_record:{args:conActor,pueden:SITIO,escribe:reporta},
  price_official_set_record:{args:conActor,pueden:SITIO,escribe:juego},
  price_official_import_record:{args:conActor,pueden:SITIO,escribe:importa},
  price_observation_moderate:{args:conActor,pueden:SITIO,escribe:decideReporte},
  dir_admin_price_moderate:{args:conActor,pueden:SITIO,escribe:decideEquipo},
  price_feed_load:{args:argumentos('p_input:json'),pueden:SITIO,escribe:carga},
 },
 olvida,
};
