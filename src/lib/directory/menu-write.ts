import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {areaWasFirst,areaWrite,settleArea,writeArea,writeLed} from '@/lib/data-d1';
import type {EditorMenu,MenuMutation} from './menu-schemas';

// The menu of a business (docs/infra/menu-primero-d1.md). With PLACE_D1_WRITE off (the default) the functions of the database save and read it, as always.
// On, for whoever manages it in Mi negocio, D1 does it first when its recent copy says that it is allowed; the rest goes to those functions, which decide
// and give their own refusal. Anything that writes or reads a menu in the database goes through here: what D1 saved first is sent before.
type Result<T=unknown>={data?:T|null;error:{code?:string;hint?:string;message:string}|null};

/** A write of the database over the menu of `place`. Where D1 was never first nothing waits, and nothing is asked. */
export const writeMenu=(place:string,write:()=>PromiseLike<Result>):Promise<Result>=>areaWasFirst('ficha')?writeLed<Result>('ficha',place,null,write):writeArea('ficha',write);

/** `actor` comes from the session. */
export async function changeMenu(db:SupabaseClient,actor:string,body:MenuMutation):Promise<Result>{
 const write=()=>db.rpc('pro_menu_mutate',{p_actor:actor,p_member:null,p_input:body});
 if(!areaWasFirst('ficha'))return writeMenu(body.placeId,write);
 const change=(await import('./d1/menu-first')).menuAct(actor,JSON.parse(JSON.stringify(body)) as MenuMutation);
 const r:Result&{value?:unknown}=await writeLed<Result>('ficha',body.placeId,change,write);
 return r.error||r.data!==undefined?r:{data:r.value,error:null};
}

/** The menu for whoever edits it, from the database. */
export async function menuOfDatabase(db:SupabaseClient,actor:string,member:string|null,place:string):Promise<Result<EditorMenu>>{
 return !areaWasFirst('ficha')||await settleArea('ficha',[place])?db.rpc('pro_menu_read',{p_actor:actor,p_member:member,p_place:place}):{data:null,error:{message:'write pending'}};
}
/** The same in Mi negocio: from the copy while D1 saves first. */
export async function menuToEdit(db:SupabaseClient,actor:string,place:string):Promise<Result<EditorMenu>>{
 const copied=areaWrite('ficha')?await import('./d1/menu-first').then(m=>m.menuForEditor(actor,place)).catch(()=>null):null;
 return copied?{data:copied,error:null}:menuOfDatabase(db,actor,null,place);
}
