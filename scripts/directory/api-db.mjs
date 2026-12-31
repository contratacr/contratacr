// supabase-js for the scripts that used to open the database with psql (health-cleanup, taxonomy-reclassify): the same reads and writes through the API, and through the data door when DATA_DOOR_URL is set
// (docs/infra/puerta-de-datos.md). With `negocios` in D1 a direct connection is refused; this is the way that goes on working.
import {createClient} from '@supabase/supabase-js';
import {fetchConPuerta} from '../datos/puerta-guiones.mjs';

const PRODUCTION_REF='kskueodxaksxvjrysouw';
export const trozos=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));

/** NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATA_DOOR_URL of the environment (node --env-file=…). Never production; a hosted database only with --remote-ok. */
export function apiDb({remoteOk=false,env=process.env}={}){
 const url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY??env.SERVICE_ROLE_KEY;
 const no=why=>{console.error(why);process.exit(2);};
 if(!url||!key)no('Falta NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.');
 const host=new URL(url).hostname;
 if([url,env.DATA_DOOR_URL??''].some(x=>x.includes(PRODUCTION_REF)||/^https:\/\/(www\.)?contratacr\.com/.test(x)))no('Rechazado: producción. / Refused: production.');
 if(!['127.0.0.1','localhost'].includes(host)&&!remoteOk)no(`Base de datos no local (${host}): use --remote-ok solo con autorización del dueño.`);
 return {url,key,host,db:createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:fetchConPuerta(url,env)}})};
}

/** Every row of a query: the API gives 1000 at most each time. `query` makes the query again, ordered. */
export async function todas(query,page=1000){
 const out=[];
 for(;;){const r=await query().range(out.length,out.length+page-1);if(r.error)throw r.error;out.push(...r.data);if(r.data.length<page)return out;}
}
