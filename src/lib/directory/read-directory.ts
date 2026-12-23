import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {readDirectoryCopy} from './d1';
import {readWithShared,type ReadResult} from './shared-kinds';

/** A directory reader from the D1 copy (docs/infra/directorio-d1.md; off by default), or null: ask the database. */
export const readCopy=(name:string,args:Record<string,unknown>)=>readWithShared<ReadResult|null>(readDirectoryCopy,name,args);
/** The copy first; without it, the database. */
export const readDirectory=async(name:string,args:Record<string,unknown>):Promise<ReadResult>=>await readCopy(name,args)
 ??readWithShared<ReadResult>(async(n,a)=>{const r=await createAdminClient({directory:true}).rpc(n,a);return {data:r.data??null,error:r.error??null};},name,args);
