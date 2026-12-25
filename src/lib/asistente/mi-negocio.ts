import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {fold as doblar} from '@/lib/asistente/flujos/leer';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * WHAT AN OWNER ASKS ABOUT THEIR OWN BUSINESS. Rules only: the topic is read here and answered with the button to its screen, empty, of
 * the right business (`?lugar=`). Pure: the businesses come from the caller, read for the account of the session on every message, so
 * somebody who no longer manages one never sees it named. The screen checks the permission again; nothing is changed from the chat.
 */
type L='es'|'en';
export type Negocio={slug:string;name:string;vertical:string;status:string};
export type Suyos={negocios:readonly Negocio[];reclamos:readonly {slug:string;name:string;waitingCode:boolean}[]};
export type TemaDeDueno='disputa'|'reclamo'|'cerrar'|'equipo'|'resenas'|'menu'|'precios'|'fotos'|'reservas'|'eventos'|'pedir'|'ofertas'|'estadisticas'|'mensajes'|'aparecer'|'ubicacion'|'nombre'|'horario'|'contacto';
type Respuesta=ToolResult&{kind:'answer'};

/** The words of the topics, as they are typed in a hurry. */
const fold=(t:string)=>doblar(t).replace(/[^a-z0-9ñ ]+/g,' ').replace(/ñ/g,'n').replace(/\s+/g,' ').trim()
 .replace(/\b(?:horaio|orario|horarrio|horraio|oraio|horairo)(s?)\b/g,'horario$1').replace(/\b(?:reserbas?|resevas?|reservaciones)\b/g,'reservas').replace(/\b(?:resevations?|reservatons?)\b/g,'reservations')
 .replace(/\b(?:recenas?|resenias?|reseñias?)\b/g,'resenas').replace(/\b(?:meno|menuu)\b/g,'menu');
const COMIDA='restaurantes?|soda|sodita|cafeteria|cafe|pizzeria|marisqueria|bar|panaderia|reposteria|restaurants?|coffee shop|bakery';
const RUBRO=`(?:negocios?|negocito|local|empresa|emprendimiento|${COMIDA}|hotel|hotelito|hostal|cabinas|ferreteria|tienda|pulperia|farmacia|supermercado|veterinaria|taller|barberia|salon|spa|gimnasio|lavacar|parqueo|clinica|consultorio|floristeria|libreria|carniceria|verduleria|business(?:es)?|company|shop|store|hostel|pharmacy|hardware store|gym|clinic|garage)`;
const r=(s:string)=>new RegExp(`\\b(?:${s})\\b`);
/** «Mi restaurante», «tengo una soda», «our shop»: theirs, said so. */
const MIO=r(`(?:mis?|nuestr[oa]s?|my|our)(?: \\w+)? ${RUBRO}|(?:tengo|tenemos|soy (?:el |la )?duen[oa] de(?:l)?|i (?:own|have|run)|we (?:own|have|run))(?: \\w+){0,2} ${RUBRO}`);
/** «La soda», «del negocio»: theirs only when the account manages one. */
const EL=r(`(?:el|la|los|las|del|al|the|this|este|esta)(?: \\w+)? ${RUBRO}`),RUBRO_SOLO=r(RUBRO);
/** A service or a place they look for, or a vacancy: never about their page. */
const BUSCA=r('busco|buscando|quien (?:me )?(?:haga|hace|puede|pueda|disene|tome|sabe)|alguien (?:que|para)|disenador\\w*|disenar|diseno de|fotografo|fotografia|imprimir|imprenta|rotulo|cotiza\\w*|presupuesto|looking for|find me|someone (?:to|who)|who can|designer|photographer|print\\w*|cuanto (?:cobran|cuesta|sale|vale)|how much|near me|cerca|empleos?|vacantes?|puesto|contratar|hire|hiring|vacancy');
const HACE='cambi\\w*|actualiz\\w*|edit\\w*|pon(?:er\\w*|go|erle)|pongo|sub(?:ir|o|irl[oa]|iendo)|agreg\\w*|anad\\w*|correg\\w*|corrij\\w*|quit\\w*|borr\\w*|elimin\\w*|public\\w*|modific\\w*|change|update|edit|add|upload|remove|delete|replace|set|fix (?:the|my|our)|publish|post';
/** A document, something of their account as a customer, or a fault: the rest of the assistant has its answer. */
const OTRA_COSA=r('cotizacion(?:es)?|factura|iva|curriculum|cv|carta de|solicitud|favorit\\w*|corazon|guard(?:e|ado|ada|amos)|mi cuenta|my account|se pierden|quotes?|invoices?|resume|cover letter|saved|favorites?|no me deja|no puedo (?:sub|entr|ver|cambi|pon)\\w*|no funciona|da error|can ?t (?:upload|see|open|log|sign|change)|does ?n ?t work|not working');
const DIAS=r('lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?|temprano|tarde|a las \\d+|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|holidays?|early');
const con=(cosa:string,verbo=HACE)=>{const a=r(verbo),b=r(cosa);return (t:string)=>a.test(t)&&b.test(t);};
const cerrar=r(`(?:borr\\w*|elimin\\w*|quit\\w*|cerr(?:e|ar|amos|aron)|sac(?:ar|o|en)|traspas\\w*|vendi|vendimos|de baja|delete|remove|take|close[d]?|transfer\\w*|sold)(?: (?:a|mi|el|la|este|esta|nuestr[oa]|my|our|the|this|down))+ ${RUBRO}`);

/** [topic, whether the message is that, whether it is enough without naming the business (`suelto`)]. The first one wins. */
const TEMAS:[TemaDeDueno,(t:string)=>boolean,boolean][]=[
 ['disputa',t=>r('otr[oa]s?(?: persona)?|alguien|someone(?: else)?|somebody(?: else)?').test(t)&&r('reclam\\w*|se adueno|administra|maneja|claimed|manages').test(t)&&!/\b(?:que|para que) (?:me )?(?:ayude|administre)/.test(t),false],
 ['reclamo',t=>r('reclam(?:o|e|ar|ado|ando|amos)|(?:my|the) claim|claimed|claiming').test(t)||r('pendiente|sin verificar|verificacion|verificar|pending|verification').test(t),true],
 ['cerrar',t=>cerrar.test(t)&&!DIAS.test(t),false],
 ['equipo',t=>r(`quit\\w*|sac(?:ar|o)|elimin\\w*|borr\\w*|agreg\\w*|anad\\w*|cambi\\w*|invit\\w*|met(?:er|o)|pon(?:er|go)|remove|add|invite|change`).test(t)&&r('administrador\\w*|gerentes?|managers?|admins?').test(t)||RUBRO_SOLO.test(t)&&(r('d(?:ar|arle|oy|en) acceso|tenga acceso|give (?:\\w+ ){1,3}access|administre|(?:la|lo|le|ella|el) (?:ayude a )?(?:maneje|manejar)|can manage|to manage').test(t)||r(`manej(?:e|en|ar)(?: (?:a|mi|el|la|este|esta|nuestr[oa]))+ ${RUBRO}`).test(t)||r('quit\\w*|sac(?:ar|o)|agreg\\w*|cambi\\w*').test(t)&&r('encargad\\w*').test(t)),true],
 ['resenas',t=>r('resenas?|comentarios?|calificacion(?:es)?|opinion(?:es)?|estrellas?|reviews?|ratings?|stars?|comments?').test(t)&&r('contest\\w*|respond\\w*|borr\\w*|quit\\w*|elimin\\w*|report\\w*|reply|answer|respond|delete|remove|me (?:pus\\w*|dej\\w*)').test(t)&&!/\b(?:que (?:escribi|deje|puse|hice)|i (?:wrote|left|posted))\b/.test(t)||(MIO.test(t)||EL.test(t))&&r('resenas?|reviews?').test(t)&&r('ver|veo|leer|see|read').test(t),true],
 ['menu',con('menus?|platillos?|platos?|la carta',HACE+'|hac(?:er|emos)|lo pongo|la pongo|se pone'),true],
 ['reservas',t=>r('reservas?|reservations?|bookings?').test(t)&&r('v(?:er|eo)|activ\\w*|desactiv\\w*|recib\\w*|acept\\w*|confirm\\w*|rechaz\\w*|apag\\w*|quit\\w*|manej\\w*|administr\\w*|de hoy|see|manage|turn|take|accept|enable|today').test(t)&&!/\b(?:mis|my) reserv/.test(t)&&!/\breservar\b/.test(t),true],
 ['pedir',t=>r('boton (?:de |para )?pedir|pedidos? (?:en linea|a domicilio|por whatsapp)|order (?:button|online)|online orders?').test(t),true],
 ['eventos',con('eventos?|musica en vivo|karaoke|events?|live music','public\\w*|pon(?:er|go)|sub(?:ir|o)|agreg\\w*|anunci\\w*|cre(?:ar|o)|publish|post|add|announce|create'),true],
 ['ofertas',con('promocion(?:es)?|ofertas?|descuentos?|2x1|dos por uno|combos?|promotions?|discounts?|deals?|specials?',HACE+'|anunci\\w*|hac(?:er|emos)|cre(?:ar|o)|announce|create'),false],
 ['estadisticas',t=>r('estadisticas?|statistics|stats').test(t)||r('ver|veo|cuantas|mis').test(t)&&r('visitas').test(t)||r('cuant[oa]s?|how many').test(t)&&r('vist[oa]s?|vieron|ven|entr\\w*|visit\\w*|views?|viewed|looked|seen|saw').test(t),true],
 ['mensajes',t=>r('mensajes?|messages?|me escriben|nos escriben|chats?').test(t)&&r('ver|veo|donde|contest\\w*|respond\\w*|where|see|reply|answer').test(t),false],
 ['aparecer',t=>r('no (?:me |nos )?(?:aparezco|aparecemos|salgo|salimos|encuentran)').test(t)||RUBRO_SOLO.test(t)&&r('cuando (?:sale|aparece|publican|se publica|lo publican)|when (?:will|does|is)(?: \\w+){1,3} (?:published|public|live|appear|show)|no (?:me |nos |lo |la )?(?:apare[cz]\\w*|sale[n]?|encuentr\\w*|muestr\\w*)|no esta saliendo|(?:not|isn ?t|aren ?t|doesn ?t|don ?t)(?: (?:my|our) \\w+(?: \\w+)?)? (?:show\\w*|appear\\w*|listed|come up)|can ?t find').test(t),true],
 ['ubicacion',t=>r('nos (?:pasamos|mudamos|trasladamos|cambiamos)|cambiamos de local|we moved').test(t)||RUBRO_SOLO.test(t)&&r('(?:sale|aparece|esta|shows?|is) (?:\\w+ )?(?:en|in|as) (?:otr[oa]|un|una|another|the wrong) (?:canton|provincia|distrito|lugar|pueblo|province|town|place)').test(t)||con('direccion|ubicacion|mapa|address|location|pin',HACE+'|mal[ao]?|equivocad\\w*|wrong')(t),true],
 ['nombre',con('nombre|name',HACE+'|mal|equivocad\\w*|wrong'),false],
 ['horario',t=>con('horarios?|hours',HACE+'|mal|equivocad\\w*|wrong')(t)||r('abrimos|cerramos|abro|cierro|(?:no|vamos a|voy a) (?:abrir|cerrar)|we (?:open|close)|(?:we ?re|we are|were) (?:open|closed)').test(t)&&DIAS.test(t),true],
 ['contacto',con('telefonos?|whatsapp|correo|sitio web|pagina web|instagram|descripcion|phone|email|website|description'),false],
 ['precios',con('precios?|prices?',HACE),false],
 ['fotos',t=>con('fotos?|imagen(?:es)?|logo|logotipo|portada|photos?|pictures?|images?|cover',HACE+'|cargar')(t)&&!/\b(?:foto|photo) de perfil|profile (?:photo|picture)|(?:mi|my) (?:foto|photo|picture)\b/.test(t),true],
];
export type Leido={tema:TemaDeDueno;/** They say it is theirs. */suyo:boolean;/** They name a kind of business. */rubro:boolean;/** Enough for an account that manages one. */suelto:boolean};
export function temaDeDueno(text:string):Leido|null{
 const t=fold(text);if(!t||t.split(' ').length>30)return null;
 for(const [tema,es,suelto] of TEMAS){
  if(!es(t))continue;
  // «No aparezco cuando busco mi soda»: that «busco» is the site's own search.
  if(tema!=='aparecer'&&BUSCA.test(t))return null;
  if(OTRA_COSA.test(t)&&!['disputa','reclamo','cerrar','mensajes'].includes(tema))return null;
  const suyo=MIO.test(t),rubro=RUBRO_SOLO.test(t);
  return {tema,suyo,rubro,suelto:suelto&&t.split(' ').length<=16||EL.test(t)||suyo};
 }
 return null;
}
/** One word is enough inside Mi negocio: «el menu», «reservas». */
const SOLO:[RegExp,TemaDeDueno][]=[[/^(?:(?:el|ver|the) )*menu$/,'menu'],[/^(?:(?:las|ver|the) )*(?:reservas|reservations)$/,'reservas'],[/^(?:(?:las|ver|the) )*(?:resenas?|reviews?)$/,'resenas'],[/^(?:(?:los|ver|the) )*(?:eventos|events)$/,'eventos']];
export const temaSuelto=(text:string):Leido|null=>{const t=fold(text),x=SOLO.find(([re])=>re.test(t))?.[1];return x?{tema:x,suyo:false,rubro:false,suelto:true}:null;};

const DE_COMIDA=['restaurant','cafe_bar'],comida=(n:Negocio)=>DE_COMIDA.includes(n.vertical);
const PALABRAS:[RegExp,string[]][]=[[r(COMIDA),DE_COMIDA],[r('hotel|hotelito|hostal|hostel|cabinas'),['lodging']],[r('ferreteria|hardware store'),['hardware']],[r('farmacia|pharmacy'),['pharmacy']],[r('pulperia'),['convenience']],[r('supermercado'),['grocery']],
 [r('veterinaria'),['vet_pets']],[r('taller|garage'),['auto_services']],[r('barberia|salon|spa'),['beauty']],[r('gimnasio|gym'),['fitness']],[r('lavacar'),['car_wash']],[r('parqueo'),['parking']],[r('clinica|consultorio|clinic'),['health']],[r('carniceria|verduleria'),['food_shop']],[r('tienda|store|shop'),['retail']]];
/** Which of them the message is about: its name, then its kind; all of them when it does not say. */
export function cuales(text:string,negocios:readonly Negocio[]):Negocio[]{
 const t=` ${fold(text)} `,sin=(n:Negocio)=>fold(n.name).split(' ').filter(w=>w.length>2&&!RUBRO_SOLO.test(w)&&!/^(?:los|las|del|the)$/.test(w));
 const porNombre=negocios.filter(n=>t.includes(` ${fold(n.name)} `)||sin(n).length>0&&sin(n).every(w=>t.includes(` ${w} `)));
 if(porNombre.length)return porNombre;
 const clases=PALABRAS.filter(([re])=>re.test(t)).flatMap(([,v])=>v),porClase=negocios.filter(n=>clases.includes(n.vertical));
 return porClase.length?porClase:[...negocios];
}

type Pantalla={ruta:string;es:string;en:string;cta:[string,string]};
const H='/dashboard/negocio';
const PANTALLAS:Partial<Record<TemaDeDueno,Pantalla>>={
 resenas:{ruta:'/dashboard/negocio/resenas',es:'Las reseñas se contestan en la pantalla Reseñas de su negocio. No se pueden borrar; si una incumple las reglas, repórtela desde la página pública del negocio.',en:'You reply to reviews on the Reviews screen of your business. They cannot be deleted; if one breaks the rules, report it from the public page of the business.',cta:['Ver las reseñas','See the reviews']},
 menu:{ruta:'/dashboard/negocio/menu',es:'El menú y sus precios se cambian en la pantalla Menú de su negocio.',en:'You change the menu and its prices on the Menu screen of your business.',cta:['Abrir el menú','Open the menu']},
 fotos:{ruta:'/dashboard/negocio/fotos',es:'Las fotos, el logo y la portada se cambian en la pantalla Fotos de su negocio.',en:'You change the photos, the logo and the cover on the Photos screen of your business.',cta:['Abrir las fotos','Open the photos']},
 reservas:{ruta:'/dashboard/negocio/reservas',es:'Las reservas de mesa se activan, se ven y se confirman en la pantalla Reservas de su negocio.',en:'You turn on, see and confirm table reservations on the Reservations screen of your business.',cta:['Abrir las reservas','Open the reservations']},
 eventos:{ruta:'/dashboard/negocio/lugar',es:'Los eventos se publican en la pantalla Eventos de su negocio.',en:'You publish events on the Events screen of your business.',cta:['Abrir los eventos','Open the events']},
 pedir:{ruta:'/dashboard/negocio/lugar',es:'El botón "Pedir" se configura en la misma pantalla de los eventos de su negocio.',en:'You set up the "Order" button on the same screen as the events of your business.',cta:['Configurar el botón "Pedir"','Set up the "Order" button']},
 ofertas:{ruta:'/dashboard/negocio/ofertas',es:'Las promociones de su negocio se publican en su pantalla Promociones.',en:'You publish the promotions of your business on its Promotions screen.',cta:['Abrir las promociones','Open the promotions']},
 estadisticas:{ruta:'/dashboard/negocio/estadisticas',es:'Cuántas personas vieron su negocio está en su pantalla Estadísticas.',en:'How many people saw your business is on its Statistics screen.',cta:['Ver las estadísticas','See the statistics']},
 mensajes:{ruta:'/dashboard/negocio/mensajes',es:'Lo que le escriben los clientes está en la pantalla Mensajes y cotizaciones de su negocio.',en:'What customers write to you is on the Messages and quotes screen of your business.',cta:['Ver los mensajes','See the messages']},
 horario:{ruta:'/dashboard/negocio/perfil',es:'El horario se cambia en la pantalla Contacto, horario y descripción de su negocio.',en:'You change the hours on the Contact, hours and description screen of your business.',cta:['Cambiar el horario','Change the hours']},
 contacto:{ruta:'/dashboard/negocio/perfil',es:'El teléfono, el correo, el sitio web y la descripción se cambian en la pantalla Contacto, horario y descripción de su negocio.',en:'You change the phone, email, website and description on the Contact, hours and description screen of your business.',cta:['Cambiar los datos','Change the details']},
};
const SOPORTE:Partial<Record<TemaDeDueno,[string,string]>>={
 disputa:['Si otra persona reclamó su negocio, escríbale al equipo de soporte: lo revisa y le pide cómo comprobar que es suyo.','If somebody else claimed your business, write to the support team: they review it and ask how you can show it is yours.'],
 cerrar:['Quitar un negocio de ContrataCR o pasarlo a otra persona lo hace el equipo de soporte. Escríbale desde aquí.','Taking a business off ContrataCR or moving it to another person is done by the support team. Write to them here.'],
 equipo:['Agregar o quitar a quien administra un negocio lo hace el equipo de soporte. Escríbale desde aquí.','Adding or removing somebody who manages a business is done by the support team. Write to them here.'],
};
/** What a professional has instead, in their own profile. */
const DE_PROFESIONAL:Partial<Record<TemaDeDueno,{ruta:string;es:string;en:string;cta:[string,string]}>>={
 estadisticas:{ruta:'/dashboard/profesional?tab=statistics',es:'Las visitas de su perfil están en Estadísticas.',en:'The visits to your profile are in Statistics.',cta:['Ver mis estadísticas','See my statistics']},
 fotos:{ruta:'/dashboard/profesional?tab=photos',es:'Las fotos de sus trabajos se suben en la sección Fotos de su perfil.',en:'You upload photos of your work in the Photos section of your profile.',cta:['Abrir mis fotos','Open my photos']},
 aparecer:{ruta:'/dashboard/profesional?tab=completion',es:'En "Completar perfil" ve qué le falta a su perfil para salir en las búsquedas.',en:'"Complete profile" shows what your profile still needs to appear in searches.',cta:['Completar mi perfil','Complete my profile']},
 horario:{ruta:'/dashboard/profesional?tab=profile&mode=offer&focus=hours',es:'Su horario se cambia en Mi perfil.',en:'You change your hours in My profile.',cta:['Editar mi horario','Edit my hours']},
};
const MI_PERFIL:[string,string]=['Mi perfil profesional','My professional profile'];

/** The answer, or null when this is not theirs to answer here (the rest of the assistant goes on). `profesional`: also offers services. */
export function respuestaDeDueno(leido:Leido,text:string,locale:L,quien:{sesion:boolean;profesional:boolean},suyos:Suyos):Respuesta|null{
 const {tema}=leido,en=locale==='en',i=en?1:0,p=prefijoDeIdioma(locale),{negocios,reclamos}=suyos,admin=negocios.length>0;
 const da=(texto:string,ruta:string,cta:string):Respuesta=>({kind:'answer',text:texto,href:p+ruta,ctaLabel:cta}),centro=(texto:string)=>da(texto,H,en?'Open My business':'Abrir Mi negocio');
 const ayuda=SOPORTE[tema];
 if(ayuda)return leido.suyo||admin&&(leido.suelto||leido.rubro)?da(ayuda[i],'/soporte',en?'Go to support':'Ir a soporte'):null;
 const borradores=negocios.filter(n=>n.status==='draft');
 // Waiting: the hub says what is missing, and nothing can be changed yet.
 const enEspera=():Respuesta|null=>borradores.length?centro(en?`"${borradores[0]!.name}" is pending verification and only you can see it. Verify its phone in My business to publish it.`:`"${borradores[0]!.name}" está pendiente de verificación y solo usted lo ve. Verifique el teléfono en Mi negocio para publicarlo.`)
  :reclamos.length?centro(reclamos[0]!.waitingCode?en?`Your claim for "${reclamos[0]!.name}" is waiting for the code, so you do not manage it yet. My business shows its status.`:`Su reclamo de "${reclamos[0]!.name}" está pendiente del código y todavía no lo administra. En Mi negocio ve en qué va.`
   :en?`Your claim for "${reclamos[0]!.name}" is under review, so you do not manage it yet. We will let you know; My business shows its status.`:`Su reclamo de "${reclamos[0]!.name}" está en revisión y todavía no lo administra. Le avisamos cuando se revise; en Mi negocio ve en qué va.`):null;
 if(tema==='reclamo')return enEspera();
 if(!admin){
  if(reclamos.length&&(leido.suyo||leido.suelto&&leido.rubro))return enEspera();
  const pro=DE_PROFESIONAL[tema];
  if(quien.profesional&&pro&&!leido.rubro&&tema!=='horario')return da(pro[locale],pro.ruta,pro.cta[i]);
  // Nobody signed in, or an account that manages none: the screen, which asks for the account or says how to claim it.
  const x=PANTALLAS[tema];if(!x||!leido.suyo||tema==='horario'&&!r(COMIDA).test(fold(text)))return null;
  return da(`${x[locale]} ${quien.sesion?en?'If this account does not manage it yet, you can claim it for free there.':'Si esta cuenta todavía no lo administra, ahí puede reclamarlo gratis.':en?'Sign in with the account that manages it.':'Entre con la cuenta que lo administra.'}`,x.ruta,x.cta[i]);
 }
 if(!leido.suyo&&!leido.suelto&&!leido.rubro)return null;
 let son=cuales(text,negocios);
 if(tema==='aparecer'||tema==='nombre'||tema==='ubicacion'){
  if(quien.profesional&&!leido.rubro&&son.length===negocios.length)return tema==='aparecer'?da(DE_PROFESIONAL.aparecer![locale],DE_PROFESIONAL.aparecer!.ruta,DE_PROFESIONAL.aparecer!.cta[i]):null;
  if(tema==='aparecer'&&son.some(n=>n.status==='draft'))return enEspera();
  const texto=tema==='aparecer'?en?'It is published on its public page. If you do not find it in a search, check there that its section and location are right; "Report a problem" on that page corrects them.':'Está publicado en su página pública. Si no lo encuentra al buscar, revise ahí que la sección y la ubicación estén bien; con "Reportar un problema" en esa página se corrigen.'
   :en?'The name and the location are corrected with "Report a problem" on the public page of the business.':'El nombre y la ubicación se corrigen con "Reportar un problema" en la página pública del negocio.';
  const listos=son.filter(n=>n.status!=='draft');if(!listos.length)return enEspera();
  return elegir(texto,listos,n=>`/negocios/${n.slug}`,en?'Open the public page':'Abrir la página pública');
 }
 const x=PANTALLAS[tema==='precios'?'menu':tema]!;
 if(tema==='menu'||tema==='precios'||tema==='reservas'){
  const mesa=son.filter(comida),alguno=mesa.length?mesa:leido.rubro&&tema!=='menu'?[]:negocios.filter(comida);
  if(!alguno.length){
   if(tema==='precios'&&quien.profesional)return null;
   return centro(tema==='reservas'?en?'Table reservations are for restaurants and cafés. This is everything you can use for your business.':'Las reservas de mesa son para restaurantes y cafés. Aquí está todo lo que puede usar para su negocio.':en?'The menu with prices is for restaurants and cafés. This is everything you can use for your business.':'El menú con precios es para restaurantes y cafés. Aquí está todo lo que puede usar para su negocio.');
  }
  son=alguno;
 }
 if(tema==='eventos'||tema==='pedir')son=son.filter(n=>n.vertical!=='banking');
 if(tema==='fotos'){const listos=son.filter(n=>n.status!=='draft');if(!listos.length)return enEspera();son=listos;}
 if(!son.length)return centro(en?'This is everything you can use for your business.':'Aquí está todo lo que puede usar para su negocio.');
 const perfil=quien.profesional&&!leido.rubro&&son.length===negocios.length?DE_PROFESIONAL[tema]:undefined;
 return elegir(x[locale],son,n=>`${x.ruta}?lugar=${n.slug}`,x.cta[i],perfil?{title:MI_PERFIL[i],href:p+perfil.ruta}:undefined);

 function elegir(texto:string,lista:readonly Negocio[],ruta:(n:Negocio)=>string,cta:string,otro?:{title:string;href:string}):Respuesta{
  const uno=lista[0]!;
  if(lista.length===1&&!otro)return da(negocios.length>1?`${texto} ${en?'Business':'Negocio'}: "${uno.name}".`:texto,ruta(uno),cta);
  if(lista.length>8)return centro(texto);
  return {kind:'answer',text:`${texto} ${en?'Which one?':'¿De cuál?'}`,items:[...lista.map(n=>({title:n.name,href:p+ruta(n)})),...(otro?[otro]:[])]};
 }
}
