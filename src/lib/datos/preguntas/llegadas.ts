import type {Cambio} from '../decidir';
import {administra,DIA,esPedido,texto} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Fila,type Funcion,type Fuera,type Lectura} from '../tipos';
import {llegadas as tabla} from './tablas';

// "Estoy aquí" (dir_place_checkin of 603 and 921): once for each person, place and day of Costa Rica. The coordinates are only used to know whether it was near and are never kept.
const TOPE=30,hoy=(ahora:string)=>new Date(Date.parse(ahora)-DIA/4).toISOString().slice(0,10);
type Antes={maneja:Set<string>;perfil:{is_disabled:boolean|null}|null;ofertas:Fila[]};
const grado=(g:number)=>g*Math.PI/180;
/** Within 200 m, as the database works it out. */
const cerca=(a:number,b:number,lat:number,lng:number)=>6371*2*Math.asin(Math.sqrt(Math.sin(grado(a-lat)/2)**2+Math.cos(grado(lat))*Math.cos(grado(a))*Math.sin(grado(b-lng)/2)**2))<=0.2;

async function llega(c:Cambio,{p_actor,p_input}:Fila,antes:unknown):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid check-in');
 if(p_actor===null||!esPedido(p_input,'slug','lat','lng')||('lat' in p_input)!==('lng' in p_input))throw mal();
 const {maneja,perfil,ofertas}=antes as Antes,quien=p_actor as string,dia=hoy(c.ahora),L=c.busca('dir_places')!.en;
 const p=(await c.lee([L],['id','lat','lng'],`select p.id c0,p.lat c1,p.lng c2 from ${L} p where p.slug=?1 and p.status='published'`,texto(p_input,'slug')))[0];if(!p)throw new Falla('P0002','Place not found');
 if(maneja.has(String(p.id)))throw new Falla('42501','Own place',{hint:'dir_checkin_own_place'});
 if(perfil?.is_disabled)throw new Falla('42501','Closed account',{hint:'dir_account_disabled'});
 let ok=false;
 if('lat' in p_input){
  const {lat,lng}=p_input;if(typeof lat!=='number'||typeof lng!=='number'||Math.abs(lat)>90||Math.abs(lng)>180)throw mal();
  if(p.lat!==null&&p.lng!==null)ok=cerca(Number(p.lat),Number(p.lng),lat,lng);
 }
 if(await c.cuenta(tabla,'t.user_id=?1 and t.day=?2',quien,dia)>=TOPE)throw new Falla('42501','Daily limit',{hint:'dir_checkin_limit'});
 if(!perfil)throw new Falla('23503','insert or update on table "dir_place_checkins" violates foreign key constraint "dir_place_checkins_user_id_fkey"');
 let fila=await c.una(tabla,{place_id:p.id,user_id:quien,day:dia});
 if(!fila)fila=await c.inserta(tabla,{id:crypto.randomUUID(),place_id:p.id,user_id:quien,day:dia,verified:ok});
 else if(ok&&!fila.verified)fila=await c.cambia(tabla,fila,{verified:true});
 return {checkedIn:true,verified:fila.verified,at:fila.created_at,day:fila.day,offers:ofertas.filter(o=>String(o.starts_on)<=dia&&String(o.ends_on)>=dia).sort((a,b)=>String(a.ends_on)<String(b.ends_on)?-1:1).map(o=>({id:o.id,title:o.title,terms:o.terms,endsOn:o.ends_on}))};
}
/** Who manages, whether the account is closed and the offers of the place that a visit gives, which are of `vitrina`: from Supabase, where the mirror keeps them when that area is here. */
async function antes(x:Fuera,{p_actor,p_input}:Fila):Promise<Antes>{
 const slug=typeof p_input==='object'&&p_input!==null?texto(p_input as Fila,'slug'):null,quien=typeof p_actor==='string'?p_actor:null;
 const [maneja,perfil,lugar]=await Promise.all([administra(x,p_actor),quien?x.lee(`profiles?select=is_disabled&id=eq.${quien}`):[],
  slug===null?[]:x.negocios?x.negocios.lugares('slug',[slug]):x.lee(`dir_places?${new URLSearchParams({select:'id',slug:`eq.${slug}`})}`)]);
 const ofertas=lugar[0]?await x.lee(`dir_place_offers?select=id,title,terms,starts_on,ends_on&place_id=eq.${String(lugar[0].id)}&status=eq.active&on_checkin=eq.true`):[];
 return {maneja,perfil:(perfil[0]??null) as Antes['perfil'],ofertas};
}
/** dir_place_checkin_state: only the visits of `p_actor`. */
async function estado(x:Lectura,{p_slug,p_actor}:Fila):Promise<unknown>{
 const mias=`from ${tabla.en} c where c.place_id=p.id and c.user_id=?2`;
 const o=await x.db.prepare(`select (select c.created_at ${mias} and c.day=?3) at,(select c.verified ${mias} and c.day=?3) verified,(select count(*) ${mias}) n from ${x.en('dir_places')} p where p.slug=?1`).bind(p_slug,p_actor,hoy(x.ahora)).all<Fila>().then(r=>r.results[0]);
 return o?{today:o.at===null?null:{at:o.at,verified:o.verified===1},count:o.n}:null;
}
export const deLlegar:Record<string,Funcion>={
 dir_place_checkin:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],copias:['dir_places'],antes,escribe:llega},
 dir_place_checkin_state:{args:argumentos('p_slug:texto p_actor:uuid'),pueden:['service_role'],copias:['dir_places'],lee:estado},
};
