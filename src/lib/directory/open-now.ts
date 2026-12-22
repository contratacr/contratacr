import {openStatus,type PlaceHour} from './open-status';
import type {PlaceSearchItem} from './search-schemas';

type WithHours={hours?:PlaceHour[]};

/** A list kept for hours (DirectorySearchPage.stale) as it is now: «Abierto ahora» from the place's hours at this moment, and
 * without the places that are gone since. Same places, same order. `gone`: slugs the card read did not find published. */
export function freshPlaces(items:PlaceSearchItem[],stale:boolean|undefined,extras:Record<string,WithHours|undefined>,gone:ReadonlySet<string>=new Set(),now=new Date()):PlaceSearchItem[]{
 if(!stale)return items;
 return items.filter(i=>!gone.has(i.slug)).map(i=>{
  const s=openStatus(extras[i.slug]?.hours??[],now);
  return {...i,openNow:s?s.state!=='closed':null};
 });
}
