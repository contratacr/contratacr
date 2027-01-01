import type {Cambio} from '../decidir';
import {bitacoraDe,recibosDe} from '../directorio';
import {Falla,NoSabe} from '../errores';
import {columnas,type Fila,type Tabla} from '../tipos';
import {canonica} from '../valores';

// Prices of places, fuel and stores (migrations 276, 279, 761 and 774 of Supabase). RLS without a policy: only the site writes them, by its functions. Every reading of these tables goes to Supabase,
// over the mirror (areas.ts): what is here is what the functions need to decide. `price_stores` and `price_staleness_rules` only change with a migration: they stay there and are asked.
const conTodo={service_role:{select:true,insert:true,update:true,delete:true}} as const,sinBorrar={service_role:{select:true,insert:true,update:true}} as const,soloMete={service_role:{select:true,insert:true}} as const;
const inmutable=()=>new Falla('23514','Price receipts, events and observations are append-only');
const SOLO_FUNCIONES=(c:Cambio,t:string)=>{if(c.directo)throw new NoSabe(`writing ${t} without its function`);};
const si=(...r:[string,unknown][])=>r.find(([,mal])=>mal)?.[0]??null;
const letras=(v:unknown)=>[...String(v)].length;
const largo=(v:unknown,a:number,b:number)=>v!==null&&(letras(v)<a||letras(v)>b);
const fuera=(v:unknown,...l:string[])=>v!==null&&!l.includes(String(v));
const no=(v:unknown,re:RegExp)=>v!==null&&!re.test(String(v));
const recortado=(v:unknown)=>v===null?null:String(v).replace(/^ +| +$/g,'');
const TIPOS=['fuel','lpg','medicine','grocery','generic','hardware'],UNIDADES=['l','ml','kg','g','unit','dose'];
const SLUG=/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/,CATEGORIA=/^[a-z][a-z0-9_]{1,39}$/,MONEDA=/^[A-Z]{3}$/,PAIS=/^[A-Z]{2}$/,SHA=/^[a-f0-9]{64}$/,TOPE=100_000_000;

/** price_gtin_ok */
export function gtinBueno(p:string):boolean{
 if(!/^([0-9]{8}|[0-9]{12,14})$/.test(p))return false;const x=p.padStart(14,'0');let s=0;for(let i=0;i<13;i++)s+=Number(x[i])*(i%2===0?3:1);return (10-s%10)%10===Number(x[13]);
}
export const grupos:Tabla={permisos:sinBorrar,
 nombre:'price_item_groups',en:'datos_price_item_groups',clave:['id'],
 columnas:columnas('id:uuid slug:texto name:texto category:texto? unit_base:texto created_at:hora'),
 unicas:{price_item_groups_slug_key:['slug']},pone:{id:()=>crypto.randomUUID(),created_at:x=>x.ahora},
 revisa:f=>si(['price_item_groups_category_check',no(f.category,CATEGORIA)],['price_item_groups_name_check',largo(recortado(f.name),2,160)],['price_item_groups_slug_check',no(f.slug,SLUG)],['price_item_groups_unit_base_check',fuera(f.unit_base,'l','kg','unit','dose')]),
 antes:(v,n,c)=>{SOLO_FUNCIONES(c,'price_item_groups');return n;},
};
export const productos:Tabla={permisos:sinBorrar,
 nombre:'price_items',en:'datos_price_items',clave:['id'],
 columnas:columnas('id:uuid slug:texto kind:texto gtin:texto? official_code:texto? name:texto presentation:texto? unit_base:texto unit_qty:numero(12,4) rx_required:si country_code:texto active:si revision:entero created_at:hora updated_at:hora group_id:uuid?'),
 unicas:{price_items_slug_key:['slug'],price_items_gtin_key:['gtin'],price_items_kind_official_code_key:['kind','official_code']},
 pone:{id:()=>crypto.randomUUID(),rx_required:()=>false,country_code:()=>'CR',active:()=>true,revision:()=>1,created_at:x=>x.ahora,updated_at:x=>x.ahora},
 revisa:f=>si(['price_items_check',!!f.rx_required&&f.kind!=='medicine'],['price_items_country_code_check',no(f.country_code,PAIS)],['price_items_gtin_check',f.gtin!==null&&!gtinBueno(String(f.gtin))],
  ['price_items_gtin_not_weighed',f.gtin!==null&&String(f.gtin).padStart(14,'0')[1]==='2'],['price_items_kind_check',fuera(f.kind,...TIPOS)],['price_items_name_check',largo(recortado(f.name),2,160)],
  ['price_items_official_code_check',no(f.official_code,/^[a-z0-9][a-z0-9:._-]{1,59}$/)],['price_items_presentation_check',largo(f.presentation,1,120)],['price_items_revision_check',Number(f.revision)<=0],
  ['price_items_slug_check',no(f.slug,SLUG)],['price_items_unit_base_check',fuera(f.unit_base,...UNIDADES)],['price_items_unit_qty_check',Number(f.unit_qty)<=0]),
 antes:(v,n,c)=>{SOLO_FUNCIONES(c,'price_items');if(!n)throw new NoSabe('deleting a price item');return n;},
};
/** The loader of the stores also fills it by the API. */
export const catalogo:Tabla={permisos:sinBorrar,
 nombre:'price_catalog',en:'datos_price_catalog',clave:['item_id'],
 columnas:columnas('item_id:uuid brand:texto? category:texto aliases:lista search_norm:texto source_id:texto revision:entero updated_at:hora'),
 pone:{aliases:()=>[],revision:()=>1,updated_at:x=>x.ahora},
 revisa:f=>si(['price_catalog_aliases_check',(f.aliases as unknown[]).length>20],['price_catalog_brand_check',largo(recortado(f.brand),1,80)],['price_catalog_category_check',no(f.category,CATEGORIA)],
  ['price_catalog_revision_check',Number(f.revision)<=0],['price_catalog_search_norm_check',largo(f.search_norm,2,2000)]),
 antes:async(v,n,c)=>{
  if(c.directo&&n&&!v){
   if(!await c.una(productos,{id:n.item_id}))throw new Falla('23503','insert or update on table "price_catalog" violates foreign key constraint "price_catalog_item_id_fkey"',{details:`Key (item_id)=(${String(n.item_id)}) is not present in table "price_items".`});
   if(!(await c.fuera.lee(`dir_data_sources?${new URLSearchParams({select:'id',id:`eq.${String(n.source_id)}`})}`)).length)throw new Falla('23503','insert or update on table "price_catalog" violates foreign key constraint "price_catalog_source_id_fkey"');
  }
  return n;
 },
};
export const ofertas:Tabla={permisos:conTodo,
 nombre:'price_offers_current',en:'datos_price_offers_current',clave:['item_id','store_id','place_key'],
 columnas:columnas('item_id:uuid store_id:texto place_id:uuid? place_key:uuid currency:texto price:numero(14,2) regular_price:numero(14,2)? iva_included:si? store_sku:texto? source_url:texto source_kind:texto observed_at:hora price_since:hora stale_after:hora updated_at:hora'),
 generadas:{place_key:f=>f.place_id??'00000000-0000-0000-0000-000000000000'},pone:{currency:()=>'CRC',source_kind:()=>'store_web',updated_at:x=>x.ahora},
 revisa:f=>si(['price_offers_current_check',f.regular_price!==null&&!(Number(f.regular_price)>Number(f.price)&&Number(f.regular_price)<TOPE)],['price_offers_current_check1',String(f.price_since)>String(f.observed_at)],
  ['price_offers_current_currency_check',no(f.currency,MONEDA)],['price_offers_current_price_check',!(Number(f.price)>0&&Number(f.price)<TOPE)],['price_offers_current_source_kind_check',f.source_kind!=='store_web'],
  ['price_offers_current_source_url_check',no(f.source_url,/^https:\/\/[^\s"<>]{8,}$/)||letras(f.source_url)>1000],['price_offers_current_store_sku_check',largo(f.store_sku,1,80)]),
 antes:(v,n,c)=>{SOLO_FUNCIONES(c,'price_offers_current');return n;},
};
const DECIDE=['moderation_status','confidence','moderated_by','moderated_at','moderation_note','superseded_by'];
const sin=(f:Fila,l:readonly string[])=>canonica(Object.fromEntries(Object.entries(f).filter(([k])=>!l.includes(k))));
export const observaciones:Tabla={permisos:sinBorrar,
 nombre:'price_observations',en:'datos_price_observations',clave:['id'],
 columnas:columnas('id:uuid item_id:uuid place_id:uuid? country_code:texto currency:texto price:numero(14,2) source_kind:texto source_id:texto source_ref:texto? observed_at:hora valid_from:hora valid_to:hora? stale_after:hora evidence_media_id:uuid? evidence_sha256:texto? reporter_id:uuid? action_id:uuid actor_id:uuid moderation_status:texto confidence:texto moderated_by:uuid? moderated_at:hora? moderation_note:texto? superseded_by:uuid? created_at:hora'),
 pone:{created_at:x=>x.ahora},
 revisa:f=>{const oficial=String(f.source_kind).startsWith('official_');return si(['price_observations_check',f.valid_to!==null&&String(f.valid_to)<=String(f.valid_from)],['price_observations_check1',(f.place_id===null)!==(f.source_kind==='official_aresep')],
  ['price_observations_check2',!((oficial&&f.confidence==='official')||(f.source_kind==='business'&&f.confidence==='business')||(f.source_kind==='user_report'&&['community','community_verified'].includes(String(f.confidence))))],
  ['price_observations_check3',(f.source_kind==='user_report')!==(f.reporter_id!==null)],['price_observations_check4',f.source_kind==='official_aresep'&&f.source_ref===null],['price_observations_check5',f.evidence_media_id!==null&&f.evidence_sha256===null],
  ['price_observations_check6',(f.moderation_status==='superseded')!==(f.superseded_by!==null)],['price_observations_confidence_check',fuera(f.confidence,'official','business','community_verified','community')],['price_observations_country_code_check',no(f.country_code,PAIS)],
  ['price_observations_currency_check',no(f.currency,MONEDA)],['price_observations_evidence_sha256_check',no(f.evidence_sha256,SHA)],['price_observations_moderation_note_check',largo(f.moderation_note,0,1000)],
  ['price_observations_moderation_status_check',fuera(f.moderation_status,'pending','published','rejected','superseded')],['price_observations_price_check',!(Number(f.price)>0&&Number(f.price)<TOPE)],
  ['price_observations_source_kind_check',fuera(f.source_kind,'business','official_aresep','official_meic','user_report')],['price_observations_source_ref_check',largo(f.source_ref,1,120)]);},
 // price_observation_guard and price_immutable. What an insert needs of its item is looked at by the function that makes it.
 antes:(v,n,c)=>{
  SOLO_FUNCIONES(c,'price_observations');
  if(!n)throw inmutable();
  if(!v||(c.marcas.has('olvida')&&sin(v,['reporter_id','actor_id'])===sin(n,['reporter_id','actor_id'])))return n;
  if(sin(v,DECIDE)!==sin(n,DECIDE))throw new Falla('23514','Price observations are append-only');
  const de=v.moderation_status,a=n.moderation_status;
  if(a!==de&&!((de==='pending'&&(a==='published'||a==='rejected'))||(de==='published'&&(a==='rejected'||a==='superseded'))))throw new Falla('23514','Invalid moderation transition');
  if(n.confidence!==v.confidence&&!(v.confidence==='community'&&n.confidence==='community_verified'))throw new Falla('23514','Invalid confidence change');
  return n;
 },
};
/** Receipts. Only the account that is deleted takes its name out of those of its reports (830). */
export const acciones:Tabla={permisos:soloMete,
 nombre:'price_actions',en:'datos_price_actions',clave:['actor_id','action_id'],
 columnas:columnas('actor_id:uuid action_id:uuid input:json result:json created_at:hora'),pone:{created_at:x=>x.ahora},
 antes:(v,n,c)=>{SOLO_FUNCIONES(c,'price_actions');if(v&&!c.marcas.has('olvida'))throw inmutable();return n??v;},
};
const soloMeter=(t:string)=>(v:Fila|null,n:Fila|null,c:Cambio)=>{SOLO_FUNCIONES(c,t);if(v)throw inmutable();return n;};
export const eventos:Tabla={permisos:soloMete,
 nombre:'price_moderation_events',en:'datos_price_moderation_events',clave:['id'],auto:'id',
 columnas:columnas('id:grande observation_id:uuid actor_id:uuid? reason:texto from_status:texto to_status:texto from_confidence:texto to_confidence:texto note:texto? at:hora'),pone:{at:x=>x.ahora},
 revisa:f=>si(['price_moderation_events_note_check',largo(f.note,0,1000)],['price_moderation_events_reason_check',fuera(f.reason,'moderation','auto_promote','superseded')]),
 antes:soloMeter('price_moderation_events'),
};
export const lotes:Tabla={permisos:soloMete,
 nombre:'price_import_batches',en:'datos_price_import_batches',clave:['id'],
 columnas:columnas('id:uuid source_id:texto source_url:texto publication_date:dia survey_ref:texto file_name:texto file_sha256:texto file_format:texto license_note:texto? rows_total:entero actor_id:uuid action_id:uuid created_at:hora'),
 unicas:{price_import_batches_source_id_file_sha256_key:['source_id','file_sha256']},pone:{created_at:x=>x.ahora},
 revisa:f=>si(['price_import_batches_file_format_check',fuera(f.file_format,'csv','xlsx','json','pdf')],['price_import_batches_file_name_check',no(f.file_name,/^[A-Za-z0-9._ -]{1,160}$/)],['price_import_batches_file_sha256_check',no(f.file_sha256,SHA)],
  ['price_import_batches_license_note_check',largo(f.license_note,0,300)],['price_import_batches_rows_total_check',Number(f.rows_total)<0],['price_import_batches_source_url_check',no(f.source_url,/^https:\/\/[^\s"<>]{3,}$/)||letras(f.source_url)>500],
  ['price_import_batches_survey_ref_check',largo(recortado(f.survey_ref),1,120)]),
 antes:soloMeter('price_import_batches'),
};
export const renglones:Tabla={permisos:soloMete,
 nombre:'price_import_rows',en:'datos_price_import_rows',clave:['batch_id','row_no'],
 columnas:columnas('batch_id:uuid row_no:entero status:texto product_label:texto? establishment:texto? region:texto? item_id:uuid? place_id:uuid? price:numero(14,2)? observation_id:uuid? reason:texto?'),
 revisa:f=>si(['price_import_rows_check',(f.status==='recorded')!==(f.observation_id!==null)],['price_import_rows_check1',['rx_refused','unknown_item','invalid'].includes(String(f.status))&&f.price!==null],
  ['price_import_rows_price_check',f.price!==null&&!(Number(f.price)>0)],['price_import_rows_row_no_check',Number(f.row_no)<1||Number(f.row_no)>100_000],
  ['price_import_rows_status_check',fuera(f.status,'recorded','unmatched_place','unknown_item','rx_refused','duplicate','invalid')]),
 antes:soloMeter('price_import_rows'),
};
/** The prices of services: the script of collection writes them by the API, and nothing else does. */
export const servicios:Tabla={permisos:conTodo,
 nombre:'service_price_observations',en:'datos_service_price_observations',clave:['id'],
 columnas:columnas('id:uuid source:texto kind:texto service:texto variant:texto region:texto unit:texto low:numero high:numero? typical:numero? currency:texto observed_on:dia valid_from:dia? evidence_url:texto? evidence_note:texto? sample_size:entero? confidence:numero created_at:hora'),
 unicas:{service_price_obs_unique:['source','service','variant','region','unit','kind','observed_on']},
 pone:{id:()=>crypto.randomUUID(),variant:()=>'',region:()=>'CR',currency:()=>'CRC',confidence:()=>0.5,created_at:x=>x.ahora},
 revisa:f=>si(['service_price_obs_official_has_evidence',f.kind!=='market'&&f.evidence_url===null],['service_price_observations_check',f.high!==null&&Number(f.high)<Number(f.low)],
  ['service_price_observations_confidence_check',Number(f.confidence)<0||Number(f.confidence)>1],['service_price_observations_kind_check',fuera(f.kind,'market','official_floor','official_tariff')],
  ['service_price_observations_low_check',Number(f.low)<=0],['service_price_observations_sample_size_check',f.sample_size!==null&&Number(f.sample_size)<=0],
  ['service_price_observations_unit_check',fuera(f.unit,'por_hora','por_dia','por_mes','por_visita','por_proyecto','por_m2','pct_obra','por_consulta')]),
};
/** What the team decides about a report (dir_admin_price_moderate): its part of the shared receipts and log. */
export const recibos=recibosDe('precios','input->>observationId=not.is.null');
export const bitacora=bitacoraDe('precios','kind=in.(price)',5_000_000_000_000);
