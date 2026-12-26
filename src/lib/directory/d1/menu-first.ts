import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {decodeRow} from '@/lib/data-d1/tables';
import {menuPriceBreakdown,menuServiceBps} from '../menu-price';
import type {EditorMenu,MenuMutation} from '../menu-schemas';
import {ACTIVE_MANAGER,answer,uuid} from './private-copy';

// What pro_menu_mutate (280) allows whoever manages a menu, as one action of D1 (Act, data-d1/first.ts), and what pro_menu_read answers them. Whatever is
// not in `when`, or not known here, is asked to the database, which decides and gives its own error (docs/infra/menu-primero-d1.md). Loaded only with
// PLACE_D1_WRITE on. The queue is by place: `?1` is the business, the person is `actor`.

/** pro_menu_authorize: an active manager of a claimed restaurant or café. */
const MANAGES=(place:string,actor:string)=>`exists(select 1 from dir_places p where p.id=${place} and p.status<>'removed' and p.vertical_id in('restaurant','cafe_bar') and p.claim_status in('claimed','disputed') and ${ACTIVE_MANAGER('p.id',actor)})`;
const WALK="(select cast(v as integer) from copy_state where area='ficha' and k='walk_run')";
const IDS="(select value from json_each(?4,'$.ids'))",TURN=(id:string)=>`(select o.key from json_each(?4,'$.ids') o where o.value=${id})`;
const MINE='(select c.id from pro_menu_sections c where c.place_id=?1)';
/** An active section of this business; `more`, about `c`. */
const SECTION=(id:string,more='')=>`exists(select 1 from pro_menu_sections c where c.id=${id} and c.place_id=?1 and c.status='active'${more})`;
const ITEM=`exists(select 1 from pro_menu_items i where i.id=${arg('id')} and i.section_id in ${MINE} and i.status<>'archived' and i.revision=${arg('revision')})`;
/** The rows of `from` are exactly the `ids`. */
const SAME=(from:string)=>`(select count(*) from ${from})=${arg('n')} and (select count(*) from ${from} and x.id in ${IDS} and x.revision is not null)=${arg('n')}`;
const note=(table:string,id:string)=>`json_array('${table}',${id})`;
const SETTINGS_KEY=note('pro_menu_settings','?1'),SECTION_KEY=note('pro_menu_sections',arg('id')),ITEM_KEY=note('pro_menu_items',arg('id'));
const LAST=(table:string,where:string)=>`(select coalesce(max(x.sort)+1,0) from ${table} x where ${where})`;
const LAST_ITEM=LAST('pro_menu_items',`x.section_id=${arg('section')} and x.status<>'archived'`);
const set=(columns:readonly string[])=>columns.map(c=>`${c}=${arg(c)}`).join(',');
const SECTION_COLUMNS=['name_es','name_en','description_es','description_en'] as const;
const ITEM_COLUMNS=[...SECTION_COLUMNS,'price_minor','dietary','availability','available_from','available_until','photo_url','photo_alt_es','photo_alt_en','status'] as const;
type Own=Pick<Act,'keys'|'steps'|'when'|'keysOf'>&{args?:Record<string,unknown>;id?:string;revision?:string;settings?:string};

const SECTION_REVISION=`(select c.revision from pro_menu_sections c where c.id=${arg('id')})`,ITEM_REVISION=`(select i.revision from pro_menu_items i where i.id=${arg('id')})`;
const section=(s:{nameEs:string;nameEn?:string|null;descriptionEs?:string|null;descriptionEn?:string|null})=>({name_es:s.nameEs,name_en:s.nameEn??null,description_es:s.descriptionEs??null,description_en:s.descriptionEn??null});
const dish=(i:Extract<MenuMutation,{action:'item_create'}>['item'])=>({...section(i),price_minor:i.priceMinor,dietary:i.dietary,availability:i.availability,available_from:i.availableFrom?`${i.availableFrom}:00`:null,available_until:i.availableUntil?`${i.availableUntil}:00`:null,
 photo_url:i.photoUrl??null,photo_alt_es:i.photoAltEs??null,photo_alt_en:i.photoAltEn??null,status:i.status});
const ordered=(ids:readonly string[])=>{const l=ids.map(x=>x.toLowerCase());return {ids:l,n:l.length};};

function own(c:MenuMutation):Own{
 switch(c.action){
  case 'settings':return {keys:[],steps:[],revision:'s.revision',args:{revision:c.revision,iva:c.pricesIncludeIva,service:c.pricesIncludeService,charge:c.serviceCharge},
   when:`coalesce((select s.revision from pro_menu_settings s where s.place_id=?1),0)=${arg('revision')}`,
   settings:`,revision=revision+1,prices_include_iva=${arg('iva')},prices_include_service=${arg('service')},service_charge=${arg('charge')},service_bps=case ${arg('charge')} when 1 then 1000 else 0 end`};
  case 'section_create':return {id:c.sectionId,revision:SECTION_REVISION,args:section(c.section),keys:[SECTION_KEY],
   when:`not exists(select 1 from pro_menu_sections c where c.id=${arg('id')}) and (select count(*) from pro_menu_sections c where c.place_id=?1 and c.status='active')<40`,
   steps:[done=>`insert into pro_menu_sections(_k,_h,_at,_seen,id,place_id,${SECTION_COLUMNS.join(',')},sort,status,created_at,revision) select json_array(${arg('id')}),'',0,${WALK},${arg('id')},?1,${SECTION_COLUMNS.map(arg).join(',')},${LAST('pro_menu_sections',"x.place_id=?1 and x.status='active'")},'active',${arg('at')},1 where ${done}`]};
  case 'section_update':return {id:c.sectionId,revision:SECTION_REVISION,args:{...section(c.section),revision:c.revision},keys:[SECTION_KEY],when:SECTION(arg('id'),` and c.revision=${arg('revision')}`),
   steps:[done=>`update pro_menu_sections set _h='',revision=revision+1,${set(SECTION_COLUMNS)} where id=${arg('id')} and ${done}`]};
  case 'section_archive':return {id:c.sectionId,revision:SECTION_REVISION,args:{revision:c.revision},keys:[SECTION_KEY],
   when:`${SECTION(arg('id'),` and c.revision=${arg('revision')}`)} and not exists(select 1 from pro_menu_items i where i.section_id=${arg('id')} and i.status<>'archived')`,
   steps:[done=>`update pro_menu_sections set _h='',revision=revision+1,status='archived' where id=${arg('id')} and ${done}`]};
  case 'sections_reorder':return {args:ordered(c.sectionIds),keys:[],when:SAME("pro_menu_sections x where x.place_id=?1 and x.status='active'"),
   keysOf:`select ${note('pro_menu_sections','c.id')} k from pro_menu_sections c where c.id in ${IDS} and c.sort<>${TURN('c.id')}`,
   steps:[done=>`update pro_menu_sections as c set _h='',revision=c.revision+1,sort=${TURN('c.id')} where c.id in ${IDS} and c.sort<>${TURN('c.id')} and ${done}`]};
  case 'item_create':return {id:c.itemId,revision:ITEM_REVISION,args:{...dish(c.item),section:c.sectionId.toLowerCase()},keys:[ITEM_KEY],
   when:`${SECTION(arg('section'))} and not exists(select 1 from pro_menu_items i where i.id=${arg('id')}) and (select count(*) from pro_menu_items i where i.section_id in ${MINE} and i.status<>'archived')<300`,
   steps:[done=>`insert into pro_menu_items(_k,_h,_at,_seen,id,section_id,${ITEM_COLUMNS.join(',')},sort,created_at,revision,origin) select json_array(${arg('id')}),'',0,${WALK},${arg('id')},${arg('section')},${ITEM_COLUMNS.map(arg).join(',')},${LAST_ITEM},${arg('at')},1,'manual' where ${done}`]};
  // In another section, the last one of it.
  case 'item_update':return {id:c.itemId,revision:ITEM_REVISION,args:{...dish(c.item),section:c.sectionId.toLowerCase(),revision:c.revision},keys:[ITEM_KEY],when:`${ITEM} and ${SECTION(arg('section'))}`,
   steps:[done=>`update pro_menu_items as i set _h='',revision=i.revision+1,sort=case when i.section_id=${arg('section')} then i.sort else ${LAST_ITEM} end,section_id=${arg('section')},${set(ITEM_COLUMNS)} where i.id=${arg('id')} and ${done}`]};
  case 'item_archive':return {id:c.itemId,revision:ITEM_REVISION,args:{revision:c.revision},keys:[ITEM_KEY],when:ITEM,
   steps:[done=>`update pro_menu_items set _h='',revision=revision+1,status='archived' where id=${arg('id')} and ${done}`]};
  case 'items_reorder':return {id:c.sectionId,args:ordered(c.itemIds),keys:[],when:`${SECTION(arg('id'))} and ${SAME(`pro_menu_items x where x.section_id=${arg('id')} and x.status<>'archived'`)}`,
   keysOf:`select ${note('pro_menu_items','i.id')} k from pro_menu_items i where i.id in ${IDS} and i.sort<>${TURN('i.id')}`,
   steps:[done=>`update pro_menu_items as i set _h='',revision=i.revision+1,sort=${TURN('i.id')} where i.id in ${IDS} and i.sort<>${TURN('i.id')} and ${done}`]};
  case 'items_publish':return {args:ordered(c.itemIds),keys:[],when:`(select count(*) from pro_menu_items x where x.id in ${IDS} and x.section_id in ${MINE} and x.status in('draft','published') and x.revision is not null)=${arg('n')}`,
   keysOf:`select ${note('pro_menu_items','i.id')} k from pro_menu_items i where i.id in ${IDS} and i.status='draft'`,
   steps:[done=>`update pro_menu_items set _h='',revision=revision+1,status='published' where id in ${IDS} and status='draft' and ${done}`]};
 }
}

/** null: only the database does it. */
export function menuAct(actor:string,c:MenuMutation,now=Date.now()):Act|null{
 // The database has its own idea of what a space is.
 if('item' in c&&c.item.photoUrl&&!/^[\x21-\x7e]+$/.test(c.item.photoUrl))return null;
 const {args,id,revision,settings,...mine}=own(c),at=value('id',new Date(now).toISOString(),'time');
 if(args&&Array.isArray(args.ids)&&new Set(args.ids).size!==args.n)return null;
 return {...mine,act:c.actionId,input:JSON.stringify({actor:actor.toLowerCase(),action:c.action,change:c}),args:{...args,actor:actor.toLowerCase(),action:c.action,id:id?.toLowerCase()??null,at},keys:[SETTINGS_KEY,...mine.keys],
  // Of a menu whose revisions were not copied yet, nothing.
  when:`${MANAGES('?1',arg('actor'))} and not exists(select 1 from pro_menu_settings s where s.place_id=?1 and(s.revision is null or s.menu_version is null)) and ${mine.when}`,
  steps:[...mine.steps,
   // The settings of a menu begin with its first change, as in the database.
   done=>`insert into pro_menu_settings(_k,_h,_at,_seen,place_id,prices_include_iva,prices_include_service,service_charge,iva_bps,service_bps,updated_at,revision,menu_version) select json_array(?1),'',0,${WALK},?1,1,0,1,1300,1000,${arg('at')},${settings?0:1},1 where ${done} on conflict(_k) do nothing`,
   done=>`update pro_menu_settings set _h='',menu_version=menu_version+1,updated_at=${arg('at')}${settings??''} where place_id=?1 and ${done}`],
  answer:`select json_object('action',${arg('action')},'placeId',?1,'id',${arg('id')},'revision',${revision??'null'},'menuVersion',s.menu_version,'settingsRevision',s.revision) from pro_menu_settings s where s.place_id=?1`};
}

type Row=Record<string,unknown>;
const hhmm=(v:unknown)=>typeof v==='string'?v.slice(0,5):null;
/** pro_menu_read for whoever manages the place, without what was imported from photos (Mi negocio does not show it). null: ask the database. */
export async function menuForEditor(actor:string,placeId:string):Promise<EditorMenu|null>{
 return await answer(async()=>{
  const place=uuid(placeId),args=[place,uuid(actor)],OK=MANAGES('?1','?2');
  const got=await queryArea('ficha','menu editor',[{sql:`select p.id,p.slug,p.name,p.status,p.currency from dir_places p where p.id=?1 and ${OK}`,args},
   {sql:`select s.* from pro_menu_settings s where s.place_id=?1 and ${OK}`,args},
   {sql:`select c.* from pro_menu_sections c where c.place_id=?1 and c.status='active' and ${OK} order by c.sort,c.created_at`,args},
   {sql:`select i.* from pro_menu_sections c join pro_menu_items i on i.section_id=c.id where c.place_id=?1 and c.status='active' and i.status<>'archived' and ${OK} order by i.sort,i.created_at`,args}]);
  const p=got?.[0]![0];if(!p)return null;
  const [,settings,sections,items]=got as Row[][],s=settings![0]?decodeRow('pro_menu_settings',settings![0]):null;
  if([...settings!,...sections!,...items!].some(r=>r.revision==null)||(s&&s.menu_version==null)||items!.some(i=>i.origin==null))return null;
  const pricing={pricesIncludeIva:s?s.prices_include_iva as boolean:true,pricesIncludeService:s?s.prices_include_service as boolean:false,serviceCharge:s?s.service_charge as boolean:true,ivaRateBps:s?Number(s.iva_bps):1300,serviceRateBps:s?Number(s.service_bps):1000};
  const charged={...pricing,serviceRateBps:menuServiceBps(pricing)},dishes=new Map<unknown,unknown[]>(sections!.map(c=>[c.id,[]]));
  const names=(r:Row)=>({nameEs:r.name_es,nameEn:r.name_en,descriptionEs:r.description_es,descriptionEn:r.description_en});
  for(const i of items!)dishes.get(i.section_id)!.push({...names(i),priceMinor:i.price_minor,price:menuPriceBreakdown(Number(i.price_minor),charged),dietary:JSON.parse(i.dietary as string),availability:i.availability,availableFrom:hhmm(i.available_from),availableUntil:hhmm(i.available_until),
   photoUrl:i.photo_url,photoAltEs:i.photo_alt_es,photoAltEn:i.photo_alt_en,id:i.id,status:i.status,origin:i.origin,revision:i.revision});
  return {placeId:p.id,slug:p.slug,name:p.name,placeStatus:p.status,currency:p.currency,settings:{...pricing,revision:s?.revision??0,menuVersion:s?.menu_version??0},
   sections:sections!.map(c=>({id:c.id,...names(c),revision:c.revision,items:dishes.get(c.id)})),imports:[]} as unknown as EditorMenu;
 })??null;
}
