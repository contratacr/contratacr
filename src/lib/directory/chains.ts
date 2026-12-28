import {dirNormalize,filterSlug} from './d1/encode';

/**
 * ONE CARD PER CHAIN in a list of results (owner 2026-12-27: three equal «Pizza Hut» cards in a row looked like a mistake).
 * The first branch of the list keeps its card and its place; the others go under its «N sucursales» line. Nothing is dropped
 * or reordered: every branch is still counted, is still a pin, and is one tap away.
 * What makes a chain is the brand on record (attributes.brand / chain, the `brand` column of the D1 copy), never the name:
 * two sodas «La Central» without a brand are two businesses. Pure, no I/O: the pages, the D1 reader and the tests load it.
 */
export type ChainPlace={slug:string;name:string;vertical:{id:string};attributes:Record<string,unknown>};
/** `word`: what lists the whole chain when it is searched by name. */
export type Chain={key:string;word:string;atm:boolean};

/** Here the brand is what the place sells or displays (the fuel of a station, the cars of a workshop, a hotel's flag): each one
 * is a business with a name of its own, so only the ones that are also called the same go together. */
const BRAND_IS_NOT_THE_BUSINESS=new Set(['fuel','auto_services','vehicle_dealer','lodging']);
const has=(text:string,words:string)=>` ${text} `.includes(` ${words} `);

/** Same key from a search item and from the columns of the D1 copy (`brand` as a slug, `name` normalized). */
export function chainKeyOf(vertical:string,brand:string,name:string,atm:boolean):string{
 const named=!BRAND_IS_NOT_THE_BUSINESS.has(vertical)&&has(name,brand.replace(/-/g,' '));
 return `${vertical}:${brand}${atm?':atm':''}${named?'':`:${name.replace(/ /g,'-')}`}`;
}
export function chainOf(p:ChainPlace):Chain|null{
 const label=[p.attributes.brand,p.attributes.chain].find((x):x is string=>typeof x==='string'),brand=label?filterSlug(label):null;
 if(!label||!brand)return null;
 const name=dirNormalize(p.name),atm=p.attributes.kind==='atm';
 return {key:chainKeyOf(p.vertical.id,brand,name,atm),word:!BRAND_IS_NOT_THE_BUSINESS.has(p.vertical.id)&&has(name,brand.replace(/-/g,' '))?label:p.name,atm};
}

export type ChainSearch={/** What the person typed. */q?:string|null;/** The brand filter. */brand?:string|null};
/** The person asked for this chain, by its name or in the filter: its branches ARE the list, one card each. */
export function asksForChain(chain:Chain,search:ChainSearch):boolean{
 if(search.brand?.split(',').includes(chain.key.split(':')[1]!))return true;
 const q=dirNormalize(search.q),word=dirNormalize(chain.word);
 return !!q&&!!word&&(has(q,word)||q.replace(/ /g,'')===word.replace(/ /g,''));
}

export type Folded<R,P>={row:R;/** Set when this row is a branch of a chain. */chain:Chain|null;/** The chain was asked for: not folded. */asked:boolean;/** The other branches of the list, in its order. */branches:P[]};
/** `open`: chains that already have their card on an earlier page; their branches come back apart, in `joined`. */
export function foldChains<R,P extends ChainPlace>(rows:readonly R[],placeOf:(row:R)=>P|null,search:ChainSearch,open:ReadonlySet<string>=new Set()):{rows:Folded<R,P>[];joined:{key:string;place:P}[]}{
 const out:Folded<R,P>[]=[],joined:{key:string;place:P}[]=[],lead=new Map<string,Folded<R,P>>();
 for(const row of rows){
  const place=placeOf(row),chain=place&&chainOf(place),asked=!!chain&&asksForChain(chain,search);
  if(place&&chain&&!asked){
   if(open.has(chain.key)){joined.push({key:chain.key,place});continue;}
   const first=lead.get(chain.key);
   if(first){first.branches.push(place);continue;}
  }
  const f:Folded<R,P>={row,chain,asked,branches:[]};
  if(chain&&!asked)lead.set(chain.key,f);
  out.push(f);
 }
 return {rows:out,joined};
}

/** Branches of each chain among ALL the results of the search (dir_facets of the D1 copy); null: not known. */
export type ChainCounts=Record<string,number>|null|undefined;
/**
 * What the line may say. With the whole list loaded, the branches in it; with pages to come, the count of the search, or no
 * number when nobody counted. null = no line: this is the only branch, or nothing says there is another.
 */
export function chainLine(f:{chain:Chain|null;asked:boolean;branches:readonly unknown[]},counts:ChainCounts,complete:boolean):{total:number|null}|null{
 if(!f.chain||f.asked)return null;
 const loaded=f.branches.length+1;
 if(complete)return loaded>1?{total:loaded}:null;
 if(!counts)return loaded>1?{total:null}:null;
 const total=Math.max(loaded,Object.hasOwn(counts,f.chain.key)?counts[f.chain.key]!:1);
 return total>1?{total}:null;
}

/** The list with every branch: the same search (place, filters) with the chain's name as its text. */
export function chainHref(href:string,word:string):string{
 const [path,query='']=href.split('?'),params=new URLSearchParams(query);
 params.delete('cursor');params.set('q',word.slice(0,100));params.set('vista','lista');
 return `${path}?${params}`;
}
/** Name of one list: the cards of its first page and the pages that come later find each other by it. */
export const chainListId=(section:string,values:Record<string,string>)=>JSON.stringify([section,Object.entries(values).sort(([a],[b])=>a<b?-1:1)]);
