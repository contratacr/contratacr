import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import type {Fila} from '../tipos';

// What notify_job_application_received and _status told (775), with their words. empleos.test.mjs compares them with those functions.
const ESTADO:Record<string,string>={submitted:'volvió a Recibida',reviewing:'está en revisión',shortlisted:'fue preseleccionada',rejected:'fue descartada',hired:'fue aceptada para el puesto'};
export type DelEmpleo={titulo:string|null;persona:string|null;cliente:boolean};
const enPanel=(f:Fila,j:DelEmpleo)=>`${j.cliente?'/es/empleos/mis-empleos?job=':'/es/dashboard/profesional?mode=offer&tab=jobs&job='}${String(f.job_id)}&postulante=${String(f.id)}`;
/** The name of who applies. Without that account there is no application either. */
async function nombre(c:Cambio,f:Fila):Promise<string>{
 const p=(await c.fuera.lee(`profiles?select=full_name&id=eq.${f.applicant_id}`))[0];
 if(!p)throw new Falla('23503','insert or update on table "job_applications" violates foreign key constraint "job_applications_applicant_id_fkey"',{details:`Key (applicant_id)=(${String(f.applicant_id)}) is not present in table "profiles".`});
 return String(p.full_name??'').replace(/^ +| +$/g,'')||'Una persona';
}
export async function avisaNueva(c:Cambio,f:Fila,j:DelEmpleo):Promise<void>{
 const quien=await nombre(c,f),suya={job_id:f.job_id,application_id:f.id};
 if(j.persona&&j.persona!==f.applicant_id)c.avisa({llave:`postulacion-recibida:${String(f.id)}`,user_id:j.persona,type:'job_application',title:'Nueva postulación',message:`${quien} se postuló a ${j.titulo??'su empleo'}.`,data:{link:enPanel(f,j),...suya,conversation_id:f.conversation_id,sender_profile_id:f.applicant_id}});
 c.avisa({llave:`postulacion-enviada:${String(f.id)}`,user_id:String(f.applicant_id),type:'job_application_status',title:'Postulación enviada',message:`Su postulación a ${j.titulo??'este empleo'} fue enviada. Le avisaremos cuando cambie de estado.`,data:{link:`/es/empleos/${String(f.job_id)}/postular`,...suya,status:f.status}});
}
/** Whoever withdraws is not told; the one who published is. */
export async function avisaCambio(c:Cambio,f:Fila,j:DelEmpleo):Promise<void>{
 // The same state may come back later: it is another notice.
 const llave=`postulacion-estado:${String(f.id)}:${String(f.status)}:${c.ahora}`,data={job_id:f.job_id,application_id:f.id,status:f.status};
 if(f.status==='withdrawn'){if(j.persona)c.avisa({llave,user_id:j.persona,type:'job_application_status',title:'Postulación retirada',message:`${await nombre(c,f)} retiró su postulación a ${j.titulo??'su empleo'}.`,data:{link:enPanel(f,j),...data,sender_profile_id:f.applicant_id}});return;}
 c.avisa({llave,user_id:String(f.applicant_id),type:'job_application_status',title:'Actualización de su postulación',message:`Su postulación a ${j.titulo??'este empleo'} ${ESTADO[String(f.status)]??'fue actualizada'}.`,data:{link:`/es/empleos/${String(f.job_id)}/postular`,...data}});
}
