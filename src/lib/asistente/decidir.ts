import {EN_OTRA_GUIA,siNombraTrabajo} from '@/lib/asistente/tools/general/ver_precios';
import {idiomaDelMensaje} from '@/lib/asistente/idioma';
import {VARIOS,cortesia,pidePrecio,seQueja,temaDeCharla,temaDeCuenta,temaFijo,type TemaDeCharla,type TemaFijo} from '@/lib/asistente/limites';
import {pideCerrarSolicitud} from '@/lib/asistente/cerrar-solicitud';
import {pantallaDe} from '@/lib/asistente/tools/general/abrir_herramienta';
import {fichaAbierta} from '@/lib/asistente/pagina';
import {preguntaSinDueno,temaDeFicha} from '@/lib/asistente/tools/general/ver_ficha';
import {conBuenaLetra,flujoDe,flujoDePantalla} from '@/lib/asistente/flujos/registro';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {CONDICION,DETALLE,PARA,conLimites,detalleDelHilo,hiloDe,type Hilo} from '@/lib/asistente/hilo';
import {zonaDe} from '@/lib/asistente/flujos/leer';
import {CLIENTE_PIDE,classifyIntent} from '@/lib/asistente/router';
import {priceGuideHref} from '@/lib/price-guides/guide-link';
import {lugarDe,lugarEnFrase,nucleo,planBusqueda,planConAnterior,type Lugar,type PlanBusqueda} from '@/lib/asistente/tools/buscar/entender';
import {AJENO_EL_HORARIO} from '@/lib/asistente/mi-negocio';
import type {AssistantUser} from '@/lib/asistente/types';

/**
 * What the public assistant does with a message, without a model (0 neurons). Pure: the route runs it and
 * scripts/asistente/evaluar.mjs scores it against the question set (scripts/asistente/preguntas/). The model is only asked
 * for what is left as «modelo» or as a search with low confidence.
 */
export type Decision={idioma:'es'|'en'}&(
 |{via:'fija';tema:TemaFijo|TemaDeCharla;producto?:boolean}
 |{via:'guiada'}
 |{via:'herramienta';tool:string;input:Record<string,string>;confianza:'alta'|'baja';plan:PlanBusqueda|null}
 |{via:'flujo';flujo:string;datos?:Record<string,string>;/** What to read the facts from, when it is more than this message. */texto?:string}
 |{via:'pregunta';lugar:Lugar|null;/** The need is known and only its zone is missing («plomero cerca de mí»). */que?:string}
 |{via:'modelo';grupo:'crear'|'buscar'});

/** «Hola, ¿esto tiene algún costo?»: the greeting says nothing of what is asked. */
const sinSaludo=(t:string)=>t.replace(/^(?:(?:hola|buenas|buenos dias|buenas (?:tardes|noches)|hello|hi|hey|disculpe|una (?:pregunta|consulta)|quick question) )+(?=\w+ \w)/,'');
/** «Un abogado para contratar un empleado»: who they look for is the lawyer. */
const PARA_CONTRATAR=/^(?!.*\b(?:empresa|agencia|alguien|persona|company|agency|someone|somebody) (?:para|que|to|who|that)\b)(.*?\b(?:busco|buscamos|ocupo|ocupamos|necesito|necesitamos|quiero|looking for|need|want) (?:un |una |a |an )?.+?) (?:para|que|to|who|that) (?:me |nos |poder |can |could )?(?:ayude a |ayuden a |help me |help us )?(?:contratar|despedir|liquidar|hire|fire|lay off)(?: a)? (?:un |una |mi |mis |unos |al |a |an |my |some |our )?(?:emplead\w*|trabajador\w*|personal|gente|colaborador\w*|persona|employees?|workers?|staff|people|someone)\b(.*)$/;
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Questions about ContrataCR itself, the account or a greeting: the guided answers already have their text. */
const PRODUCTO=[
 /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hello|hi|hey|gracias|muchas gracias|thanks|thank you|ayuda|help|menu|que puede hacer|what can you do)(?! (?:necesito|ocupo|busco|quiero|need) (?!ayuda|algo|help|informacion|info|preguntar|saber)\w)( \w+){0,2}$/,
 /\b(contratacr|contrata cr|esta (app|aplicacion|pagina|plataforma)|this (app|site|platform))\b/,
 /\b(contrasena|password|mi cuenta|my account|cerrar sesion|iniciar sesion|log ?in|sign in|sin cuenta|without an account)\b/,
 /\b(comision|commission|suscripcion|subscription|verificarme|verificacion|get verified|verification)\b/,
 /\b(notificacion(es)?|notifications?)\b/,/\b(soporte|support|servicio al cliente|customer service)\b(?! tecnico)/,
 /\b(como|how) (se |le |do i |can i |to |puedo |hago para |me (puedo )?(?=postul|aplic))?(message |dej|escrib|leave|write|contact|pag|pay|elij|escoj|choose|postul|aplic|apply)/,
 /^(y |and |pero |but )?((esto|eso|usar esto|using this) )?(es gratis|es gratuito|is (it|this)( really)? free|cuesta algo|cobran algo|tiene( algun)? costo|hay que pagar|does (it|this) cost)\b/,
 /^(y )?(como (me )?(aplico|aplicar|postulo)|how (do|can) i apply)$/,
 /\b(que (significa|quiere decir|es)|what does|what is) .{0,30}\b(verificad[oa]s?|verified)\b/,
 /\b(tienen|hay|do you have|is there|existe)( (una|un|an|a|la))? (app|aplicacion)\b/,
 // «Do I need an account to contact someone here?»; what each kind of publication is.
 /\b(do i (need|have) (to (have|create|make) )?|tengo que (tener|crear|hacer) |hay que (tener|crear|hacer) |(necesito|ocupo) (tener |crear |hacer )?)(an? |una? )?(account|cuenta|profile|perfil)\b(?!.*\b(bancaria|corriente|ahorros?|bank|facebook|instagram|tiktok|linkedin|google|aluminio|metal\w*|hierro|acero|picture|photo)\b)/,
 /\b(diferencia|difference)\b.{0,30}\b(solicitud|vacante|oferta de empleo|publicar|request|job post(ing)?|vacancy|listing)\b/,
 // «Who can leave reviews, anyone?»
 /\b(quien|quienes|cualquiera|who|anyone|anybody)\b.{0,20}\b(dej\w*|escrib\w*|pon\w*|leave|write|post)\b.{0,12}\b(resenas?|reviews?)\b(?! de (libros?|peliculas?))/,
 /^(?!.*\b(?:busco|ocupo|necesito|i need|looking for) (?:a |an |un |una )?(?!reportar|report|ayuda|help|denunciar)\w{4,}.*\b(?:me estaf\w*|estafa|scam\w*)).*\b(me estafo|me estafaron|estafa|scam|reportar|report a)\b/,
 /\b(profesional|professional|pro|persona|someone|they|perfil|profile)s? .{0,12}\b(legit|legitimate|trustworthy|de confianza|confiables?)\b/,
 /\b(como|how|quiero|puedo) .{0,14}\b(verific\w*|verify|verified)\b/,/\b(mis|my) (mensajes|chats|messages|conversaciones|conversations)\b/,
 // What happens with what the person writes, and what it costs to be here.
 /\b(que hacen con|usan|venden|guardan|comparten|what (do|happens)|do you (save|store|sell|share|keep))\b.{0,30}\b(mis datos|mi informacion|lo que escribo|este chat|esta conversacion|my (data|information|info)|this (chat|conversation)|what i (write|type))\b/,
 /\b(do i (have|need) to pay|tengo que pagar|hay que pagar|cuanto pago)\b/,
];
const SOPORTE_TECNICO=/\bsoporte (tecnico|de (computadoras|sistemas))\b/;
/** Creating an account or getting in: the sign-up help already has every step. */
const REGISTRO=/\b(registrarme|registrarse|como me registro|(crear|abrir|hacer|hago|tener|sacar)(me)? (una |mi |la |un )?(cuenta|usuario)|me (hago|creo|abro|saco|registro|inscribo) (con|en (esto|la app|la pagina|contratacr)|(la|una|mi|un) (cuenta|usuario))|me (?:puedo|quiero|gustaria) (?:registrar|inscribir)|(create|open|make|get|set up|start) (an |my |a )?account|sign(ing)? ?up|how (do|can) i (register|join)|darme de alta)\b|\b(?:inscribirme|unirme|join)(?: (?:aqui|aca|a contratacr|en contratacr|contratacr|en la (?:app|pagina)|a la (?:app|pagina)|here|this|the app|the site|the page))?(?= (?:que hago|como hago|como|please|por favor)|$)/;
/** «Un dentista con buenas reseñas» is a search, not a review to write. */
const CON_RESENAS=/\b(?:con|with|de|buen[ao]s?|mejor(?:es)?|good|great|best|top)\b(?: \w+){0,2} (?:resenas?|reviews?|calificacion(?:es)?|ratings?)\b/;
/** An account of something else: «abrir una cuenta en el banco», «crear una cuenta de Instagram». */
const OTRA_CUENTA=/\b(?:cuenta|account)\b.{0,14}\b(?:banc\w*|bank|ahorros?|savings|corriente|checking|instagram|facebook|tiktok|netflix|gmail|paypal|sinpe|empresarial|dolares)\b|\b(?:bank|savings|checking|instagram|facebook|tiktok|netflix|gmail|paypal) account\b/;
/** One's own profile or account («cambiar mi foto», «change my opening hours»), which is never a search. */
const PROPIO=/\b(cambi|actualiz|edit|modific|corregi|sub[ie]|pon[eg]|agreg|complet|verific|borr|elimin|chang|updat|upload|add|complete|verify|delete|remove)\w*\b.{0,24}\b(mis?|my)\b.{0,20}\b(fotos?|photos?|pictures?|horarios?|hours|perfil|profile|descripcion|description|zonas?|areas?|nombre|name|correo|email|telefono|phone|whatsapp|cedula|id|identidad|identity|cuenta|account|direccion|address|ubicacion|location)\b|^(upload|subir|agregar|add) (photos|fotos)$|\b(cambi|actualiz|edit|chang|updat)\w*\b.{0,10}\b(nombre|name) (de|of) (mi|my)\b|\b(guardar|save) (un|este|a|this) (perfil|profile)\b|\b(mi|my) (telefono|numero|correo|nombre|phone|number|email|name)( \w+){0,2} (mal|wrong|equivocado|incorrecto|incorrectly)\b/;
const TEMA_DE_PERFIL:[string,RegExp][]=[['horario',/\b(horarios?|hours)\b/],['zonas',/\b(zonas?|areas?)\b/],['verificar_cedula',/\b(verific\w*|verify)\b/],['fotos',/\b(fotos|photos|pictures)\b/],['descripcion',/\b(descripcion|description)\b/],['nombre_negocio',/\b(nombre|name)\b.{0,12}\b(negocio|empresa|business|company)\b/]];
const RESENA=/\b(escribir|redactar|hacer|write|draft) (una |a )?(resena|review)\b/;
/** «Busco», «dónde hay», «I need»: a need was stated, even if its category is not known. */
const BUSCA=/\b(busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|quien|donde|hay|quiero un|quiero una|recomiend\w+|looking for|i need|we need|find|where|who|is there|any)\b/;

const CERCA=/\b([cs]erca de (mi|aqui|donde estoy|mi casa)|cercan[oa]s?|por aqui|near me|near here|nearby|close to me|around here)\b/;
/** Where the detail of a request is worth a filled card: a signed-in person who already told what the job is. */
const CON_DETALLE=60;

/** «Postularme», «apply to this job»: only on the page of a job; elsewhere it is a question about jobs. */
const POSTULAR=/\b(postular\w*|aplicar|apply|application)\b/;

/** «Le cobro 45 mil», «me interesa»: on the page of a request, an answer for that client. */
const PROPONER=/\b((enviar|envio|mandar|mando|hacer|hago|send|make|submit) .{0,12}(propuesta|proposal|oferta|offer)|cotizar\w*|cotizo|responder\w*|respondo|me interesa|puedo hacerlo|yo lo hago|le cobro|cobraria|i can do (it|this)|im interested|i am interested|i would charge|reply to (it|this|the client))\b/;

/** «Publicar una solicitud», «… con esto»: the button under a list of results. */
const CON_ESTO=/\b(con esto|con eso|with this|with that)\b|^(?:publicar una solicitud|post a request)$/;
/** «No, perdón, un pintor», «y un electricista»: another need in the same place. */
const CONTINUA=/^(?:(?:no|pero|but|perdon|mejor|mas bien|y|tambien|ahora|and|also|actually|sorry|instead|or|o)\b ?)+/;
/** «How about Tamarindo», «y Moravia»: only the place changes, and it may be a town. */
const SOLO_VEHICULO=/^(?:(?:un|una|a|an|en|in|con|with|es|it is|its|para|for|de|carro|carros|car|cars|auto|moto|motorcycle|camion|truck|pickup|4x4|suv|automatic[oa]?|manual|stick shift|pequen[oa]|small|grande|big|marchas|cambios) ?)+$/,DE_VEHICULOS=new Set(['clases_manejo','autoescuela','alquiler_vehiculos','lavado_vehiculos']);
const Y_EN=/^(?:(?:and |y |pero |but |ok )*(?:how about|what about|que tal|mejor|y|and)(?: en| in)?) (.{3,40}?)(?: hay)?$/;
/** «La página no me deja subir fotos»: something of ContrataCR fails, and support has to know. */
/** Things the guide of their section does not price: a tattoo is not a haircut, and dog food is not a visit to the vet. */
/** «¿Cuánto cuesta un iPhone 15?»: the thing itself, not its repair. */
const COSA=/\b(?:un|una|an?|the|el|la) (?:iphone|ipad|samsung|celular|telefono|laptop|computadora|compu|televisor|tele|tv|playstation|refrigeradora|refri|lavadora|secadora|microondas|phone|computer|fridge|washing machine)\b/;
const ARREGLO=/\b(?:arregl\w*|repar\w*|cambi\w*|pantalla|instal\w*|revis\w*|mantenimiento|limpi\w*|fix\w*|repair\w*|replac\w*|screen|service|colgar|montar|mount)\b/;
const SIN_GUIA=/\b(tatua\w*|tattoos?|piercings?|keratina?|alisad\w*|cejas|eyebrows?|brows?|microblading|pestanas|eyelash\w*|lash(?:es)?|alimento|comida|food|adiestra\w*|training|mural(?:es|s)?)\b/;
/** The services whose guide is about those very words. */
const CON_ESA_GUIA=new Set(['pestanas','depilacion','entrenamiento_personal']);
const PALABRAS_DE_PRECIO=['cuanto','como','esta','estan','cuesta','cuestan','cobra','cobran','cobraran','sale','vale','seria','costaria','que','precio','me','how','much','does','it','cost','is','would','be','do','they','charge','will','what','expensive','a','lot','muy','tan','caro','cara','caros','caras','son','es'];
const FALLA=/\b(?:la|esta|the|this) (?:pagina|app|aplicacion|plataforma|page|site|website) (?:no (?:me |nos )?(?:deja|carga|funciona|abre|sirve|permite|guarda)|(?:doesnt|does not|wont|will not|is not|isnt|keeps) \w+|se (?:me )?(?:traba|cae|cierra|pega))|\b(?:no (?:me |nos )?(?:deja|carga|funciona|abre|sirve)|se (?:me |nos )?(?:traba|cae|cierra|pega|cayo|trabo|pego|cerro)) (?:la|esta) (?:pagina|app|aplicacion|plataforma)(?! (?:web|de)\b)/;
const ERROR=/\b(me (da|sale|tira) (un )?error|no me (sale|funciona|deja)$|(i get|gives me|shows) an error|it (doesnt|does not|wont) work)\b/;
/** Asking the price of a service, not looking for who does it. */
const PRECIO_DE=/\b(cuanto (?:me |nos |le )?(?:pued[ae]n?|podrian?) (?:llegar a )?(?:cobrar|costar|salir)|cuanto (me |nos |le )?(cobran?|clavan?|piden?|cuesta|cuestan|sale|saldria|vale|puede costar|costaria|cobraria|va a (cobrar|costar|salir))|(que )?precios? (de|tiene|del|por|para)|en cuanto (sale|anda)|how much (is|are|does|do|would|should)|what (do|does|would) .{2,40} charge|what does .{2,40} cost|(cost|price|prices) (of|for|to)|(?:repair|install(?:ation)?|replacement|cleaning|service|visit|job) (?:costs?|prices?)|fees|hourly rate|going rate|honorarios|tarifas?|(?:me|nos) (?:cobro|cobraron|cobran|quieren cobrar|quiso cobrar) (?:como )?\d)/;
const Y_OTRO=/^(?:y|and|what about|how about) (?:(?:de |por |for )?(?:un|una|el|la|an?|the) )?[a-z]/;
/** «With a pool», «que tenga parqueo»: something the place should have. The list cannot be filtered by it. */
const QUE_TENGA=/^(?:(?:y|and|pero|but) )?(?:(?:que )?(?:tenga|tengan|con)|with|that has|has|have) (?:(?:un|una|a|an) )?(?:parqueo|estacionamiento|piscina|wifi|internet|aire( acondicionado)?|terraza|juegos|area de ninos|vista|desayuno|parking|(?:swimming )?pool|air conditioning|ac|breakfast|a view|view|outdoor seating|playground)\b/;
/** «How much will the electrician charge me»: an exact amount nobody can give; not «cuánto cuesta un plomero», where seeing who does it also helps. */
const MONTO=/\b(exactamente|exacto|exactly|me va a (cobrar|costar|salir)|how much does (a|an|it) .{3,30} cost)\b/;
const PAIS=/\b(todo (el )?(pais|costa rica)|cualquier (lugar|zona)|all (of )?costa rica|whole country|anywhere)\b/;
/** The request opens with everything already told: service, zone, description and date. */
const solicitudDe=(h:Hilo,text:string,lugar:Lugar|null)=>{
 const zona=lugar??h.lugar,detalle=detalleDelHilo(h);
 return {texto:[...h.textos,text].join('. '),datos:{...(h.plan.categoria?{servicio:h.plan.categoria.id}:{}),...(zona?{zona:zonaDe(zona)}:{}),...(detalle?{detalle}:{})}};
};

export function decidir(text:string,o:{/** The last list was of jobs in general. */empleo?:string|null;/** What the person wrote before, oldest first. */anteriores?:readonly string[];pagina:'es'|'en';user:AssistantUser|null;anterior?:string|null;slug?:string|null;path?:string}):Decision{
 const idioma=idiomaDelMensaje(text,o.pagina,o.anterior),t=fold(text);
 const tema=temaFijo(text)??cortesia(text);if(tema)return {idioma,via:'fija',tema};
 if(pideCerrarSolicitud(text))return {idioma,via:'guiada'};
 if(seQueja(text)&&!BUSCA.test(t))return {idioma,via:'fija',tema:'queja'};
 const suya=temaDeCuenta(text);if(suya)return {idioma,via:'fija',tema:suya};
 // What the assistant does in the chat, one question at a time (flujos/).
 // On a profile, «pedir cotización» is for that professional.
 if(o.slug&&/\b(cotiz\w*|presupuest\w*|quote)\b/.test(t)&&!/\b(hacer|haga|hagame|make)\b/.test(t))return {idioma,via:'flujo',flujo:'pedir_cotizacion'};
 if(/\/empleos\/[a-z0-9-]*[0-9a-f]{8}/.test(o.path??'')&&POSTULAR.test(t))return {idioma,via:'flujo',flujo:'postularme'};
 if(/\/solicitudes\/[a-z0-9-]*[0-9a-f]{8}$/.test(o.path??'')&&PROPONER.test(t))return {idioma,via:'flujo',flujo:'enviar_propuesta'};
 // On the page of a business or a professional, a short question is about them.
 const ficha=fichaAbierta(o.path),sobre=ficha&&(preguntaSinDueno(text)||!flujoDe(text)&&!BUSCA.test(t)&&!lugarEnFrase(text)&&(temaDeFicha(text)==='telefono'||!objetivoDe(text,idioma)))?temaDeFicha(text):null;
 if(ficha&&sobre)return {idioma,via:'herramienta',tool:'ver_ficha',input:{...ficha,tema:sobre},confianza:'alta',plan:null};
 if(!ficha&&preguntaSinDueno(text))return {idioma,via:'fija',tema:'sin_ficha'};
 const antes=conLimites(o.anteriores??(o.anterior?[o.anterior]:[]),idioma);
 const paraContratar=PARA_CONTRATAR.exec(t);
 if(paraContratar&&certezaDe(paraContratar[1]!,idioma)==='segura'){
  const lugar=lugarEnFrase(text),plan=planBusqueda(`${paraContratar[1]}${lugar?` en ${lugar.lugar.etiqueta}`:''}`,idioma);
  if(plan.tool==='buscar_opciones'&&plan.objetivo)return {idioma,via:'herramienta',tool:'buscar_opciones',input:plan.input,confianza:'alta',plan};
 }
 const flujo=flujoDe(text);
 if(flujo?.id==='crear_solicitud'&&CON_ESTO.test(t)){
  const hilo=hiloDe(antes,idioma);
  return {idioma,via:'flujo',flujo:flujo.id,...(hilo?solicitudDe(hilo,text,null):antes.length?{texto:`${antes.at(-1)}. ${text}`}:{})};
 }
 if(flujo)return {idioma,via:'flujo',flujo:flujo.id};
 if(FALLA.test(t)&&!/\b(busco|ocupo|necesito|quien|looking for|i need)\b/.test(t))return {idioma,via:'flujo',flujo:'caso_soporte',datos:{tema:'subject0',mensaje:text.trim()}};
 const pantalla=pantallaDe(text),suyo=flujoDePantalla(pantalla);
 if(suyo)return {idioma,via:'flujo',flujo:suyo.id};
 // A long message with the facts of the CV, the letter or the vacancy: the drafting tools work with them (and ask to confirm).
 if(pantalla&&!(o.user&&text.length>140&&['cv','carta','empleo'].includes(pantalla)))
  return {idioma,via:'herramienta',tool:'abrir_herramienta',input:{pantalla,servicio:'',lugar:''},confianza:'alta',plan:null};
 if(pantalla)return {idioma,via:'modelo',grupo:'crear'};
 if(REGISTRO.test(t)&&!OTRA_CUENTA.test(t))return {idioma,via:'herramienta',tool:'ayuda_registro',input:{tema:'elegir',negocio:''},confianza:'alta',plan:null};
 if(RESENA.test(t))return o.user?{idioma,via:'modelo',grupo:'crear'}:{idioma,via:'guiada'};
 if(PROPIO.test(t)&&!AJENO_EL_HORARIO.test(t)){
  // A professional who already wrote the new text gets the card to confirm; a short request, the editor of that part.
  const tema=TEMA_DE_PERFIL.find(([,r])=>r.test(t))?.[0];
  if(tema==='horario'||tema==='zonas')return {idioma,via:'flujo',flujo:tema==='horario'?'cambiar_horario':'cambiar_zonas'};
  if(o.user?.isProfessional&&text.length>=CON_DETALLE)return {idioma,via:'modelo',grupo:'crear'};
  if(tema&&!o.user?.isProfessional&&['descripcion','nombre_negocio'].includes(tema))return {idioma,via:'herramienta',tool:'abrir_herramienta',input:{pantalla:'perfil',servicio:'',lugar:''},confianza:'alta',plan:null};
  return tema&&o.user?.isProfessional?{idioma,via:'herramienta',tool:'configurar_perfil',input:{tema,contenido:''},confianza:'alta',plan:null}:{idioma,via:'guiada'};
 }
 if(PRODUCTO.some(r=>r.test(t)||r.test(sinSaludo(t)))&&!SOPORTE_TECNICO.test(t))return {idioma,via:'guiada'};

 // «Quiero pedir una pizza a la casa»: who sells it, not a request to post.
 const comida=/\b(?:quiero|quisiera|necesito|ocupo|puedo|want to|need to|can i|like to) (?:pedir|encargar|ordenar|order)\b/.test(t)&&!CLIENTE_PIDE.test(t)&&!!objetivoDe(text,idioma)?.pagina;
 const bien=conBuenaLetra(t);
 if(!comida&&classifyIntent(bien===t?text:bien,{user:null})==='crear'&&!(CON_RESENAS.test(t)&&objetivoDe(text,idioma))){
  // «Quiero pedir una mudanza»: a known service is a request, not something for the model.
  const pide=/\bquiero pedir\b/.test(t)?planBusqueda(text,idioma,{soloServicio:true}):null;
  if(pide?.categoria)return {idioma,via:'flujo',flujo:'crear_solicitud',datos:{servicio:pide.categoria.id,...(pide.lugar?{zona:zonaDe(pide.lugar)}:{})}};
  if(!CLIENTE_PIDE.test(bien))return {idioma,via:'modelo',grupo:'crear'};
  const solo=planBusqueda(text,idioma,{soloServicio:true});
  // «Quiero una cotización» after «plomero en Heredia»: the request opens with that service and zone.
  const hilo=solo.categoria?null:hiloDe(antes,idioma);
  if(hilo)return {idioma,via:'flujo',flujo:'crear_solicitud',...solicitudDe(hilo,text,solo.lugar)};
  const plan=solo;
  return {idioma,via:'flujo',flujo:'crear_solicitud',datos:{...(plan.categoria?{servicio:plan.categoria.id}:{}),...(plan.lugar?{zona:zonaDe(plan.lugar)}:{})}};
 }

 const plan=planBusqueda(text,idioma);
 if(!plan.objetivo&&!plan.lugar&&ERROR.test(t))return {idioma,via:'flujo',flujo:'caso_soporte',datos:{tema:'subject0',mensaje:text.trim()}};
 // «¿Cuánto cuesta un plomero?», or «¿cuánto cobran?» after it: the published price guide of that service.
 if(plan.tool==='buscar_opciones'){
  /* «Y un herrero», after «cuánto cobra un carpintero»: its price too. */
  const esPrecio=PRECIO_DE.test(t)||pidePrecio(text)||Y_OTRO.test(t)&&t.split(' ').length<=6&&!!plan.objetivo?.servicio&&!!antes.length&&(PRECIO_DE.test(fold(antes.at(-1)!))||pidePrecio(antes.at(-1)!));
  if(esPrecio&&COSA.test(t)&&!ARREGLO.test(t))return {idioma,via:'fija',tema:'precios',producto:true};
  if(esPrecio&&!plan.lugar&&SIN_GUIA.test(t)&&plan.objetivo?.servicio&&!CON_ESA_GUIA.has(plan.objetivo.servicio)&&priceGuideHref(plan.objetivo.servicio))return {idioma,via:'fija',tema:'precios',producto:true};
  const previo=!plan.objetivo&&temaDeCharla(text)==='precios'?hiloDe(antes,idioma):null,servicio=plan.objetivo?esPrecio?plan.objetivo.servicio:null:previo?.plan.objetivo?.servicio;
  if(servicio&&(priceGuideHref(servicio)||Object.hasOwn(EN_OTRA_GUIA,servicio)||!!plan.objetivo&&!plan.lugar&&!plan.objetivo.pagina&&MONTO.test(t)))return {idioma,via:'herramienta',tool:'ver_precios',input:{servicio,lugar:(plan.lugar??previo?.lugar)?.etiqueta??'',trabajo:plan.objetivo?text.slice(0,200):''},confianza:'alta',plan:null};
  // «¿Y cuánto me sale?» about a service without a guide: said plainly, never an amount.
  if(servicio&&previo)return {idioma,via:'herramienta',tool:'ver_precios',input:{servicio,lugar:(plan.lugar??previo.lugar)?.etiqueta??'',trabajo:siNombraTrabajo(servicio,text.slice(0,200))},confianza:'alta',plan:null};
  // A price asked with a service that has no guide: who does it, after saying there is no published price.
  if(esPrecio&&servicio&&plan.objetivo&&(!plan.objetivo.pagina||servicio==='veterinaria'))plan.input.sin_precio='sí';
 }
 // Several small jobs: one question, and the answer keeps the zone said here.
 const eraVarios=!!o.anterior&&VARIOS.test(fold(o.anterior))&&!objetivoDe(o.anterior,idioma);
 if(!plan.objetivo&&plan.tool==='buscar_opciones'&&VARIOS.test(t))return {idioma,via:'fija',tema:'varios'};
 if(eraVarios&&plan.objetivo&&!plan.lugar&&plan.tool==='buscar_opciones'){
  const lugar=lugarEnFrase(o.anterior!)?.lugar;
  if(lugar){const input={...plan.input,lugar:lugar.etiqueta};return {idioma,via:'herramienta',tool:'buscar_opciones',input,confianza:'alta',plan:{...plan,input,lugar}};}
 }
 const charla=plan.objetivo||plan.tool!=='buscar_opciones'?null:temaDeCharla(text);
 // «¿Cuánto cuesta el arroz?»: something the stores of the directory may have with its price; without it, the fixed answer.
 if(charla)return {idioma,via:'fija',tema:charla,...(charla==='precios'&&!antes.length&&nucleo(t,PALABRAS_DE_PRECIO)?{producto:true}:{})};
 if(plan.tool==='buscar_opciones'&&plan.objetivo&&!plan.lugar&&CERCA.test(t))return {idioma,via:'pregunta',lugar:null,que:plan.objetivo.etiqueta[idioma]};
 // More about the same need: the list keeps its service and its zone.
 // «Busco trabajo» and then «cocinera en Liberia»: the position they want, not somebody to hire.
 const deEmpleo=(antes.length||o.empleo!=null)&&plan.tool==='buscar_opciones'&&plan.objetivo&&t.split(' ').length<=6&&!/\b(?:ocup\w*|busc\w*|necesit\w*|contrat\w*|need|looking|find|hire|un|una|an?|donde|where)\b/.test(t)?planBusqueda(o.empleo!=null?`busco trabajo${o.empleo?` en ${o.empleo}`:''}`:antes.at(-1)!,idioma):null;
 if(deEmpleo?.tool==='buscar_empleos'&&deEmpleo.input.puesto==='empleo'){
  const frase=plan.lugar?lugarEnFrase(text)?.frase:null,puesto=nucleo(frase?` ${t} `.replace(` ${frase} `,' '):t);
  if(puesto)return {idioma,via:'herramienta',tool:'buscar_empleos',input:{...deEmpleo.input,puesto,lugar:plan.lugar?.etiqueta??deEmpleo.input.lugar??''},confianza:'alta',plan:null};
 }
 const hilo=plan.tool==='buscar_opciones'&&!PAIS.test(t)?hiloDe(antes,idioma):null;
 if(hilo){
  // «Automatic car» after driving lessons: which car, not its repair.
  if(SOLO_VEHICULO.test(t)&&plan.objetivo&&!plan.lugar&&DE_VEHICULOS.has(hilo.plan.objetivo?.servicio??'')){const input={...hilo.plan.input,lugar:hilo.lugar?.etiqueta??''};return {idioma,via:'herramienta',tool:'buscar_opciones',input,confianza:'alta',plan:{...hilo.plan,lugar:hilo.lugar}};}
  if(QUE_TENGA.test(t)){const input=hilo.plan.input;return {idioma,via:'herramienta',tool:'buscar_opciones',input:{...input,lugar:hilo.lugar?.etiqueta??'',detalle:'sí'},confianza:'alta',plan:{...hilo.plan,lugar:hilo.lugar}};}
  const pueblo=plan.lugar||plan.objetivo?null:lugarDe(Y_EN.exec(t)?.[1]??'');
  if(pueblo){const input={...hilo.plan.input,lugar:pueblo.etiqueta};return {idioma,via:'herramienta',tool:'buscar_opciones',input,confianza:'alta',plan:{...hilo.plan,input,lugar:pueblo}};}
  if(plan.objetivo&&!plan.lugar&&hilo.lugar&&(CONTINUA.test(t)||!!plan.objetivo.pagina&&plan.objetivo.pagina.section===hilo.plan.objetivo?.pagina?.section)){const input={...plan.input,lugar:hilo.lugar.etiqueta};return {idioma,via:'herramienta',tool:'buscar_opciones',input,confianza:'alta',plan:{...plan,input,lugar:hilo.lugar}};}
  const detalle=(DETALLE.test(t)||PARA.test(t)&&!plan.objetivo)&&!plan.lugar,misma=!!plan.objetivo&&plan.objetivo.etiqueta.es===hilo.plan.objetivo?.etiqueta.es;
  // «Mañana», «Heredia»: nothing else in the message.
  const suelta=!plan.objetivo&&text.length<60&&!!(plan.lugar||plan.input.cuando||plan.input.abierto_ahora)&&!nucleo(plan.lugar?` ${t} `.replace(` ${lugarEnFrase(text)!.frase} `,' '):t,['manana','tomorrow','para','for','what','how','about','que','tal']);
  const condicion=!plan.objetivo&&!plan.lugar&&text.length<80&&CONDICION.test(t)&&!/\b(busco|ocupo|necesito|i need|looking for)\b/.test(t);
  if(detalle||suelta||condicion||misma&&!plan.lugar&&hilo.lugar){
   const lugar=plan.lugar??hilo.lugar,input={...hilo.plan.input,lugar:lugar?.etiqueta??'',cuando:plan.input.cuando||hilo.plan.input.cuando||'',abierto_ahora:plan.input.abierto_ahora||hilo.plan.input.abierto_ahora||''};
   return {idioma,via:'herramienta',tool:'buscar_opciones',input,confianza:'alta',plan:{...hilo.plan,input,lugar}};
  }
 }
 if(plan.confianza==='alta')return {idioma,via:'herramienta',tool:plan.tool,input:plan.input,confianza:'alta',plan};
 // «¿Y en San José?» after a board (jobs, requests, promotions): the same search there.
 if(plan.lugar&&!plan.objetivo&&text.length<60){
  const i=antes.findLastIndex(m=>planBusqueda(m,idioma).confianza==='alta'),tablero=i<0?null:planBusqueda(antes[i]!,idioma);
  if(tablero&&tablero.tool!=='buscar_opciones'){const input={...tablero.input,lugar:plan.lugar.etiqueta};return {idioma,via:'herramienta',tool:tablero.tool,input,confianza:'alta',plan:{...tablero,input,lugar:plan.lugar}};}
 }
 // A short answer («Heredia», «para hoy») goes with what the person asked before.
 if(o.anterior&&text.length<60&&!temaFijo(o.anterior)&&!flujoDe(o.anterior)){
  const junto=planConAnterior(text,o.anterior,idioma);
  if(junto.aporta&&junto.plan.confianza==='alta')return {idioma,via:'herramienta',tool:junto.plan.tool,input:junto.plan.input,confianza:'alta',plan:junto.plan};
 }
 const lugar=lugarEnFrase(text),resto=nucleo(lugar?` ${t} `.replace(` ${lugar.frase} `,' '):t);
 if(!resto||!(BUSCA.test(t)||lugar))return {idioma,via:'pregunta',lugar:lugar?.lugar??null};
 return {idioma,via:'herramienta',tool:'buscar_opciones',input:{...plan.input,que:resto},confianza:'baja',plan};
}
