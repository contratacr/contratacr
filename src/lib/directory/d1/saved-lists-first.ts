import 'server-only';
import {arg,type Act} from '@/lib/data-d1/first';
import type {ListChange} from '../saved-lists-write';
import {PUBLIC} from './private-copy';

// What dir_saved_list_mutate (286) allows, as one action of D1 (Act, data-d1/first.ts). Whatever is not in `when` is not done here: the function of the
// database is asked, and gives its own error. Loaded only while D1 saves first.
// A list that is shared, and sharing, are never here: the public page asks the database for a link that the copy does not know, and there the link must
// already be dead when whoever stopped sharing gets the answer.

const HOUR=3_600_000;
/** A time as the copy keeps it. */
const time=(ms:number)=>new Date(ms).toISOString().replace(/\.?0*Z$/,'+00:00');
const ONE=`l._k=json_array(${arg('list')})`,PLACE=`(select p.id from dir_places p where p.slug=${arg('slug')} limit 1)`;
const THIS=`exists(select 1 from dir_saved_lists l where ${ONE} and l.owner_id=?1 and l.status='active' and l.revision=${arg('revision')} and l.share_token is null`;
/** 300 changes an hour. */
const CALM=`(select count(*) from first_actions f where f.area='guardados' and f.owner=?1 and f.at>${arg('hour')})<300`;
const IN=`select 1 from dir_saved_list_items i where i.list_id=${arg('list')} and i.place_id=${PLACE} and i.removed_at is null`;
const LIST_KEY=`json_array('dir_saved_lists',${arg('list')})`,ITEM_KEY=`json_array('dir_saved_list_items',${arg('list')},${PLACE})`;
const newer=(set='')=>(done:string)=>`update dir_saved_lists as l set _h='',revision=l.revision+1${set} where ${ONE} and ${done}`;

/** null: only the database does it. */
export function listAct(c:ListChange,now=Date.now()):Act|null{
 // The database joins the spaces of a name by its own rules.
 if(c.action==='share_on'||c.action==='share_off'||(c.name!==undefined&&/[^\S ]|\p{Cc}/u.test(c.name)))return null;
 const list=c.listId.toLowerCase();
 const own={
  create:{keys:[LIST_KEY],
   // 50 active lists, 30 new ones a day.
   when:`not exists(select 1 from dir_saved_lists l where ${ONE}) and (select count(*) from dir_saved_lists l where l.owner_id=?1 and l.status='active')<50 and (select count(*) from dir_saved_lists l where l.owner_id=?1 and l.created_at>${arg('day')})<30`,
   steps:[(done:string)=>`insert into dir_saved_lists(_k,_h,_at,_seen,id,owner_id,name,status,share_token,revision,created_at) select json_array(${arg('list')}),'',0,(select cast(v as integer) from copy_state where area='guardados' and k='walk_run'),${arg('list')},?1,${arg('name')},'active',null,1,${arg('at')} where ${done}`]},
  rename:{keys:[LIST_KEY],when:`${THIS} and l.name<>${arg('name')})`,steps:[newer(`,name=${arg('name')}`)]},
  delete:{keys:[LIST_KEY],when:`${THIS})`,steps:[newer(",status='deleted'")]},
  // 500 businesses in a list. Only one that is public.
  add:{keys:[LIST_KEY,ITEM_KEY],when:`${THIS}) and exists(select 1 from dir_places p where p.slug=${arg('slug')} and ${PUBLIC}) and not exists(${IN}) and (select count(*) from dir_saved_list_items i where i.list_id=${arg('list')} and i.removed_at is null)<500`,
   steps:[(done:string)=>`insert into dir_saved_list_items(_k,_h,_at,_seen,list_id,place_id,added_at,removed_at) select '["'||${arg('list')}||'", "'||${PLACE}||'"]','',0,(select cast(v as integer) from copy_state where area='guardados' and k='walk_run'),${arg('list')},${PLACE},${arg('at')},null where ${done} on conflict(_k) do update set _h='',added_at=excluded.added_at,removed_at=null`,newer()]},
  remove:{keys:[LIST_KEY,ITEM_KEY],when:`${THIS}) and exists(${IN})`,
   steps:[(done:string)=>`update dir_saved_list_items as i set _h='',removed_at=${arg('at')} where i.list_id=${arg('list')} and i.place_id=${PLACE} and i.removed_at is null and ${done}`,newer()]},
 }[c.action];
 return {...own,act:c.actionId,input:JSON.stringify(c),args:{list,revision:c.revision,name:c.name?.replace(/ +/g,' '),slug:c.slug,at:time(now),day:time(now-24*HOUR),hour:now-HOUR},
  when:`${CALM} and ${own.when}`,answer:`select json_object('listId',l.id,'revision',l.revision,'status',l.status,'name',l.name,'shareToken',l.share_token) from dir_saved_lists l where ${ONE}`};
}
