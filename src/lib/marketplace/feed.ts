import type { InitialAvailability } from "@/hooks/use-profesional-con-app";
import { offerDiscountPercent, type ProfessionalOffer } from "@/lib/offers";
import { jobMatchesSearch, type JobPost } from "@/lib/jobs";
import type { ProyectoPublico } from "@/lib/proyectos";
import { PROVINCES } from "@/lib/data/cr-geography";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";

export const MARKETPLACE_PAGE_SIZE = 20;
export type FeedSection = "proyectos" | "promociones" | "empleos";
export type FeedItem = ProyectoPublico | ProfessionalOffer | JobPost;
export type FeedFilters = { q?: string; location?: string; published?: string; tipo?: string; workplace?: string; experience?: string; employment?: string;
  /** 2026-12-10: categoría del catálogo (los tres tableros); en Promociones además solo con descuento ("1") y orden ("descuento" | "vence"). */
  categoria?: string; descuento?: string; orden?: string };
/** Orders of the promotions board besides «most recent». They page by position («<n>|pos»), not by date. */
export const OFFER_ORDERS = ["descuento", "vence"] as const;
export type FeedPage<T> = {
  items: T[]; total: number; catalogTotal: number; nextCursor: string | null; asOf: string;
  contactAvailability?: InitialAvailability;
  filters: FeedFilters; suggestions: string[]; locations: string[]; selected?: T;
  /** How many publications of the WHOLE catalogue fall in each filter option (not only this page). */
  facets?: FeedFacets;
};
export type FeedFacetKey = "categoria" | "zona" | "tipo" | "experience" | "employment" | "workplace" | "published";
/**
 * Publications per filter option, each group counted with every OTHER filter that is on (without its own), so an option is
 * offered only when tapping it shows something. `base` = how many results each group has without its own filter.
 * `orden` = the orders of Promociones that change something here.
 */
export type FeedFacets = { total: number; base: Record<FeedFacetKey, number>; orden: string[]; /** Every category of the board, whatever the filters. */ categorias: string[] } & Record<FeedFacetKey, Record<string, number>>;
/** Province of a location label («Escazú, San José» → «San José»), read from its last part. */
export function provinceOfLabel(label: string | null | undefined): string | null {
  for (const part of (label ?? "").toLocaleLowerCase("es-CR").split(",").reverse()) {
    const province = PROVINCES.find((p) => part.includes(p.name.toLocaleLowerCase("es-CR")));
    if (province) return province.name;
  }
  return null;
}
/** The filter that each group of options writes. */
const FACET_FILTER: Record<FeedFacetKey, keyof FeedFilters> = { categoria: "categoria", zona: "location", tipo: "tipo", experience: "experience", employment: "employment", workplace: "workplace", published: "published" };
const FACET_KEYS = Object.keys(FACET_FILTER) as FeedFacetKey[];
export const PUBLISHED_DAYS = ["1", "7", "30"] as const;
export function feedFacets(section: FeedSection, items: FeedItem[], filters: FeedFilters = {}, now = Date.now()): FeedFacets {
  const empty = <T,>(value: () => T) => Object.fromEntries(FACET_KEYS.map((key) => [key, value()])) as Record<FeedFacetKey, T>;
  const facets: FeedFacets = { total: items.length, base: empty(() => 0), orden: [], categorias: [...new Set(items.map((item) => categoryOf(section, item)).filter((id): id is string => !!id))], ...empty<Record<string, number>>(() => ({})) };
  const add = (key: FeedFacetKey, value: string | null | undefined) => { if (value) facets[key][value] = (facets[key][value] ?? 0) + 1; };
  const isSet = (key: FeedFacetKey) => { const value = filters[FACET_FILTER[key]]?.trim(); return !!value && value !== "all"; };
  const matching = items.filter((item) => feedMatches(section, item, filters, now));
  for (const key of FACET_KEYS) {
    const pool = isSet(key) ? items.filter((item) => feedMatches(section, item, { ...filters, [FACET_FILTER[key]]: undefined }, now)) : matching;
    facets.base[key] = pool.length;
    for (const item of pool) {
      if (key === "categoria") add(key, categoryOf(section, item));
      // A remote job passes every place filter, so it does not count for any single province.
      else if (key === "zona") { if (!(section === "empleos" && (item as JobPost).workplace_type === "remote")) add(key, provinceOfLabel(item.location_label)); }
      else if (key === "published") { for (const days of PUBLISHED_DAYS) if (now - Date.parse(item.created_at) <= Number(days) * 86400000) add(key, days); }
      else if (key === "tipo") { if (section === "promociones") add(key, (item as ProfessionalOffer).offer_type); }
      else if (section === "empleos") {
        const job = item as JobPost;
        add(key, key === "experience" ? job.experience_level ?? "any" : key === "employment" ? job.employment_type : job.workplace_type);
      }
    }
  }
  if (section === "promociones") {
    const differ = (value: (offer: ProfessionalOffer) => unknown) => new Set(matching.map((item) => value(item as ProfessionalOffer) ?? null)).size > 1;
    if (differ(offerDiscountPercent)) facets.orden.push("descuento");
    if (differ((offer) => offer.valid_until)) facets.orden.push("vence");
  }
  return facets;
}
/** The live id of the publication's category: two ids of the same service (service-id-aliases.ts) are one option. */
function categoryOf(section: FeedSection, item: FeedItem) {
  const id = section === "proyectos" ? (item as ProyectoPublico).category_id : (item as ProfessionalOffer | JobPost).service_category_id;
  return id ? canonicalServiceId(id) : id;
}
/** The ids of a category filter: one, or several joined by commas when they carry the same name (board-filters.tsx). */
export const categoryIds = (value: string) => [...new Set(value.split(",").map((id) => id.trim()).filter(Boolean).map(canonicalServiceId))];
export const inCategory = (id: string | null | undefined, value: string) => !value || value === "all" || (!!id && categoryIds(value).includes(canonicalServiceId(id)));
export function feedKey(filters: FeedFilters) {
  return JSON.stringify(Object.entries(filters).filter(([,v])=>v && v!=="all").map(([k,v])=>[k,v!.trim().toLocaleLowerCase('es-CR')]).filter(([,v])=>v).sort(([a],[b])=>a.localeCompare(b)));
}
export function feedMatches(section: FeedSection, item: FeedItem, filters: FeedFilters, now: number) {
  const q=filters.q?.trim()??""; const location=(filters.location??"").trim().toLocaleLowerCase("es-CR");
  if(filters.published && filters.published!=="all" && now-Date.parse(item.created_at)>Number(filters.published)*86400000)return false;
  if(location && !(section==="empleos" && (item as JobPost).workplace_type==="remote") && !item.location_label?.toLocaleLowerCase("es-CR").includes(location))return false;
  if(filters.categoria && !inCategory(categoryOf(section,item),filters.categoria))return false;
  if(section==="proyectos") {
    const p=item as ProyectoPublico;
    return !q || `${p.title} ${p.description} ${p.category_name??""} ${p.location_label??""}`.toLocaleLowerCase("es-CR").includes(q.toLocaleLowerCase("es-CR"));
  }
  if(section==="promociones") {
    const p=item as ProfessionalOffer;
    return (!filters.tipo||filters.tipo==="all"||p.offer_type===filters.tipo)
      && (filters.descuento!=="1"||offerDiscountPercent(p)!=null) && (!q||[p.title,p.description,p.service_label,p.location_label,p.professional_name].some(v=>v?.toLocaleLowerCase("es-CR").includes(q.toLocaleLowerCase("es-CR"))));
  }
  const j=item as JobPost;
  return jobMatchesSearch(q,[j.title,j.employer_name,j.location_label,j.description,...(j.requirements??[]),...(j.responsibilities??[])])
    && (!filters.workplace||filters.workplace==="all"||j.workplace_type===filters.workplace)
    && (!filters.employment||filters.employment==="all"||j.employment_type===filters.employment)
    && (!filters.experience||filters.experience==="all"||(j.experience_level??"any")===filters.experience);
}
export function paginateFeed<T extends FeedItem>(items:T[],section:FeedSection,filters:FeedFilters,asOf:string,cursor?:string|null,selectedId?:string|null):FeedPage<T> {
  const now=Date.parse(asOf);
  const catalogue=items.filter(i=>Date.parse(i.created_at)<=now).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||(a.id<b.id?1:a.id>b.id?-1:0));
  const matching=catalogue.filter(i=>feedMatches(section,i,filters,now));
  // Promotions sorted by discount or by closest end date page by position; the stable tie-break is the date order above.
  const orden=section==="promociones"&&(OFFER_ORDERS as readonly string[]).includes(filters.orden??"")?filters.orden:null;
  if(orden){
    const discount=(i:FeedItem)=>offerDiscountPercent(i as ProfessionalOffer)??-1;
    const ends=(i:FeedItem)=>(i as ProfessionalOffer).valid_until??"9999-12-31";
    const rank=new Map(matching.map((item,index)=>[item.id,index]));
    matching.sort((a,b)=>(orden==="descuento"?discount(b)-discount(a):ends(a).localeCompare(ends(b)))||rank.get(a.id)!-rank.get(b.id)!);
    const [position,kind]=cursor?.split("|")??[];
    if(cursor&&(kind!=="pos"||!/^\d{1,6}$/.test(position)))throw new Error("invalid-feed-cursor");
    const start=cursor?Number(position):0;
    const page=matching.slice(start,start+MARKETPLACE_PAGE_SIZE);
    const selected=selectedId?matching.find(i=>i.id===selectedId):undefined;
    return {items:page,total:matching.length,catalogTotal:catalogue.length,nextCursor:start+MARKETPLACE_PAGE_SIZE<matching.length?`${start+MARKETPLACE_PAGE_SIZE}|pos`:null,asOf,filters,
      suggestions:[...new Set(catalogue.map(i=>i.title).filter((v):v is string=>!!v))].slice(0,50),
      locations:[...new Set(catalogue.map(i=>i.location_label).filter((v):v is string=>!!v))].slice(0,50),
      facets:feedFacets(section,catalogue,filters,now),...(selected?{selected}:{})};
  }
  const [afterDate,afterId]=cursor?.split("|")??[];
  if(cursor && (!afterId||!Number.isFinite(Date.parse(afterDate))))throw new Error("invalid-feed-cursor");
  const remaining=cursor?matching.filter(i=>Date.parse(i.created_at)<Date.parse(afterDate)||(Date.parse(i.created_at)===Date.parse(afterDate)&&i.id<afterId)):matching;
  const page=remaining.slice(0,MARKETPLACE_PAGE_SIZE); const last=page.at(-1);
  const selected=selectedId?matching.find(i=>i.id===selectedId):undefined;
  return {items:page,total:matching.length,catalogTotal:catalogue.length,nextCursor:remaining.length>MARKETPLACE_PAGE_SIZE&&last?`${last.created_at}|${last.id}`:null,asOf,filters,
    suggestions:[...new Set(catalogue.map(i=>section==="proyectos"?(i as ProyectoPublico).category_name:i.title).filter((v):v is string=>!!v))].slice(0,50),
    locations:[...new Set(catalogue.map(i=>i.location_label).filter((v):v is string=>!!v))].slice(0,50),
    facets:feedFacets(section,catalogue,filters,now),...(selected?{selected}:{}),};
}
