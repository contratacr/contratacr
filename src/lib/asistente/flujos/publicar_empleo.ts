import {definirFlujo,type Campo,type Datos,type Hecho,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold,leerNumero,leerOpcion,partesDeZona} from '@/lib/asistente/flujos/leer';
import {SESION,SIN_PERFIL,colones,l,montos,prefijo,servidor,EN_DOLARES} from '@/lib/asistente/tools/crear/_comun';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {pareceFijoDeCostaRica} from '@/lib/telefono-movil';
import type {ToolContext} from '@/lib/asistente/types';

/** Post a job with the data and the endpoint of job-post-form (POST /api/jobs/posts). A professional's goes public; a client's
 *  goes to review (the route and the database decide it, never this file). */
const JORNADA:Opcion[]=[{id:'full_time',es:'Tiempo completo',en:'Full time',alias:['jornada completa']},{id:'part_time',es:'Medio tiempo',en:'Part time',alias:['tiempo parcial']},{id:'contract',es:'Por contrato',en:'Contract'},{id:'temporary',es:'Temporal',en:'Temporary',alias:['por temporada','seasonal']},{id:'internship',es:'Pasantía',en:'Internship'}];
const MODALIDAD:Opcion[]=[{id:'onsite',es:'Presencial',en:'On site',alias:['en el lugar','in person']},{id:'hybrid',es:'Híbrido',en:'Hybrid'},{id:'remote',es:'Remoto',en:'Remote',alias:['teletrabajo','desde la casa','desde casa','work from home']}];
const EXPERIENCIA:Opcion[]=[{id:'any',es:'Sin experiencia',en:'No experience needed',alias:['no hace falta','sin experiencia requerida','no','none','not needed','ninguna']},{id:'one_plus',es:'1 año o más',en:'1 year or more',alias:['1 ano','un ano','1 year','one year']},{id:'two_plus',es:'2 años o más',en:'2 years or more',alias:['2 anos','dos anos','2 years','two years']},{id:'three_plus',es:'3 años o más',en:'3 years or more',alias:['3 anos','tres anos','3 years','three years']},{id:'five_plus',es:'5 años o más',en:'5 years or more',alias:['5 anos','cinco anos','5 years','five years']}];
const PERIODO:Opcion[]=[{id:'monthly',es:'Por mes',en:'Per month',alias:['al mes','mensual','mensuales','a month','monthly']},{id:'biweekly',es:'Por quincena',en:'Every two weeks',alias:['quincenal','quincenales','la quincena','biweekly']},{id:'hourly',es:'Por hora',en:'Per hour',alias:['la hora','an hour','hourly']},{id:'project',es:'Por proyecto',en:'Per project'},{id:'annual',es:'Por año',en:'Per year',alias:['al ano','anual','a year','yearly']}];

const PUESTO=/\b(?:empleo|vacante|puesto|plaza|oferta de (?:trabajo|empleo)|trabajo|job(?: post(?:ing)?)?|position|opening|vacancy)\s+(?:de|para|como|for|as)\s+(?:un |una |a |an )?(.+?)(?=\s+(?:en|in|near|cerca|con|with|de medio|medio|part|full|tiempo|por|a tiempo|que|who|pago|salario|desde|para (?:mi|un|una|el|la)|for (?:my|our|a|an|the))(?![a-zñ])|[,.;:]|$)/i;
/** «Post a job: a cook for my restaurant». */
const PUESTO_TRAS=/\b(?:empleo|vacante|puesto|trabajo|job(?: post(?:ing)?)?|position|opening|vacancy)\s*:\s*(?:un |una |a |an )?(.+?)(?=\s+(?:en|in|para|for|con|with|part|full|medio|tiempo|por|que|who)(?![a-zñ])|[,.;:]|$)/i;
/** «Necesito una salonera para mi soda», «hiring a gardener for our B&B», «empleados para mi taller, un mecánico». */
const PUESTO_PEDIDO=/(?:(?:\b(?:necesito|ocupo|busco|buscamos|contratar|hiring|hire|need|looking for)|,)\s+(?:a\s+)?(?:un|una|an?)|^\s*se (?:busca|necesita|ocupa|solicita)n?(?:\s+(?:un|una))?)\s+(?!(?:empleo|trabajo|vacante|puesto|persona|emplead[oa]|job|person|employee)\b)([\p{L} ]{3,60}?)(?=\s+(?:en|in|near|cerca|con|with|de medio|medio|part|full|tiempo|por|a tiempo|que|who|para|for)(?!\p{L})|[,.;:]|$)/iu;
const puestoDe=(t:string)=>{const p=(PUESTO.exec(t)??PUESTO_TRAS.exec(t)??PUESTO_PEDIDO.exec(t))?.[1]?.trim();return p&&p.length>=3&&p.length<=80&&!/^(medio|tiempo|part|full)\b/i.test(p)?p:null;};
/** «300 a 400 mil» → «300000-400000». In a longer message, only with a sign that it is money. */
const EN_USD=/(?:\$|\busd)\s*(\d[\d.,]*)(k?)(?:\s*(?:-|–|a|to|y|and)\s*\$?\s*(\d[\d.,]*)(k?))?|\b(\d[\d.,]*)(k?)(?:\s*(?:-|–|a|to|y|and)\s*(\d[\d.,]*)(k?))?\s*(?:usd|d[oó]lar(?:es)?|dollars?|bucks)\b/i;
/** «$1,200 to $1,500», «800 dólares» → «USD1200-1500»: the job keeps the currency that was said. */
function enDolares(texto:string):string|null{
 const m=EN_USD.exec(texto);if(!m)return null;
 const n=(x?:string,k?:string)=>x?Number(x.replace(/[.,]+$/,'').replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'))*(k?1000:1):0;
 const v=[n(m[1]??m[5],m[2]||m[6]),n(m[3]??m[7],m[4]||m[8])].map(Math.round).filter(x=>x>=1&&x<=1_000_000);
 return v.length?`USD${v.length>1?`${Math.min(...v)}-${Math.max(...v)}`:v[0]}`:null;
}
function salarioDe(texto:string,suelto:boolean):string|null{
 if(EN_DOLARES.test(texto))return enDolares(texto);
 if(suelto&&!/₡|\bcolones\b|\bcrc\b|\d\s*(?:mil|thousand)\b|\bmillon|\d\s*k\b|\b\d{1,3}[.,]\d{3}\b|\d{3} \d{3}/i.test(texto))return null;
 const limpio=texto.replace(/₡|colones|crc/gi,' ').replace(/\b[245678]\d{3}[- ]?\d{4}\b/g,' ');
 const m=montos(limpio).filter(n=>n>=500);if(!m.length)return null;
 return m.length>1?`${Math.min(...m)}-${Math.max(...m)}`:String(m[0]);
}
/** Work that is only done in the place («a cook for my restaurant»): it is not asked, and the summary shows it. */
const EN_EL_LUGAR=/\b(cociner\w*|cook|chef|saloner\w*|meser\w*|waiter|waitress|bartender|barista|cajer\w*|cashier|chofer\w*|conductor\w*|driver|repartidor\w*|mensajer\w*|guarda|vigilante|security guard|miscelane\w*|limpieza|cleaner|cleaning|housekeep\w*|domestica|ninera|nanny|jardiner\w*|gardener|albanil\w*|construccion|construction|operari\w*|bodeguer\w*|warehouse|plomeria|plomero|plumb\w*|electricista|electrician|soldador\w*|welder|mecanic\w*|mechanic|barber\w*|estilista|manicurista|panader\w*|baker|pasteler\w*|carnicer\w*|butcher|dependient\w*)\b|\b(?:para|en|for|in|at) (?:mi|un|una|el|la|nuestro|nuestra|my|our|a|the) (?:restaurante?|soda|cafeteria|cafe|bar|hotel|tienda|store|shop|taller|finca|farm|panaderia|bakery|supermercado|supermarket|pulperia|ferreteria|salon|barberia|clinica|clinic|bodega|warehouse)\b/;
const A_DISTANCIA=/\b(remot\w*|hibrid\w*|hybrid|virtual|teletrabajo|en linea|online|desde (?:la )?casa|from home|software|programador\w*|developer|web|app|marketing|redes sociales|social media|disenador\w*|designer)\b/;
const modalidadDe=(t:string)=>leerOpcion(t,MODALIDAD,true)??(EN_EL_LUGAR.test(fold(t))&&!A_DISTANCIA.test(fold(t))?'onsite':null);
/** «Two years of experience, evenings and weekends» → «evenings and weekends». */
const DIA='lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?';
const HORARIO=new RegExp(`(?:^|\\s)((?:de |los |por |en |on |from )*(?:${DIA}|fin(?:es)? de semana|entre semana|(?:las |la )?(?:noches|tardes|ma[ñn]anas)|turnos?|evenings?|nights?|mornings?|afternoons?|weekends?|weekdays|shifts?)(?![\\p{L}]).*)$`,'iu');
function horarioDe(t:string):string|null{
 const partes=t.split(/[,;.\n]+(?!\d)/).flatMap(x=>{const h=/\b(hasta|until|vence)\b/i.test(x)?null:HORARIO.exec(x)?.[1]?.trim();return h&&h.length<=90?[h]:[];});
 const h=partes.join(', ');return h?h.charAt(0).toUpperCase()+h.slice(1):null;
}
const DICE_HORARIO=(t:string)=>!!horarioDe(t)||/\b(?:horarios?|schedule|\d{1,2}(?::\d\d)? ?(?:a\.? ?m\b|p\.? ?m\b|md\b)|de \d{1,2} a \d{1,2}|\d+ (?:horas|hours))/i.test(t);
const partesDeSalario=(v:unknown)=>{const [a,b]=String(v??'').replace('USD','').split('-').map(Number);return {min:a||null,max:b||null};};
const esUsd=(v:unknown)=>String(v??'').startsWith('USD');

const experienciaDe=(t:string)=>{
 const f=fold(t);if(/\b(sin experiencia|no experience)\b/.test(f))return 'any';
 const m=/\b(\d{1,2}|un|dos|tres|cuatro|cinco|one|two|three|four|five) (?:o mas |or more )?(?:anos?|years?)(?: (?:o mas|or more))?(?: de| of)? (?:experiencia|experience)\b/.exec(f)??/\b(?:experiencia|experience)(?: minima| minimum)?(?: de| of)? (\d{1,2}|un|dos|tres|cuatro|cinco|one|two|three|four|five) (?:anos?|years?)\b/.exec(f);
 const n=m?Number({un:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5}[m[1]!]??m[1]):0;
 return n?n>=5?'five_plus':n>=3?'three_plus':n===2?'two_plus':'one_plus':null;
};
async function cuentaDe(ctx:ToolContext):Promise<{nombre:string;whatsapp:string}>{
 if(!ctx.user)return {nombre:'',whatsapp:''};
 const db=await servidor.db();
 const [{data:emp},perfil]=await Promise.all([db.rpc('my_employer_profile'),servidor.miPerfil(ctx)]);
 const e=Array.isArray(emp)?emp[0]:emp;
 return {nombre:String(e?.display_name??perfil?.full_name??'').trim(),whatsapp:String(e?.whatsapp??perfil?.phone??'').replace(/[^\d+]/g,'')};
}
const cliente=(ctx:ToolContext)=>!!ctx.user&&!ctx.user.isProfessional;
const CAMPOS:Campo[]=[
 {clave:'puesto',tipo:'texto',etiqueta:{es:'Puesto',en:'Position'},pregunta:{es:'¿Qué puesto necesita? Por ejemplo: salonera, chofer o asistente administrativo.',en:'What position are you hiring for? For example: waiter, driver or office assistant.'},min:3,max:120,conOtros:true,
  // «Front desk agent in Tamarindo, full time, $900»: the title ends where the other facts start.
  leer:t=>{const x=puestoDe(t)??t.trim().replace(/^(?:un|una|an?) /i,'').split(/[,;.\n]| (?:en|in|near|cerca de) (?=\p{Lu})| (?=(?:de )?(?:tiempo completo|medio tiempo|full[ -]time|part[ -]time)(?!\p{L}))/u)[0]!.trim();return x.length>=3?x.charAt(0).toUpperCase()+x.slice(1):t.trim();},
  extraer:t=>{const p=puestoDe(t);return p?p.charAt(0).toUpperCase()+p.slice(1):null;}},
 {clave:'categoria',tipo:'categoria',etiqueta:{es:'Categoría',en:'Category'},pregunta:{es:'¿De qué área es el puesto?',en:'Which field is the job in?'},callado:true,extraer:(t,ctx)=>{const p=puestoDe(t);return p?objetivoDe(p,ctx.locale)?.servicio??null:null;}},
 {clave:'modalidad',tipo:'opcion',extraer:modalidadDe,etiqueta:{es:'Modalidad',en:'Workplace'},opciones:MODALIDAD,pregunta:{es:'¿Es presencial, híbrido o remoto?',en:'Is it on site, hybrid or remote?'}},
 {clave:'zona',tipo:'zona',etiqueta:{es:'Lugar',en:'Location'},pregunta:{es:'¿En qué cantón o provincia?',en:'In which canton or province?'},aplica:d=>d.modalidad!=='remote'},
 {clave:'jornada',tipo:'opcion',etiqueta:{es:'Jornada',en:'Hours'},opciones:JORNADA,pregunta:{es:'¿Qué jornada?',en:'What type of hours?'}},
 {clave:'experiencia',tipo:'opcion',etiqueta:{es:'Experiencia',en:'Experience'},opciones:EXPERIENCIA,pregunta:{es:'¿Pide experiencia?',en:'Do you require experience?'},extraer:t=>experienciaDe(t)},
 {clave:'salario',tipo:'texto',etiqueta:{es:'Salario',en:'Salary'},obligatorio:false,pregunta:{es:'¿Cuánto paga? Puede decir un monto o un rango, por ejemplo "350 mil" o "300 a 400 mil".',en:'How much does it pay? You can give an amount or a range, for example "350,000" or "300,000 to 400,000".'},
  leer:t=>salarioDe(t,false),extraer:t=>salarioDe(t,true),
  validar:v=>/^(?:USD)?\d{1,12}(-\d{1,12})?$/.test(String(v))?null:{es:'Escriba el monto en colones, por ejemplo "350 mil".',en:'Write the amount in colones, for example "350,000".'},
  mostrar:(v,ctx)=>{const {min,max}=partesDeSalario(v),m=(n:number)=>esUsd(v)?`$${n.toLocaleString('en-US')}`:colones(n,ctx.locale==='en');return max?`${m(min!)} ${l(ctx,'a','to')} ${m(max)}`:m(min!);}},
 {clave:'periodo',tipo:'opcion',etiqueta:{es:'Se paga',en:'Paid'},opciones:PERIODO,pregunta:{es:'¿Ese monto es por mes, por quincena o por hora?',en:'Is that per month, every two weeks or per hour?'},aplica:d=>!!d.salario},
 {clave:'horario',tipo:'texto',etiqueta:{es:'Horario',en:'Schedule'},callado:true,max:300,pregunta:{es:'¿En qué horario?',en:'What is the schedule?'},extraer:horarioDe,validar:v=>leerOpcion(String(v),JORNADA)?{es:'Escriba los días y las horas.',en:'Write the days and hours.'}:null,mostrar:(v,_,d)=>fold(String(d.descripcion??'')).includes(fold(String(v)))?'':String(v)},
 {clave:'descripcion',tipo:'texto',etiqueta:{es:'Descripción',en:'Description'},min:30,max:5000,pregunta:d=>d.horario?{es:'Cuénteme qué hará la persona y qué requisitos pide.',en:'Tell me what the person will do and what you require.'}:{es:'Cuénteme qué hará la persona, en qué horario y qué requisitos pide.',en:'Tell me what the person will do, the schedule and what you require.'},extraer:false},
 // Neither the rules nor the description say when: the post would come out without it. Asked once.
 {clave:'horario_falta',tipo:'texto',etiqueta:{es:'Horario',en:'Schedule'},obligatorio:false,extraer:false,max:300,aplica:d=>!!d.descripcion&&!d.horario&&!DICE_HORARIO(String(d.descripcion)),pregunta:{es:'¿En qué días y horario es el trabajo?',en:'What days and hours is the job?'}},
 {clave:'plazas',tipo:'numero',etiqueta:{es:'Plazas',en:'Openings'},pregunta:{es:'¿Cuántas personas busca?',en:'How many people do you need?'},callado:true,extraer:t=>{const m=/(\d{1,2}|dos|tres|cuatro|cinco|two|three|four|five)\s+(plazas|personas|puestos|openings|people|positions)\b/i.exec(t);return m?leerNumero(m[1]!):null;},
  validar:v=>Number(v)>=1&&Number(v)<=100?null:{es:'Escriba un número de 1 a 100.',en:'Type a number from 1 to 100.'}},
 {clave:'limite',tipo:'fecha',etiqueta:{es:'Recibe postulaciones hasta',en:'Applications until'},pregunta:{es:'¿Hasta qué fecha recibe postulaciones?',en:'Until what date do you take applications?'},callado:true,extraer:false},
 {clave:'contratante',tipo:'texto',etiqueta:{es:'Publica',en:'Posted by'},min:2,max:120,conSesion:true,aplica:(_,ctx)=>!ctx.user||cliente(ctx),pregunta:{es:'¿A nombre de quién se publica? Su nombre o el de su negocio.',en:'Under which name is it posted? Your name or your business.'},extraer:false,deLaCuenta:async ctx=>(await cuentaDe(ctx)).nombre||null},
 {clave:'whatsapp',tipo:'telefono',etiqueta:{es:'WhatsApp de contacto',en:'Contact WhatsApp'},conSesion:true,aplica:(_,ctx)=>!ctx.user||cliente(ctx),pregunta:{es:'¿A qué WhatsApp le pueden escribir?',en:'Which WhatsApp number can people write to?'},extraer:false,deLaCuenta:async ctx=>(await cuentaDe(ctx)).whatsapp||null,
  validar:v=>pareceFijoDeCostaRica(String(v))?{es:'Ese número parece de teléfono fijo. Escriba un celular con WhatsApp.',en:'That looks like a landline. Enter a mobile number with WhatsApp.'}:null},
];

/** The schedule has no field of its own in the form: it goes with the description, unless it is already there. */
const conHorario=(d:Datos,ctx:ToolContext)=>{const t=String(d.descripcion),h=String(d.horario??d.horario_falta??'');return h&&!fold(t).includes(fold(h))?`${t}\n\n${l(ctx,'Horario','Schedule')}: ${h}.`.slice(0,5000):t;};
const publicado=(id:string,enRevision:boolean,ctx:ToolContext):Hecho=>enRevision
 ?{ok:true,text:l(ctx,'Listo: su oferta quedó en revisión. Le avisaremos cuando salga publicada.','Done: your job post is in review. We will notify you when it is published.'),href:`${prefijo(ctx)}/empleos/mis-empleos`,ctaLabel:l(ctx,'Ver mis empleos','See my jobs')}
 :{ok:true,text:l(ctx,'Listo: su empleo quedó publicado.','Done: your job is posted.'),href:`${prefijo(ctx)}/empleos/${encodeURIComponent(id)}`,ctaLabel:l(ctx,'Ver el empleo','See the job')};

export default definirFlujo({
 id:'publicar_empleo',pantalla:'empleo',
 titulo:{es:'Revise su oferta de empleo',en:'Review your job post'},
 description:'Publicar una oferta de empleo: puesto, lugar, jornada, salario y descripción. No es para buscar trabajo.',
 auth:'signed_in',
 // «Quien me cuide el puesto de la feria los sábados»: somebody for their business.
 empieza:/\b(?:quien|alguien|someone|somebody)\b.{0,14}\b(?:cuide|cuiden|atienda|atiendan|(?:to )?(?:run|mind|look after|attend|watch))\b.{0,8}\b(?:puesto|chinamo|negocio|tienda|soda|pulperia|local|stand|stall|shop|store|booth)\b|\b(publicar|publique|publica|publico|poner|crear|subir|post|publish|create)\b.{0,14}\b(empleo|trabajo(?! (hecho|realizado|terminado))|vacante|puesto|plaza|oferta de (trabajo|empleo)|job|job posting|vacancy|opening)\b|\b(busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|contratar) (un |una |mas |unos |\d+ )?(emplead[oa]s?|personal|trabajador(a|es)?|colaborador(a|es)?)\b(?! (domestic\w*|de limpieza|para (la|mi) casa|(para|que) \w{2,}(ar|er|ir)(me)?\b))|\b(?:busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|looking for|need) (?:un |una |an? )?(?!trabajo|empleo|job)\w+.*\b(?:para contratar(?:lo|la)?|to hire)\b.*\b(?:tiempo completo|medio tiempo|salario|por hora|la hora|full time|part time)\b|\b(?:busco|buscando|ocupo|necesito|looking for|need) (?:un |una |an? )?(?:ayudante|asistente|operari[oa]|helper|assistant)\b.*\b(?:para contratar(?:lo|la)?|to hire)\b|^se (busca|necesita|ocupa|solicita)n? .*\b(tiempo completo|medio tiempo|salario|para (mi|nuestr[oa])|con experiencia)\b|\b(?:contratar|hire) (?:a )?(?:un |una |an? )\w+.*\b(?:medio tiempo|tiempo completo|la hora|por hora|al mes|salario|part time|full time|an hour|per hour|a month)\b|^(im |i am |i m |we are |we re |were |now )?hiring (an? |some |\d|two )|\b(hire|contratar) (?!(?:an? |una? )?(?:contador|abogad|fotograf|electricista|plomer|fontaner|pintor|fumigador|arquitect|disenador|albanil|soldador|jardiner|accountant|bookkeeper|lawyer|photographer|electrician|plumber|painter|exterminator|architect|designer|welder|gardener|dj|notari|notary)).{3,44} (for|para) (my|our|mi|nuestr[oa]) (restaurante?|soda|cafe\w*|bar|hotel|tienda|store|shop|taller|finca|farm|negocio|empresa|business|company|office|oficina)\b/,
 campos:CAMPOS,
 parameters:{type:'object',properties:{
  puesto:{type:'string',description:'Nombre del puesto con las palabras de la persona.'},zona:{type:'string',description:'Cantón o provincia como lo dijo; texto vacío si no.'},
  jornada:{type:'string',description:'Jornada si la dijo.'},modalidad:{type:'string',description:'Presencial, híbrido o remoto si lo dijo.'},salario:{type:'string',description:'Salario como lo dijo («350 mil»).'},periodo:{type:'string',description:'Por mes, quincena u hora si lo dijo.'},
  experiencia:{type:'string',description:'Experiencia que pide, si la dijo.'},descripcion:{type:'string',description:'Tareas, horario y requisitos solo con lo que dijo; texto vacío si no lo dijo.'}},required:['puesto']},
 confirmar:(_,ctx)=>cliente(ctx)?{es:'Enviar a revisión',en:'Send for review'}:{es:'Publicar',en:'Post'},
 review:(_,ctx)=>[{label:l(ctx,'Al confirmar','When you confirm'),value:cliente(ctx)
  ?l(ctx,'El equipo de ContrataCR lo revisa y, cuando lo aprueba, sale en Empleos. Le avisaremos.','The ContrataCR team reviews it and, once approved, it appears in Jobs. We will notify you.')
  :l(ctx,'Se publica en Empleos. Es gratis.','It is posted in Jobs. It is free.')}],
 async execute(d,ctx){
  const zona=partesDeZona(d.zona),{min,max}=partesDeSalario(d.salario),remoto=d.modalidad==='remote';
  const body:Record<string,unknown>={title:String(d.puesto),description:conHorario(d,ctx),responsibilities:[],requirements:[],benefits:[],
   service_category_id:typeof d.categoria==='string'?d.categoria:null,employment_type:d.jornada,experience_level:d.experiencia,workplace_type:d.modalidad,location_label:remoto?'':zona?.etiqueta??'',
   salary_min:min,salary_max:max,salary_period:typeof d.periodo==='string'?d.periodo:'monthly',currency:esUsd(d.salario)?'USD':'CRC',show_salary:!!min,openings:Number(d.plazas??1),application_deadline:d.limite??null,status:'published',
   ...(d.whatsapp?{contact_whatsapp:d.whatsapp}:{}),...(d.contratante?{employer_name:d.contratante}:{})};
  if(ctx.user?.isProfessional){
   const db=await servidor.db();
   const user=await servidor.persona(db);
   if(!user||user.id!==ctx.user.id)return {ok:false,error:SESION(ctx)};
   const {data:pro}=await db.from('professionals').select('id').eq('profile_id',user.id).maybeSingle();
   if(!pro?.id)return {ok:false,error:SIN_PERFIL(ctx)};
   body.employer_id=pro.id;
  }
  const r=await servidor.ruta(async()=>(await import('@/app/api/jobs/posts/route')).POST,'/api/jobs/posts',body,ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo guardar el empleo. Inténtelo de nuevo.','The job could not be saved. Try again.')};
  return publicado(id,r.data.enRevision===true||r.data.status==='pending_review',ctx);
 },
 async yaHecho(d,ctx){
  if(!ctx.user)return null;
  const db=await servidor.db(),{data:dueno}=await db.from(ctx.user.isProfessional?'professionals':'employer_profiles').select('id').eq('profile_id',ctx.user.id).maybeSingle();
  const p=dueno?await servidor.reciente('job_posts',{title:String(d.puesto),[ctx.user.isProfessional?'employer_id':'employer_profile_id']:dueno.id},'id, status'):null;
  return p?publicado(String(p.id),p.status==='pending_review',ctx):null;},
});
