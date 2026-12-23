import {definirFlujo,type Campo,type Datos} from '@/lib/asistente/flujos/tipos';
import {l,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {MAX_NOTA,MAX_TEXTO_RESPUESTA,normalizarPreguntas,type PreguntaFiltro} from '@/lib/jobs/postulacion';
import type {ToolContext} from '@/lib/asistente/types';

/** Apply to the job whose page is open, with a résumé already made in ContrataCR and the questions of that job
 *  (POST /api/jobs/applications, the same rules as postular-form). A résumé file is attached in the form. */
type Empleo={id:string;title:string;preguntas:PreguntaFiltro[]};
async function empleo(datos:Datos):Promise<Empleo|null>{
 const m=/([0-9a-f]{8})(-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/i.exec(String(datos.empleo??''));if(!m)return null;
 const db=await servidor.db(),q=db.from('job_posts').select('id, title, screening_questions').eq('status','published');
 const desde=m[1]!.toLowerCase();
 const {data}=await (m[2]?q.eq('id',m[0].toLowerCase()):q.gte('id',`${desde}-0000-0000-0000-000000000000`).lte('id',`${desde}-ffff-ffff-ffff-ffffffffffff`)).limit(2);
 return Array.isArray(data)&&data.length===1?{id:data[0].id,title:String(data[0].title??''),preguntas:normalizarPreguntas(data[0].screening_questions)}:null;
}
async function documentos(ctx:ToolContext,tipo:'cv'|'carta'){
 if(!ctx.user)return [];
 const db=await servidor.db();
 const {data}=await db.from('cv_documents').select('id, titulo').eq('tipo',tipo).order('updated_at',{ascending:false}).limit(10);
 const base=tipo==='cv'?{es:'Currículum',en:'Résumé'}:{es:'Carta',en:'Letter'};
 return ((data??[]) as {id:string;titulo:string|null}[]).map((d,i)=>{const t=d.titulo?.trim();return {id:d.id,es:t||`${base.es} ${i+1}`,en:t||`${base.en} ${i+1}`};});
}
const campoDe=(p:PreguntaFiltro):Campo=>({clave:`p_${p.id}`,tipo:p.tipo==='texto'?'texto':'opcion',etiqueta:{es:p.texto,en:p.texto},pregunta:{es:p.texto,en:p.texto},obligatorio:p.obligatoria,max:MAX_TEXTO_RESPUESTA,extraer:false,
 ...(p.tipo==='si_no'?{opciones:[{id:'si',es:'Sí',en:'Yes',alias:['si','yes']},{id:'no',es:'No',en:'No'}]}:p.tipo==='opciones'?{opciones:(p.opciones??[]).map(o=>({id:o,es:o,en:o}))}:{})});
export default definirFlujo({
 id:'postularme',
 titulo:{es:'Revise su postulación',en:'Review your application'},
 description:'Postularse al empleo que la persona tiene abierto.',
 auth:'signed_in',
 empieza:/^(postularme|quiero postularme|aplicar|apply)\b.{0,6}\b(a|to) (este|this)\b/,
 contexto:({path})=>{const m=/\/empleos\/([a-z0-9-]{8,120})$/.exec(path);return m&&/[0-9a-f]{8}$/.test(m[1]!)?{empleo:m[1]!}:null;},
 campos:async datos=>[
  {clave:'empleo',tipo:'texto',generado:true,etiqueta:{es:'',en:''},pregunta:{es:'',en:''},mostrar:()=>'',extraer:false},
  ...((await empleo(datos))?.preguntas??[]).map(campoDe),
  {clave:'nota',tipo:'texto',delModelo:false,etiqueta:{es:'Nota',en:'Note'},obligatorio:false,max:MAX_NOTA,extraer:false,pregunta:{es:'¿Quiere agregar una nota para quien contrata?',en:'Would you like to add a note for the employer?'}},
  {clave:'cv',tipo:'opcion',etiqueta:{es:'Currículum',en:'Résumé'},conSesion:true,extraer:false,opciones:(_,ctx)=>documentos(ctx,'cv'),pregunta:{es:'¿Con cuál currículum?',en:'With which résumé?'},deLaCuenta:async ctx=>{const d=await documentos(ctx,'cv');return d.length===1?d[0]!.id:null;}},
  {clave:'carta',tipo:'opcion',etiqueta:{es:'Carta de presentación',en:'Cover letter'},conSesion:true,callado:true,extraer:false,opciones:(_,ctx)=>documentos(ctx,'carta'),pregunta:{es:'¿Con cuál carta?',en:'With which letter?'}},
 ],
 parameters:{type:'object',properties:{},required:[]},
 confirmar:{es:'Enviar postulación',en:'Send application'},
 async encabezado(datos,ctx){const e=await empleo(datos);return e?[{label:l(ctx,'Empleo','Job'),value:e.title}]:[];},
 async impide(datos,ctx){
  const e=await empleo(datos);
  if(!e)return {text:l(ctx,'Abra el empleo que le interesa y pídame ahí que lo postule.','Open the job you like and ask me there to apply.'),href:`${prefijo(ctx)}/empleos`,ctaLabel:l(ctx,'Ver empleos','See jobs')};
  if(ctx.user&&!(await documentos(ctx,'cv')).length)return {text:l(ctx,'Para postularse necesita un currículum. Dígame "hacer mi currículum" o adjunte un archivo en el formulario.','You need a résumé to apply. Tell me "make my résumé" or attach a file in the form.'),href:`${prefijo(ctx)}/empleos/${encodeURIComponent(String(datos.empleo))}/postular`,ctaLabel:l(ctx,'Adjuntar un archivo','Attach a file')};
  return null;
 },
 async yaHecho(datos,ctx){
  const e=await empleo(datos),p=e&&ctx.user?await servidor.reciente('job_applications',{job_id:e.id,applicant_id:ctx.user.id}):null;
  return e&&p?{ok:true,text:l(ctx,`Listo: su postulación a "${e.title}" quedó enviada.`,`Done: your application to "${e.title}" was sent.`)}:null;
 },
 async execute(datos,ctx){
  const e=(await empleo(datos))!;
  const r=await servidor.formulario(async()=>(await import('@/app/api/jobs/applications/route')).POST,`/api/jobs/applications?locale=${ctx.locale}`,{jobId:e.id,
   answers:JSON.stringify(e.preguntas.map(p=>({id:p.id,respuesta:String(datos[`p_${p.id}`]??'')}))),note:String(datos.nota??''),cvSource:'builder',cvDocumentId:String(datos.cv),...(datos.carta?{letterSource:'builder',letterDocumentId:String(datos.carta)}:{letterSource:'none'})},ctx);
  if(!r.ok)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo enviar la postulación. Inténtelo de nuevo.','The application could not be sent. Try again.')};
  return {ok:true,text:l(ctx,`Listo: su postulación a "${e.title}" quedó enviada.`,`Done: your application to "${e.title}" was sent.`),...(typeof r.data.conversationId==='string'?{href:`${prefijo(ctx)}/mensajes?conversation=${encodeURIComponent(r.data.conversationId)}`,ctaLabel:l(ctx,'Ver la conversación','See the conversation')}:{})};
 },
});
