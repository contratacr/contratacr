import {definirFlujo,type Campo,type Datos,type Flujo,type Opcion,type Texto2} from '@/lib/asistente/flujos/tipos';
import {fold,partesDeZona} from '@/lib/asistente/flujos/leer';
import {getCategoryLabel} from '@/lib/data/categories';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {categoriaDe,nucleo} from '@/lib/asistente/tools/buscar/entender';
import {l} from '@/lib/asistente/tools/crear/_comun';
import {busquedaDe,conBusqueda,esBusqueda} from '@/lib/asistente/memoria';
import guias from '@/lib/price-guides/services.json';
import type {AssistantTool,ToolContext,ToolResult} from '@/lib/asistente/types';

/**
 * PREPARED CONVERSATIONS that end in a result, not in a summary: find someone, where to eat, a job, clients, promotions, prices.
 * Same engine as the rest: one question at a time, answers to tap, and typing always works. Everything is read by rules, so no
 * step waits for the model. The examples of each screen (partes.tsx, EJEMPLOS) start them.
 */
const TODO_EL_PAIS:Texto2={es:'Todo el país',en:'The whole country'};
const zona=(pregunta:Texto2):Campo=>({clave:'zona',tipo:'zona',obligatorio:false,saltar:TODO_EL_PAIS,etiqueta:{es:'Zona',en:'Area'},pregunta});
const lugarDe=(d:Datos)=>partesDeZona(d.zona)?.etiqueta??'';
const CUALQUIERA:Texto2={es:'Cualquiera',en:'Any'};

/** The search of the assistant, with the thread it leaves («Plomería en Heredia») so what comes next is understood. */
async function buscar(tool:()=>Promise<{default:unknown}>,input:Record<string,string>,hilo:string,ctx:ToolContext):Promise<ToolResult>{
 const t=(await tool()).default as AssistantTool;
 if(await ctx.frenoDeBusqueda?.(t.name))return {kind:'answer',text:l(ctx,'Son muchas búsquedas seguidas. Espere un minuto y vuelva a intentarlo.','That is a lot of searches in a row. Wait a minute and try again.')};
 const r=await t.propose(t.input.parse(input) as never,ctx);
 return r.kind==='answer'?{...(esBusqueda(t.name)?conBusqueda(r,busquedaDe(t.name,input)):r),hilo}:r;
}
const en_=(d:Datos,ctx:ToolContext)=>{const z=lugarDe(d);return z?` ${l(ctx,'en','in')} ${z}`:'';};
const guiado=(f:Omit<Flujo,'execute'|'confirmar'|'auth'|'titulo'>&{titulo?:Texto2}):Flujo=>definirFlujo({titulo:{es:'Búsqueda',en:'Search'},auth:'public',confirmar:{es:'Buscar',en:'Search'},
 execute:async()=>({ok:false as const,error:'—'}),parameters:{type:'object',properties:{},required:[]},...f});

/** Places with hours: «open now» changes the list. */
const CON_HORARIO=/^(restaurantes|cafes|farmacias|supermercados|pulperias|ferreterias|talleres|tiendas|mercados-y-carnicerias|veterinarias|gimnasios|belleza|bancos|lavacar|gasolineras)$/;
const conHorario=(d:Datos,ctx:ToolContext)=>{const o=typeof d.que==='string'?objetivoDe(d.que,ctx.locale):null;return !!o&&CON_HORARIO.test(o.pagina?.section??'');};
const abierto:Campo={clave:'abierto',tipo:'opcion',etiqueta:{es:'Horario',en:'Hours'},aplica:conHorario,pregunta:{es:'¿Tiene que estar abierto ahora?',en:'Does it have to be open now?'},
 opciones:[{id:'si',es:'Sí, abierto ahora',en:'Yes, open now',alias:['si','yes','abierto ahora','open now','ahora']},{id:'no',es:'No importa',en:'It does not matter',alias:['no','cualquier horario','any time']}]};
/** The need as a category name when there is one; else the words of the person. */
const necesidad=(t:string,ctx:ToolContext)=>objetivoDe(t,ctx.locale)?.etiqueta[ctx.locale]??(nucleo(t)||t.trim());
const que=(pregunta:Texto2,sugerencias:Texto2[]):Campo=>({clave:'que',tipo:'texto',max:120,etiqueta:{es:'Qué busca',en:'What you need'},pregunta,sugerencias,leer:(t,ctx)=>necesidad(t,ctx),
 extraer:(t,ctx)=>{const o=objetivoDe(t,ctx.locale);return o?o.etiqueta[ctx.locale]:null;},validar:v=>/\p{L}{2}/u.test(String(v))?null:{es:'Escriba qué necesita, por ejemplo "fontanero".',en:'Write what you need, for example "plumber".'}});
const resultadoDeOpciones=(d:Datos,ctx:ToolContext)=>buscar(()=>import('@/lib/asistente/tools/buscar/buscar_opciones'),{que:String(d.que),lugar:lugarDe(d),abierto_ahora:d.abierto==='si'?'sí':''},`${String(d.que)}${en_(d,ctx)}`,ctx);

export const encontrar=guiado({id:'encontrar',description:'Encontrar un profesional o un negocio paso a paso.',
 empieza:/^(ayudeme a |quiero |help me )?(encontrar|find) (un profesional|un negocio|una ferreteria|una farmacia|un supermercado|un taller|una veterinaria|un gimnasio|un salon de belleza|un hotel|a professional|a pro|a business|a hardware store|a pharmacy|a supermarket|a repair shop|a vet|a gym|a beauty salon|a hotel)$/,
 campos:[que({es:'¿Qué necesita?',en:'What do you need?'},[{es:'Fontanería',en:'Plumbing'},{es:'Electricidad',en:'Electrical'},{es:'Limpieza',en:'Cleaning'},{es:'Pintura',en:'Painting'}]),
  zona({es:'¿En qué lugar? Toque una provincia o escriba el cantón.',en:'Where? Tap a province or write the canton.'}),abierto],
 resultado:resultadoDeOpciones});

/** From the sections of shops and places: their first answers are shops and places, not trades. */
const encontrarSitio=(id:string,description:string,empieza:RegExp,pregunta:Texto2,sugerencias:Texto2[])=>guiado({id,description,empieza,
 campos:[{...que(pregunta,sugerencias),extraer:false},zona({es:'¿En qué lugar? Toque una provincia o escriba el cantón.',en:'Where? Tap a province or write the canton.'}),abierto],
 resultado:resultadoDeOpciones});
export const encontrar_tienda=encontrarSitio('encontrar_tienda','Encontrar una tienda paso a paso.',/^(ayudeme a |quiero |help me )?(encontrar una tienda|find a store)$/,
 {es:'¿Qué tipo de tienda?',en:'What kind of store?'},[{es:'Floristería',en:'Flower shop'},{es:'Juguetería',en:'Toy store'},{es:'Librería',en:'Bookstore'},{es:'Joyería',en:'Jewelry store'},{es:'Tiendas',en:'Stores'}]);
export const encontrar_lugar=encontrarSitio('encontrar_lugar','Encontrar un lugar paso a paso.',/^(ayudeme a |quiero |help me )?(encontrar un lugar|find a place)$/,
 {es:'¿Qué lugar busca?',en:'What place are you looking for?'},[{es:'Supermercado',en:'Supermarket'},{es:'Banco',en:'Bank'},{es:'Gasolinera',en:'Gas station'},{es:'Museo',en:'Museum'},{es:'Hospital',en:'Hospital'}]);

export const donde_comer=guiado({id:'donde_comer',description:'Elegir dónde comer paso a paso.',
 empieza:/^(donde comer|buscar donde comer|where to eat|find somewhere to eat|elegir donde comer)$/,
 campos:[{...que({es:'¿Qué se le antoja?',en:'What do you feel like?'},[{es:'Comida típica',en:'Costa Rican food'},{es:'Pizza',en:'Pizza'},{es:'Sushi',en:'Sushi'},{es:'Café',en:'Coffee'},{es:'Lo que sea',en:'Anything'}]),extraer:false,
   leer:(t,ctx)=>/^(lo que sea|cualquier (cosa|restaurante)|anything|any|no se|whatever)$/.test(fold(t))?l(ctx,'Restaurantes','Restaurants'):necesidad(t,ctx)},
  zona({es:'¿En qué lugar? Toque una provincia o escriba el cantón.',en:'Where? Tap a province or write the canton.'}),abierto],
 resultado:resultadoDeOpciones});

const JORNADA:Opcion[]=[{id:'full_time',es:'Tiempo completo',en:'Full time'},{id:'part_time',es:'Medio tiempo',en:'Part time'},{id:'any',...CUALQUIERA,alias:['cualquiera','no importa','any','either','la que sea']}];
export const buscar_trabajo=guiado({id:'buscar_trabajo',description:'Buscar empleo paso a paso.',
 empieza:/^(buscar|encontrar|busco|find|look for) (un )?(empleo|trabajo|a job|jobs|work)$/,
 campos:[{clave:'puesto',tipo:'texto',max:80,extraer:false,etiqueta:{es:'Puesto',en:'Position'},pregunta:{es:'¿Qué trabajo busca?',en:'What kind of job are you looking for?'},
   sugerencias:[{es:'Ventas',en:'Sales'},{es:'Cocina',en:'Kitchen'},{es:'Limpieza',en:'Cleaning'},{es:'Atención al cliente',en:'Customer service'},CUALQUIERA],
   leer:t=>/^(?:(?:busco|trabajo|en|de|a|for|in) )*(cualquiera|cualquier (cosa|trabajo|puesto)|lo que (sea|salga|haya|aparezca|encuentre)|donde sea|no se|no importa|me da igual|any|anything|any job|whatever)$/.test(fold(t))?'empleo':nucleo(t)||t.trim(),validar:v=>/\p{L}{2}/u.test(String(v))?null:{es:'Escriba el puesto, por ejemplo "cajera".',en:'Write the position, for example "cashier".'}},
  zona({es:'¿Dónde quiere trabajar?',en:'Where do you want to work?'}),
  {clave:'jornada',tipo:'opcion',etiqueta:{es:'Jornada',en:'Hours'},opciones:JORNADA,pregunta:{es:'¿Tiempo completo o medio tiempo?',en:'Full time or part time?'}}],
 resultado:async(d,ctx)=>{
  const generico=d.puesto==='empleo',r=await buscar(()=>import('@/lib/asistente/tools/buscar/buscar_empleos'),{puesto:String(d.puesto),lugar:lugarDe(d),tipo:d.jornada==='any'?'':String(d.jornada)},`${l(ctx,generico?'empleos':`trabajo de ${String(d.puesto)}`,generico?'jobs':`${String(d.puesto)} jobs`)}${en_(d,ctx)}`,ctx);
  return r.kind==='answer'?{...r,followUps:[{label:l(ctx,'Hacer mi currículum','Make my résumé'),text:l(ctx,'Hacer mi currículum','Make my résumé'),clave:'flujo:hacer_cv'},{label:l(ctx,'Hacer una carta','Write a cover letter'),text:l(ctx,'Hacer una carta de presentación','Write a cover letter'),clave:'flujo:hacer_carta'}]}:r;
 }});

export const buscar_clientes=guiado({id:'buscar_clientes',description:'Ver solicitudes de clientes paso a paso, para un profesional.',
 empieza:/^(buscar|encontrar|conseguir|find|get) (clientes|solicitudes( de clientes)?|clients|customers|client requests)$/,
 campos:[{clave:'servicio',tipo:'texto',max:80,extraer:false,etiqueta:{es:'Servicio',en:'Service'},pregunta:{es:'¿Qué servicio ofrece?',en:'What service do you offer?'},
   sugerencias:[{es:'Limpieza',en:'Cleaning'},{es:'Electricidad',en:'Electrical'},{es:'Pintura',en:'Painting'},{es:'Todas las solicitudes',en:'All requests'}],
   leer:(t,ctx)=>/^(todas?|todos|all|cualquiera|any)\b/.test(fold(t))?'todas':categoriaDe(t,ctx.locale)?.label??t.trim()},
  zona({es:'¿En qué zona trabaja?',en:'Which area do you work in?'})],
 resultado:(d,ctx)=>buscar(()=>import('@/lib/asistente/tools/buscar/buscar_solicitudes'),{servicio:String(d.servicio),lugar:lugarDe(d)},`${l(ctx,`solicitudes de ${String(d.servicio)}`,`${String(d.servicio)} requests`)}${en_(d,ctx)}`,ctx)});

export const buscar_ofertas=guiado({id:'buscar_ofertas',description:'Ver promociones paso a paso.',
 empieza:/^(buscar|encontrar|ver|find|see) (una promocion|promociones|ofertas|promotions|deals|a deal)$/,
 campos:[{clave:'tema',tipo:'texto',max:80,extraer:false,etiqueta:{es:'Promoción',en:'Promotion'},pregunta:{es:'¿Promociones de qué?',en:'Promotions on what?'},
   sugerencias:[{es:'Belleza',en:'Beauty'},{es:'Comida',en:'Food'},{es:'Limpieza',en:'Cleaning'},{es:'Todas',en:'All of them'}],
   leer:t=>/^(todas?|todos|all|cualquiera|any)\b/.test(fold(t))?'todas':nucleo(t)||t.trim()},
  zona({es:'¿En qué lugar?',en:'Where?'})],
 resultado:(d,ctx)=>buscar(()=>import('@/lib/asistente/tools/buscar/buscar_promociones'),{tema:String(d.tema),lugar:lugarDe(d)},`${l(ctx,'promociones','promotions')}${d.tema==='todas'?'':` ${l(ctx,'de','on')} ${String(d.tema)}`}${en_(d,ctx)}`,ctx)});

const CON_GUIA=Object.keys(guias).map((id):Opcion=>({id,es:getCategoryLabel(id,'es'),en:getCategoryLabel(id,'en')}));
const PRIMERAS=['plomeria','limpieza','pintura','fumigacion','mudanzas','masajes','fotografia','legal'];
export const consultar_precio=guiado({id:'consultar_precio',description:'Consultar cuánto cuesta un servicio con la guía de precios.',
 empieza:/^((ver |consultar |saber )?cuanto cuesta un servicio|consultar precios|how much does a service cost|check prices)$/,
 campos:[{clave:'servicio',tipo:'texto',max:120,extraer:false,etiqueta:{es:'Servicio',en:'Service'},pregunta:{es:'¿De qué servicio quiere saber el precio?',en:'Which service do you want the price of?'},
   sugerencias:PRIMERAS.flatMap(id=>{const o=CON_GUIA.find(x=>x.id===id);return o?[{es:o.es,en:o.en}]:[];}),
   leer:(t,ctx)=>objetivoDe(t,ctx.locale)?.servicio??CON_GUIA.find(o=>fold(o[ctx.locale])===fold(t))?.id??null,noEntendi:{es:'No reconocí ese servicio. Dígalo de otra forma, por ejemplo "pintar una casa".',en:'I did not recognize that service. Say it another way, for example "paint a house".'}}],
 resultado:async(d,ctx)=>{const id=String(d.servicio),r=await (await import('@/lib/asistente/tools/general/ver_precios')).default.propose({servicio:id,lugar:'',trabajo:''},ctx) as ToolResult,nombre=getCategoryLabel(id,ctx.locale);
  return r.kind!=='answer'?r:{...r,hilo:nombre};}});

export const GUIADOS:readonly Flujo[]=[encontrar,encontrar_tienda,encontrar_lugar,donde_comer,buscar_trabajo,buscar_clientes,buscar_ofertas,consultar_precio];
