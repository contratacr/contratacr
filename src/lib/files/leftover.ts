import type {createAdminClient} from '@/lib/supabase/admin';
import {fileBucket} from './index';

/** Whether the database said no for sure (its transaction left nothing), and not that the answer was lost on the way. */
export const surelyRefused=(error:{code?:string}|null|undefined)=>!!error&&/^(?!08|40003|57P)[0-9A-Z]{5}$/.test(error.code??'');

/** After storing a file whose record was refused: the file is taken away, so that an attempt leaves nothing behind. Only when this
 *  request created it (`created`), the refusal is sure, and no record holds that path (a repeat of the same action may have won). */
export async function removeRefused(db:ReturnType<typeof createAdminClient>,bucket:string,file:{path:string;created:boolean},error:{code?:string}|null|undefined,record:{table:string;column:string}){
 if(!file.created||!surelyRefused(error))return;
 const held=await db.from(record.table).select(record.column).eq(record.column,file.path).limit(1);
 if(held.error||held.data?.length)return;
 const gone=await fileBucket(db,bucket).remove([file.path]);if(gone.error)console.error('[files] a refused file is still stored in',bucket);
}
