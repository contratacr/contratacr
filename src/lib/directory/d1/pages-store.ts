import type {D1Database,D1Statement} from './read';
import type {CardExtra} from '../card-extras';
import type {OrderLink,PlaceEvent} from '../place-features';
import type {PlaceHour} from '../open-status';
import type {AttrState} from '../place-questions';
import type {PhotoCategory} from '../place-photos';
import type {PublicPlace} from '../types';

// How the cards' extras and the public page of a place (dir_sync_pages, migration 783) are written in the copy. Types only
// from the rest of the application: the Worker cron loads this file.

/** Public offer with its dates (PublicOffer of place-offers.tsx). */
type Offer={id:string;title:string;terms:string;startsOn:string;endsOn:string;onCheckin:boolean};
/** `page` of dir_sync_pages. `live`: the blocks that the database must still answer. */
export type PlacePageCopy={place:PublicPlace;unclaimed:boolean;claimed:boolean;messages:boolean;hoursSource:string|null;about:string|null;order:OrderLink|null;attributes:AttrState|null;
 offers:Offer[];events:PlaceEvent[];photoMeta:Record<string,{category:PhotoCategory|null;owner:boolean;by:string|null}>|null;
 live:{photoMeta:boolean;reviews:boolean;prices:boolean;reservation:boolean;brand:boolean;menu:boolean}};
type SourceCard={photos?:string[];logo?:string;snippet?:string;reservation?:boolean;whatsapp?:string;website?:string};
export type SourcePage={slug:string;listed:boolean;owned:boolean;card:SourceCard;page:PlacePageCopy};

/** The extras of one card as card-extras.ts builds them; null = nothing to show. */
function cardExtra(c:SourceCard,hours:readonly PlaceHour[]):CardExtra|null{
 const photos=c.photos??[],out:CardExtra={photo:photos[0]??null,photos,snippet:c.snippet??null};
 if(c.logo)out.logo=c.logo;
 if(hours.length)out.hours=hours.map(h=>({weekday:h.weekday,opens:h.opens,closes:h.closes}));
 if(c.reservation)out.reservation=true;
 if(c.whatsapp)out.whatsapp=c.whatsapp;
 if(c.website)out.website=c.website;
 return photos.length||c.snippet||c.logo||hours.length||c.reservation||c.whatsapp||c.website?out:null;
}

/** Writes pages, except those of a place that is not in the copy or that the application hid or edited after this read began. */
export async function storePages(db:D1Database,asked:readonly string[],pages:readonly SourcePage[],startedAt:number):Promise<void>{
 const rows=JSON.stringify(pages.map(p=>({slug:p.slug,listed:+p.listed,owned:+p.owned,c:JSON.stringify(cardExtra(p.card,p.page.place.hours)),p:JSON.stringify(p.page)})));
 // A bound value holds 2 MB at most.
 if(rows.length>600_000&&pages.length>1){
  const half=pages.length>>1,late=new Set(pages.slice(half).map(p=>p.slug));
  await storePages(db,asked.filter(s=>!late.has(s)),pages.slice(0,half),startedAt);return storePages(db,[...late],pages.slice(half),startedAt);
 }
 await db.batch([
  db.prepare("insert into page(slug,listed,owned,c,p) select json_extract(j.value,'$.slug'),json_extract(j.value,'$.listed'),json_extract(j.value,'$.owned'),json_extract(j.value,'$.c'),json_extract(j.value,'$.p') from json_each(?1) j"
   +" where exists(select 1 from place x where x.slug=json_extract(j.value,'$.slug')) and not exists(select 1 from gone g where g.slug=json_extract(j.value,'$.slug') and g.at>=?2)"
   +' on conflict(slug) do update set listed=excluded.listed,owned=excluded.owned,c=excluded.c,p=excluded.p').bind(rows,startedAt),
  // One the database did not return is not public any more: its removal is already noted there.
  db.prepare('delete from page_todo where slug in(select value from json_each(?1)) and not exists(select 1 from gone g where g.slug=page_todo.slug and g.at>=?2)').bind(JSON.stringify(asked),startedAt)]);
}
/** After something a visitor wrote: this page comes from the database until the next run copies it again. */
export function renewStatements(db:D1Database,slug:string,note:number):D1Statement[]{
 return [db.prepare('delete from page where slug=?1').bind(slug),db.prepare('insert or ignore into page_todo(slug) select slug from place where slug=?1').bind(slug),
  db.prepare('insert into gone(slug,at) values(?1,?2) on conflict(slug) do update set at=max(at,excluded.at)').bind(slug,note)];
}

