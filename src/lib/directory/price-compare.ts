import {z} from 'zod';
import type {PublicPriceObservation} from './price-schemas';
import {proMoney} from '../pro/money';

// LOCAL PRO ONLY (multivertical P3): query parsing, result types and display helpers of the price comparison
// (public_price_search / public_price_compare in docs/pro/sql/price-compare-local.sql). Pure module (no server-only):
// the /precios page, the assistant tools and the node tests share it. Order never depends on payment: the only sort
// keys are unit price, price and place name.

export const COMPARE_SORTS=['unit_price','price','place'] as const;
export type CompareSort=typeof COMPARE_SORTS[number];
/** URL value (Spanish, like the section paths) → vertical id. */
export const COMPARE_VERTICALS={supermercados:'grocery',farmacias:'pharmacy'} as const;
export type CompareVerticalParam=keyof typeof COMPARE_VERTICALS;
export type CompareVertical=typeof COMPARE_VERTICALS[CompareVerticalParam];

const slug=z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/);
// Price range in colones (owner decision 2026-11-17): whole numbers, same bounds as the SQL (22023 otherwise).
const colones=z.coerce.number().int().min(0).max(99_999_999);
const querySchema=z.object({
 q:z.string().trim().max(100).optional(),
 precioMin:colones.optional(),
 precioMax:colones.optional(),
 producto:slug.optional(),
 categoria:z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).optional(),
 provincia:z.string().trim().min(1).max(80).optional(),
 tipo:z.enum(['supermercados','farmacias']).optional(),
 // «Mi lista» (2026-12-12): «slug*cantidad» separated by commas, kept in the visitor's device and sent here to total it.
 lista:z.string().max(4000).optional(),
 orden:z.enum(COMPARE_SORTS).optional(),
});
export type PriceQuery={q:string|null;item:string|null;province:string|null;vertical:CompareVertical|null;verticalParam:CompareVerticalParam|null;sort:CompareSort;
 priceMin:number|null;priceMax:number|null;category:string|null;list?:ListEntry[]|null};
export {LIST_MAX,parseList,serializeList,type ListEntry} from './price-list';
import {parseList,type ListEntry} from './price-list';

/** Query string of /precios → validated query. Unknown keys are ignored; an invalid value gives {ok:false}. */
export function parsePriceQuery(sp:Record<string,string|string[]|undefined>):{ok:true;query:PriceQuery}|{ok:false;field:string}{
 const flat=Object.fromEntries(Object.entries(sp).flatMap(([k,v])=>typeof v==='string'&&(v.trim()!==''||k==='lista')&&k in querySchema.shape?[[k,v]]:[]));
 const parsed=querySchema.safeParse(flat);
 if(!parsed.success)return {ok:false,field:String(parsed.error.issues[0]?.path[0]??'q')};
 const v=parsed.data;
 if(v.precioMin!=null&&v.precioMax!=null&&v.precioMin>v.precioMax)return {ok:false,field:'precioMin'};
 return {ok:true,query:{q:v.q||null,item:v.producto??null,province:v.provincia??null,verticalParam:v.tipo??null,vertical:v.tipo?COMPARE_VERTICALS[v.tipo]:null,sort:v.orden??'unit_price',
  priceMin:v.precioMin??null,priceMax:v.precioMax??null,category:v.categoria??null,list:v.lista!=null?parseList(v.lista):null}};
}

export type PriceSearchItem={slug:string;kind:'grocery'|'medicine'|'generic';name:string;presentation:string|null;brand:string|null;category:string;gtin:string|null;
 unitBase:string;unitQty:number;normalizedUnit:string;offers:number;minPrice?:number|null;
 /** Online prices only (2026-12-12): the highest current price and the store with the lowest one (cards: «Ahorra ₡X»). */
 maxPrice?:number|null;bestStore?:string|null;minUnitPrice?:number|null};
/** Current price a store publishes on its own website (price_offers_current, migration 761): chain-wide, no place.
 *  Only fresh ones reach the page (stale_after, 3 days after the daily reading); older ones are hidden. */
export type OnlineOffer={storeId:string;store:string;vertical:string;price:number;regularPrice:number|null;unitPrice:number;sourceUrl:string;observedAt:string};
/** The same price with its store and its product, as price_offers_current (or its copy in D1) gives it to the server. */
export type OnlineRow={price:number|string;regular_price:number|string|null;source_url:string;observed_at:string;store_id:string;price_stores:{name:string;vertical_id:string};
 price_items:{slug:string;kind:string;name:string;presentation:string|null;gtin:string|null;unit_base:string;unit_qty:number|string;price_catalog?:{brand:string|null;category:string}|null}};
/** g → kg and ml → l, like price_norm_qty in SQL. */
export const normQty=(unitBase:string,qty:number)=>unitBase==='g'||unitBase==='ml'?Number(qty)/1000:Number(qty);
export type PriceSearchResult={q:string|null;vertical:CompareVertical|null;items:PriceSearchItem[]};
export type PriceOffer={place:{slug:string;name:string;vertical:string;province:string|null;canton:string|null;locality:string|null};unitPrice:number;
 observation:PublicPriceObservation;provenance:{sourceUrl:string;publicationDate:string;surveyRef:string;fileSha256:string}|null};
export type PriceRegion={province:string;offers:number;minUnitPrice:number;medianUnitPrice:number;maxUnitPrice:number};
export type PriceComparison={item:Omit<PriceSearchItem,'offers'>&{normalizedQty:number};asOf:string;province:string|null;vertical:CompareVertical|null;sort:CompareSort;
 priceMin?:number|null;priceMax?:number|null;
 total:number;offers:PriceOffer[];regions:PriceRegion[];online?:OnlineOffer[]};

// ---------------------------------------------------------------- display helpers (ES «usted» / EN)
// Colones use the app's single ₡ formatter (es «₡1.190», en «₡1,190»); never «CRC 1,190».
export const money=(n:number,currency:string,en:boolean)=>{const v=Number(n);if(currency==='CRC')return proMoney(v,en);return new Intl.NumberFormat(en?'en-US':'es-CR',{style:'currency',currency,minimumFractionDigits:Number.isInteger(v)?0:2,maximumFractionDigits:2}).format(v);};
export const crDay=(iso:string,en:boolean)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'America/Costa_Rica'}).format(new Date(iso));
const UNIT_LABEL:Record<string,{es:string;en:string}>={kg:{es:'kg',en:'kg'},l:{es:'litro',en:'liter'},unit:{es:'unidad',en:'unit'},dose:{es:'dosis',en:'dose'}};
export const perUnitLabel=(unit:string,en:boolean)=>(en?'per ':'por ')+(UNIT_LABEL[unit]?.[en?'en':'es']??unit);
export const CONFIDENCE_LABEL:Record<PublicPriceObservation['confidence'],{es:string;en:string}>={
 official:{es:'Dato oficial',en:'Official data'},business:{es:'Informado por el negocio',en:'Reported by the business'},
 community_verified:{es:'Reportado por usuarios · confirmado por varias personas',en:'Reported by users · confirmed by several people'},
 community:{es:'Reportado por usuarios · sin confirmar',en:'Reported by users · unconfirmed'},
};
/** Stored source labels are bilingual («Español / English»): keep the page language. */
export const bilingual=(text:string,en:boolean)=>{const parts=text.split(' / ');return parts.length===2?parts[en?1:0]!.trim():text;};
/** One line with source + date (+ validity), as every shown price must carry. */
export function sourceLine(o:PublicPriceObservation,en:boolean):string{
 const t=(es:string,english:string)=>en?english:es;
 const src=o.sourceKind.startsWith('official')?bilingual(o.source.attribution,en):CONFIDENCE_LABEL[o.confidence][en?'en':'es'];
 return `${src}${o.sourceRef?` · ${o.sourceRef}`:''} · ${t('dato del ','as of ')}${crDay(o.observedAt,en)}`;
}
export function stalenessLine(o:PublicPriceObservation,en:boolean):string{
 const t=(es:string,english:string)=>en?english:es;
 if(o.stale)return o.staleReason==='expired'?t('Vencido: ya no está vigente','Expired: no longer valid'):t('Desactualizado: puede haber cambiado','Out of date: it may have changed');
 return `${t('Se considera vigente hasta el ','Considered current until ')}${crDay(o.validTo&&o.validTo<o.staleAfter?o.validTo:o.staleAfter,en)}`;
}

// ---------------------------------------------------------------- /precios landing and product history (2026-11-19)
// public_price_overview / public_price_history (supabase/migrations/290_price_overview.sql).
export type PriceOverviewItem=PriceSearchItem&{minPrice:number|null;minUnitPrice:number|null};
export type PriceCategory={category:string;vertical:'grocery'|'pharmacy'|'mixed';items:number;priced:number};
export type PriceOverview={asOf:string;vertical:CompareVertical|null;category:string|null;categories:PriceCategory[];items:PriceOverviewItem[];
 totals:{items:number;priced:number;offers:number;stores?:number}};
export type PricePoint={day:string;price:number;unitPrice:number};
export type PriceHistory={item:string;asOf:string;days:number;points:PricePoint[];low30:PricePoint|null};

/** Catalogue category slugs (price_catalog.category) → short labels; unknown slugs are humanized. */
const CATEGORY_LABEL:Record<string,[string,string]>={
 granos:['Granos','Grains and beans'],lacteos:['Lácteos','Dairy'],huevos:['Huevos','Eggs'],carnes:['Carnes','Meat'],pollo:['Pollo','Chicken'],
 pescados:['Pescados y mariscos','Fish and seafood'],frutas_verduras:['Frutas y verduras','Fruit and vegetables'],panaderia:['Panadería','Bakery'],
 abarrotes:['Abarrotes','Pantry'],aceites:['Aceites','Cooking oils'],cafe:['Café','Coffee'],bebidas:['Bebidas','Drinks'],snacks:['Snacks','Snacks'],
 limpieza:['Limpieza','Cleaning'],higiene:['Higiene personal','Personal care'],cuidado_personal:['Cuidado personal','Personal care'],
 bebes:['Bebés','Baby'],mascotas:['Mascotas','Pets'],congelados:['Congelados','Frozen'],enlatados:['Enlatados','Canned food'],
 otc_dolor:['Dolor y fiebre','Pain and fever'],otc_gripe:['Gripe y tos','Cold and cough'],otc_digestivo:['Digestivos','Digestive'],
 otc_alergia:['Alergias','Allergy'],
 azucar:['Azúcar','Sugar'],acetaminofen:['Acetaminofén','Acetaminophen'],atun:['Atún','Tuna'],champu:['Champú','Shampoo'],jamon:['Jamón','Ham'],
 jabon_de_bano:['Jabón de baño','Bath soap'],panales:['Pañales','Diapers'],consome:['Consomé','Bouillon'],papel_higienico:['Papel higiénico','Toilet paper'],
 ferreteria:['Ferretería','Hardware'],salsa_lizano:['Salsa Lizano','Lizano sauce'],vitaminas:['Vitaminas','Vitamins'],primeros_auxilios:['Primeros auxilios','First aid'],
 aceite:['Aceite','Cooking oil'],agua:['Agua','Water'],alcohol:['Alcohol','Rubbing alcohol'],alimento_para_gato:['Alimento para gato','Cat food'],
 alimento_para_perro:['Alimento para perro','Dog food'],arroz:['Arroz','Rice'],avena:['Avena','Oats'],bolsas_basura:['Bolsas de basura','Trash bags'],
 cereal:['Cereal','Cereal'],chocolate:['Chocolate','Chocolate'],cloro:['Cloro','Bleach'],crema_dental:['Crema dental','Toothpaste'],
 desodorante:['Desodorante','Deodorant'],detergente:['Detergente','Laundry detergent'],embutidos:['Embutidos','Deli meats'],farmacia:['Farmacia','Pharmacy'],
 frijoles:['Frijoles','Beans'],galletas:['Galletas','Cookies and crackers'],gelatina:['Gelatina','Gelatin'],harina:['Harina','Flour'],hogar:['Hogar','Home'],
 jugo:['Jugo','Juice'],lavaplatos:['Lavaplatos','Dish soap'],leche:['Leche','Milk'],mantequilla:['Mantequilla','Butter'],margarina:['Margarina','Margarine'],
 mayonesa:['Mayonesa','Mayonnaise'],natilla:['Natilla','Sour cream'],otros:['Otros','Other'],pan_cuadrado:['Pan cuadrado','Sliced bread'],
 papel_aluminio:['Papel aluminio','Aluminum foil'],pasta:['Pasta','Pasta'],queso:['Queso','Cheese'],refresco:['Refresco','Soft drinks'],
 repelente:['Repelente','Insect repellent'],sal:['Sal','Salt'],vinagre:['Vinagre','Vinegar'],yogurt:['Yogurt','Yogurt'],
};
/** Every product category of the catalogue has its two names here (directory-fichas-unit.spec.ts). */
export const hasCategoryLabel=(slug:string)=>slug in CATEGORY_LABEL;
/** The regulated fuels are stored with their Spanish name only (import-aresep-fuel.mjs). */
const FUEL_EN:Record<string,string>={'fuel-regular':'Regular gasoline (RON 91)','fuel-super':'Super gasoline (RON 95)','fuel-diesel':'Diesel','lpg-bulk':'Bulk liquefied gas (LPG)'};
export const priceItemName=(item:{slug:string;name:string},en:boolean)=>(en?FUEL_EN[item.slug]:undefined)??item.name;
export function categoryLabel(slug:string,en:boolean):string{
 const known=CATEGORY_LABEL[slug];if(known)return known[en?1:0];
 const words=slug.replace(/^otc_/,'').replace(/_/g,' ').trim();
 return words.charAt(0).toUpperCase()+words.slice(1);
}

// ---------------------------------------------------------------- «Mi lista» totals (2026-12-12)
export type BasketItem={slug:string;name:string;presentation:string|null;kind:string;qty:number;
 /** storeId → unit price (one piece) at that store, online prices only. */
 prices:Record<string,number>;minPrice:number|null;minStore:string|null};
export type BasketStore={id:string;name:string;total:number;missing:string[]};
export type Basket={items:BasketItem[];stores:BasketStore[];
 /** Each product at the store where it is cheapest (stores where at least one product is cheapest). */
 mix:{total:number;stores:number}|null;asOf:string};
/** Totals per store. A store ranks only with every priced product of the list (fair: the same products, the same
 *  presentation); the rest are listed apart with what they lack. Cheapest first, ties by name. */
export function basketTotals(items:BasketItem[],storeNames:Record<string,string>,asOf:string):Basket{
 const priced=items.filter(i=>Object.keys(i.prices).length>0);
 const stores:BasketStore[]=Object.entries(storeNames).map(([id,name])=>{
  let total=0;const missing:string[]=[];
  for(const i of priced){const p=i.prices[id];if(p==null)missing.push(i.slug);else total+=p*i.qty;}
  return {id,name,total:Math.round(total),missing};
 }).filter(s=>s.missing.length<priced.length)
  .sort((a,b)=>a.missing.length-b.missing.length||a.total-b.total||a.name.localeCompare(b.name,'es'));
 let mix:Basket['mix']=null;
 if(priced.length){
  const used=new Set<string>();let total=0;
  for(const i of priced){used.add(i.minStore!);total+=i.minPrice!*i.qty;}
  mix={total:Math.round(total),stores:used.size};
 }
 return {items,stores,mix,asOf};
}
