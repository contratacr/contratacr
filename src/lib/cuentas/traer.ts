import type {D1Database} from '../directory/d1/read';

// Brings the accounts of Supabase to D1 (docs/infra/cuentas-d1.md). Off by default: minuto.ts runs it when it is asked to, and the rehearsal.
// Run again it leaves D1 as Supabase is now, wherever the run before was cut. Once D1 leads it writes nothing.
type Row=Record<string,unknown>;
export type Accounts={people:Row[];identities:Row[];factors:Row[];sessions:Row[];old_keys:Row[]};
export type Table=keyof Accounts;
/** First the rows that others depend on. */
export const COLUMNS:Record<Table,readonly string[]>={
 people:['id','email','confirmed_at','password','banned_until','app_meta','user_meta','last_sign_in_at','created_at','updated_at'],
 identities:['id','user_id','provider','provider_id','email','data','created_at','last_sign_in_at'],
 factors:['id','user_id','name','status','secret','created_at'],
 sessions:['id','user_id','aal','amr','factor_id','created_at','not_after'],
 old_keys:['k','session_id'],
};
const TABLES=Object.keys(COLUMNS) as Table[];
const at=(c:string)=>`to_char(${c} at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const alive="u.deleted_at is null and not u.is_anonymous";
const rows=(select:string)=>`(select coalesce(json_agg(r),'[]') from (${select}) r)`;
/** One statement, so everything is of the same moment. A renewal key and the one before it: Supabase takes both. */
export const SOURCE_SQL=`select json_build_object(
'people',${rows(`select u.id,lower(nullif(u.email,'')) email,${at('u.email_confirmed_at')} confirmed_at,nullif(u.encrypted_password,'') "password",${at('u.banned_until')} banned_until,coalesce(u.raw_app_meta_data,'{}') app_meta,coalesce(u.raw_user_meta_data,'{}') user_meta,${at('u.last_sign_in_at')} last_sign_in_at,${at('u.created_at')} created_at,${at('u.updated_at')} updated_at from auth.users u where ${alive}`)},
'identities',${rows(`select i.id,i.user_id,i.provider,i.provider_id,lower(i.email) email,i.identity_data "data",${at('i.created_at')} created_at,${at('i.last_sign_in_at')} last_sign_in_at from auth.identities i join auth.users u on u.id=i.user_id where ${alive}`)},
'factors',${rows(`select f.id,f.user_id,f.friendly_name "name",f.status::text status,f.secret,${at('f.created_at')} created_at from auth.mfa_factors f join auth.users u on u.id=f.user_id where ${alive} and f.factor_type='totp' and f.status='verified'`)},
'sessions',${rows(`select s.id,s.user_id,coalesce(s.aal::text,'aal1') aal,(select coalesce(json_agg(json_build_object('method',c.authentication_method,'timestamp',floor(extract(epoch from c.updated_at))::bigint) order by c.updated_at desc,c.authentication_method),'[]') from auth.mfa_amr_claims c where c.session_id=s.id) amr,s.factor_id,${at('s.created_at')} created_at,${at('s.not_after')} not_after from auth.sessions s join auth.users u on u.id=s.user_id where ${alive} and (s.not_after is null or s.not_after>now())`)},
'old_keys',${rows(`select distinct x.token,x.session_id from (select r.token,r.session_id from auth.refresh_tokens r where not r.revoked union select r.parent,r.session_id from auth.refresh_tokens r where not r.revoked and r.parent<>'') x join auth.sessions s on s.id=x.session_id join auth.users u on u.id=s.user_id where ${alive} and (s.not_after is null or s.not_after>now())`)}) j`;
/** What this import does not know how to bring: all must be 0, or decided by hand, before going on. Only counts leave the database. */
export const REVIEW_SQL=`select json_build_object(
'hash_que_no_es_bcrypt',(select count(*) from auth.users u where ${alive} and coalesce(encrypted_password,'')<>'' and encrypted_password!~'^\\$2[aby]\\$[0-9]{2}\\$[./A-Za-z0-9]{53}$'),
'secreto_que_no_es_base32',(select count(*) from auth.mfa_factors where factor_type='totp' and status='verified' and coalesce(secret,'')!~'^[A-Z2-7]+=*$'),
'otro_segundo_factor',(select count(*) from auth.mfa_factors where factor_type<>'totp' and status='verified'),
'sesion_con_llave_de_otro_formato',(select count(*) from auth.sessions where to_jsonb(sessions)->>'refresh_token_hmac_key' is not null),
'cuenta_sin_correo',(select count(*) from auth.users u where ${alive} and coalesce(email,'')=''),
'correo_repetido',(select count(*) from (select lower(email) from auth.users u where ${alive} and email<>'' group by 1 having count(*)>1) x),
'cuenta_sin_forma_de_entrar',(select count(*) from auth.users u where ${alive} and coalesce(encrypted_password,'')='' and not exists(select 1 from auth.identities i where i.user_id=u.id)),
'sin_confirmar',(select count(*) from auth.users u where ${alive} and email_confirmed_at is null),
'otro_proveedor',(select count(*) from auth.identities where provider not in('email','google','apple')),
'tabla_que_no_se_puede_cerrar',(select count(*) from unnest(array['users','identities','sessions','refresh_tokens','mfa_factors','mfa_amr_claims']) t where not has_table_privilege('auth.'||t,'trigger')),
'anonima',(select count(*) from auth.users where is_anonymous),'borrada_a_medias',(select count(*) from auth.users where deleted_at is not null)) j`;

const text=(v:unknown):unknown=>v===undefined||v===null?null:typeof v==='object'?JSON.stringify(sorted(v)):v;
/** The same object always writes the same text. */
function sorted(v:unknown):unknown{return Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1).map(([k,x])=>[k,sorted(x)])):v;}
export type Safe={/** HMAC of a session key. */seal:(key:string)=>Promise<string>;/** Encrypts what is of the row `id`. */hide:(id:string,secret:string)=>Promise<string>;show:(id:string,hidden:string)=>Promise<string>};

/** What Supabase answered, as D1 keeps it. */
export async function toKeep(from:Omit<Accounts,'old_keys'>&{old_keys:{token:string;session_id:string}[]},safe:Safe):Promise<Accounts>{
 const plain=(t:Table,list:Row[])=>list.map(r=>Object.fromEntries(COLUMNS[t].map(c=>[c,text(r[c])])));
 return {people:plain('people',from.people),identities:plain('identities',from.identities),sessions:plain('sessions',from.sessions),
  factors:await Promise.all(plain('factors',from.factors).map(async r=>({...r,secret:await safe.hide(r.id as string,r.secret as string)}))),
  old_keys:await Promise.all(from.old_keys.map(async r=>({k:await safe.seal(r.token),session_id:r.session_id})))};
}

/** What D1 adds to a row while it leads starts again with what Supabase says: the renewal keys are again those of Supabase. */
const AFRESH:Partial<Record<Table,string>>={people:',in_supabase=1,fresh=0,born_here=0,made_by=null',sessions:',seed=null,n=0,ended_at=null',old_keys:',n=0'};
const GROUP=200,MAY="(select v from account_state where k='leads')='0'";
const key=(t:Table)=>t==='old_keys'?'k':'id';
/** False: D1 already leads, and nothing was written. `complete` is '1' only after a run that reached the end. */
export async function bring(db:D1Database,all:Accounts,/** Before each step: throws if this run may not go on. */still:()=>Promise<void>=async()=>{}):Promise<boolean>{
 const [first]=await db.batch<{leads:string}>([db.prepare("select v leads from account_state where k='leads'"),db.prepare(`update account_state set v='0' where k='complete' and ${MAY}`)]);
 if(first!.results[0]?.leads!=='0')return false;
 // Gone from Supabase, first what depends on others. It also frees an e-mail that changed hands.
 for(const t of [...TABLES].reverse()){await still();await db.prepare(`delete from ${t} where ${MAY} and ${key(t)} not in(select value from json_each(?1))`).bind(JSON.stringify(all[t].map(r=>r[key(t)]))).run();}
 // An e-mail that moved from one account to another would meet the old one.
 await still();await db.prepare(`update people set email=null where ${MAY} and exists(select 1 from json_each(?1) j where json_extract(j.value,'$[0]')=people.id and json_extract(j.value,'$[1]') is not people.email)`).bind(JSON.stringify(all.people.map(p=>[p.id,p.email]))).run();
 for(const t of TABLES){
  const cols=COLUMNS[t],k=key(t);
  for(let i=0;i<all[t].length;i+=GROUP){await still();await db.prepare(`insert into ${t}(${cols.join(',')}) select ${cols.map(c=>`json_extract(j.value,'$.${c}')`).join(',')} from json_each(?1) j where ${MAY} on conflict(${k}) do update set ${cols.filter(c=>c!==k).map(c=>`${c}=excluded.${c}`).join(',')}${AFRESH[t]??''}`).bind(JSON.stringify(all[t].slice(i,i+GROUP))).run();}
 }
 await still();// D1 is now as Supabase: what was waiting to go there from before no longer means anything.
 const [done]=await db.batch<{v:string}>([db.prepare(`update account_state set v='1' where k='complete' and ${MAY} returning v`),db.prepare(`update person_changes set done=v,tries=0,next_at=0 where done<v and ${MAY}`)]);
 return done!.results.length>0;
}

export type Difference={table:Table;missing:number;extra:number;/** Columns that are not equal, and in how many rows. Never a value. */different:Record<string,number>};
/** Compares every row, both ways. The secret is opened to compare it, because each time it is encrypted differently. */
export async function compare(db:D1Database,all:Accounts,safe:Safe,/** Once D1 leads: who renewed in Supabase during the change wrote two columns there, that do not count. */led=false):Promise<Difference[]>{
 const out:Difference[]=[];
 for(const t of TABLES){
  const {results}=await db.prepare(`select ${COLUMNS[t].join(',')} from ${t}`).all<Row>(),k=key(t),here=new Map(results.map(r=>[r[k],r])),d:Difference={table:t,missing:0,extra:0,different:{}};
  for(const r of all[t]){
   const mine=here.get(r[k]);if(!mine){d.missing++;continue;}here.delete(r[k]);
   for(const c of COLUMNS[t]){
    if(led&&(c==='last_sign_in_at'||c==='updated_at'))continue;
    const same=c==='secret'?await safe.show(r.id as string,mine[c] as string)===await safe.show(r.id as string,r[c] as string):mine[c]===r[c];
    if(!same)d.different[c]=(d.different[c]??0)+1;
   }
  }
  d.extra=here.size;if(d.missing||d.extra||Object.keys(d.different).length)out.push(d);
 }
 return out;
}

/** Just after D1 leads: a session that was renewed in Supabase during the change has another key there. Only for sessions that nobody has moved here yet. */
export async function lateKeys(db:D1Database,all:Accounts):Promise<void>{
 const still="exists(select 1 from sessions s where s.id=json_extract(j.value,'$.session_id') and s.seed is null and s.ended_at is null)";
 for(let i=0;i<all.old_keys.length;i+=GROUP){
  const part=JSON.stringify(all.old_keys.slice(i,i+GROUP));
  await db.prepare(`insert into old_keys(k,session_id) select json_extract(j.value,'$.k'),json_extract(j.value,'$.session_id') from json_each(?1) j where ${still} on conflict(k) do nothing`).bind(part).run();
 }
 // And the ones that Supabase would no longer take.
 await db.prepare('delete from old_keys where session_id in(select id from sessions where seed is null and ended_at is null) and session_id in(select value from json_each(?2)) and k not in(select value from json_each(?1))').bind(JSON.stringify(all.old_keys.map(r=>r.k)),JSON.stringify([...new Set(all.old_keys.map(r=>r.session_id))])).run();
}
