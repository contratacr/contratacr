import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import type {ToolContext} from '@/lib/asistente/types';
import {l,SESION,SIN_PERFIL,colones,montos,prefijo,resolverLugar,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Preparar una oferta de empleo. apply() publica con el MISMO código del formulario (POST /api/jobs/posts):
 * - Un profesional publica como profesional (employer_id): sale publicada y avisa a quienes hacen ese oficio.
 * - Un cliente publica con su perfil de empleador (migración 775): queda en `pending_review` y no sale en público hasta
 *   que un administrador la aprueba (la base también lo exige). La tarjeta lo dice antes de confirmar.
 * Para un cliente la ruta pide el nombre de quien contrata y un WhatsApp: si no los dijo, se toman de su cuenta
 * (perfil de empleador o perfil), y si no hay, se le pregunta.
 */
const JORNADAS={full_time:'Tiempo completo',part_time:'Medio tiempo',contract:'Por contrato',temporary:'Temporal',internship:'Pasantía'} as const;
const MODALIDADES={onsite:'Presencial',hybrid:'Híbrido',remote:'Remoto'} as const;
const PERIODOS={hourly:'por hora',biweekly:'por quincena',monthly:'por mes',annual:'por año',project:'por proyecto'} as const;
const EN={
 JORNADAS:{full_time:'Full time',part_time:'Part time',contract:'Contract',temporary:'Temporary',internship:'Internship'} satisfies Record<keyof typeof JORNADAS,string>,
 MODALIDADES:{onsite:'On site',hybrid:'Hybrid',remote:'Remote'} satisfies Record<keyof typeof MODALIDADES,string>,
 PERIODOS:{hourly:'per hour',biweekly:'every two weeks',monthly:'per month',annual:'per year',project:'per project'} satisfies Record<keyof typeof PERIODOS,string>,
};
const opcion=<T extends Record<string,string>>(o:T)=>texto(20).pipe(z.enum(['',...Object.keys(o)] as [string,...string[]]).catch(''));

const input=z.object({
 puesto:textoObligatorio(120),
 lugar:texto(200),
 detalle:texto(5000),
 jornada:opcion(JORNADAS),
 modalidad:opcion(MODALIDADES),
 salario:texto(120),
 periodo:opcion(PERIODOS),
 contratante:texto(120),
 whatsapp:texto(30),
});
type Entrada=z.infer<typeof input>;
const soloDigitos=(v:string)=>v.replace(/[^\d+]/g,'').slice(0,20);

/** Datos de la cuenta para un cliente (solo con la sesión real; en pruebas no hay petición y no se lee nada). */
async function deLaCuenta(ctx:ToolContext):Promise<{nombre:string;whatsapp:string}>{
 if(!ctx.req||!ctx.user)return {nombre:'',whatsapp:''};
 try{
  const db=await servidor.db();
  const [{data:emp},{data:perfil}]=await Promise.all([db.rpc('my_employer_profile'),db.from('profiles').select('full_name, phone').eq('id',ctx.user.id).maybeSingle()]);
  const e=Array.isArray(emp)?emp[0]:emp;
  return {nombre:String(e?.display_name??perfil?.full_name??'').trim(),whatsapp:soloDigitos(String(e?.whatsapp??perfil?.phone??''))};
 }catch{return {nombre:'',whatsapp:''};}
}

type Listo={ok:true;body:Record<string,unknown>;fields:{label:string;value:string}[];input:Entrada};
async function preparar(i:Entrada,ctx:ToolContext):Promise<Listo|{ok:false;pregunta:string}>{
 const no=(pregunta:string)=>({ok:false as const,pregunta});
 if(i.puesto.length<3)return no(l(ctx,'¿Cómo se llama el puesto?','What is the position called?'));
 const modalidad=(i.modalidad||'onsite') as keyof typeof MODALIDADES;
 let lugarTexto='';
 if(modalidad!=='remote'){
  if(!i.lugar)return no(l(ctx,'¿En qué cantón o provincia es el trabajo?','In which canton or province is the job?'));
  const lugar=await resolverLugar(i.lugar);
  if(!lugar)return no(l(ctx,`No encontré "${i.lugar}". ¿En qué cantón o provincia de Costa Rica es el trabajo?`,`I could not find "${i.lugar}". In which canton or province of Costa Rica is the job?`));
  lugarTexto=lugar.etiqueta;
 }
 const descripcion=i.detalle.trim();
 if(descripcion.length<30)return no(l(ctx,'Cuénteme un poco más del puesto: qué tareas tiene, el horario y qué requisitos pide.','Tell me a bit more about the position: its tasks, the hours and the requirements.'));
 const [a,b]=montos(i.salario);
 const salarioMin=a&&b?Math.min(a,b):a??null,salarioMax=a&&b?Math.max(a,b):null;
 const periodo=(i.periodo||'monthly') as keyof typeof PERIODOS;
 const jornada=(i.jornada||'full_time') as keyof typeof JORNADAS;
 const esPro=!!ctx.user?.isProfessional;
 let contratante=i.contratante.replace(/\s+/g,' ').trim(),whatsapp=soloDigitos(i.whatsapp);
 if(!esPro&&(!contratante||whatsapp.replace(/\D/g,'').length<8)){
  const cuenta=await deLaCuenta(ctx);
  contratante||=cuenta.nombre;if(whatsapp.replace(/\D/g,'').length<8)whatsapp=cuenta.whatsapp;
 }
 if(!esPro&&contratante.length<2)return no(l(ctx,'¿A nombre de quién se publica la oferta? Puede ser su nombre o el de su negocio.','Under which name should the job be posted? It can be your name or the name of your business.'));
 if(!esPro&&whatsapp.replace(/\D/g,'').length<8)return no(l(ctx,'¿A qué número de WhatsApp le pueden escribir las personas interesadas?','Which WhatsApp number can interested people write to?'));
 const salarioTexto=salarioMin?`${colones(salarioMin)}${salarioMax?` ${l(ctx,'a','to')} ${colones(salarioMax)}`:''} ${l(ctx,PERIODOS[periodo],EN.PERIODOS[periodo])}`:'';
 return {
  ok:true,
  input:{...i,contratante,whatsapp},
  body:{
   title:i.puesto,description:descripcion,responsibilities:[],requirements:[],benefits:[],
   employment_type:jornada,experience_level:'any',workplace_type:modalidad,location_label:lugarTexto,
   salary_min:salarioMin,salary_max:salarioMax,salary_period:periodo,currency:'CRC',show_salary:!!salarioMin,
   openings:1,application_deadline:null,status:'published',
   ...(esPro?{}:{employer_name:contratante,contact_whatsapp:whatsapp}),
  },
  fields:[
   {label:l(ctx,'Puesto','Position'),value:i.puesto},
   ...(esPro?[]:[{label:l(ctx,'Publica','Posted by'),value:contratante},{label:l(ctx,'WhatsApp de contacto','Contact WhatsApp'),value:whatsapp}]),
   {label:l(ctx,'Lugar','Location'),value:modalidad==='remote'?l(ctx,'Remoto','Remote'):`${lugarTexto} (${l(ctx,MODALIDADES[modalidad],EN.MODALIDADES[modalidad])})`},
   {label:l(ctx,'Jornada','Hours'),value:l(ctx,JORNADAS[jornada],EN.JORNADAS[jornada])},
   {label:l(ctx,'Salario','Salary'),value:salarioTexto||l(ctx,'Sin indicar','Not stated')},
   {label:l(ctx,'Descripción','Description'),value:descripcion},
   {label:l(ctx,'Al confirmar','When you confirm'),value:esPro
    ?l(ctx,'Se publica en Empleos de inmediato y les avisa a quienes trabajan en ese oficio.','It is posted in Jobs right away, and people in that trade are notified.')
    :l(ctx,'Queda en revisión: el equipo de ContrataCR la revisa y, cuando la aprueba, sale publicada en Empleos. Le avisaremos.','It goes to review: the ContrataCR team checks it and, once approved, it appears in Jobs. We will notify you.')},
  ],
 };
}

export default defineTool({
 name:'publicar_empleo',
 group:'crear',
 description:'Preparar una oferta de empleo (puesto, lugar, jornada, salario y descripción). La de una cuenta de cliente pasa por revisión del equipo antes de publicarse.',
 parameters:params({
  puesto:'Nombre del puesto (por ejemplo «Salonera», «Ayudante de construcción»).',
  lugar:'Cantón o provincia tal como lo dijo; texto vacío si no lo dijo o si es remoto.',
  detalle:'Descripción del puesto redactada de forma clara y profesional, solo con lo que dijo la persona: tareas, horario, requisitos y beneficios. Sin inventar nada. Mínimo dos oraciones.',
  jornada:{description:'Tipo de jornada; texto vacío si no lo dijo.',enum:['',...Object.keys(JORNADAS)]},
  modalidad:{description:'Presencial, híbrido o remoto; texto vacío si no lo dijo.',enum:['',...Object.keys(MODALIDADES)]},
  salario:'Salario en colones tal como lo dijo («350 mil», «300 a 400 mil»); texto vacío si no lo dijo.',
  periodo:{description:'Período del salario; texto vacío si no lo dijo.',enum:['',...Object.keys(PERIODOS)]},
  contratante:'Nombre de quien contrata o de su negocio si lo dijo; texto vacío si no.',
  whatsapp:'WhatsApp de contacto si lo dijo; texto vacío si no.',
 },['lugar','jornada','modalidad','salario','periodo','contratante','whatsapp']),
 input,
 auth:'signed_in',
 write:true,
 status:'live',
 backedBy:'POST /api/jobs/posts (job-post-form.tsx); empleos de clientes con revisión (migración 775)',
 async propose(i,ctx){
  const p=await preparar(i,ctx);
  if(!p.ok)return {kind:'question',text:p.pregunta};
  return {kind:'confirm',card:{tool:'publicar_empleo',title:l(ctx,'Revise su oferta de empleo','Review your job post'),fields:p.fields,input:p.input,confirmLabel:ctx.user?.isProfessional?l(ctx,'Publicar empleo','Post job'):l(ctx,'Enviar a revisión','Send for review')}};
 },
 async apply(i,ctx){
  const p=await preparar(i,ctx);
  if(!p.ok)return {ok:false,error:p.pregunta};
  const body={...p.body};
  if(ctx.user?.isProfessional){
   const db=await servidor.db();
   const {data:{user}}=await db.auth.getUser();
   if(!user||user.id!==ctx.user.id)return {ok:false,error:SESION(ctx)};
   const {data:pro}=await db.from('professionals').select('id').eq('profile_id',user.id).maybeSingle();
   if(!pro?.id)return {ok:false,error:SIN_PERFIL(ctx)};
   body.employer_id=pro.id;
  }
  const r=await servidor.ruta(async()=>(await import('@/app/api/jobs/posts/route')).POST,'/api/jobs/posts',body,ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo guardar el empleo. Intente de nuevo.','The job could not be saved. Try again.')};
  if(r.data.enRevision===true||r.data.status==='pending_review')return {ok:true,text:l(ctx,'Listo: su oferta quedó en revisión. Le avisaremos cuando el equipo la apruebe y salga publicada.','Done: your job post is in review. We will notify you when the team approves it and it is published.'),href:`${prefijo(ctx)}/empleos/mis-empleos`};
  return {ok:true,text:l(ctx,'Listo: su oferta de empleo quedó publicada.','Done: your job is posted.'),href:`${prefijo(ctx)}/empleos/${encodeURIComponent(id)}`};
 },
});
