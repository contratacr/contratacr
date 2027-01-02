import type {Cambio} from '../decidir';
import {Detenida,Falla} from '../errores';
import {argumentos,columnas,type Area,type Fila,type Tabla} from '../tipos';

// Who may not publish now and what moderation took down (docs/infra/moderacion-en-d1.md). The decision, its reason and its history are in Supabase; here there is only a mark for each person or
// publication, so that what is saved here looks at it in the same step. Migration 993 has the other side of each function.
//  · `que`: which one it is, whole (restrict:7, state:paused), so that it can be ended later.
//  · A decision begins here, is saved in Supabase, and ends here. In between `accion` is its number: it counts as restricted or taken down, and nobody begins a different one.
//  · What is of this file is written only by `empieza` and `termina`; not even the site does it by hand.

const CLASES:Record<string,{tabla:string;area:string}>={project:{tabla:'projects',area:'solicitudes'},job:{tabla:'job_posts',area:'empleos'},offer:{tabla:'professional_offers',area:'promociones'},review:{tabla:'reviews',area:'resenas_pro'}};
const QUE=/^(?:hide|restore|restrict:[1-9]\d?|unrestrict|state:[a-z_]{2,20})$/;
export const marcas:Tabla={permisos:{service_role:{select:true}},
 nombre:'moderation_marks',en:'datos_moderation_marks',clave:['kind','id'],columnas:columnas('kind:texto id:uuid retenida:si hasta:hora? accion:uuid? que:texto? estado:json? at:hora'),pone:{retenida:()=>false,at:x=>x.ahora},
 revisa:f=>!['project','job','offer','professional','account','review'].includes(String(f.kind))?'moderation_marks_kind_check':(f.accion===null)!==(f.que===null)?'moderation_marks_check':null,
};
/** Where an area is, read again in the step that saves. */
export const donde=(c:Cambio,area:string)=>c.lee(['datos_areas'],['estado'],'select estado c0 from datos_areas where area=?1',area).then(r=>String(r[0]?.estado??'base'));

/** Whether the marks can be looked at in this decision. Without knowing, nothing is saved. Not while moderation itself writes: it is the one that takes down and gives back. */
async function mira(c:Cambio):Promise<boolean>{
 if(c.marcas.has('moderacion'))return false;
 if(!['d1','volviendo'].includes(await donde(c,'moderacion')))throw new Detenida('Nobody knows here who may not publish');
 return true;
}
export async function restringido(c:Cambio,persona:string):Promise<boolean>{
 const m=await mira(c)?await c.una(marcas,{kind:'account',id:persona}):null;
 return !!m&&(String(m.que).startsWith('restrict:')||(m.hasta!==null&&Date.parse(String(m.hasta))>c.ms));
}
/** Taken down, or on the way of being it or of being given back. */
export const retirado=async(c:Cambio,kind:string,id:string):Promise<boolean>=>await mira(c)&&!!await c.una(marcas,{kind,id});

/** For `antes` of what a person publishes, as enforce_moderation_write (261, 775). It is read again in the step that saves: a restriction that enters in between stops it. Without knowing, nothing is saved. */
export async function sinSancion(c:Cambio,{persona,kind,id}:{persona?:string|null;kind?:string;id?:string}):Promise<void>{
 if(!await mira(c))return;
 if(persona&&await restringido(c,persona))throw new Falla('42501','Cuenta restringida temporalmente; consulta soporte.');
 if(kind&&id&&await retirado(c,kind,id))throw new Falla('42501','Contenido retirado por moderación; solicita revisión en soporte.');
}

/** The publication, when it is saved here. Its area on the way: nobody decides about it. */
async function publicacion(c:Cambio,kind:string,id:string):Promise<{t:Tabla;fila:Fila|null}|null>{
 const k=CLASES[kind],t=k&&c.busca(k.tabla);if(!k||!t)return null;const e=await donde(c,k.area);if(e==='base')return null;if(e!=='d1')throw new Detenida();
 return {t,fila:await c.una(t,{id})};
}
/** What Supabase has to know of it: never what it says. */
const deElla=(f:Fila):Fila=>Object.fromEntries(['status','allow_direct_contact','moderation_status','client_id','professional_id','employer_id','employer_profile_id'].filter(k=>Object.hasOwn(f,k)).map(k=>[k,f[k]]));
const pone=async(c:Cambio,p:{t:Tabla;fila:Fila|null},parche:Fila)=>{c.marcas.add('moderacion');if(p.fila)await c.cambia(p.t,p.fila,parche);};
const escondida=(kind:string):Fila=>kind==='project'?{allow_direct_contact:false}:kind==='review'?{moderation_status:'hidden'}:{status:'paused'};
/** What it had, to give it back. */
const deVuelta=(kind:string,estado:Fila):Fila=>kind==='project'?{allow_direct_contact:estado.allow_direct_contact===true}:kind==='review'?{moderation_status:estado.moderation_status??'published'}:{status:estado.status};
/** Who decided about a review, when and why is also in its row (170): Supabase answers it from its line of history, and it goes with the row. */
const firmada=(e:Fila):Fila=>({moderation_reason:e.moderation_reason,moderated_at:e.moderated_at,moderated_by:e.moderated_by});
const mal=()=>new Falla('22023','Invalid moderation');

/** Begins, or goes on with the same one that was left halfway: then its number is the first one. What is taken down stops being seen from here on. */
async function empieza(c:Cambio,{p_kind,p_id,p_que,p_action_id}:Fila):Promise<unknown>{
 const kind=String(p_kind),que=String(p_que),cuenta=kind==='account',estado_de=/^state:(.+)$/.exec(que)?.[1];
 if(!p_id||!p_action_id||!QUE.test(que)||(kind!=='professional'&&!cuenta&&!Object.hasOwn(CLASES,kind))||cuenta!==/restrict(?::|$)/.test(que)||(estado_de&&!['job','offer'].includes(kind)))throw mal();
 const m=await c.una(marcas,{kind,id:p_id});
 if(m?.accion&&m.que!==que)throw new Falla('PT409','Another decision about this is halfway',{hint:String(m.que)});
 const p=await publicacion(c,kind,String(p_id));
 // A change of status of what is in Supabase is all of Supabase.
 if(estado_de&&!p)return {aqui:false,accion:null,estado:null};
 if(m?.accion&&(m.estado!==null||!p))return {aqui:!!p,accion:m.accion,estado:m.estado};
 if(!m?.accion){
  if(p&&!p.fila)throw new Falla('P0002','no data found');
  if(que==='hide'&&m?.retenida)throw new Falla('P0001','Ya retirado por moderación');if(estado_de&&m?.retenida)throw new Falla('42501','insufficient_privilege');
 }
 const estado=p?.fila?deElla(p.fila):null,accion=m?.accion??p_action_id,mas={accion,que,estado,at:c.ahora};
 // Hidden before anything else: whatever stops it from here on leaves it hidden. What is going to be published waits for the end.
 if(p&&(que==='hide'||(estado_de&&estado_de!=='published')))await pone(c,p,estado_de?{status:estado_de}:escondida(kind));
 if(m)await c.cambia(marcas,m,mas);else await c.inserta(marcas,{kind,id:p_id,...mas});
 return {aqui:!!p,accion,estado};
}
/** Supabase has it (`p_ok`), or has said for certain that it does not take it: then it is left as it was. Twice, the second does nothing. */
async function termina(c:Cambio,{p_kind,p_id,p_action_id,p_ok,p_hasta,p_estado,p_actor}:Fila):Promise<unknown>{
 const kind=String(p_kind),m=await c.una(marcas,{kind,id:p_id});if(!m||m.accion===null||m.accion!==p_action_id)return {ya:true};
 const que=String(m.que),p=await publicacion(c,kind,String(p_id)),nuevo=/^state:(.+)$/.exec(que)?.[1],limita=que.startsWith('restrict:'),estado=m.estado as Fila|null,libre={accion:null,que:null,estado:null,at:c.ahora};
 if(p_ok===null||(p_ok&&limita&&p_hasta===null)||(p_ok&&p&&(que==='restore'||(kind==='review'&&que==='hide'))&&!p_estado))throw mal();
 if(p?.fila){
  if(p_ok&&que==='restore')await pone(c,p,{...deVuelta(kind,p_estado as Fila),...kind==='review'?firmada(p_estado as Fila):{}});
  else if(p_ok&&kind==='review'&&que==='hide')await pone(c,p,firmada(p_estado as Fila));
  // The first time that the job of a client is approved (775).
  else if(p_ok&&nuevo==='published')await pone(c,p,{status:nuevo,...kind==='job'&&p.fila.employer_profile_id?{approved_at:p.fila.approved_at??c.ahora,approved_by:p.fila.approved_by??p_actor,review_note:null}:{}});
  else if(!p_ok&&estado&&(que==='hide'||(nuevo&&nuevo!=='published')))await pone(c,p,deVuelta(kind,estado));
 }
 const queda=que==='hide'?p_ok:que==='restore'?!p_ok&&m.retenida===true:limita?!!p_ok||m.hasta!==null:que==='unrestrict'?!p_ok&&m.hasta!==null:false;
 if(queda)await c.cambia(marcas,m,{...libre,retenida:kind!=='account',...limita&&p_ok?{hasta:p_hasta}:{}});else await c.borra(marcas,m);
 return {ya:false};
}
export const moderacion:Area={
 nombre:'moderacion',tablas:[marcas],
 funciones:{
  moderation_begin:{args:argumentos('p_kind:texto p_id:uuid p_que:texto p_action_id:uuid'),pueden:['service_role'],escribe:empieza},
  moderation_finish:{args:argumentos('p_kind:texto p_id:uuid p_action_id:uuid p_ok:si p_hasta:hora? p_estado:json? p_actor:uuid?'),pueden:['service_role'],escribe:termina},
 },
 olvida:async(c,persona)=>{const m=await c.una(marcas,{kind:'account',id:persona});if(m)await c.borra(marcas,m);},
};
