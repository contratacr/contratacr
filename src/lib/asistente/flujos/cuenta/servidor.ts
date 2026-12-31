import {l,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import type {ToolContext} from '@/lib/asistente/types';
import type {WorkBlock} from '@/lib/work-hours';

/** What the account flows read and write. Everything goes through the session of the person (RLS) or through the route of the
 *  screen; the tests replace this object. */
export type Servicio={id?:string;name?:string;category?:string;active?:boolean;priceAmount?:number;priceType?:string;price?:string;years?:number;months?:number;startedAt?:string;description?:string;[k:string]:unknown};
export type Ficha={id:string;professions:string[];services:Servicio[];ubicacion:Record<string,unknown>};
export type Horario={revision:number;weekly:WorkBlock[];closedDates:string[];specialHours?:unknown};
export type SolicitudVista={id:string;titulo:string;lugar:string|null;suya:boolean;abierta:boolean;recibePropuestas:boolean;propia:'pending'|'otra'|null};
export type Favorito={nombre:string;guardado:boolean;id:string;suyo?:boolean;snapshot?:Record<string,unknown>};
export type Cosa='perfil'|'promocion'|'empleo'|'solicitud'|'negocio';
const COLUMNAS='id, professions, category_id, services, workplaces, coverage_areas, coverage_country, videoconsulta, provincia_id, canton_id';
const LISTA='Quiero ir',ESTADO='He estado'; // the two reserved lists of a business (lists-client.ts)
type Listas={items?:{listId:string;name:string;revision:number;hasPlace:boolean|null}[]};

const fichas=new WeakMap<ToolContext,Promise<Ficha|null>>(),solicitudes=new WeakMap<ToolContext,Promise<SolicitudVista|null>>(),guardados=new WeakMap<ToolContext,Promise<Favorito|null>>();
/** One read per message: the engine asks for the same thing several times in a turn. */
function una<T>(m:WeakMap<ToolContext,Promise<T>>,ctx:ToolContext,leer:()=>Promise<T>):Promise<T>{let p=m.get(ctx);if(!p){p=leer();m.set(ctx,p);}return p;}

export const cuenta={
 ficha:(ctx:ToolContext)=>una(fichas,ctx,async():Promise<Ficha|null>=>{
  if(!ctx.user)return null;
  const {data}=await (await servidor.db()).from('professionals').select(COLUMNAS).eq('profile_id',ctx.user.id).maybeSingle();
  if(!data?.id)return null;
  const professions=(Array.isArray(data.professions)&&data.professions.length?data.professions:[data.category_id]).filter((x:unknown):x is string=>typeof x==='string'&&!!x);
  return {id:data.id,professions,services:Array.isArray(data.services)?data.services.filter((x:unknown)=>x&&typeof x==='object'):[],ubicacion:data};
 }),
 async guardarFicha(id:string,cambios:Record<string,unknown>,ctx:ToolContext):Promise<boolean>{
  const {error}=await (await servidor.db()).from('professionals').update(cambios).eq('id',id);
  fichas.delete(ctx);if(!error)await servidor.refrescarPerfiles();
  return !error;
 },
 async horario(ctx:ToolContext):Promise<Horario|null>{
  const r=await servidor.consulta(async()=>(await import('@/app/api/horario-de-atencion/route')).GET,'/api/horario-de-atencion',ctx);
  return r.ok&&r.data.available===true?{revision:Number(r.data.revision)||0,weekly:r.data.weekly as WorkBlock[],closedDates:r.data.closedDates as string[],...(r.data.specialAvailable?{specialHours:r.data.specialHours}:{})}:null;
 },
 guardarHorario:(h:Horario,ctx:ToolContext)=>servidor.ruta(async()=>(await import('@/app/api/horario-de-atencion/route')).POST,'/api/horario-de-atencion',h,ctx),
 /** The request as this person may see it: on the board, or sent to them. */
 solicitud:(tramo:string,ctx:ToolContext)=>una(solicitudes,ctx,async():Promise<SolicitudVista|null>=>{
  const [{cargarProyectosPublicosConAutor,cargarProyectoParaProfesional},{loadOwnProposal,loadProjectExtras}]=await Promise.all([import('@/lib/queries/proyectos-publicos'),import('@/lib/projects/proposals-server')]);
  const p=(await cargarProyectosPublicosConAutor(1,ctx.locale,0,tramo))[0]??(ctx.user?await cargarProyectoParaProfesional(tramo,ctx.user.id):null);
  const mas=p?await loadProjectExtras(p.id):null;if(!p||!mas)return null;
  const propia=ctx.user?(await loadOwnProposal(p.id,ctx.user.id)).proposal:null;
  return {id:p.id,titulo:p.title,lugar:p.location_label??null,suya:!!ctx.user&&mas.clientId===ctx.user.id,abierta:mas.status==='open',recibePropuestas:mas.contactMode==='proposals',propia:propia?propia.status==='pending'?'pending' as const:'otra' as const:null};
 }),
 favorito:(cosa:Cosa,tramo:string,ctx:ToolContext)=>una(guardados,ctx,async():Promise<Favorito|null>=>{
  const db=await servidor.db();
  if(cosa==='perfil'){
   const {fichaEnCache}=await import('@/lib/queries/professionals');
   const p=await fichaEnCache(tramo);if(!p)return null;
   const enD1=await enLaCopia(ctx,(m,uid)=>m.profesionalGuardado(uid,p.id));
   const {data}=enD1!==null?{data:enD1}:ctx.user?await db.from('saved_professionals').select('professional_id').eq('client_id',ctx.user.id).eq('professional_id',p.id).maybeSingle():{data:null};
   return {id:p.id,nombre:p.businessName||p.fullName,guardado:!!data,suyo:!!ctx.user&&p.profileId===ctx.user.id,
    snapshot:{id:p.id,profileId:p.profileId,slug:p.slug,fullName:p.fullName,businessName:p.businessName,avatarUrl:p.avatarUrl??undefined,categoryIcon:p.categoryIcon,categoryId:p.categoryId,provinceName:p.provinceName,cantonName:p.cantonName,ratingAvg:p.ratingAvg,reviewCount:p.reviewCount,hourlyRate:p.hourlyRate,isVerified:p.verificationStatus==='verified',videoconsulta:p.videoconsulta,coverage:p.coverage}};
  }
  if(cosa==='negocio'){
   const {createAdminClient}=await import('@/lib/supabase/admin'),{readBusiness}=await import('@/lib/directory/d1/business');
   const p=(await readBusiness(createAdminClient()).rpc('dir_place_public',{p_slug:tramo})).data as {name?:string}|null;if(!p?.name)return null;
   const r=ctx.user?await servidor.consulta(async()=>(await import('@/app/api/listas/route')).GET,`/api/listas?slug=${encodeURIComponent(tramo)}`,ctx):null;
   return {id:tramo,nombre:p.name,guardado:!!(r?.data as Listas|undefined)?.items?.some(x=>x.name!==ESTADO&&x.hasPlace)};
  }
  const {claveDeTramo,rangoDePrefijo}=await import('@/lib/marketplace-url');
  let id='',nombre='',snapshot:Record<string,unknown>={};
  if(cosa==='solicitud'){
   const {cargarProyectosPublicosConAutor}=await import('@/lib/queries/proyectos-publicos');
   const p=(await cargarProyectosPublicosConAutor(1,ctx.locale,0,tramo))[0];if(!p)return null;
   id=p.id;nombre=p.title;snapshot={title:p.title,location_label:p.location_label,employer_name:p.client_name};
  }else{
   const clave=claveDeTramo(tramo);if(!clave.id&&!clave.prefijo)return null;
   // Named columns: a session cannot read the whole row of these two tables (publication-columns.ts).
   const {JOB_COLUMNS,OFFER_COLUMNS}=await import('@/lib/marketplace/publication-columns');
   const q=db.from(cosa==='empleo'?'job_posts':'professional_offers').select(cosa==='empleo'?JOB_COLUMNS:OFFER_COLUMNS).eq('status','published'),rango=clave.prefijo?rangoDePrefijo(clave.prefijo):null;
   const {data}=await (rango?q.gte('id',rango.desde).lte('id',rango.hasta):q.eq('id',clave.id)).limit(1);
   const f=data?.[0] as unknown as (import('@/lib/jobs').JobPost&import('@/lib/offers').ProfessionalOffer)|undefined;if(!f)return null;
   const {data:dueno}=await db.from('professionals').select('slug, business_name, is_banned, profiles(full_name, avatar_url, is_disabled)').eq('id',f.employer_id??f.professional_id).maybeSingle();
   if((await import('@/lib/jobs/empleador')).autorNoDisponible({professionals:dueno}))return null;
   const perfil=Array.isArray(dueno?.profiles)?dueno.profiles[0]:dueno?.profiles,quien=dueno?.business_name?.trim()||perfil?.full_name||null;
   id=f.id;nombre=f.title;
   if(cosa==='empleo'){
    const {formatJobSalary}=await import('@/lib/jobs');
    snapshot={title:f.title,employer_name:quien,employer_slug:dueno?.slug??null,employer_avatar_url:perfil?.avatar_url??null,location_label:f.location_label,salary:formatJobSalary(f,ctx.locale),workplace_type:f.workplace_type,employment_type:f.employment_type,created_at:f.created_at};
   }else{
    const {offerSaveSnapshot}=await import('@/lib/offer-snapshot');
    snapshot=offerSaveSnapshot({...f,image_urls:f.image_urls??[],professional_name:quien,professional_slug:dueno?.slug??null,professional_avatar_url:perfil?.avatar_url??null},ctx.locale);
   }
  }
  const tipo=TIPO[cosa];
  const enD1=await enLaCopia(ctx,async(m,uid)=>{const r=await m.cualesGuardados(uid,[id]);return r&&r.has(`${tipo}:${id}`);});
  const {data}=enD1!==null?{data:enD1}:ctx.user?await db.from('saved_items').select('id').eq('user_id',ctx.user.id).eq('item_type',tipo).eq('item_id',id).maybeSingle():{data:null};
  return {id,nombre,guardado:!!data,snapshot:{...snapshot,id,type:tipo}};
 }),
 /** The same rows as the «Guardar» button of each screen. */
 async guardarFavorito(cosa:Cosa,f:Favorito,guardar:boolean,ctx:ToolContext):Promise<boolean>{
  const uid=ctx.user!.id;guardados.delete(ctx);
  if(cosa==='negocio'){
   const leer=async()=>(await servidor.consulta(async()=>(await import('@/app/api/listas/route')).GET,`/api/listas?slug=${encodeURIComponent(f.id)}`,ctx)).data as Listas;
   const cambia=(body:Record<string,unknown>)=>servidor.ruta(async()=>(await import('@/app/api/listas/route')).POST,'/api/listas',{...body,actionId:crypto.randomUUID()},ctx);
   let {items}=await leer();if(!items)return false;
   if(guardar){
    if(!items.some(x=>x.name===LISTA)){if(!(await cambia({action:'create',listId:crypto.randomUUID(),name:LISTA})).ok)return false;items=(await leer()).items??[];}
    const x=items.find(y=>y.name===LISTA);return !!x&&(!!x.hasPlace||(await cambia({action:'add',listId:x.listId,revision:x.revision,slug:f.id})).ok);
   }
   for(const x of items)if(x.name!==ESTADO&&x.hasPlace&&!(await cambia({action:'remove',listId:x.listId,revision:x.revision,slug:f.id})).ok)return false;
   return true;
  }
  const {areaWrite,writeLed}=await import('@/lib/data-d1');
  // D1 saves first (docs/infra/escrituras-d1.md): through the route of the button, which checks the account and everything else.
  if(areaWrite('favoritos')){
   const item={tipo:cosa==='perfil'?'':TIPO[cosa],id:f.id,snapshot:f.snapshot??{}},cuerpo=cosa!=='perfil'?{item}:guardar?{profesionales:[{id:f.id,snapshot:item.snapshot}]}:{profesional:f.id};
   return (await servidor.ruta(async()=>{const r=await import('@/app/api/saved/route');return guardar?r.POST:r.DELETE;},'/api/saved',cuerpo,ctx)).ok;
  }
  const db=await servidor.db();
  const {error}=await writeLed('favoritos',uid,null,async()=>cosa==='perfil'
   ?guardar?await db.from('saved_professionals').upsert({client_id:uid,professional_id:f.id,snapshot:f.snapshot},{onConflict:'client_id,professional_id'}):await db.from('saved_professionals').delete().eq('client_id',uid).eq('professional_id',f.id)
   :guardar?await db.from('saved_items').upsert({user_id:uid,item_type:TIPO[cosa],item_id:f.id,snapshot:f.snapshot},{onConflict:'user_id,item_type,item_id'}):await db.from('saved_items').delete().eq('user_id',uid).eq('item_type',TIPO[cosa]).eq('item_id',f.id));
  return !error;
 },
};
/** «Already saved?» while D1 saves first: the database may be a moment behind. Null: ask it, as always. */
async function enLaCopia(ctx:ToolContext,leer:(m:typeof import('@/lib/saved/copia'),userId:string)=>Promise<boolean|null>):Promise<boolean|null>{
 return ctx.user&&(await import('@/lib/data-d1')).areaWrite('favoritos')?leer(await import('@/lib/saved/copia'),ctx.user.id):null;
}
const TIPO:Record<Exclude<Cosa,'perfil'|'negocio'>,string>={promocion:'offer',empleo:'job',solicitud:'project'};

/** «Quiero…», «¿cómo…?»: what may come before the verb of a request. */
export const PIDE='^(?:(?:mae|diay) )?(?:por favor |please )?(?:(?:quiero|quisiera|necesito|deseo|ayudeme a|como (?:(?:puedo|hago para|le hago para|hago|se puede) )?|me gustaria|i want to|i need to|i would like to|help me|how (?:do|can) i|can you) ?)?';
/** Only articles between the verb and what it changes: «cambiar llantas a buen precio» is not about the own price. */
export const LO=' ?(?:(?:el|los|la|las|un|una|otro|otra|nuevo|nueva|mi|mis|my|the|a|an|another|new) )*';
/** These change the professional's own profile: they need the account from the first question. */
export async function soloConPerfil(ctx:ToolContext):Promise<{text:string;href:string;ctaLabel:string}|null>{
 const p=prefijo(ctx);
 if(!ctx.user)return {text:l(ctx,'Para cambiar los datos de su perfil, primero inicie sesión. Después lo hacemos aquí mismo.','To change your profile details, sign in first. Then we do it right here.'),href:`${p}/login?redirect=${encodeURIComponent(`${p}/asistente`)}`,ctaLabel:l(ctx,'Iniciar sesión','Sign in')};
 if(!await cuenta.ficha(ctx))return {text:l(ctx,'Su cuenta todavía no tiene un perfil para ofrecer servicios. Crearlo es gratis.','Your account does not have a profile to offer services yet. Creating it is free.'),href:`${p}/registro/profesional`,ctaLabel:l(ctx,'Crear mi perfil','Create my profile')};
 return null;
}
export const NO_GUARDO=(ctx:ToolContext)=>l(ctx,'No se pudo guardar. Inténtelo de nuevo.','It could not be saved. Try again.');
