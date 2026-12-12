// «Mi lista» of /precios (2026-12-12): the list format shared by the address (?lista=) and the device storage.
// Its own tiny module so the client island does not pull zod or the money helpers.
/** One product of «Mi lista»: catalogue slug and quantity (1-99). */
export type ListEntry={slug:string;qty:number};
export const LIST_MAX=40;
const SLUG_RE=/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/;
/** «slug*2,slug2» → entries (invalid parts are dropped, duplicates merged, at most LIST_MAX). */
export function parseList(raw:string|null|undefined):ListEntry[]{
 const out=new Map<string,number>();
 for(const part of (raw??'').split(',')){
  const [slugPart,qtyPart]=part.trim().split('*');const s=(slugPart??'').trim();
  if(!SLUG_RE.test(s))continue;
  const q=Math.min(99,Math.max(1,Math.floor(Number(qtyPart??1))||1));
  out.set(s,Math.min(99,(out.get(s)??0)+q));
  if(out.size>=LIST_MAX)break;
 }
 return [...out].map(([slug,qty])=>({slug,qty}));
}
export const serializeList=(list:ListEntry[])=>list.map(e=>e.qty>1?`${e.slug}*${e.qty}`:e.slug).join(',');
