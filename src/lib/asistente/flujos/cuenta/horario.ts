import {definirFlujo} from '@/lib/asistente/flujos/tipos';
import {leerDias,semanaCon} from '@/lib/asistente/flujos/cuenta/horario-texto';
import {cuenta,LO,NO_GUARDO,PIDE,soloConPerfil} from '@/lib/asistente/flujos/cuenta/servidor';
import {l,prefijo} from '@/lib/asistente/tools/crear/_comun';
import {weekSummary,workHoursInput,type WorkBlock} from '@/lib/work-hours';
import type {ToolContext} from '@/lib/asistente/types';

/** Opening hours, saved by POST /api/horario-de-atencion. The answer is kept as «revision|1 08:00-17:00;…»: the revision is
 *  the one read when it was said, so a change made meanwhile in another window is never overwritten (409). */
const escribir=(rev:number,w:readonly WorkBlock[])=>`${rev}|${w.map(b=>`${b.weekday} ${b.start}-${b.end}`).join(';')}`;
function semana(v:unknown):{revision:number;weekly:WorkBlock[]}|null{
 const m=/^(\d{1,9})\|([\d :;-]*)$/.exec(typeof v==='string'?v:'');if(!m)return null;
 const weekly=m[2]?m[2].split(';').map(x=>{const [d,a,b]=x.split(/[ -]/);return {weekday:Number(d),start:a??'',end:b??''};}):[];
 return workHoursInput.safeParse({revision:Number(m[1]),weekly,closedDates:[]}).success?{revision:Number(m[1]),weekly}:null;
}
const enLineas=(weekly:WorkBlock[],ctx:ToolContext)=>weekly.length?weekSummary({weekly,closedDates:[]},ctx.locale==='en').map(r=>`${r.days}: ${r.hours}`).join('\n'):l(ctx,'Sin horario','No hours');
async function leer(t:string,ctx:ToolContext){
 const dias=leerDias(t);if(!dias)return null;
 const h=await cuenta.horario(ctx);if(!h)return null;
 const w=semanaCon(h.weekly,dias);return w?escribir(h.revision,w):null;
}
export default definirFlujo({
 id:'cambiar_horario',interrumpe:false,
 titulo:{es:'Nuevo horario de atención',en:'New opening hours'},
 description:'Cambiar el horario de atención del perfil profesional de la persona.',
 auth:'professional',
 empieza:new RegExp('\\b(?:cambieme|cambiarme|actualiceme|corrijame|cambie|actualice|change|update) (?:el|mi|my) (?:horario|hours|schedule)$|^(?:mi (?:nuevo )?horario (?:es|sera|cambio)|my (?:new )?(?:opening |business )?hours are)\\b|'+PIDE+'(?:cambi\\w*|actuali\\w*|edit\\w*|modific\\w*|poner\\w*|ponga|agreg\\w*|corregi\\w*|change|update|set|edit|add)\\b'+LO+'(?:opening |business |working |work )?(?:horarios?|hours|schedule)\\b(?! (?:de|of|for) (?:la |una |mi |my |an? |the )?(?:hij|nin|escuela|colegio|kid|son\\b|daughter|cita|reserva|clase|vuelo|appointment|booking|class|flight))'),
 campos:[{clave:'semana',tipo:'texto',etiqueta:{es:'Horario',en:'Hours'},max:900,
  pregunta:{es:'¿Qué días y a qué horas atiende? Puede decir toda la semana o solo lo que cambia, por ejemplo "sábado de 8 a 12" o "domingo cerrado".',en:'Which days and hours do you work? You can say the whole week or only what changes, for example "Saturday from 8 to 12" or "Sunday closed".'},
  sugerencias:[{es:'Lunes a viernes de 8 am a 5 pm',en:'Monday to Friday from 8 am to 5 pm'},{es:'Lunes a sábado de 8 am a 5 pm',en:'Monday to Saturday from 8 am to 5 pm'},{es:'Todos los días de 8 am a 6 pm',en:'Every day from 8 am to 6 pm'}],
  noEntendi:{es:'No entendí el horario. Escríbalo así: "lunes a viernes de 8 am a 5 pm, sábado de 8 am a 12 pm". Las horas van en cuartos (8:00, 8:15, 8:30).',en:'I did not understand the hours. Write them like this: "Monday to Friday from 8 am to 5 pm, Saturday from 8 am to 12 pm". Hours go in quarters (8:00, 8:15, 8:30).'},
  leer,extraer:leer,validar:v=>semana(v)?null:{es:'Diga otra vez el horario.',en:'Say the hours again.'},mostrar:(v,ctx)=>enLineas(semana(v)?.weekly??[],ctx)}],
 confirmar:{es:'Guardar horario',en:'Save hours'},
 corregir:async(t,d)=>{
  // On the summary, «el sábado hasta la 1» changes the week shown there, not the saved one.
  const s=semana(d.semana),dias=s?leerDias(t):null,w=s&&dias?semanaCon(s.weekly,dias):null;return w?{...d,semana:escribir(s!.revision,w)}:null;},
 async impide(_,ctx){
  const no=await soloConPerfil(ctx);if(no)return no;
  return await cuenta.horario(ctx)?null:{text:l(ctx,'No pude abrir su horario en este momento. Inténtelo de nuevo o cámbielo en Mi perfil.','I could not open your hours right now. Try again or change them in My profile.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=profile&mode=offer&focus=hours`,ctaLabel:l(ctx,'Editar mi horario','Edit my hours')};
 },
 async review(_,ctx){const h=await cuenta.horario(ctx);return [{label:l(ctx,'Horario actual','Current hours'),value:enLineas(h?.weekly??[],ctx)}];},
 async execute(d,ctx){
  const s=semana(d.semana)!,h=await cuenta.horario(ctx);if(!h)return {ok:false,error:NO_GUARDO(ctx)};
  // The days off and the special dates stay as they are.
  const r=await cuenta.guardarHorario({...h,...s},ctx);
  if(r.status===409)return {ok:false,error:l(ctx,'Su horario cambió en otra ventana mientras hablábamos. Dígame otra vez cómo queda.','Your hours changed in another window while we were talking. Tell me again how they should be.'),campos:['semana']};
  if(!r.ok)return {ok:false,error:NO_GUARDO(ctx)};
  return {ok:true,text:l(ctx,'Listo: su horario quedó guardado. Ya se ve en su perfil y en la búsqueda.','Done: your hours are saved. They now show on your profile and in search.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=profile&mode=offer&focus=hours`,ctaLabel:l(ctx,'Ver mi horario','See my hours')};
 },
 async yaHecho(d,ctx){const s=semana(d.semana),h=await cuenta.horario(ctx);return s&&h&&JSON.stringify(h.weekly)===JSON.stringify(s.weekly)?{ok:true,text:l(ctx,'Listo: su horario quedó guardado.','Done: your hours are saved.')}:null;},
});
