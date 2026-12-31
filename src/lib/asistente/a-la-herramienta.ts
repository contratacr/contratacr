import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {leCobraron,sigueCotizando} from '@/lib/asistente/de-quien-la-cotizacion';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {cortesia,respuestaFija} from '@/lib/asistente/limites';
import {PANTALLAS_PRO,type TemaPro} from '@/lib/asistente/mi-negocio-pro';
import type {ToolContext,ToolResult} from '@/lib/asistente/types';

/**
 * THE ASSISTANT ONLY GUIDES (Isaac, 25-Dec-2026). It builds no document and fills no form: it says where that is done and gives the
 * button to the manual tool, empty. Nothing the person wrote goes with it, so nothing can be misread or made up.
 * The guided flows and the drafting tools stay in the code; ASISTENTE_FLUJOS=on brings them back.
 */
type Destino={es:string;en:string;cta:{es:string;en:string};ruta:(d:Record<string,unknown>,path:string)=>string;cuenta?:boolean};
const fija=(r:string)=>()=>r;
/** A value of the open page that may go into an address: a slug or an id, never free text. */
const deLaPagina=(v:unknown)=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{1,120}$/.test(v)?v:'';
const enPagina=(path:string,re:RegExp)=>re.exec(path.replace(/^\/en(?=\/)/,''))?.[0]??'';
const PANEL='/dashboard/profesional';

const DESTINOS:Record<string,Destino>={
 hacer_cotizacion:{es:'Las cotizaciones para sus clientes se hacen en la herramienta Cotizaciones: ahí escribe el cliente, los trabajos y los precios, y la envía.',en:'Quotes for your clients are made in the Quotes tool: you enter the client, the work and the prices there, and send it.',cta:{es:'Ir a Cotizaciones',en:'Open Quotes'},ruta:fija('/cotizar')},
 hacer_cv:{es:'El currículum se hace en la herramienta Currículum: lo llena paso a paso o sube uno que ya tenga, y lo descarga en PDF.',en:'Resumes are made in the Resume tool: you fill it in step by step or upload one you have, and download it as a PDF.',cta:{es:'Hacer mi currículum',en:'Make my resume'},ruta:fija(`${PANEL}?tab=cv&nuevo=1`),cuenta:true},
 hacer_carta:{es:'La carta se hace en la herramienta Carta de presentación: la llena paso a paso y la descarga en PDF.',en:'Letters are made in the Cover letter tool: you fill it in step by step and download it as a PDF.',cta:{es:'Hacer mi carta',en:'Write my letter'},ruta:fija(`${PANEL}?tab=carta&nuevo=1`),cuenta:true},
 crear_solicitud:{es:'Publique una solicitud: usted cuenta qué necesita y en qué zona, y le llegan propuestas para comparar. Es gratis.',en:'Post a request: you say what you need and where, and you get proposals to compare. It is free.',cta:{es:'Publicar solicitud',en:'Post a request'},ruta:fija('/publicar-solicitud')},
 pedir_cotizacion:{es:'Abra el perfil de quien le interesa y toque "Cotizar". Si prefiere que varios le coticen, publique una solicitud.',en:'Open the profile of the one you like and tap "Get a quote". If you want several quotes, post a request.',cta:{es:'Publicar solicitud',en:'Post a request'},ruta:fija('/publicar-solicitud')},
 publicar_empleo:{es:'Los empleos se publican en este formulario. Es gratis y usted lo revisa antes de enviarlo.',en:'Jobs are posted with this form. It is free and you review it before sending it.',cta:{es:'Publicar empleo',en:'Post a job'},ruta:fija('/empleos/publicar')},
 publicar_promocion:{es:'Las promociones se publican en este formulario, con el precio, la foto y hasta cuándo duran.',en:'Promotions are posted with this form, with the price, the photo and the end date.',cta:{es:'Publicar promoción',en:'Post a promotion'},ruta:fija('/promociones/publicar')},
 postularme:{es:'La postulación se envía desde el empleo que le interesa, con el botón "Postularme".',en:'You apply from the job you like, with the "Apply" button.',cta:{es:'Ver empleos',en:'See jobs'},ruta:(d,path)=>deLaPagina(d.empleo)?`/empleos/${deLaPagina(d.empleo)}/postular`:enPagina(path,/^\/empleos\/[a-z0-9-]*[0-9a-f]{8}[a-z0-9-]*/)||'/empleos'},
 enviar_propuesta:{es:'La propuesta se envía desde la solicitud del cliente.',en:'You send your proposal from the client\'s request.',cta:{es:'Ver solicitudes',en:'See requests'},ruta:(_d,path)=>enPagina(path,/^\/solicitudes\/[a-z0-9-]*[0-9a-f]{8}[a-z0-9-]*/)||'/solicitudes'},
 cambiar_precio:{es:'Sus precios se cambian en "Servicios".',en:'You change your prices in "Services".',cta:{es:'Ir a Servicios',en:'Open Services'},ruta:fija(`${PANEL}?tab=services`),cuenta:true},
 agregar_servicio:{es:'Los servicios que ofrece se agregan en "Servicios".',en:'You add the services you offer in "Services".',cta:{es:'Ir a Servicios',en:'Open Services'},ruta:fija(`${PANEL}?tab=services`),cuenta:true},
 cambiar_horario:{es:'Su horario se cambia en Mi perfil.',en:'You change your hours in My profile.',cta:{es:'Editar mi horario',en:'Edit my hours'},ruta:fija(`${PANEL}?tab=profile&mode=offer&focus=hours`),cuenta:true},
 cambiar_zonas:{es:'Las zonas donde trabaja se cambian en Mi perfil.',en:'You change the areas you work in from My profile.',cta:{es:'Editar mis zonas',en:'Edit my areas'},ruta:fija(`${PANEL}?tab=profile&mode=offer&focus=location`),cuenta:true},
 favorito:{es:'Para guardar un perfil o un anuncio, ábralo y toque "Guardar". Aquí están los que ya guardó.',en:'To save a profile or a post, open it and tap "Save". Here are the ones you saved.',cta:{es:'Ver mis favoritos',en:'See my favorites'},ruta:fija(`${PANEL}?tab=saved`),cuenta:true},
 caso_soporte:{es:'Cuéntele al equipo de soporte qué pasó y le responden en su caso.',en:'Tell the support team what happened and they answer in your case.',cta:{es:'Ir a soporte',en:'Go to support'},ruta:fija('/soporte')},
 redactar_resena:{es:'La reseña se escribe en el perfil de quien le atendió. Búsquelo, abra el perfil y toque "Reseñas".',en:'You write the review on the profile of whoever helped you. Find them, open the profile and tap "Reviews".',cta:{es:'Buscar a quien le atendió',en:'Find who helped you'},ruta:(_d,path)=>enPagina(path,/^\/profesionales\/[a-z0-9-]+/)||'/buscar'},
 configurar_perfil:{es:'Su descripción y sus datos se editan en Mi perfil.',en:'You edit your description and details in My profile.',cta:{es:'Ir a mi perfil',en:'Open my profile'},ruta:fija(`${PANEL}?tab=profile`),cuenta:true},
};
/** The tools that only draft what the person would send or save: the same rule. */
DESTINOS.redactar_cv=DESTINOS.hacer_cv!;
DESTINOS.redactar_carta=DESTINOS.hacer_carta!;
/** And the ones of the assistant inside Mi negocio: the empty form of each, never a card with what was understood. */
const DE_MI_NEGOCIO:Record<string,TemaPro>={crear_cita:'cita',crear_cliente:'cliente',crear_cotizacion:'cotizacion',crear_factura:'factura',crear_proyecto:'proyecto',actualizar_trabajo:'proyecto',anotar_en_proyecto:'proyecto',crear_tarea:'tarea',redactar_whatsapp:'clientes'};
for(const [id,tema] of Object.entries(DE_MI_NEGOCIO)){const {es,en,cta,ruta}=PANTALLAS_PRO[tema];DESTINOS[id]={es,en,cta:{es:cta[0]!,en:cta[1]!},ruta:fija(ruta),cuenta:true};}

export const flujosDelChat=()=>process.env.ASISTENTE_FLUJOS?.trim()==='on';
/** Whether this flow or tool is answered with its manual tool instead. */
export const vaALaHerramienta=(id:string)=>!flujosDelChat()&&Object.hasOwn(DESTINOS,id);

/** The cards of the two documents, as they begin. */
export const textosDeFicha=(l:'es'|'en'):string[]=>['hacer_cv','hacer_carta'].map(id=>DESTINOS[id]![l]);
export function laHerramienta(id:string,ctx:Pick<ToolContext,'locale'|'user'>,datos:Record<string,unknown>={},path=''):ToolResult&{kind:'answer'}{
 const d=DESTINOS[id]!,l=ctx.locale,slug=deLaPagina(datos.profesional);
 const perfil=id==='pedir_cotizacion'&&slug;
 const texto=perfil?{es:'La cotización se pide con el formulario de este perfil.',en:'You ask for the quote with the form on this profile.'}[l]:d[l];
 const ruta=perfil?`/profesionales/${slug}?cotizar=1`:d.ruta(datos,path);
 const nota=d.cuenta&&!ctx.user?(l==='en'?' You need an account; it is free.':' Necesita una cuenta; es gratis.')
  :id==='hacer_cotizacion'&&ctx.user&&!ctx.user.isProfessional&&!ctx.user.isAdminPro?(l==='en'?' It asks for a professional profile, which is free.':' Le pide un perfil profesional, que es gratis.'):'';
 return {kind:'answer',text:texto+nota,href:`${prefijoDeIdioma(l)}${ruta}`,ctaLabel:perfil?(l==='en'?'Get a quote':'Pedir cotización'):d.cta[l]};
}

/** `execute` of a flow whose saving is no longer done from the chat: the button to its tool. */
export const noSeGuardaAqui=(id:string)=>async(_datos:unknown,ctx:Pick<ToolContext,'locale'|'user'>)=>{const h=laHerramienta(id,ctx);return {ok:false as const,error:h.text,href:h.href,ctaLabel:h.ctaLabel};};

/** What the panel only has for those who offer services (OFFER_ONLY of mi-panel.tsx): it sends a client to «Mis solicitudes» instead. */
export const SOLO_DE_QUIEN_OFRECE=['received_requests','services','photos','quotes','verificacion','jobs','offers','completion'] as const;
const DE_QUIEN_OFRECE=new RegExp(`/dashboard/profesional\\?(?:.*&)?(?:tab=(?:${SOLO_DE_QUIEN_OFRECE.join('|')})|focus=\\w+)(?:&|$)`);
/** A client who asks for one of those: the profile they need first, never a button that ends somewhere else. */
export function paraUnCliente<T extends object>(r:T,l:'es'|'en'):T{
 if(!('href' in r)||typeof r.href!=='string'||!DE_QUIEN_OFRECE.test(r.href))return r;
 const texto='text' in r&&typeof r.text==='string'?r.text:'';
 return {...r,text:`${texto} ${l==='en'?'That needs a professional profile, which is free.':'Para eso necesita un perfil profesional, que es gratis.'}`.trim(),href:`${prefijoDeIdioma(l)}/registro/profesional`,ctaLabel:l==='en'?'Create my professional profile':'Crear mi perfil profesional'};
}

const fold=unaVezPorTexto((t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f’']/g,'').toLowerCase(),200);
/** A question, or looking for somebody or something: a new need, not more of the document. */
const OTRA_NECESIDAD=/\?|\b(?:busco|buscando|ocupo|necesito|quien|donde|cuanto|como(?! \d)|hay|publi\w*|looking|find|need|who|where|how|any)\b/;
/** Work, studies, who they are. Not «tengo» alone: «tengo una fuga» is a need. */
const DE_SU_HISTORIA=/\b(?:soy|me llamo|trabaje|trabajo en|he sido|he trabajado|estudie|maneje|cuide|hablo|experiencia|licencia|noveno ano|bachiller\w*|tengo \d+ anos|quiero ser|estudio|trabajo (?:\w+ )?(?:\d+|un|dos|tres|cuatro|cinco|diez) (?:anos?|meses)|(?:mi|my) (?:espos[oa]|marido|mama|papa|madre|padre|herman[oa]|hij[oa]|novi[oa]|mom|mother|dad|father|wife|husband|brother|sister|son|daughter) (?:es|is|era|was|tiene|has|trabaj\w*|works?)|i want to be|(?:say|put|write|mention|pong\w*|dig(?:a|ale)) (?:que |that )?(?:yo |i |im |ive |tengo|hablo|soy|se |puedo|cumplo|he )|my name|(?:mi|my) (?:ultimo |primer |unico |last |first |only )?(?:trabajo|empleo|puesto|job) (?:anterior )?(?:fue|era|es|was|is)|aprendi|i learned|i taught|i cleaned|i cooked|i sold|i drove|i drive|i cook|i clean|i sell|i was an?|i used to|era|fui|manejo|cocino|atiendo|atendia|vendia|cocinaba|limpiaba|i am|im|i worked|i took care|i studied|i speak|experience|license|i have \d+ years)\b/;
/** Their own need or money, not a line of what they charge: «tengo 50 mil para pintar la casa». */
const ES_SUYO=/\b(?:tengo|tenemos|presupuesto|se me|i have|i ve got|budget)\b/;
/** «Es para pintar una casa, 3 cuartos y la sala», «remodelación de baño en Santo Domingo» (the work, not who does it), right after the button to Quotes. */
const DEL_TRABAJO=/^(?:(?:y )?es [a-z]{2,}(?:ar|er|ir)\b|(?:y |and )?(?:es|son|seria|it ?s|its|it is|they are) (?:para|por|for|to|un|una|unos|unas|a|an|\d+)\b|(?:un |una |la |el |a |the )?(?:remodelacion|instalacion|reparacion|construccion|pintura|limpieza|cambio|arreglo|mantenimiento|installation|installing|remodel\w*|repair\w*|painting|rewiring|replac\w*)\b)/;
const CON_DOCUMENTO=['hacer_cotizacion','hacer_cv','hacer_carta','publicar_empleo','cambiar_horario'] as const;
/** «Ahora los sábados de 8 a 12» after the button to the hours. */
const DE_HORARIO=/\b(?:abrimos|abro|atiendo|atendemos|cerrado|cerramos|lunes|sabados?|domingos?|open|closed|mondays?|saturdays?|sundays?)\b/;
/** «Weekends only, paying 2500 an hour» after the job form: a detail of the post, not somebody who does that work. */
const DEL_PUESTO=/\b(?:paying|i pay|salary|weekends?|part time|full time|per hour|an hour|pago|pagando|pagamos|salario|horario|fines de semana|medio tiempo|tiempo completo|por hora)\b/;
const sigueAviso=(l:'es'|'en')=>l==='en'?'You write that directly in the tool; I do not fill it in here.':'Eso se escribe directamente en la herramienta; aquí no lo lleno.';
/**
 * «Le hago 10 % de descuento», «soy Alexander, fui peón dos años», right after the button: they are still telling the document.
 * It is not a search. The same button again; nothing of it is kept or filled.
 */
export function sigueElDocumento(texto:string,anterior:string,ctx:Pick<ToolContext,'locale'|'user'>):(ToolResult&{kind:'answer'})|null{
 const id=CON_DOCUMENTO.find(x=>anterior.startsWith(laHerramienta(x,ctx).text))??(anterior.startsWith(sigueAviso(ctx.locale))?CON_DOCUMENTO.find(x=>anterior.endsWith(laHerramienta(x,ctx).ctaLabel!+'.')):/* After a sum of theirs, or when it could not be added up. */DE_LA_SUMA.test(anterior)?'hacer_cotizacion':undefined);
 if(!id)return null;
 const t=fold(texto);if(OTRA_NECESIDAD.test(t))return null;
 const sigue=id==='hacer_cotizacion'?!ES_SUYO.test(t)&&!leCobraron(texto)&&(sigueCotizando(texto)||DEL_TRABAJO.test(t)||PARA_QUIEN.test(t)||/* A name alone, with the quote open: whose it is. */NOMBRE_SOLO.test(texto.trim())||numerosDichos(texto).some(n=>n.monto&&n.valores[0]!>=1000)):id==='publicar_empleo'?DEL_PUESTO.test(t)||/^(?:(?:mejor|y|and|ojala|better) )*(?:alguien |someone |una persona )?(?:que|who) (?:\w+ ?){1,8}$/.test(t)||/^(?:es |its |it is |queda )?(?:en|in|near|por) (?:\w+ ?){1,4}$/.test(t):id==='hacer_carta'?DE_SU_HISTORIA.test(t)||/^(?:(?:y |and )?(?:es|seria|it ?s|its) )?(?:para|en|de|for|at|as|with) \w/.test(t)&&t.split(' ').length<=8:id==='cambiar_horario'?DE_HORARIO.test(t):DE_SU_HISTORIA.test(t);
 if(!sigue)return null;
 const h=laHerramienta(id,ctx);
 return {...h,text:`${sigueAviso(ctx.locale)} ${h.ctaLabel}.`};
}
/** «Cliente Soda Mi Pueblo, en Liberia», «y el 50% por adelantado»: of the quote, not a place to eat. */
const PARA_QUIEN=/^(?:(?:y|and|el|la|the|es|para) )*(?:cliente|client|customer)\b|^(?:y |and )?(?:(?:a|al) nombre de|de parte de|made out to|under the name|for (?:mr|mrs|ms)|(?:es |va )?para (?:don|dona|el senor|la senora|la familia)) \w+|^(?:y |and )?(?:quit\w*|saque\w*|borre\w*|elimine\w*|remove|take out) (?!(?:una? )?(?:manchas?|muelas?|stains?|teeth|tooth)\b)|\bpor adelantado\b|\bup ?front\b/;
const NOMBRE_SOLO=/^\p{Lu}[\p{L}.&]+(?: (?:(?:de|del|la|las|los|el|y|of|the|and) )*[\p{Lu}\d][\p{L}\d.&]*){1,4}\.?$/u;
const DE_LA_SUMA=/(?:montos que usted me dio|amounts you gave me|Escriba cada renglón en Cotizaciones|Enter each line in Quotes)|^(?:Monto|Amount): |^[₡$\d][^\n=]* = [₡$]\d/;
/** They look for something or ask: not their experience with somebody. */
const PIDE_O_PREGUNTA=/\?|\b(?:busco|ocupo|necesito|quiero (?!recomend|decir|dejar|poner|agradec)|donde|cuanto|como (?:hago|borro|cambio|edito)|looking for|i need|find me|how (?:do|can)|where)\b/;
const sigueResena=(l:'es'|'en')=>l==='en'?'You write that on the review itself; I do not post it from here.':'Eso se escribe en la reseña misma; desde aquí no la publico.';
/** «Llegó tarde pero quedó muy bien, 4 estrellas», after how to leave a review: the way there again, never a search. */
export function sigueLaResena(texto:string,anterior:string,ctx:Pick<ToolContext,'locale'|'user'>,path=''):(ToolResult&{kind:'answer'})|null{
 const l=ctx.locale,fija=respuestaFija('ccr_dejar_resena',l),h=laHerramienta('redactar_resena',ctx,{},path);
 if(!(fija.kind==='answer'&&anterior.startsWith(fija.text)||anterior.startsWith(h.text)||anterior.startsWith(sigueResena(l))))return null;
 const t=fold(texto);if(t.trim().split(/\s+/).length<3||PIDE_O_PREGUNTA.test(t)||cortesia(texto)&&!/\b(?:estrellas?|stars?|llego|quedo|hizo|trabajo|came|did|work|clean\w*|recom\w*|hire)\b/.test(t))return null;
 return {...h,text:`${sigueResena(l)} ${h.text}`};
}
