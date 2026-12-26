import type {Clave} from '@/lib/asistente/temas';

/**
 * WHAT THE PERSON ALREADY DID (25-Dec-2026, round 48), for everything of the site in one place: which thing it is (their business, their profile, a
 * request, a job post, an application, the account, a photo, a review) and its state: done, wanted or failed. «I registered my business and nobody
 * writes» was explained how to register one. The state is read in this message or in the ones before it, and what they ask inside it gives the
 * answer: where to see it, why it may not show, how it is corrected. Who only wants to do it goes on to the rest. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\b(?:q|k|ke)\b/g,'que').replace(/\bsolisitud/g,'solicitud').replace(/\bcurricul[ou]m?\b/g,'curriculum').replace(/\b(?:recena|resenia|reseña)\b/g,'resena');
const w=(x:string)=>new RegExp(`\\b(?:${x})\\b`);
export type Cosa='negocio'|'perfil'|'solicitud'|'empleo'|'postulacion'|'cuenta'|'foto'|'acceso'|'correo'|'resena'|'propuesta';
export type Estado='hecho'|'quiere'|'fallo';
const LOCAL='(?:negocio|local|empresa|emprendimiento|tienda|taller|restaurante|soda|cafe(?:teria)?|salon|barberia|panaderia|pulperia|hotel|cabinas|gimnasio|clinica|consultorio|business|company|shop|store|restaurant|salon|bakery|gym|clinic|garage)';
const HICE=w('ya (?:sale|esta|aparece)|termine|complete|(?:i )?(?:finished|completed)|(?:is |its )(?:already )?(?:up|listed|live|published)|registre|registramos|inscribi|puse|pusimos|subi|publique|publike|cree|hice|agregue|meti|anote|afilie|di de alta|tengo(?: ya)?|me registre|me inscribi|me anote|esta (?:registrad|publicad|inscrit)[oa]|(?:i|we|ive|weve|have|already|just) (?:already |just |have )?(?:signed up|registered|listed|added|posted|put|created|made|set up|joined|published|submitted|uploaded)|(?:signed up|registered|listed|posted|uploaded|submitted) (?:my|our|as|a|an|the)'),NO_LO_HIZO=/\b(?:convence|gusta|gusto|sirve)\b.*\bpublique\b|\b(?:no|nunca|never|didnt|not) (?:l[oa]s? |me |yo |ha )?(?:puse|publique|subi|registre|hice|cree|mande|inscribi|posted|registered|listed|put|made|created)\b|\b(?:mejor|favor|para que|que) (?:publique|cree|mande|registre|inscriba)\b/;
const QUIERE=w('quiero|quisiera|queremos|me gustaria|voy a|vamos a|puedo|podria|como (?:hago|puedo|se|registro|pongo|publico|subo|hacer)|want to|would like|going to|how (?:do|can|to)|can i|could i|need to|ocupo (?:registr|public|pon)\\w*');
const COSAS:[Cosa,RegExp][]=[
 ['propuesta',w('(?:mande|envie|hice|puse|sent|made|submitted) (?:ya )?(?:(?:una|la|mi|a|the|my) )?(?:propuesta|oferta|proposal|offer|bid)')],
 ['resena',w('(?:me|nos) (?:llego|llegaron|cayo|salio) (?:\\w+ ){0,3}(?:resenas?|estrellas)|(?:got|received) (?:a|my|our|an) (?:\\w+ ){0,3}review|(?:me|nos) (?:dejo|dejaron|puso|pusieron|hizo|hicieron|escribio|escribieron|calific\\w*) (?:\\w+ ){0,3}(?:resenas?|comentario|estrellas?)|(?:left|gave|wrote|posted) (?:me|us|my \\w+) (?:\\w+ ){0,3}(?:review|stars?|rating)|(?:bad|fake|negative) review (?:on|about) (?:my|our|me|us)|resenas? (?:mala|falsa|negativa)s? (?:en|de|a) mi')],
 ['postulacion',w('(?:aplique|postule|me postule|me acabo de postular|me he postulado) (?:a|para|en|al)|(?:ya )?me postule|(?:mande|envie|deje|subi|entregue) (?:\\w+ ){0,2}(?:curriculum|cv|hoja de vida|papeles)|(?:i|ive|have|already|just) (?:already |just )?applied|(?:sent|submitted) (?:\\w+ ){0,2}(?:resume|cv|application)')],
 ['empleo',w('(?:subi|publique|publike|puse|cree|hice|posted|put up|published|listed) (?:\\w+ ){0,2}(?:empleo|vacante|puesto(?: de trabajo)?|brete|job(?: post(?:ing)?)?|opening|vacancy)')],
 ['solicitud',w('(?:contrate|consegui|encontre|hired|found) (?:\\w+ ){1,8}(?:la|mi|the|my) (?:solicitud|request)|(?:replied|answered|responded|wrote|sent) (?:\\w+ ){0,3}(?:to )?my request|(?:contest\\w*|respond\\w*) (?:a |en )?mi solicitud|(?:puse|publique|publike|hice|subi|cree|mande|cerre|borre|quite|elimine|posted|created|made|published|submitted|sent|closed|deleted|removed) (?:ya )?(?:una?|la|mi|a|the|my) (?:\\w+ )?(?:solicitud|request)')],
 ['negocio',w(`(?:registre|registramos|inscribi|puse|publique|subi) (?:ya )?(?:la|el) (?:\\w+ ){1,3}(?:de mi \\w+)|(?:mi|my|our) (?:listing|anuncio|ficha)(?: says| is| dice| esta)|(?:mi|nuestr[oa]|my|our) ${LOCAL}`)],
 ['perfil',w('(?:mi|el|un|my|a|the) (?:perfil|profile)(?: (?:de|como|as|of) \\w+)?|(?:signed up|registered|joined|registre|inscribi|anote|puse) (?:here |aqui )?(?:as|como|de) \\w+')],
 ['cuenta',w('(?:mi cuenta|my account) (?:\\w+ )?(?:was|is|has|quedo|esta|fue|tiene)|(?:ya )?tengo (?:una )?cuenta|(?:already )?have an account|(?:ya )?(?:hice|cree|tenia) (?:una |mi |la )?cuenta|(?:already )?(?:made|created) an account')],
];
/** A piece of what they wrote about themselves came out wrong. */
const MAL_PUESTO=/\b(?:sale|aparece|dice|tiene|puse|shows?|says|has|with|con) (?:con |the |el |la |un |una )?(?:otr[oa]|another|different|wrong) (?:nombre|direccion|telefono|numero|horario|name|address|phone|number|hours|e ?mail)\b|\b(?:nombre|direccion|telefono|numero|horario|correo|ubicacion|descripcion|precios?|name|address|phone|number|hours|schedule|location|description|prices?)\b.{0,30}\b(?:mal[oa]?|equivocad[oa]|incorrect[oa]?|wrong|viej[oa]|old)\b|\b(?:mal|equivocad[oa]|equivoque|wrong|incorrect)\b.{0,24}\b(?:nombre|direccion|telefono|numero|horario|ubicacion|descripcion|precios?|correo|name|address|phone|number|hours|location|description|prices?|e ?mail)\b/;
const FALLA=w('(?:no|cant|cannot|couldnt|wont|doesnt|didnt|not) (?:\\w+ ){0,3}(?:entrar|entra|ingresar|iniciar sesion|deja|sirve|funciona|abre|sube|suben|subir|sign in|log ?in|login|get in|work|working|let me|upload|open)');
const BOTON=w('google|apple'),ENTRAR=w('entr\\w*|ingres\\w*|inici\\w*|sesion|sign(?:ed|ing)? in|log(?:ged|ging)? ?in|login|contrasen\\w*|clave|password'),FOTO=w('fotos?|imagen(?:es)?|logo|portada|photos?|pictures?|pics?|images?|cover');
/** The thing and its state. null = none of theirs. */
export function leerEstado(text:string):{cosa:Cosa;estado:Estado}|null{
 const t=fold(text);
 if(BOTON.test(t)&&/\b(?:otra|nueva|distinta|vacia|new|another|different|empty) (?:cuenta|perfil|account|profile)\b|\bcuenta (?:nueva|distinta|vacia)\b/.test(t))return {cosa:'acceso',estado:'fallo'};
 if(BOTON.test(t)&&ENTRAR.test(t)&&(FALLA.test(t)||/\b(?:me (?:pide|pidio|pregunta)|asks?(?: me)? for|asking)\b/.test(t)))return {cosa:'acceso',estado:'fallo'};
 if(/\b(?:olvid\w*|no (?:me acuerdo|recuerdo|se)|forgot|dont (?:remember|know))\b.{0,24}\b(?:correo|e ?mail)\b/.test(t))return {cosa:'correo',estado:'fallo'};
 if(FOTO.test(t)&&/\b(?:mi|mis|my|our|nuestr[oa])\b/.test(t)&&(FALLA.test(t)||/\b(?:cambi\w*|sub\w*|pon\w*|actualiz\w*|quit\w*|chang\w*|upload\w*|updat\w*|replac\w*)\b/.test(t))&&!/\b(?:resena|review|fotograf\w*|photographer|tengo que|instagram|facebook)\b/.test(t))return {cosa:'foto',estado:FALLA.test(t)?'fallo':HICE.test(t)?'hecho':'quiere'};
 if(NO_LO_HIZO.test(t))return null;
 // «My listing says pending»: it is there already.
 if(/\b(?:pendiente|pending|en revision|in review|under review)\b/.test(t)&&/\b(?:mi|my|our|nuestr[oa]) (?:\w+ )?(?:listing|perfil|profile|negocio|business|local|pagina|page)\b/.test(t))return {cosa:'negocio',estado:'hecho'};
 // «The name of my profile came out wrong».
 if(MAL_PUESTO.test(t)&&/\b(?:perfil|profile|(?:mi|my|our) (?:\w+ )?(?:negocio|local|business|listing|page|pagina))\b/.test(t)&&!QUIERE.test(t))return {cosa:/\b(?:perfil|profile)\b/.test(t)?'perfil':'negocio',estado:'hecho'};
 // «I signed up as a client but I also do carpentry»: the account, not a profile.
 if(/\b(?:como cliente|as a (?:client|customer))\b/.test(t)&&HICE.test(t))return {cosa:'cuenta',estado:'hecho'};
 const cosa=COSAS.find(([,r])=>r.test(t))?.[0];if(!cosa)return null;
 const propio=cosa==='negocio'||cosa==='perfil';
 if(propio&&!HICE.test(t))return QUIERE.test(t)?{cosa,estado:'quiere'}:null;
 return {cosa,estado:propio&&QUIERE.test(t)&&!/\b(?:ya|already|pero|but)\b/.test(t)?'quiere':'hecho'};
}
type Duda='subir'|'cuantos_ven'|'pocos'|'donde'|'precios'|'corregir'|'fotos'|'nueva'|'nadie'|'algo_mal'|'primero'|'zonas'|'categoria'|'borra'|'vieron'|'llaman'|'candidatos'|'no_sale'|'reciente'|'elegir'|'otros'|'quitar'|'siguen'|'dura'|'varias'|'otra_cuenta'|'con_boton'|'sigue_igual'|'publico'|'ayuda'|'completo'|'vieja'|'cambiar';
const DUDAS:[Duda,RegExp][]=[
 ['precios',/\b(?:pon\w*|sub\w*|agreg\w*|edit\w*|cambi\w*|add|put|set|change|show) (?:\w+ ){0,3}(?:precios?|tarifas?|prices?|rates?)\b/],
 ['cuantos_ven',/\b(?:how many|cuant[oa]s?(?: gente| personas)?|quien(?:es)?|who)\b.{0,20}\b(?:see|sees|ven?|veran|look)\b/],
 ['fotos',/\b(?:(?:sin|no (?:tiene|hay|sale\w*|tengo)|no|without(?: any)?) (?:fotos?|photos?|pictures?))\b|\b(?:pon\w*|sub\w*|agreg\w*|met\w*|add|upload|put|post) (?:\w+ ){0,3}(?:fotos?|photos?|pictures?|pics?)\b/],
 ['nueva',/\b(?:la otra|mi otra|la (?:vieja|de antes|anterior)|the (?:other|old|first) (?:one|account)|my (?:other|old) (?:one|account))\b/],
 ['vieja',/^(?!.*\b(?:cuanto|cuando|how|when)\b).*\b(?:viej\w*|fe[ao]|borros[ao]|equivocada|old|blurry|ugly|outdated|wrong)\b/],
 ['siguen',/\b(?:(?:me )?siguen (?:escrib|llam|contact|mand)\w*|(?:still|keep) (?:\w+ )?(?:writ|call|messag|contact|text|get)\w*)\b/],
 ['nadie',/\b(?:no (?:me|nos) (?:ha |han )?(?:dich\w*|dij\w*|respond\w*|contest\w*)|nadie (?:me |nos |se )?(?:ha |han |a )?(?:dich\w*|respond\w*|contest\w*|aplic\w*|postul\w*|apunt\w*|escrib\w*|escrito|llam\w*|contact\w*|busc\w*|contrat\w*|pregunt\w*)|no (?:me|nos) (?:ha |han )?(?:escrib\w*|escrito|llam\w*|contact\w*|lleg\w*|sale|cae)(?: \w+){0,2}(?: (?:nadie|nada|ningun\w*|clientes?))?|(?:no one|nobody|noone|no customers?|no clients?)(?: \w+){0,2} (?:contact\w*|call\w*|writ\w*|wrote|messag\w*|reach\w*|hir\w*)|(?:havent|have not|didnt|not|and|but) (?:\w+ )?(?:gotten|got|get|getting|received|had) (?:any|a single|one|no) (?:\w+ )?(?:calls?|messages?|clients?|customers?|leads?|jobs?|contacts?|applicants?|applications?))\b/],
 ['primero',/\b(?:(?:de|en) (?:primer\w*|primer lugar)|primeros? (?:lugar|puesto|resultado)|mas arriba|(?:show|appear|come|rank|be|get) (?:\w+ ){0,2}(?:first|higher|at the top|on top|top))\b/],
 ['categoria',/\b(?:(?:me )?(?:equivoqu\w*|ekivoqu\w*|confundi)\b.*\bcategoria|categoria (?:equivocad\w*|mal\b|incorrecta|que no)|(?:cambi\w*|corregir|corrijo|otra) (?:de |la |mi )?categoria|(?:wrong|incorrect|change|different|another) (?:the |my )?category|(?:es|era) (?:un[oa]? )?\w+ y (?:lo |la )?(?:puse|quedo|registre)\b)/],
 ['borra',/\b(?:se (?:me )?(?:borr\w*|p[ei]e?rd\w*|elimin\w*|quit\w*)|start over|empezar de (?:cero|nuevo)|pierdo|perderia|voy a perder|(?:get|gets|be|everything) (?:\w+ )?(?:deleted|erased|lost|removed)|(?:will|do|would) i lose|lose (?:my|the|all|every\w*))\b/],
 ['otra_cuenta',/\b(?:(?:puedo |tambien |can i |also )(?:\w+ )?(?:ofrecer|vender|trabajar|offer|sell|provide)|with (?:it|that one|this one)|(?:tengo que|debo|ocupo|necesito|hay que|puedo|tendria que) (?:hacer|crear|abrir|tener) (?:un[ao] )?(?:otr[oa]|nuev[oa])(?: cuenta)?|(?:need|have|make|create|open)(?: to)?(?: \w+){0,2} (?:another|new|second|separate)(?: one| account)?|(?:con|sirve) la misma(?: cuenta)?|(?:use|with|keep) the same (?:one|account))\b/],
 ['vieron',/\b(?:(?:l[oa] |ya |me )*(?:vieron|vio|abrio|leyo|abrieron|leyeron|revisaron|han visto|ha visto)|(?:did|have|has) (?:they|he|she|anyone|somebody|someone|the \w+)(?: \w+)? (?:see|seen|read|open|opened|look\w*|view\w*|check\w*)|(?:they|someone|anyone) (?:saw|seen|read|opened))\b/],
 ['candidatos',/\b(?:(?:l[oa]s que|quien(?:es)?|cuant[oa]s|donde veo (?:a )?(?:l[oa]s|quien\w*)) (?:se )?(?:han )?(?:aplic\w*|postul\w*|mandaron|enviaron)|postulantes|candidat[oa]s|applicants?|candidates?|who(?: has| have)? applied|the applications|(?:ver|veo) (?:los|las) (?:curriculums?|postulaciones))\b/],
 ['otros',/\b(?:(?:los|las|the ones) (?:que|who|that) (?:ya )?(?:me )?(?:escrib|mand|contest|respond|wrote|sent|repli)\w*|(?:los|las|the) (?:otr[oa]s|demas|others?|rest)(?: \w+){0,3} (?:se (?:dan cuenta|enteran|dan por enterad\w*)|saben|dig\w*|avis\w*|know|be told|notified|find out|told)|(?:se dan cuenta|se enteran|les avis\w*|les dig\w*|tengo que (?:decirles|avisarles))|(?:do|will|are) the others?|(?:tell|let|notify) the (?:others?|rest))\b/],
 ['elegir',/\b(?:(?:escog|elig|elij|eleg|decid|escoj)\w*|chose|choose|pick(?:ed)?|(?:me )?(?:quedo|quede|voy) con (?:un[oa]|el|la)|(?:me )?(?:escribieron|llegaron|mandaron|respondieron|contestaron|ofrecieron) (?:\d+|dos|tres|cuatro|cinco|vari[oa]s|much[oa]s|un[oa]s)|(?:got|have|received) (?:\d+|two|three|four|five|several|a few|some) (?:\w+ )?(?:proposals?|offers?|replies|responses?|quotes?|messages?|people))\b/],
 ['no_sale',/\b(?:(?:nadie|nobody|no one) (?:me |can |l[oa] )?(?:encuentr\w*|ve|find\w*|sees?)|(?:can|could) (?:customers?|clients?|people|anyone|they|others?) (?:\w+ )?(?:see|find)|(?:me|l[oa]) (?:ven|pueden ver)|(?:listing|perfil|profile|negocio|business|page) (?:\w+ ){0,3}(?:pending|pendiente|en revision|in review)|no (?:me |se |l[oa] |nos )*(?:sal[eg]\w*|aparec\w*|apare[sz]\w*|encuentr\w*|ve[oan]?|muestra\w*|busca)|no estoy (?:en|sal)|(?:im|i am|its|it is|my \w+ is|is|isnt|not|doesnt|dont|does not|do not|cant|cannot)(?: not)? (?:\w+ ){0,3}(?:show\w*|appear\w*|find|visible|there|listed|come up|coming up))\b/],
 ['subir',/\bcomo (?:l[oa]s )?(?:subo|pongo|agrego)\b|\bhow do i (?:upload|add|put)\b|\bcuant[oa]s puedo\b|\bhow many can i\b/],
 ['varias',/\b(?:vari[oa]s|mas de un[oa]|much[oa]s|otras mas|several|more than one|multiple|many|a few)\b/],
 ['dura',/\b(?:cuanto (?:dura|tarda|tiempo|falta)\w*|cuando (?:sale|se ve|aparece|cambia|estar?a)|how long|when (?:will|does|do)|(?:se ve|sale|aparece) (?:de una vez|ya|de inmediato)|right away)\b/],
 ['zonas',/\b(?:(?:pon\w*|agreg\w*|anad\w*|sum\w*|met\w*|add|put|cover|include|cubr\w*|atiend\w*|atender) (?:\w+ ){0,3}(?:zonas?|cant(?:on|ones)|provincias?|lugar(?:es)?|areas?|towns?|cities|provinces?|places|locations?)|(?:mas|otras|more|other) (?:zonas|areas|provincias|lugares|cantones))\b/],
 ['publico',/^(?:(?:y|and|pero) )*(?:(?:l[oa]s? )?(?:puedo|can i) (?:contest|respond|reply|answer)\w*|como (?:l[oa]s? )?(?:contesto|respondo)|how do i (?:reply|answer|respond)).*$|\b(?:se ve|sale|shows?|visible)\b.{0,16}\b(?:mi perfil|my profile)\b|\b(?:contest|respond|respuest|answer|repl)\w*\b.{0,30}\b(?:todo el mundo|todos|cualquiera|publico\w*|la gente|se ve|l[oa] ven?|everyone|everybody|anyone|public\w*|people|others|visible|see it)\b/],
 ['con_boton',/\b(?:(?:con|de|por|en|era|was|with|through|using) (?:\w+ ){0,3}(?:google|apple|gmail)|(?:google|apple) (?:creo|i think))\b|\b(?:me (?:pide|pidio)|asks?(?: me)? for|asking (?:me )?for) (?:una? |la |mi |a |my |the )?(?:contrasen\w*|clave|password)\b/],
 ['llaman',/\b(?:(?:me|nos) (?:\w+ ){0,2}(?:llam|escrib|contact|avis|contest|respond|busc)\w*|(?:call|contact|write|text|email|message|reach|notify|tell|get back to) (?:me|to me)|hear (?:back|from them))\b/],
 ['quitar',/\b(?:(?:l[oa] )?(?:puedo |quiero )?(?:retir|borr|quit|elimin|cerr|cierr)\w*|(?:delete|remove|close|withdraw|take) (?:it|that|the request|my request)(?: down| off)?)\b/],
 ['reciente',/^(?:(?:fue|es que|lo (?:puse|subi)|la (?:puse|subi)|apenas|recien|hace|desde|it was|just|only) )*(?:hoy|ayer|anoche|esta (?:manana|semana|tarde)|hace (?:\w+ ){1,2}(?:dias?|horas?|semanas?|ratos?)|this (?:morning|week)|today|yesterday|last night|\w+ (?:days?|hours?|weeks?) ago)\b/],
 ['completo',/\b(?:ya (?:le |lo |la |esta |tengo )*(?:puse|llene|complete|tod[oa]|listo|completo)|(?:its|it is|everything|all) (?:\w+ )?(?:complete|filled|done|there)|(?:i )?(?:already )?(?:filled|completed) (?:\w+ )?(?:it|everything|all))\b/],
 ['cambiar',/\b(?:cambi(?:o|ar|arl[oa])|edit(?:o|ar|arl[oa])?|corrij[oa]|corregir\w*|modific\w*|change|fix)\b/],
 ['corregir',new RegExp(`${MAL_PUESTO.source}|\\b(?:l[oa]s? )?(?:arregl[oa]\\w*|corrij[oa]|corregir\\w*|cambi(?:o|ar|arl[oa]))$|^(?:y |and )?(?:el|la|the|my|mi) (?:telefono|direccion|nombre|horario|numero|phone|address|name|hours)(?: number)?(?: tambien| too| also)?$|\\b(?:fix|correct|change) (?:it|that|the (?:name|address|phone|hours))\\b`)],
 ['donde',/^(?:(?:y|and|pero|but|ok) )*(?:donde (?:(?:l[oa]s?|me|se) )?(?:veo|ve|puedo ver|esta|queda|quedo|encuentro|sale|salgo|reviso)\w*|como (?:l[oa]s? )?veo|where (?:is|are|do i (?:see|find)|can i (?:see|find)))\b/],
 ['pocos',/\b(?:solo|solamente|apenas|only|just)\b.{0,24}\b(?:un[oa]?|dos|1|2|one|two)\b|\b(?:espero|esperar|wait)\b.{0,12}\b(?:mas|more)\b|\b(?:ningun[oa]|none of them)\b/],
 ['algo_mal',/\b(?:(?:esta|hay|hice|tengo|habra|sera) (?:\w+ ){0,3}(?:mal|malo|error)|(?:something|anything) (?:\w+ )?(?:wrong|missing)|did i do (?:something|it) wrong|que (?:sera|pasa|falta|me falta|le falta|estoy haciendo mal)|por ?que (?:sera|no)|why (?:not|is that|isnt)|whats wrong|(?:something|it) went wrong|what (?:am i|did i) (?:doing|do|miss\w*))\b/],
 ['sigue_igual',/\b(?:(?:la |el |lo |the )?(?:misma|mismo|same)(?: \w+)?|goes back|keeps|se devuelve|vuelve a|nada|nothing|no (?:me )?(?:sale|funciona|tengo)(?: \w+){0,2}|sigue|todavia|still|ya (?:intente|probe|lo hice)|intente|probe|(?:already |i )tried|dont have one|(?:doesnt|didnt|not) work\w*)\b/],
 ['ayuda',/\b(?:quien me (?:ayuda|puede)|con quien|a quien|who can (?:help|i)|who do i|can (?:you|someone) help|que hago|what (?:do|can|should) i do|ayud\w*|help)\b/],
];
const SOPORTE:Partial<Record<Duda,Clave>>={sigue_igual:'escriba_soporte',ayuda:'escriba_soporte'};
const SUYO:Partial<Record<Duda,Clave>>={donde:'perfil_ya',precios:'precios_servicio',corregir:'negocio_corregir',fotos:'fotos_perfil',nadie:'negocio_sin_contactos',algo_mal:'negocio_sin_contactos',primero:'salir_primero',zonas:'negocio_zonas',categoria:'categoria_cambiar',borra:'categoria_no_borra',llaman:'negocio_contacto'};
const RESPUESTA:Record<Cosa,Partial<Record<Duda,Clave>>>={
 negocio:{...SUYO,corregir:'negocio_mio',fotos:'negocio_fotos',subir:'negocio_fotos',cambiar:'negocio_mio',no_sale:'negocio_aparece',completo:'negocio_aparece',dura:'negocio_aparece',...SOPORTE},
 perfil:{...SUYO,subir:'fotos_perfil',cambiar:'negocio_corregir',no_sale:'perfil_no_sale',algo_mal:'perfil_no_sale',completo:'perfil_no_sale',dura:'negocio_aparece',...SOPORTE},
 solicitud:{fotos:'solicitud_fotos',cuantos_ven:'solicitud_quien',pocos:'solo_uno',donde:'ver_solicitud',siguen:'solicitud_siguen',otros:'solicitud_otros',elegir:'solicitud_elegir',quitar:'solicitud_ya_cerrada',no_sale:'ver_solicitud',nadie:'sin_avance',algo_mal:'sin_avance',llaman:'solicitud_contacto'},
 empleo:{donde:'empleo_aparece',candidatos:'empleo_contacto',no_sale:'empleo_aparece',reciente:'empleo_reciente',dura:'empleo_aparece',nadie:'empleo_sin_postulantes',algo_mal:'empleo_sin_postulantes',llaman:'empleo_contacto',quitar:'empleo_quitar'},
 postulacion:{cambiar:'postulacion_fija',corregir:'postulacion_fija',vieron:'postulacion_vista',llaman:'postulacion_contacto',nadie:'postulacion_contacto',dura:'postulacion_contacto',quitar:'postulacion_quitar'},
 propuesta:{vieron:'propuesta_estado',nadie:'propuesta_estado',llaman:'propuesta_estado',dura:'propuesta_estado',cambiar:'propuesta_cambiar'},
 cuenta:{corregir:'cambiar_datos',cambiar:'cambiar_datos',zonas:'negocio_zonas',otra_cuenta:'cuenta_misma',borra:'favoritos_siguen'},
 foto:{vieja:'foto_vieja',varias:'foto_varias',dura:'foto_dura',no_sale:'foto_dura',sigue_igual:'foto_falla',algo_mal:'foto_falla'},
 acceso:{nueva:'google_otra',algo_mal:'google_falla',borra:'favoritos_siguen',con_boton:'con_google',sigue_igual:'google_falla',ayuda:'escriba_soporte'},
 correo:{con_boton:'con_google',...SOPORTE},
 resena:{publico:'resena_publica'},
};
/** What it is answered when they only tell it. */
const SOLO:Partial<Record<Cosa,Clave>>={perfil:'perfil_hecho',propuesta:'propuesta_estado',empleo:'empleo_aparece',cuenta:'cuenta_ya',postulacion:'postulacion_enviada',acceso:'google_falla'};
/** They look for somebody or something: the search goes on. */
const BUSCA=w('(?<!cuando |cuando me |cuando lo |si |si me |al )busc(?:o|amos)|ocup(?:o|amos) (?:un|una|alguien|quien|que)|necesit(?:o|amos) (?:un|una|alguien|quien|que)|looking for|i need (?:a|an|some|someone)|hay (?:trabajos?|empleos?|bretes?|vacantes?)|any (?:\\w+ )?(?:jobs?|work|openings?)|(?<!can |cant |to |not )find me|quien (?:hace|haga|repara|arregla|vende)');
/** Asked again in other words: the next thing to say, and with none, the same. */
const LUEGO:Partial<Record<Clave,Clave>>={negocio_aparece:'negocio_pendiente',negocio_pendiente:'perfil_no_sale',negocio_corregir:'negocio_mio',solo_uno:'solicitud_aparece',solicitud_aparece:'solicitud_ya_cerrada',ver_solicitud:'solicitud_contacto',google_otra:'escriba_soporte',cuenta_misma:'pasar_profesional',solicitud_elegir:'ya_consegui',negocio_sin_contactos:'perfil_no_sale',categoria_cambiar:'categoria_elija',perfil_no_sale:'escriba_soporte',google_falla:'escriba_soporte',con_google:'google_falla',foto_falla:'escriba_soporte',postulacion_contacto:'postulacion_vista'};
export type YaLoHizo={/** What was answered just before, to not say it twice. */dichos:readonly string[];antes:readonly string[];/** A list on screen: what was told before it is over. */lista:boolean;/** The text of an answer. */texto:(c:Clave)=>string};
export function yaLoHizo(text:string,o:YaLoHizo):Clave|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>32||BUSCA.test(t)||/\b(?:talk to|speak (?:to|with)|hablar con)\b/.test(t))return null;
 const aqui=leerEstado(text),previo=aqui&&aqui.estado!=='quiere'||o.lista?null:o.antes.slice(-5).map(leerEstado).findLast(x=>x&&(x.estado!=='quiere'||x.cosa==='foto'))??null;
 const de=(x:{cosa:Cosa;estado:Estado}|null):Clave|null=>{if(!x)return null;const d=DUDAS.find(([k,r])=>RESPUESTA[x.cosa][k]&&r.test(t));return d?RESPUESTA[x.cosa][d[0]]!:null;};
 const dicha=(c:Clave)=>o.dichos.slice(-3).some(d=>d.startsWith(o.texto(c).slice(0,50)));
 if(aqui&&aqui.estado!=='quiere'){
  // The photo that does not upload, the button that does not sign in: said whole.
  if(aqui.cosa==='foto')return aqui.estado==='fallo'?'foto_falla':null;
  if(aqui.cosa==='acceso')return /\b(?:otra|nueva|new|another|different|vacia|empty)\b/.test(t)?'google_otra':/\b(?:contrasen\w*|clave|password)\b/.test(t)?'con_google':'google_falla';
  if(aqui.cosa==='resena'&&/\b(?:llego|llegaron|got|received)\b/.test(t)&&!/\b(?:mala|fals\w*|negativ\w*|bad|fake|negative|quit\w*|borr\w*|remove|delete)\b/.test(t))return 'resena_llego';
  if(aqui.cosa==='postulacion'&&/\b(?:equivocad\w*|equivoque|mal|viejo|wrong|old)\b/.test(t))return 'postulacion_fija';
  const c=de(aqui)??(n<=12&&!(aqui.cosa==='cuenta'&&/\b(?:como|donde|how|where|quiero|want|necesito|need|pero|but)\b/.test(t))?SOLO[aqui.cosa]??null:null);if(aqui.cosa!=='cuenta'||c&&c!=='cuenta_ya')return c;
  // «Ya tengo cuenta y quiero ofrecer clases»: the same account.
  return /\b(?:ofrec\w*|dar clases|trabajar|offer|provide|vender mis|registrar mi|poner mi|list my|servicios?|services?|also (?:do|work|offer)|tambien (?:hago|trabajo|soy|ofrezco))\b/.test(t)?/\b(?:otra|another|new one)\b/.test(t)?'cuenta_misma':'pasar_profesional':c;
 }
 if(!previo||n>14||aqui&&aqui.cosa!=='foto'&&aqui.cosa!==previo.cosa)return null;
 const c=/\b(?:cuanto|cuando|how long|when)\b.*\b(?:cambi|corrig|corregi|actuali|chang|updat|fix)\w*/.test(t)&&(previo.cosa==='negocio'||previo.cosa==='perfil')?'negocio_cambio':de(previo);if(!c||/* Nobody was chosen: closing it is the usual answer. */c==='solicitud_ya_cerrada'&&![...o.antes.slice(-4),text].some(x=>/\b(?:escog\w*|escoj\w*|elig\w*|eleg\w*|chose\w*|choose|pick\w*|escribieron|propuestas?|proposals?)\b/.test(fold(x))))return null;
 let x=c;for(let i=0;i<3&&dicha(x)&&LUEGO[x];i++)x=LUEGO[x]!;
 return x;
}
