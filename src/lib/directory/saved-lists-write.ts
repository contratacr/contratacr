import {refuseClosed} from '@/lib/session/closed';
import 'server-only';
import type {Person} from '@/lib/supabase/get-user';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {z} from 'zod';
import {areaWasFirst,areaWrite,writeLed} from '@/lib/data-d1';
import type {savedListMutationSchema} from '@/lib/directory/place-features';

// The changes of the lists of businesses of a person (docs/infra/guardados-d1.md, section 7). With SAVED_D1_WRITE off (the default) the function of the
// database makes them (dir_saved_list_mutate, 286), as always. On, D1 makes them first when its recent copy says that they are allowed; the rest, and
// everything about a list that is shared, goes to that function, which decides and gives its own refusal.
export type ListChange=z.infer<typeof savedListMutationSchema>;
type Result={data?:unknown;error:{code?:string;hint?:string;message:string}|null};

/** While D1 saves first nobody else looks at the account after this: closed, deleted or without its second factor. */
export const noPuedeCambiarListas=async(client:SupabaseClient,user:Person,req:Request):Promise<Response|null>=>
 areaWrite('guardados')?(await import('@/lib/notifications/copia')).cuentaNoPuedeEscribir(client,user,req):refuseClosed(user,req);

export async function cambiarLista(db:SupabaseClient,actor:string,body:ListChange):Promise<Result>{
 const input=JSON.parse(JSON.stringify(body)) as ListChange;
 const change=areaWasFirst('guardados')?(await import('./d1/saved-lists-first')).listAct(input):null;
 const r:Result&{value?:unknown}=await writeLed<Result>('guardados',actor,change,()=>db.rpc('dir_saved_list_mutate',{p_actor:actor,p_input:input}));
 return r.error||r.data!==undefined?r:{data:r.value,error:null};
}
