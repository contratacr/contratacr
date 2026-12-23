import {definirFlujo,type Campo,type Opcion} from '@/lib/asistente/flujos/tipos';
import {PIDE} from '@/lib/asistente/flujos/cuenta/servidor';
import {l,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {LONG_TEXT_MAX_LENGTH,NAME_MAX_LENGTH} from '@/lib/text-limits';

/** Open a support case: the fields and the endpoint of support-form.tsx (POST /api/contact). `topic` is the id of the form. */
const TEMA:Opcion[]=[
 {id:'subject0',es:'Problema técnico en la plataforma',en:'Technical problem on the platform',alias:['problema tecnico','error','falla','no carga','no funciona','bug','technical problem','does not load','not working']},
 {id:'subject1',es:'Cuenta, inicio de sesión o datos',en:'Account, login, or personal details',alias:['mi cuenta','cuenta','iniciar sesion','contrasena','my account','account','login','password']},
 {id:'subject2',es:'Reportar usuario o contenido',en:'Report a user or content',alias:['reportar usuario','reportar contenido','report a user','report content']},
 {id:'subject3',es:'Perfil o verificación profesional',en:'Professional profile or verification',alias:['mi perfil','verificacion','my profile','verification']},
 {id:'subject4',es:'Solicitudes, empleos o promociones',en:'Requests, jobs or promotions',alias:['solicitudes','empleos','promociones','requests','jobs','promotions']},
 {id:'subject5',es:'Otro',en:'Other',alias:['otra cosa','something else']},
];
const contacto:Campo[]=[
 {clave:'nombre',tipo:'texto',etiqueta:{es:'Nombre',en:'Name'},min:2,max:NAME_MAX_LENGTH,extraer:false,pregunta:{es:'¿Cuál es su nombre?',en:'What is your name?'}},
 {clave:'correo',tipo:'correo',etiqueta:{es:'Correo',en:'Email'},pregunta:{es:'¿A qué correo le respondemos?',en:'Which email should we reply to?'}},
];
export default definirFlujo({
 id:'caso_soporte',pantalla:'soporte',interrumpe:false,
 titulo:{es:'Caso de soporte',en:'Support case'},
 description:'Abrir un caso con el equipo de soporte de ContrataCR: un problema con la página, la cuenta, un usuario o una publicación.',
 auth:'public',
 empieza:new RegExp(PIDE+'(?:(?:abrir|crear|poner|hacer|open|create|file|submit|make) (?:un |una |a )?(?:caso|ticket|queja|support case|support ticket|case|complaint)\\b(?! (?:legal|judicial|penal|laboral))|(?:reportar|report) (?:un |a )?(?:problema|error|falla|bug|problem|issue)\\b|(?:contactar|escribir|escribirle|hablar|contact|write|message|talk|speak)(?: a| al| con| to| with)? (?:el equipo de )?(?:soporte|support)\\b(?! tecnico))|\\b(?:hablar|comunicarme|talk|speak) (?:con|to|with) (?:alguien|una persona|un humano|un agente|someone|a (?:real )?(?:person|human)|an agent)$'),
 // With an account the case goes with its name and email: the server takes them from there.
 campos:(_,ctx)=>[
  {clave:'tema',tipo:'opcion',etiqueta:{es:'Asunto',en:'Subject'},opciones:TEMA,pregunta:{es:'¿Sobre qué es?',en:'What is it about?'}},
  {clave:'mensaje',tipo:'texto',etiqueta:{es:'Qué pasó',en:'What happened'},min:10,max:LONG_TEXT_MAX_LENGTH,/* «Reportar un problema: la página no carga». */extraer:t=>/^[^:,.]{0,50}\b(?:problema|error|falla|caso|ticket|queja|soporte|problem|issue|bug|case|complaint|support)\s*[:,.]\s*(\S[\s\S]{14,})$/i.exec(t)?.[1]??null,pregunta:{es:'Cuénteme qué pasó: en qué pantalla, qué esperaba y qué salió. No escriba contraseñas ni números de tarjeta.',en:'Tell me what happened: on which screen, what you expected and what you got. Do not write passwords or card numbers.'}},
  ...(ctx.user?[]:contacto),
 ],
 parameters:{type:'object',properties:{tema:{type:'string',enum:TEMA.map(t=>t.id),description:TEMA.map(t=>`${t.id}: ${t.es}`).join('; ')},mensaje:{type:'string',description:'Qué pasó, con las palabras de la persona; texto vacío si no lo contó.'}},required:['tema','mensaje']},
 confirmar:{es:'Enviar a soporte',en:'Send to support'},
 review:(_,ctx)=>[{label:l(ctx,'Respuesta','Reply'),value:ctx.user?l(ctx,'Le respondemos en Soporte, en Mi panel. Ahí también puede agregar capturas.','We reply in Support, in My panel. You can also add screenshots there.'):l(ctx,'Le respondemos a su correo.','We reply to your email.')}],
 async execute(d,ctx){
  const tema=TEMA.find(t=>t.id===d.tema)!;
  // The name and email of an account are read by the endpoint; these only fill the form.
  const r=await servidor.formulario(async()=>(await import('@/app/api/contact/route')).POST,'/api/contact',{name:String(d.nombre??''),email:String(d.correo??''),subject:tema[ctx.locale],topic:tema.id,message:String(d.mensaje),locale:ctx.locale},ctx);
  if(!r.ok||r.data.ok===false)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo enviar su caso. Inténtelo de nuevo en un momento.','Your case could not be sent. Try again in a moment.')};
  return ctx.user?{ok:true,text:l(ctx,'Listo: su caso quedó abierto. El equipo le responde ahí mismo.','Done: your case is open. The team replies right there.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=soporte`,ctaLabel:l(ctx,'Ver mi caso','See my case')}
   :{ok:true,text:l(ctx,`Listo: recibimos su caso. Le respondemos a ${d.correo}.`,`Done: we received your case. We will reply to ${d.correo}.`)};
 },
 async yaHecho(d,ctx){const c=ctx.user?await servidor.reciente('support_tickets',{user_id:ctx.user.id,topic:String(d.tema)}):null;return c?{ok:true,text:l(ctx,'Listo: su caso quedó abierto.','Done: your case is open.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=soporte`,ctaLabel:l(ctx,'Ver mi caso','See my case')}:null;},
});
