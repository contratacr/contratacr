import {derivado,autoriza,corta,entre,esPedido,limpio,recibo,texto,uuidDe,NADIE} from '../directorio';
import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura,type Tabla} from '../tipos';
import {canonica,intentaUuid,saca} from '../valores';
import {ajustes,avisos,historial,pasos,recibos,reservas} from './tablas';
import {huellaDe as huella} from '../sellos';

// The functions of reservations (migration 585 of Supabase) over D1. What the locks of Postgres promised is what was read being still the same when it is saved (decidir.ts).
const DIA=86_400_000,HEX=/^[a-f0-9]{64}$/,TELEFONO=/^\+?[0-9][0-9 ()-]{6,22}$/,CORREO=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const CON_RESERVAS=['restaurant','cafe_bar'];
/** dir_cr_now: the clock of Costa Rica, that has no summer time. As milliseconds of a date read in UTC. */
const enCr=(ahora:string)=>Date.parse(ahora)-6*3_600_000,dia=(ms:number)=>new Date(ms).toISOString().slice(0,10),masDias=(d:string,n:number)=>dia(Date.parse(`${d}T00:00:00Z`)+n*DIA);
const semana=(d:string)=>new Date(`${d}T00:00:00Z`).getUTCDay(),momento=(d:string,hora:string)=>Date.parse(`${d}T${hora}Z`),horaMin=(h:unknown)=>h==null?null:String(h).slice(0,5);
type Hueco={weekday:number;time:string;capacity:number};
const huecos=(s:Fila)=>s.slots as Hueco[];
type Lugar={id:string;slug:string;name:string;status:string;claim_status:string;vertical_id:string;verification_level:string};
async function lugarDe(x:Fuera,por:'id'|'slug',valor:string|null):Promise<Lugar|null>{
 if(valor===null)return null;
 const r=x.negocios?await x.negocios.lugares(por,[valor]):await x.lee(`dir_places?${new URLSearchParams({select:'id,slug,name,status,claim_status,vertical_id,verification_level',[por]:`eq.${valor}`})}`);
 return (r[0]??null) as Lugar|null;
}
/** dir_reservation_place, the part of the place: published, claimed, of a section with tables, and public. */
const recibe=(p:Lugar,v:Fila|null)=>p.status==='published'&&p.claim_status==='claimed'&&CON_RESERVAS.includes(p.vertical_id)&&!!v&&Number(v.active)===1&&(Number(v.requires_license)!==1||p.verification_level==='license_verified');
const apagadas=()=>new Falla('P0002','Reservations are off for this place',{hint:'dir_reservations_off'});
async function lugarQueRecibe(c:Cambio,slug:string|null):Promise<{p:Lugar;s:Fila}>{
 const p=await lugarDe(c.fuera,'slug',slug);
 if(!p||!['published','closed_permanently'].includes(p.status))throw new Falla('P0002','Place unavailable');
 const v=await c.una(c.busca('dir_verticals')!,{id:p.vertical_id}),s=await c.una(ajustes,{place_id:p.id});
 if(!recibe(p,v)||!s?.enabled)throw apagadas();
 return {p,s};
}
const ajustesJson=(s:Fila|null)=>({enabled:s?.enabled??false,waitlistEnabled:s?.waitlist_enabled??false,partyMax:s?.party_max??8,horizonDays:s?.horizon_days??30,minNoticeMinutes:s?.min_notice_minutes??60,slots:s?.slots??[],revision:s?.revision??0});
const referencia=(id:string)=>{const h=id.replaceAll('-','');return Array.from({length:6},(_,i)=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[parseInt(h.slice(i*2,i*2+2),16)%32]).join('');};
const cancelable=(r:Fila,ahora:string)=>r.kind==='booking'?['pending','confirmed'].includes(String(r.status))&&momento(String(r.day),String(r.slot_time))>enCr(ahora):['waiting','notified'].includes(String(r.status))&&r.day===dia(enCr(ahora));
const antesQue=(a:Fila,b:Fila)=>String(a.created_at)<String(b.created_at)||(a.created_at===b.created_at&&String(a.id)<=String(b.id));

// --- Reading
/** Rows of a table of this area, as the API would give them, with what is encrypted opened. */
async function ve(x:Lectura,t:Tabla,resto:string,...valores:unknown[]):Promise<Fila[]>{
 const {results}=await x.db.prepare(`select t.* from ${t.en} t where ${resto}`).bind(...valores).all<Fila>();
 return x.abre(t,results.map(r=>Object.fromEntries(Object.entries(t.columnas).map(([k,c])=>[k,t.selladas?.includes(k)?r[k]:saca(c.tipo,r[k])]))));
}
const ajustesDe=async(x:Lectura,lugar:string)=>(await ve(x,ajustes,'t.place_id=?1',lugar))[0]??null;
/** How many places are left at that time. */
const quedan=(s:Fila|null,d:string,hora:string,ocupadas:number)=>((s?huecos(s).find(h=>h.weekday===semana(d)&&`${h.time}:00`===hora):undefined)?.capacity??0)-ocupadas;
const OCUPAN="t.kind='booking' and t.status in('pending','confirmed')";
async function publico(x:Lectura,slug:unknown):Promise<{p:Lugar;s:Fila}|null>{
 const p=await lugarDe(x.fuera,'slug',slug as string|null);if(!p)return null;
 const v=(await x.db.prepare(`select active,requires_license from ${x.en('dir_verticals')} where id=?1`).bind(p.vertical_id).all<Fila>()).results[0]??null,s=await ajustesDe(x,p.id);
 return recibe(p,v)&&s?.enabled?{p,s}:null;
}
async function disponibles(x:Lectura,{p_slug,p_day}:Fila){
 const l=await publico(x,p_slug);if(!l)return null;
 const ahora=enCr(x.ahora),d=p_day as string|null;if(d===null||d<dia(ahora)||d>masDias(dia(ahora),Number(l.s.horizon_days)))return [];
 const {results}=await x.db.prepare(`select t.slot_time h,sum(t.party_size) n from ${reservas.en} t where t.place_id=?1 and t.day=?2 and ${OCUPAN} group by 1`).bind(l.p.id,d).all<{h:string;n:number}>(),ocupadas=new Map(results.map(r=>[r.h,r.n]));
 return huecos(l.s).filter(h=>h.weekday===semana(d)&&momento(d,`${h.time}:00`)>=ahora+Number(l.s.min_notice_minutes)*60_000).sort((a,b)=>a.time<b.time?-1:1).map(h=>({time:h.time,left:Math.max(quedan(l.s,d,`${h.time}:00`,ocupadas.get(`${h.time}:00`)??0),0)}));
}
async function configuracion(x:Lectura,{p_slug}:Fila){
 const l=await publico(x,p_slug);if(!l)return null;const {s}=l,hoy=dia(enCr(x.ahora));
 return {partyMax:s.party_max,horizonDays:s.horizon_days,minNoticeMinutes:s.min_notice_minutes,today:hoy,lastDay:masDias(hoy,Number(s.horizon_days)),weekdays:[...new Set(huecos(s).map(h=>h.weekday))].sort(),waitlistOpen:s.waitlist_enabled===true&&huecos(s).some(h=>h.weekday===semana(hoy))};
}
/** dir_reservation_customer_json. Without its place, nothing. */
async function suya(x:Lectura,r:Fila):Promise<Fila|null>{
 const p=await lugarDe(x.fuera,'id',String(r.place_id));if(!p)return null;
 const linea=await ve(x,pasos,'t.reservation_id=?1 order by t.id',r.id);
 const posicion=r.kind==='waitlist'&&r.status==='waiting'?(await x.db.prepare(`select count(*) n from ${reservas.en} t where t.place_id=?1 and t.kind='waitlist' and t.day=?2 and t.status='waiting' and (t.created_at,t.id)<=(?3,?4)`).bind(r.place_id,r.day,r.created_at,r.id).all<{n:number}>()).results[0]!.n:null;
 return {reference:r.reference,kind:r.kind,status:r.status,revision:r.revision,day:r.day,time:horaMin(r.slot_time),partySize:r.party_size,name:r.name,placeName:p.name,placeSlug:p.slug,position:posicion,canCancel:cancelable(r,x.ahora),createdAt:r.created_at,timeline:linea.map(e=>({action:e.action,status:e.to_status,at:e.at}))};
}
async function porEnlace(x:Lectura,{p_access_hash}:Fila){
 if(typeof p_access_hash!=='string'||!HEX.test(p_access_hash))return null;
 const r=(await ve(x,reservas,'t.access_hash_h=?1',await x.huella(p_access_hash)))[0];return r?suya(x,r):null;
}
async function mias(x:Lectura,{p_actor}:Fila){
 if(p_actor===null)return [];
 const rs=await ve(x,reservas,'t.customer_id=?1 and t.access_hash is not null order by t.day desc,t.created_at desc limit 50',p_actor);
 return (await Promise.all(rs.map(async r=>{const j=await suya(x,r);return j&&{...j,id:r.id};}))).filter(Boolean);
}
async function delNegocio(x:Lectura,{p_actor,p_member,p_place,p_day}:Fila){
 const p=await autoriza(x.fuera,p_actor,p_member,p_place,'read'),hoy=dia(enCr(x.ahora)),d=(p_day as string|null)??hoy,s=await ajustesDe(x,String(p.id));
 const pendientes=(await x.db.prepare(`select count(*) n from ${reservas.en} t where t.place_id=?1 and t.kind='booking' and t.status='pending' and t.day>=?2`).bind(p.id,hoy).all<{n:number}>()).results[0]!.n;
 const items=await ve(x,reservas,'t.place_id=?1 and t.day=?2 order by t.kind,t.slot_time is null,t.slot_time,t.created_at,t.id',p.id,d);
 return {placeId:p.id,slug:p.slug,name:p.name,allowed:CON_RESERVAS.includes(String(p.vertical_id)),day:d,today:hoy,settings:ajustesJson(s),pendingUpcoming:pendientes,
  items:items.map(r=>({id:r.id,kind:r.kind,reference:r.reference,day:r.day,time:horaMin(r.slot_time),partySize:r.party_size,name:r.name,phone:r.phone,email:r.email,note:r.note,status:r.status,revision:r.revision,createdAt:r.created_at}))};
}

// --- Writing
type Pedido={aid:string;rid:string;quien:string;vh:string|null;n:number;nombre:string;telefono:string|null;correo:string|null;enlace:string|null};
/** What a booking and an entry of the waitlist ask alike. */
function pide(actor:unknown,input:unknown,invalido:()=>Falla,...mas:string[]):Pedido&{input:Fila}{
 if(!esPedido(input,'actionId','reservationId','slug','partySize','name','phone','email','visitorHash','accessHash',...mas)||typeof input.partySize!=='number')throw invalido();
 const aid=uuidDe(input,'actionId'),rid=uuidDe(input,'reservationId'),n=input.partySize,nombre=limpio(input,'name'),telefono=corta(texto(input,'phone')??'')||null,correo=corta(texto(input,'email')??'').toLowerCase()||null,vh=texto(input,'visitorHash');
 if(!aid||!rid||!Number.isInteger(n)||n<1||!entre(nombre,2,80)||(!telefono&&!correo)||(telefono&&!TELEFONO.test(telefono))||(correo&&(!CORREO.test(correo)||correo.length>254)))throw invalido();
 let quien=actor as string;
 if(actor===null){if(!vh||!HEX.test(vh))throw invalido();quien=derivado(intentaUuid(`${vh.slice(0,8)}-${vh.slice(8,12)}-4${vh.slice(13,16)}-8${vh.slice(17,20)}-${vh.slice(20,32)}`)!,'reservation');}
 else if(vh!==null)throw invalido();
 const enlace=texto(input,'accessHash');if('accessHash' in input&&!HEX.test(enlace??''))throw new Falla('22023','Invalid reservation');
 return {input,aid,rid,quien,vh,n,nombre,telefono,correo,enlace};
}
const repetida=()=>new Falla('22023','Reservation id reused');
async function libre(c:Cambio,rid:string,enlace:string|null){
 if(await c.una(reservas,{id:rid}))throw repetida();
 if(enlace!==null&&await c.cuenta(reservas,'t.access_hash_h=?1',await huella(enlace)))throw repetida();
}
/** Of the same person: by its account, or by the mark of its device. */
const DE_QUIEN='(t.customer_id=?1 or t.visitor_hash=?2)';
const delDia=(c:Cambio,actor:unknown,vh:string|null)=>c.cuenta(reservas,`${DE_QUIEN} and t.created_at>?3`,actor,vh,c.hace(DIA));
const avisoDe=(correo:unknown)=>correo?'email':'sms';
async function reserva(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const invalido=()=>new Falla('22023','Invalid reservation'),q=pide(p_actor,p_input,invalido,'day','time','note'),{input,aid,n}=q;
 const d=texto(input,'day'),h=/^(\d{1,2}):(\d{2})(?::00)?$/.exec(texto(input,'time')??''),nota=corta(texto(input,'note')??'')||null;
 if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(`${d}T00:00:00Z`))||dia(Date.parse(`${d}T00:00:00Z`))!==d||!h||Number(h[1])>23||Number(h[2])>59||(nota&&(!entre(nota,1,300)||/(https?:\/\/|www\.)/i.test(nota))))throw invalido();
 const tm=`${h[1]!.padStart(2,'0')}:${h[2]}:00`;
 const antes=await recibo(c,recibos,q.quien,aid,input);if(antes!==null)return antes;
 const {p,s}=await lugarQueRecibe(c,texto(input,'slug')),ahora=enCr(c.ahora),hoy=dia(ahora);
 if(n>Number(s.party_max))throw new Falla('22023','Party too large',{hint:'dir_reservation_party'});
 if(d<hoy||d>masDias(hoy,Number(s.horizon_days))||momento(d,tm)<ahora+Number(s.min_notice_minutes)*60_000||!huecos(s).some(x=>x.weekday===semana(d)&&`${x.time}:00`===tm))throw new Falla('22023','That time is not available',{hint:'dir_reservation_slot'});
 await libre(c,q.rid,q.enlace);
 const tope=()=>new Falla('54000','Too many active reservations',{hint:'dir_reservation_cap'});
 if(await c.cuenta(reservas,`t.place_id=?3 and ${OCUPAN} and t.day>=?4 and ${DE_QUIEN}`,p_actor,q.vh,p.id,hoy)>=3)throw tope();
 if(await delDia(c,p_actor,q.vh)>=10||await c.cuenta(reservas,'t.place_id=?1 and t.created_at>?2',p.id,c.hace(DIA))>=300)throw new Falla('54000','Too many reservations',{hint:'dir_reservation_cap'});
 const [o]=await c.lee([reservas.en],['n'],`select coalesce(sum(t.party_size),0) c0 from ${reservas.en} t where t.place_id=?1 and t.day=?2 and t.slot_time=?3 and ${OCUPAN}`,p.id,d,tm);
 if(quedan(s,d,tm,Number(o!.n))<n)throw new Falla('23514','That time is full',{hint:'dir_reservation_full'});
 const r=await c.inserta(reservas,{id:q.rid,place_id:p.id,kind:'booking',reference:referencia(q.rid),day:d,slot_time:tm,party_size:n,name:q.nombre,phone:q.telefono,email:q.correo,note:nota,customer_id:p_actor,visitor_hash:p_actor===null?q.vh:null,status:'pending',access_hash:q.enlace});
 await c.inserta(pasos,{reservation_id:r.id,actor_id:p_actor,action_id:aid,action:'request',to_status:'pending'});
 await c.inserta(avisos,{reservation_id:r.id,kind:'received',channel:avisoDe(q.correo),sender:'mock',action_id:aid});
 const result={reservationId:r.id,reference:r.reference,status:r.status,day:d,time:tm.slice(0,5),partySize:n,notice:{kind:'received',channel:avisoDe(q.correo)}};
 await c.inserta(recibos,{actor_id:q.quien,action_id:aid,input,result});
 return result;
}
async function apunta(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const invalido=()=>new Falla('22023','Invalid waitlist entry'),q=pide(p_actor,p_input,invalido),{input,aid,n}=q;
 const antes=await recibo(c,recibos,q.quien,aid,input);if(antes!==null)return antes;
 const {p,s}=await lugarQueRecibe(c,texto(input,'slug')),hoy=dia(enCr(c.ahora));
 if(!s.waitlist_enabled)throw new Falla('P0002','Waitlist is off',{hint:'dir_waitlist_off'});
 if(n>Number(s.party_max))throw new Falla('22023','Party too large',{hint:'dir_reservation_party'});
 await libre(c,q.rid,q.enlace);
 const HOY="t.place_id=?3 and t.kind='waitlist' and t.day=?4";
 if(await c.cuenta(reservas,`${HOY} and t.status in('waiting','notified') and ${DE_QUIEN}`,p_actor,q.vh,p.id,hoy))throw new Falla('23505','Already on the waitlist',{hint:'dir_waitlist_exists'});
 if(await c.cuenta(reservas,"t.place_id=?1 and t.kind='waitlist' and t.day=?2",p.id,hoy)>=60||await delDia(c,p_actor,q.vh)>=10)throw new Falla('54000','Too many waitlist entries',{hint:'dir_reservation_cap'});
 const delante=await c.cuenta(reservas,"t.place_id=?1 and t.kind='waitlist' and t.day=?2 and t.status='waiting' and t.created_at<=?3",p.id,hoy,c.ahora);
 const r=await c.inserta(reservas,{id:q.rid,place_id:p.id,kind:'waitlist',reference:referencia(q.rid),day:hoy,slot_time:null,party_size:n,name:q.nombre,phone:q.telefono,email:q.correo,customer_id:p_actor,visitor_hash:p_actor===null?q.vh:null,status:'waiting',access_hash:q.enlace});
 await c.inserta(pasos,{reservation_id:r.id,actor_id:p_actor,action_id:aid,action:'join',to_status:'waiting'});
 await c.inserta(avisos,{reservation_id:r.id,kind:'received',channel:avisoDe(q.correo),sender:'mock',action_id:aid});
 const result={reservationId:r.id,reference:r.reference,status:r.status,position:delante+1,partySize:n,notice:{kind:'received',channel:avisoDe(q.correo)}};
 await c.inserta(recibos,{actor_id:q.quien,action_id:aid,input,result});
 return result;
}
/** An integer as `(p->>'x')::integer` takes it. */
const entero=(v:unknown,invalido:()=>Falla)=>{if(!Number.isInteger(v)||Math.abs(v as number)>2_147_483_647)throw invalido();return v as number;};
const cambiada=(que='Reservation changed')=>new Falla('PT409',que);
const noHay=()=>new Falla('P0002','Reservation not found');
async function cancela(c:Cambio,{p_input}:Fila):Promise<unknown>{
 const invalido=()=>new Falla('22023','Invalid cancellation');
 if(!esPedido(p_input,'actionId','accessHash','revision')||typeof p_input.revision!=='number')throw invalido();
 const aid=uuidDe(p_input,'actionId'),rev=entero(p_input.revision,invalido),enlace=texto(p_input,'accessHash');
 if(!aid||rev<1||!enlace||!HEX.test(enlace))throw invalido();
 const r=(await c.filas(reservas,{sql:'t.access_hash_h=?1',valores:[await huella(enlace)]}))[0];if(!r)throw noHay();
 const quien=derivado(String(r.id),'reservation-access'),antes=await recibo(c,recibos,quien,aid,p_input);if(antes!==null)return antes;
 if(r.revision!==rev)throw cambiada();
 if(!cancelable(r,c.ahora))throw new Falla('22023','It can no longer be cancelled',{hint:'dir_reservation_cancel_closed'});
 const p=await lugarDe(c.fuera,'id',String(r.place_id)),linea=await c.filas(pasos,{reservation_id:r.id},{orden:'t.id'});
 // Its place in the queue is counted before it leaves it: after it, it has none.
 const sigue=r.kind==='booking'?'cancelled':'left',n=await c.cambia(reservas,r,{status:sigue,revision:Number(r.revision)+1});
 const e=await c.inserta(pasos,{reservation_id:r.id,actor_id:r.customer_id,action_id:aid,action:'customer_cancel',from_status:r.status,to_status:sigue});
 await c.inserta(avisos,{reservation_id:r.id,kind:'customer_cancelled',channel:'email',sender:'mock',action_id:aid});
 const result=p&&{reference:n.reference,kind:n.kind,status:n.status,revision:n.revision,day:n.day,time:horaMin(n.slot_time),partySize:n.party_size,name:n.name,placeName:p.name,placeSlug:p.slug,position:null,canCancel:false,createdAt:n.created_at,
  timeline:[...linea,e].map(x=>({action:x.action,status:x.to_status,at:x.at})),ownerNotice:{kind:'customer_cancelled',channel:'email',placeId:n.place_id,reference:n.reference,name:n.name,day:n.day,time:horaMin(n.slot_time),partySize:n.party_size,waitlist:n.kind==='waitlist'}};
 await c.inserta(recibos,{actor_id:quien,action_id:aid,input:p_input,result});
 return result;
}
const PASOS:Record<string,{de:[string,string[]];a:string}[]>={
 confirm:[{de:['booking',['pending']],a:'confirmed'}],decline:[{de:['booking',['pending']],a:'declined'}],cancel:[{de:['booking',['pending','confirmed']],a:'cancelled'}],no_show:[{de:['booking',['confirmed']],a:'no_show'}],
 seated:[{de:['booking',['confirmed']],a:'seated'},{de:['waitlist',['waiting','notified']],a:'seated'}],notify_ready:[{de:['waitlist',['waiting','notified']],a:'notified'}],left:[{de:['waitlist',['waiting','notified']],a:'left'}],
};
const AVISA:Record<string,string>={confirm:'confirmed',decline:'declined',notify_ready:'table_ready'};
async function decideReserva(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const invalido=()=>new Falla('22023','Invalid decision');
 if(p_actor===null||!esPedido(p_input,'actionId','reservationId','revision','action')||typeof p_input.revision!=='number')throw invalido();
 const aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reservationId'),rev=entero(p_input.revision,invalido),act=texto(p_input,'action');
 if(!aid||!rid||rev<1||!act||!Object.hasOwn(PASOS,act))throw invalido();
 const quien=String(p_member??p_actor),antes=await recibo(c,recibos,quien,aid,p_input);if(antes!==null)return antes;
 const r=await c.una(reservas,{id:rid});if(!r)throw noHay();
 const p=await autoriza(c.fuera,p_actor,p_member,r.place_id,'work.write');
 if(r.revision!==rev)throw cambiada();
 const sigue=PASOS[act]!.find(x=>x.de[0]===r.kind&&x.de[1].includes(String(r.status)))?.a;
 if(!sigue)throw new Falla('22023','Not allowed from this status',{hint:'dir_reservation_transition'});
 const n=await c.cambia(reservas,r,{status:sigue,revision:Number(r.revision)+1});
 await c.inserta(pasos,{reservation_id:rid,actor_id:p_actor,member_id:p_member,action_id:aid,action:act,from_status:r.status,to_status:sigue});
 const clase=AVISA[act]??null,canal=avisoDe(n.email);
 if(clase)await c.inserta(avisos,{reservation_id:rid,kind:clase,channel:canal,sender:'mock',action_id:aid});
 const result={reservationId:rid,revision:n.revision,status:n.status,notice:clase?{kind:clase,channel:canal,to:n.email??n.phone,name:n.name,reference:n.reference,day:n.day,time:horaMin(n.slot_time),partySize:n.party_size,placeName:p.name}:null};
 await c.inserta(recibos,{actor_id:quien,action_id:aid,input:p_input,result});
 return result;
}
/** dir_reservation_slots_ok */
function huecosBien(v:unknown):v is Fila[]{
 if(!Array.isArray(v)||v.length>336)return false;
 const vistos=new Set<string>();
 for(const h of v){
  if(!esPedido(h,'weekday','time','capacity')||typeof h.weekday!=='number'||!/^[0-6]$/.test(String(h.weekday))||!/^([01][0-9]|2[0-3]):(00|15|30|45)$/.test(texto(h,'time')??'')||typeof h.capacity!=='number'||!/^[0-9]{1,3}$/.test(String(h.capacity))||h.capacity<1||h.capacity>500)return false;
  vistos.add(`${h.weekday} ${String(h.time)}`);
 }
 return vistos.size===v.length;
}
async function ajusta(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const invalido=()=>new Falla('22023','Invalid reservation settings');
 if(p_actor===null||!esPedido(p_input,'actionId','placeId','revision','enabled','waitlistEnabled','partyMax','horizonDays','minNoticeMinutes','slots')||typeof p_input.revision!=='number'||typeof p_input.enabled!=='boolean'||typeof p_input.waitlistEnabled!=='boolean'||!huecosBien(p_input.slots))throw invalido();
 const aid=uuidDe(p_input,'actionId'),pid=uuidDe(p_input,'placeId'),rev=entero(p_input.revision,invalido);
 const [personas,horizonte,aviso]=[p_input.partyMax,p_input.horizonDays,p_input.minNoticeMinutes].map(v=>{const n=entero(v,invalido);if(n<0)throw invalido();return n;}) as [number,number,number];
 if(!aid||!pid||rev<0)throw invalido();
 const quien=String(p_member??p_actor),antes=await recibo(c,recibos,quien,aid,p_input);if(antes!==null)return antes;
 const p=await autoriza(c.fuera,p_actor,p_member,pid,'work.write');
 if(!CON_RESERVAS.includes(String(p.vertical_id)))throw new Falla('22023','Reservations are for restaurants and cafés',{hint:'dir_reservations_section'});
 if(p_input.enabled&&!p_input.slots.length)throw new Falla('22023','Add at least one slot',{hint:'dir_reservations_no_slots'});
 const s=await c.una(ajustes,{place_id:pid});
 if(Number(s?.revision??0)!==rev)throw cambiada('Settings changed');
 if(personas<1||personas>30||horizonte<1||horizonte>90||aviso>2880)throw invalido();
 const datos={enabled:p_input.enabled,waitlist_enabled:p_input.waitlistEnabled,party_max:personas,horizon_days:horizonte,min_notice_minutes:aviso,slots:p_input.slots,updated_by:p_actor,member_id:p_member};
 const n=s?await c.cambia(ajustes,s,{...datos,revision:rev+1,updated_at:c.ahora}):await c.inserta(ajustes,{place_id:pid,...datos});
 await c.inserta(historial,{place_id:pid,revision:n.revision,snapshot:ajustesJson(n),actor_id:p_actor,member_id:p_member,action_id:aid});
 const result={...ajustesJson(n),placeId:pid};
 await c.inserta(recibos,{actor_id:quien,action_id:aid,input:p_input,result});
 return result;
}
/** dir_reservation_receipt_without_person */
function sinContacto(v:unknown):unknown{
 if(typeof v!=='object'||v===null||Array.isArray(v))return v;
 const o=Object.fromEntries(Object.entries(v).filter(([k])=>!['name','phone','email','note','accessHash','visitorHash'].includes(k)));
 for(const k of ['notice','ownerNotice']){const x=o[k];if(typeof x==='object'&&x&&!Array.isArray(x))o[k]=Object.fromEntries(Object.entries(x).filter(([y])=>y!=='name'&&y!=='to'));}
 return o;
}

const lee=(args:string,lee:(x:Lectura,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:['service_role'] as const,copias:['dir_places','dir_verticals'],lee});
const escribe=(args:string,escribe:(c:Cambio,a:Fila,antes:unknown)=>Promise<unknown>)=>({args:argumentos(args),pueden:['service_role'] as const,copias:['dir_places','dir_verticals'],escribe});
export const reservasArea:Area={
 nombre:'reservas',tablas:[ajustes,historial,reservas,pasos,avisos,recibos],
 funciones:{
  dir_reservation_request:escribe('p_actor:uuid p_input:json',reserva),
  dir_waitlist_join:escribe('p_actor:uuid p_input:json',apunta),
  dir_reservation_customer_cancel:escribe('p_input:json',cancela),
  dir_reservation_decide:escribe('p_actor:uuid p_member:uuid p_input:json',decideReserva),
  dir_reservation_settings_mutate:escribe('p_actor:uuid p_member:uuid p_input:json',ajusta),
  dir_reservation_availability:lee('p_slug:texto p_day:dia',disponibles),
  dir_reservation_public_config:lee('p_slug:texto',configuracion),
  dir_reservation_by_access:lee('p_access_hash:texto',porEnlace),
  dir_reservation_mine:lee('p_actor:uuid',mias),
  dir_reservation_owner_read:lee('p_actor:uuid p_member:uuid p_place:uuid p_day:dia?',delNegocio),
 },
 // dir_records_end_with_account (815): what was still ahead is cancelled, and what says who it was goes away, also from the receipts.
 olvida:async(c,persona)=>{
  const suyas=await c.filas(reservas,{customer_id:persona}),ids=JSON.stringify(suyas.map(r=>r.id));
  const linea=suyas.length?await c.filas(pasos,{sql:'t.reservation_id in(select value from json_each(?1))',valores:[ids]}):[];
  const de=new Map<string,{actor_id:string;action_id:string}>();
  for(const e of linea)for(const quien of [e.member_id??e.actor_id,derivado(String(e.reservation_id),'reservation-access')])if(quien!=null)de.set(`${String(quien)} ${String(e.action_id)}`,{actor_id:String(quien),action_id:String(e.action_id)});
  const otros=await c.filas(recibos,{sql:"t.actor_id=?1 or (t.actor_id,t.action_id) in(select value->>'actor_id',value->>'action_id' from json_each(?2))",valores:[persona,JSON.stringify([...de.values()])]});
  for(const r of suyas){
   const fin=cancelable(r,c.ahora)?r.kind==='booking'?'cancelled':'left':null;
   if(fin)await c.inserta(pasos,{reservation_id:r.id,action_id:crypto.randomUUID(),action:'customer_cancel',from_status:r.status,to_status:fin});
   await c.cambia(reservas,r,{status:fin??r.status,name:NADIE,phone:null,email:null,note:null,access_hash:null,revision:Number(r.revision)+1});
  }
  for(const f of otros){const n={input:sinContacto(f.input),result:sinContacto(f.result)};if(canonica(n.input)!==canonica(f.input)||canonica(n.result)!==canonica(f.result))await c.cambia(recibos,f,n);}
 },
};
