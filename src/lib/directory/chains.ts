import {dirNormalize,filterSlug} from './d1/encode';
import {KNOWN_CHAINS} from './known-chains';

/**
 * ONE CARD PER CHAIN in a list of results (owner 2026-12-27: three equal «Pizza Hut» cards in a row looked like a mistake).
 * The first branch of the list keeps its card and its place; the others go under its «N sucursales» line. Nothing is dropped
 * or reordered: every branch is still counted, is still a pin, and is one tap away.
 * What makes a chain is the brand on record (attributes.brand / chain, the `brand` column of the D1 copy) or, without one (most
 * places), the exact name of a chain of the closed list (known-chains.ts) in its kind of business. Never a likeness: two sodas
 * «La Central» are two businesses. Worked out when reading, the same for D1 and the database. Pure, no I/O: the pages, the D1 reader and the tests load it.
 */
export type ChainPlace={slug:string;name:string;vertical:{id:string};attributes:Record<string,unknown>};
/** `word`: what lists the chain when it is searched by name; `names`: every way of asking for it. */
export type Chain={key:string;word:string;names:readonly string[];brand:string|null;atm:boolean};

/** Here the brand is what the place sells or displays (the fuel of a station, the cars of a workshop, a hotel's flag): each one
 * is a business with a name of its own, so only the ones that are also called the same go together. */
const BRAND_IS_NOT_THE_BUSINESS=new Set(['fuel','auto_services','vehicle_dealer','lodging']);
const has=(text:string,words:string)=>` ${text} `.includes(` ${words} `);
/** «kind of business:normalized name» → chain id (known-chains.ts). */
const KNOWN=new Map(Object.entries(KNOWN_CHAINS).flatMap(([id,[kinds,names]])=>kinds.split(' ').flatMap(v=>names.split('|').map(n=>[`${v}:${n}`,id] as const))));
/** The exact names known in these kinds of business: what the D1 count looks for besides the places with a brand. */
export const knownNames=(verticals:readonly string[]):string[]=>[...new Set([...KNOWN.keys()].flatMap(k=>{const [v,n]=k.split(':') as [string,string];return verticals.includes(v)?[n]:[];}))];

/** Same key from a search item and from the columns of the D1 copy (`brand` as a slug, `name` normalized). The exact name of a
 * known chain first; else the brand on record. null: not a branch of a chain. */
export function chainKeyOf(vertical:string,brand:string|null,name:string,atm:boolean):string|null{
 const words=brand?.replace(/-/g,' '),byName=KNOWN.get(`${vertical}:${name}`),id=byName??(words?KNOWN.get(`${vertical}:${words}`)??brand:null);
 if(!id)return null;
 const named=!BRAND_IS_NOT_THE_BUSINESS.has(vertical)&&(!!byName||has(name,words!));
 // Cash machines are not branches; many say so only in their name.
 return `${vertical}:${id}${atm||name.startsWith('cajero ')?':atm':''}${named?'':`:${name.replace(/ /g,'-')}`}`;
}
export function chainOf(p:ChainPlace):Chain|null{
 const label=[p.attributes.brand,p.attributes.chain].find((x):x is string=>typeof x==='string'),brand=label?filterSlug(label):null;
 const v=p.vertical.id,name=dirNormalize(p.name),key=chainKeyOf(v,brand,name,p.attributes.kind==='atm');
 if(!key)return null;
 const id=key.split(':')[1]!,own=BRAND_IS_NOT_THE_BUSINESS.has(v),word=label&&!own&&!KNOWN.has(`${v}:${name}`)&&has(name,dirNormalize(label))?label:p.name;
 return {key,word,brand,atm:key.split(':')[2]==='atm',names:[dirNormalize(word),...own?[]:KNOWN_CHAINS[id]?.[1].split('|')??[]]};
}

export type ChainSearch={/** What the person typed. */q?:string|null;/** The brand filter. */brand?:string|null};
/** The person asked for this chain, by its name or in the filter: its branches ARE the list, one card each. */
export function asksForChain(chain:Chain,search:ChainSearch):boolean{
 if(chain.brand&&search.brand?.split(',').includes(chain.brand))return true;
 const q=dirNormalize(search.q);
 return !!q&&chain.names.some(n=>!!n&&(has(q,n)||q.replace(/ /g,'')===n.replace(/ /g,'')));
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

/** The chain by its name, one card per branch: the same search (place, filters) with that name as its text. */
export function chainHref(href:string,word:string):string{
 const [path,query='']=href.split('?'),params=new URLSearchParams(query);
 params.delete('cursor');params.set('q',word.slice(0,100));params.set('vista','lista');
 return `${path}?${params}`;
}
/** Name of one list: the cards of its first page and the pages that come later find each other by it. */
export const chainListId=(section:string,values:Record<string,string>)=>JSON.stringify([section,Object.entries(values).sort(([a],[b])=>a<b?-1:1)]);
