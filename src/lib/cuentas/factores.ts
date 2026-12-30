import {codeAt} from './entrar';
import {LEADS,No,UUID,forgive,iso,limit,type Deps} from './base';
import {again,mustBeSure,type Me} from './fichas';
import {knowBrowser,known} from './codigos';

// The second factor: an authenticator (RFC 6238). A code serves once.

const BASE32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newSecret=()=>{let bits='';for(const b of crypto.getRandomValues(new Uint8Array(20)))bits+=b.toString(2).padStart(8,'0');return bits.match(/.{5}/g)!.map(x=>BASE32[parseInt(x,2)]).join('');};
const missing=()=>new No(404,'mfa_factor_not_found','Factor not found');

export async function enroll(d:Deps,me:Me,body:Record<string,unknown>,qr:(uri:string)=>Promise<string>):Promise<Record<string,unknown>>{
 if(body.factor_type!=='totp')throw new No(400,'validation_failed','factor_type needs to be totp');
 if(me.enrolled&&me.level!=='aal2')throw new No(403,'insufficient_aal','AAL2 required to enroll a new factor');
 const name=typeof body.friendly_name==='string'?body.friendly_name.slice(0,100):'',issuer=typeof body.issuer==='string'&&body.issuer?body.issuer.slice(0,60):new URL(d.site).host;
 if(me.factors.some(f=>name&&f.name===name))throw new No(422,'mfa_factor_name_conflict','A factor with the friendly name already exists for this user');
 if(me.factors.length>=10)throw new No(422,'too_many_enrolled_mfa_factors','Maximum number of verified factors reached, unenroll to continue');
 const id=crypto.randomUUID(),secret=newSecret(),label=encodeURIComponent(`${issuer}:${me.row.email??''}`);
 const {results}=await d.db.prepare(`insert into factors(id,user_id,name,status,secret,created_at) select ?1,id,?3,'unverified',?4,?5 from people where id=?2 and ${LEADS} returning id`).bind(id,me.row.id,name||null,await d.keys.hide(id,secret),iso(d.now())).all();
 if(!results.length)throw missing();
 const uri=`otpauth://totp/${label}?algorithm=SHA1&digits=6&issuer=${encodeURIComponent(issuer)}&period=30&secret=${secret}`;
 return {id,type:'totp',friendly_name:name,totp:{qr_code:await qr(uri),secret,uri}};
}

/** The code is enough: a "challenge" adds nothing to it here, and is answered because supabase-js asks for one. */
export function challenge(me:Me,factor:string,now:number){
 if(!me.factors.some(f=>f.id===factor))throw missing();
 return {id:crypto.randomUUID(),type:'totp',expires_at:Math.floor(now/1000)+300};
}

export async function verify(d:Deps,me:Me,factor:string,code:unknown,device:string|null|undefined):Promise<Record<string,unknown>>{
 const who=me.row.id,wrong=()=>new No(422,'mfa_verification_failed','Invalid TOTP code entered');
 if(!UUID.test(factor))throw missing();
 // A browser that already passed it has a count of its own: whoever learnt the password cannot use up the tries of its owner.
 const own=await known(d,me.row.email??'',device),of=own?`${own}:${who}`:who;
 await limit(d,'totp',of,8,300_000);await limit(d,'totp-hour',of,30,3_600_000);
 const {results:[f]}=await d.db.prepare('select id,status,secret from factors where id=?1 and user_id=?2').bind(factor,who).all<{id:string;status:string;secret:string}>();
 if(!f)throw missing();
 // With one in use, another only starts from a session that passed it.
 if(f.status!=='verified'&&me.enrolled&&me.level!=='aal2')throw new No(403,'insufficient_aal','AAL2 required to verify a new factor');
 if(typeof code!=='string'||!/^\d{6}$/.test(code))throw wrong();
 const secret=await d.keys.show(f.id,f.secret),now=d.now(),step=Math.floor(now/30_000);let at=0;
 // One step before or after, for a clock that is a little off.
 for(const s of [step,step-1,step+1])if(!at&&await codeAt(secret,s)===code)at=s;
 if(!at)throw wrong();
 const by=crypto.randomUUID(),mine='exists(select 1 from factors where id=?1 and last_by=?2)',fresh=f.status!=='verified';
 const [,up]=await d.db.batch<{id:string}>([
  d.db.prepare(`update factors set last_step=?3,last_by=?2,status='verified' where id=?1 and last_step<?3 and ${LEADS}`).bind(f.id,by,at),
  d.db.prepare(`update sessions set aal='aal2',factor_id=?1,amr=json_insert((select json_group_array(json(value)) from json_each(amr) where json_extract(value,'$.method')<>'totp'),'$[#]',json_object('method','totp','timestamp',?4)) where id=?3 and ended_at is null and ${mine} returning id`).bind(f.id,by,me.session.id,Math.floor(now/1000)),
  // New: whoever was inside without it has to enter again, and the ones half made are not needed.
  ...fresh?[d.db.prepare(`update sessions set ended_at=?4 where user_id=?3 and id<>?5 and aal<>'aal2' and ended_at is null and ${mine}`).bind(f.id,by,who,iso(now),me.session.id),
   d.db.prepare(`delete from factors where user_id=?3 and status<>'verified' and ${mine}`).bind(f.id,by,who)]:[]]);
 if(!up!.results.length)throw wrong();
 // While the data is in Supabase its own rule must know of the new factor, or it would let a session pass without it.
 if(fresh&&!await d.mirror(who)){
  await d.db.batch([d.db.prepare("update factors set status='unverified' where id=?1").bind(f.id),d.db.prepare("update sessions set aal='aal1',factor_id=null where factor_id=?1").bind(f.id)]);
  throw new No(500,'unexpected_failure','The factor could not be saved');
 }
 await forgive(d,'totp',of);await knowBrowser(d,who,device);
 return again(d,who,me.session.id);
}
export async function unenroll(d:Deps,person:string,factor:string,me:Me|null):Promise<{id:string}>{
 const {results:[f]}=await d.db.prepare('select id,status from factors where id=?1 and user_id=?2').bind(factor,person).all<{id:string;status:string}>();
 if(!f)throw missing();
 if(me&&f.status==='verified')mustBeSure(me);
 await d.db.batch([d.db.prepare(`update sessions set aal='aal1',factor_id=null where factor_id=?1 and user_id=?2 and ${LEADS}`).bind(factor,person),
  d.db.prepare(`delete from factors where id=?1 and user_id=?2 and ${LEADS}`).bind(factor,person)]);
 return {id:factor};
}
