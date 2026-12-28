import type {SearchArgs} from './d1/read';
import type {DirectoryFacets,DirectorySearchItem,DirectorySearchResult,FacetValue,OptionCounts} from './search-schemas';
import type {SectionFilterStats} from './section-filters';

// A section that also lists one type of another section (owner 2026-12-22: Lavacar was empty while Talleres has the car washes).
// Nothing is moved: the readers of the directory (dir_search, dir_facets, dir_section_filter_stats) are asked twice, once for the
// section itself and once for the other one with its `kind` filter, and the two answers become one. The D1 copy and the
// database both accept that filter, so it works the same with either. No dependencies: tests load this file.
const SHARED:Record<string,{section:string;/** Vertical id of the section itself. */vertical:string;kinds:readonly string[]}>={
 lavacar:{section:'talleres',vertical:'car_wash',kinds:['car_wash']},
};
export type ReadResult={data:unknown;error:{code?:string;message?:string}|null};
export type DirectoryReader=(name:string,args:Record<string,unknown>)=>Promise<ReadResult|null>;
const READERS=new Set(['dir_search','dir_facets','dir_section_filter_stats']);
const sharedOf=(name:string,args:Record<string,unknown>)=>READERS.has(name)&&typeof args.p_vertical==='string'&&Object.hasOwn(SHARED,args.p_vertical)?SHARED[args.p_vertical]!:null;

/** Arguments for the cache key: an answer kept before the sections were joined is another one. Never sent to the reader. */
export const cacheArgs=(name:string,args:Record<string,unknown>):Record<string,unknown>=>{const s=sharedOf(name,args);return s?{...args,p_shared:s.section}:args;};

const add=(a:FacetValue[]|undefined,b:FacetValue[]|undefined):FacetValue[]=>{
 const m=new Map<string,FacetValue>();
 for(const x of [...(a??[]),...(b??[])]){const k=String(x.value),old=m.get(k);m.set(k,old?{...old,count:old.count+x.count}:{...x});}
 return [...m.values()].sort((x,y)=>y.count-x.count);
};
const addOptions=(a:OptionCounts,b:OptionCounts):OptionCounts=>({
 base:Object.fromEntries(Object.entries(a.base).map(([k,n])=>[k,n+b.base[k as keyof OptionCounts['base']]])) as OptionCounts['base'],
 cuisine:add(a.cuisine,b.cuisine),brand:add(a.brand,b.brand),priceLevel:add(a.priceLevel,b.priceLevel),
 soda:a.soda+b.soda,atm:a.atm+b.atm,public:a.public+b.public,reservations:a.reservations+b.reservations,
 ...(a.chains&&b.chains?{chains:{...a.chains,...b.chains}}:{})});

function joinFacets(own:DirectoryFacets,other:DirectoryFacets,s:(typeof SHARED)[string]):DirectoryFacets{
 const a=own.facets,b=other.facets,{options:ao,...rest}=a,total=own.total+other.total;
 const vertical=add(a.vertical,b.vertical?.map(x=>({...x,value:s.vertical})));
 return {...own,total,facets:{...rest,province:add(a.province,b.province),canton:add(a.canton,b.canton),vertical,
  // The other section counts all its types; only the shared ones belong here.
  kind:add(a.kind,b.kind?.filter(x=>s.kinds.includes(String(x.value)))),
  openNow:(a.openNow??0)+(b.openNow??0),open24h:(a.open24h??0)+(b.open24h??0),...(ao&&b.options?{options:addOptions(ao,b.options)}:{})}};
}

/** >0 when `b` goes first. Each list keeps its own order; this only decides between their next items. */
function between(sort:string,a:DirectorySearchItem,b:DirectorySearchItem):number{
 const credible=(x:DirectorySearchItem)=>(Math.max(0,Number(x.signals.ratingAvg??0))*x.signals.reviewCount+12)/(x.signals.reviewCount+3);
 if(sort==='distance')return Number(a.distanceKm??Infinity)>Number(b.distanceKm??Infinity)?1:0;
 if(sort==='newest')return Date.parse(b.signals.createdAt??'')-Date.parse(a.signals.createdAt??'')||0;
 return (sort==='relevance'?b.signals.textScore-a.signals.textScore:0)||credible(b)-credible(a);
}
function joinSearch(own:DirectorySearchResult,other:DirectorySearchResult):DirectorySearchResult{
 const left=[...own.items],right=[...other.items],items:DirectorySearchItem[]=[];
 while(left.length&&right.length)items.push(between(own.sort,left[0]!,right[0]!)>0?right.shift()!:left.shift()!);
 // Every place of the section itself comes with the first page, so the next pages are only those of the other section.
 return {...own,items:[...items,...left,...right],nextCursor:other.nextCursor};
}

/** `read` with the shared types added. null (the copy does not answer) and errors pass through as they are. */
export async function readWithShared<R extends ReadResult|null>(read:(name:string,args:Record<string,unknown>)=>Promise<R>,name:string,given:Record<string,unknown>):Promise<R>{
 const args={...given};delete args.p_shared;
 const s=sharedOf(name,args);if(!s)return read(name,args);
 if(name==='dir_section_filter_stats'){
  const [own,other]=await Promise.all([read(name,args),read(name,{p_vertical:s.section})]);
  if(!own?.data||own.error)return own;if(!other?.data||other.error)return other;
  const a=own.data as SectionFilterStats,b=other.data as SectionFilterStats;
  // Only whether hours are known there: «Abierto ahora» is then decided by the counts of this list.
  return {...own,data:{...a,withHours:a.withHours+b.withHours}};
 }
 const f=args as SearchArgs&Record<string,unknown>,{vertical:_own,...filters}=f.p_filters??{};void _own;
 const other={...args,p_vertical:s.section,p_filters:{...filters,kind:filters.kind??[...s.kinds]}};
 // The section itself is a small list: its places all come with the first page.
 const first=name==='dir_facets'||args.p_cursor==null;
 const [a,b]=await Promise.all([first?read(name,name==='dir_search'?{...args,p_limit:50}:args):null,read(name,other)]);
 if(!b?.data||b.error)return b;
 if(!first)return {...b,data:{...b.data as object,vertical:args.p_vertical}};
 if(!a?.data||a.error)return a as R;
 return {...b,data:name==='dir_facets'?joinFacets(a.data as DirectoryFacets,b.data as DirectoryFacets,s):joinSearch(a.data as DirectorySearchResult,b.data as DirectorySearchResult)};
}
