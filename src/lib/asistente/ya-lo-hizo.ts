import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import type {Clave} from '@/lib/asistente/temas';

/**
 * WHAT THE PERSON ALREADY DID (25-Dec-2026, round 48), for everything of the site in one place: which thing it is (their business, their profile, a
 * request, a job post, an application, the account, a photo, a review) and its state: done, wanted or failed. «I registered my business and nobody
 * writes» was explained how to register one. The state is read in this message or in the ones before it, and what they ask inside it gives the
 * answer: where to see it, why it may not show, how it is corrected. Who only wants to do it goes on to the rest. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\b(?:q|k|ke)\b/g,'que').replace(/\bsolisitud/g,'solicitud').replace(/\baser\b/g,'hacer').replace(/\bcurr?i[ck]ul[aou]m?\b/g,'curriculum').replace(/\b(?:recena|resenia|reseña)\b/g,'resena');
const w=(x:string)=>new RegExp(`\\b(?:${x})\\b`);
export type Cosa='negocio'|'cv'|'mensaje'|'escrito'|'ajeno'|'perfil'|'solicitud'|'empleo'|'postulacion'|'cuenta'|'foto'|'acceso'|'correo'|'resena'|'propuesta';
export type Estado='hecho'|'quiere'|'fallo';
const LOCAL='(?:negocio|local|empresa|emprendimiento|tienda|taller|restaurante|soda|cafe(?:teria)?|salon|barberia|panaderia|pulperia|hotel|cabinas|gimnasio|clinica|consultorio|business|company|shop|store|restaurant|salon|bakery|gym|clinic|garage)';
const HICE=w('ya (?:sale|esta|aparece)|(?:ya )?(?:cambie|actualice|corregi|edite|modifique)|(?:i |already |just |ive )(?:changed|updated|corrected|edited)|termine|complete|(?:i )?(?:finished|completed)|(?:is |its )(?:already )?(?:up|listed|live|published)|registre|registramos|inscribi|puse|pusimos|subi|publique|publike|cree|hice|agregue|meti|anote|afilie|di de alta|tengo(?: ya)?|me registre|me inscribi|me anote|esta (?:registrad|publicad|inscrit)[oa]|(?:i|we|ive|weve|have|already|just) (?:already |just |have )?(?:signed up|registered|listed|added|posted|put|created|made|set up|joined|published|submitted|uploaded)|(?:signed up|registered|listed|posted|uploaded|submitted) (?:my|our|as|a|an|the)'),NO_LO_HIZO=/\b(?:convence|gusta|gusto|sirve)\b.*\bpublique\b|\b(?:no|nunca|never|didnt|not) (?:l[oa]s? |me |yo |ha )?(?:puse|publique|subi|registre|hice|cree|mande|inscribi|posted|registered|listed|put|made|created)\b|\b(?:mejor|favor|para que|que) (?:publique|cree|mande|registre|inscriba)\b/;
const QUIERE=w('quiero|quisiera|queremos|me gustaria|voy a|vamos a|puedo|podria|como (?:hago|puedo|se|registro|pongo|publico|subo|hacer)|want to|would like|going to|how (?:do|can|to)|can i|could i|need to|ocupo (?:registr|public|pon)\\w*');
const COSAS:[Cosa,RegExp][]=[
 ['propuesta',w('(?:mande|envie|hice|puse|sent|made|submitted) (?:ya )?(?:(?:una|la|mi|a|the|my) )?(?:propuesta|oferta|proposal|offer|bid)')],
 ['resena',w('(?:alguien|un cliente|una clienta|someone|somebody|a customer|a client|(?:some|this|one) (?:guy|lady|person|customer|client)) (?:\\w+ )?(?:dejo|puso|dio|escribio|left|gave|wrote|posted) (?:\\w+ ){0,4}(?:resenas?|estrellas?|reviews?|stars?)|(?:me|nos) (?:llego|llegaron|cayo|salio) (?:\\w+ ){0,3}(?:resenas?|estrellas)|(?:got|received) (?:a|my|our|an) (?:\\w+ ){0,3}review|(?:me|nos) (?:dejo|dejaron|puso|pusieron|dio|dieron|hizo|hicieron|escribio|escribieron|calific\\w*) (?:\\w+ ){0,3}(?:resenas?|comentario|estrellas?)|(?:left|gave|wrote|posted) (?:me|us|my \\w+) (?:\\w+ ){0,3}(?:review|stars?|rating)|(?:bad|fake|negative) review (?:on|about) (?:my|our|me|us)|resenas? (?:mala|falsa|negativa)s? (?:en|de|a) mi')],
 // A résumé made here, not sent to anybody yet.
 ['cv',/\b(?:subi|hice|cree|llene|termine|complete|made|uploaded|created|finished|filled|built|did) (?:ya )?(?:\w+ ){0,2}(?:curriculum|cv|hoja de vida|resume)\b(?!.*\b(?:puesto|empleo|vacante|empresa|trabajo|brete|job|company|position|opening)\b)/],
 // Written to somebody here.
 ['mensaje',/\b(?:(?:mande|envie|escribi|deje|sent|left|wrote) (?:\w+ ){0,3}(?:mensajes?|messages?|dm)|(?:i |ive |have )messaged) ?(?!.*\b(?:whats\w*|wasap|facebook|instagram|sms)\b)/],
 ['escrito',/\b(?:l[ea]s? escribi a|(?:i |ive |have )(?:wrote to|written to|texted))\b(?!.*\b(?:whats\w*|wasap|facebook|instagram|sms)\b)/],
 // Somebody else's business that this person registered.
 ['ajeno',/\b(?:mi|my) (?:herman[oa]|mama|papa|espos[oa]|marido|hij[oa]|ti[oa]|prim[oa]|amig[oa]|suegr[oa]|novi[oa]|jef[ea]|patron\w*|soci[oa]|cunad[oa]|abuel[oa]|sister|brother|mom|mother|dad|father|wife|husband|son|daughter|friend|boss|partner|aunt|uncle|cousin)\b.*\b(?:registre|registramos|inscribi|puse|cree|hice|agregue|registered|listed|added|set (?:it )?up|created|signed)\b|\b(?:mi|my) (?:herman[oa]|mama|papa|espos[oa]|marido|hij[oa]|soci[oa]|novi[oa]|sister|brother|mom|dad|wife|husband|son|daughter|partner)\b (?:ya )?(?:registro|inscribio|puso|creo|hizo|registered|listed|created|added) (?:el|la|su|mi|nuestr[oa]|the|our|my) (?:negocio|local|taller|soda|tienda|salon|restaurante|business|shop|store|restaurant)\b/],
 ['postulacion',w('(?:mande|envie|hice|llene|sent|submitted|filled) (?:\\w+ ){0,3}(?:solicitud|aplicacion|application|form) (?:\\w+ ){0,3}(?:puesto|empleo|trabajo|vacante|brete|job|position|opening)|(?:aplique|postule|me postule|me acabo de postular|me he postulado) (?:a|para|en|al)|(?:ya )?me postule|(?:mande|envie|deje|subi|entregue) (?:\\w+ ){0,2}(?:curriculum|cv|hoja de vida|papeles)|(?:i|ive|have|already|just) (?:already |just )?applied|(?:sent|submitted) (?:\\w+ ){0,2}(?:resume|cv|application)')],
 ['empleo',w('(?:subi|publique|publike|puse|cree|hice|posted|put up|published|listed) (?:\\w+ ){0,2}(?:empleo|vacante|puesto(?: de trabajo)?|brete|job(?: post(?:ing)?)?|opening|vacancy)|(?:empleo|vacante|puesto de trabajo|job post(?:ing)?|opening|vacancy) (?:(?:que|ke|q) (?:ya )?(?:puse|publique|publike|hice|subi|cree|mande|envie|monte)|(?:that |which )?i (?:already |just )?(?:posted|made|sent|created|published|put up|submitted))')],
 ['solicitud',w('(?:llegaron|recibi|tengo|got|received|have) (?:ya )?(?:\\d+|dos|tres|cuatro|cinco|vari[oa]s|unas|algunas|two|three|four|five|several|some|a few) (?:propuestas|ofertas|proposals|offers)|(?:contrate|consegui|encontre|hired|found) (?:\\w+ ){1,8}(?:la|mi|the|my) (?:solicitud|request)|(?:replied|answered|responded|wrote|sent) (?:\\w+ ){0,3}(?:to )?my request|(?:contest\\w*|respond\\w*) (?:a |en )?mi solicitud|(?:puse|publique|publike|hice|subi|cree|mande|cerre|borre|quite|elimine|posted|created|made|published|submitted|sent|closed|deleted|removed) (?:ya )?(?:una?|la|mi|a|the|my) (?:\\w+ )?(?:solicitud|request)|(?:solicitud|request) (?:(?:que|ke|q) (?:ya )?(?:puse|publique|publike|hice|subi|cree|mande|envie|monte)|(?:that |which )?i (?:already |just )?(?:posted|made|sent|created|published|put up|submitted))')],
 ['negocio',w(`(?:registre|registramos|inscribi|puse|publique|subi) (?:ya )?(?:la|el) (?:\\w+ ){1,3}(?:de mi \\w+)|(?:mi|my|our) (?:listing|anuncio|ficha)(?: says| is| dice| esta)|(?:mi|nuestr[oa]|my|our) ${LOCAL}`)],
 ['perfil',w('(?:mi|el|un|my|a|the) (?:perfil|profile)(?: (?:de|como|as|of) \\w+)?|(?:signed up|registered|joined|registre|inscribi|anote|puse) (?:here |aqui )?(?:as|como|de) \\w+')],
 ['cuenta',w('(?:mi cuenta|my account) (?:\\w+ )?(?:was|is|has|quedo|esta|fue|tiene)|(?:ya )?tengo (?:una )?cuenta|(?:already )?have an account|(?:ya )?(?:hice|cree|tenia) (?:una |mi |la )?cuenta|(?:already )?(?:made|created) an account')],
];
/** A piece of what they wrote about themselves came out wrong. */
const MAL_PUESTO=/\b(?:sale|aparece|dice|tiene|puse|shows?|says|has|with|con) (?:con |en |in the |el |la |un |una )?(?:otr[oa]|another|different|(?:the )?wrong) (?:town|city|area|canton|provincia|zona|nombre|direccion|telefono|numero|horario|name|address|phone|number|hours|e ?mail)\b|\b(?:nombre|direccion|telefono|numero|horario|correo|ubicacion|descripcion|precios?|name|address|phone|number|hours|schedule|location|description|prices?)\b.{0,30}\b(?:mal[oa]?|equivocad[oa]|incorrect[oa]?|wrong|viej[oa]|old)\b|\b(?:mal|equivocad[oa]|equivoque|wrong|incorrect)\b.{0,24}\b(?:nombre|direccion|telefono|numero|horario|ubicacion|descripcion|precios?|correo|name|address|phone|number|hours|location|description|prices?|e ?mail)\b/;
const FALLA=w('(?:no|cant|cannot|couldnt|wont|doesnt|didnt|not) (?:\\w+ ){0,3}(?:entrar|entra|ingresar|iniciar sesion|deja|sirve|funciona|abre|sube|suben|subir|sign in|log ?in|login|get in|work|working|let me|upload|open)');
const BOTON=w('google|apple'),ENTRAR=w('entr\\w*|ingres\\w*|inici\\w*|sesion|sign(?:ed|ing)? in|log(?:ged|ging)? ?in|login|contrasen\\w*|clave|password'),FOTO=w('fotos?|imagen(?:es)?|logo|portada|photos?|pictures?|pics?|images?|cover');
const OTRO_LUGAR=/^(?!.*\b(?:clientes?|customers?|clients?)\b)(?=.*\b(?:sale|dice|aparece|muestra|esta en|puse|shows?|says|has|lists?|put)\b).*\b(?:pero|but|and|y)\b.{0,16}\b(?:es|soy|esta|estoy|estamos|somos|queda|were|we are|im|i am|its|it is)\b/;
const HORA_MAL=/\b(?:abr\w*|cierr\w*|cerramos|opens?|closes?|horario|hours)\b.*\b(?:y|and|pero|but)\b/;
/** The thing and its state. null = none of theirs. */
export function leerEstado(text:string):{cosa:Cosa;estado:Estado}|null{
 const t=fold(text);
 if(BOTON.test(t)&&/\b(?:otra|nueva|distinta|vacia|new|another|different|empty) (?:cuenta|perfil|account|profile)\b|\bcuenta (?:nueva|distinta|vacia)\b/.test(t))return {cosa:'acceso',estado:'fallo'};
 if(BOTON.test(t)&&ENTRAR.test(t)&&(FALLA.test(t)||/\b(?:me (?:pide|pidio|pregunta)|asks?(?: me)? for|asking)\b/.test(t)))return {cosa:'acceso',estado:'fallo'};
 if(/\b(?:olvid\w*|no (?:me acuerdo|recuerdo|se)|forgot|dont (?:remember|know))\b.{0,24}\b(?:correo|e ?mail)\b|\b(?:ya no (?:tengo|uso|entro)|perdi|me (?:cerraron|quitaron)|no (?:puedo|logro) (?:entrar|abrir)|(?:no longer|dont|do not) (?:have|use)|lost(?: access)?|cant (?:get into|open|access)) (?:\w+ ){0,3}(?:correo|e ?mail)\b/.test(t))return {cosa:'correo',estado:'fallo'};
 if(FOTO.test(t)&&/\b(?:mi|mis|my|our|nuestr[oa])\b/.test(t)&&(FALLA.test(t)||/\b(?:cambi\w*|sub\w*|pon\w*|actualiz\w*|quit\w*|chang\w*|upload\w*|updat\w*|replac\w*)\b/.test(t))&&!/\b(?:resena|review|fotograf\w*|photographer|tengo que|instagram|facebook)\b/.test(t))return {cosa:'foto',estado:FALLA.test(t)?'fallo':HICE.test(t)?'hecho':'quiere'};
 if(FOTO.test(t)&&/^(?:(?:ya|i|ive|we|just) )*(?:subi|uploaded) /.test(t)&&!/\b(?:instagram|facebook|resena|review)\b/.test(t))return {cosa:'foto',estado:'hecho'};
 if(NO_LO_HIZO.test(t))return null;
 // «My shop page shows Cartago and we are in Turrialba».
 if(OTRO_LUGAR.test(t)&&(!!lugarEnFrase(text)||HORA_MAL.test(t))&&new RegExp(`\\b(?:mi|nuestr[oa]|my|our) (?:${LOCAL}|pulperia|ferreteria|farmacia|veterinaria|bar)\\b`).test(t))return {cosa:'negocio',estado:'hecho'};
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
type Duda='falsa'|'ya_tengo'|'si_no'|'desistir'|'resenas_siguen'|'cuantas_fotos'|'quitar_foto'|'perderia'|'entra_ella'|'ubicacion'|'hora_mal'|'sale_viejo'|'otra_misma'|'otra_vez'|'cv_nuevo'|'subir'|'cuantos_ven'|'pocos'|'donde'|'precios'|'corregir'|'fotos'|'nueva'|'nadie'|'algo_mal'|'primero'|'zonas'|'categoria'|'borra'|'vieron'|'llaman'|'candidatos'|'no_sale'|'reciente'|'elegir'|'otros'|'quitar'|'siguen'|'dura'|'varias'|'otra_cuenta'|'con_boton'|'sigue_igual'|'publico'|'ayuda'|'completo'|'vieja'|'cambiar';
const DUDAS:[Duda,RegExp][]=[
 // Who left it was never their client.
 ['falsa',/\b(?:ni |no |never |dont |didnt |nunca )(?:\w+ ){0,3}(?:cono[zscj]\w*|fue cliente|atendi|trabaje|know|met|worked|seen|client|customer)\b|\b(?:fals\w*|mentira|fake|lie|lying)\b|\b(?:quit|borr|elimin|remov|delet|take)\w*\b/],
 // They no longer want it: how it is taken down, never how to post one.
 ['desistir',/\b(?:ya no (?:l[oa]s? )?(?:quiero|ocupo|necesito|me interesa|hace falta|voy a)|no (?:quiero|voy a|pienso) seguir|me arrepenti|cancel\w*|(?:dont|do not|no longer) (?:want|need)|changed my mind|not interested (?:anymore|any more))\b/],
 // The post is still up and they already have somebody.
 ['ya_tengo',/\b(?:ya (?:consegui|encontre|contrate|tengo)|(?:already )?(?:found|hired|got) (?:someone|somebody|one|a person|the person))\b/],
 // The reviews, when a detail of the business is corrected.
 ['resenas_siguen',/\b(?:resenas?|reviews?|estrellas|stars|calificacion\w*|ratings?)\b.*\b(?:pierd\w*|perder\w*|borr\w*|quedan|siguen|lose|lost|gone|keep|stay|deleted?)\b|\b(?:pierd\w*|perder\w*|borr\w*|lose|keep)\b.*\b(?:resenas?|reviews?|estrellas|stars|ratings?)\b/],
 // «And if it is not fixed»: the team, not the same steps again.
 ['si_no',/\b(?:si no (?:se )?(?:me )?(?:arregla|cambia|corrige|funciona|sirve|actualiza)|si sigue (?:igual|asi|mal)|if (?:it|that) (?:still )?(?:doesnt|does not|isnt|is not|wont) (?:\w+ )?(?:work|change|fixed|update|show)\w*|if (?:it|that) stays)\b/],
 ['cuantas_fotos',/^(?:(?:y|and|pero|but) )*(?:cuant[oa]s(?: fotos)?|how many(?: photos| pictures| pics)?|(?:hay|is there) (?:un |a )?(?:limite|limit|maximo))\b(?!.*\b(?:ven|veran|gente|personas|people|see)\b)/],
 ['quitar_foto',/\b(?:quit(?:o|a|e|ar\w*)|borr(?:o|ar\w*)|elimin(?:o|ar\w*)|sac(?:o|ar\w*)|remove|delete|take)\b.{0,20}\b(?:una?|esa|foto|fea|it|one|photo|picture|down|off|out|that)\b/],
 // The reviews and the rest when somebody else takes it over.
 ['perderia',/\b(?:pierd\w*|perder\w*|borr\w*|lose|lost|gone|keep|quedan|siguen|mantien\w*)\b/],
 ['entra_ella',/\b(?:puede|pueda|podria|can|could|let|have) (?:\w+ ){0,2}(?:entrar|entre|ingresar|manejar\w*|administrar\w*|usar\w*|log|sign|manage|get in|use|edit|run)\b|\b(?:pasar\w*|pasamos|transfer\w*|pongo a nombre|nombre de ella|her name|his name|hand (?:it )?over|move it)\b/],
 // Changed already, and the one of before still shows.
 ['sale_viejo',/\b(?:sigue\w*|still|keeps|todavia|aun)\b.*\b(?:viej\w*|old|anterior|de antes|mism\w*|same|igual|previous)\b/],
 // The place that is shown is not theirs.
 ['ubicacion',OTRO_LUGAR],
 ['hora_mal',HORA_MAL],
 ['otra_misma',/\b(?:mand\w*|envi\w*|postul\w*|aplic\w*|apply|send|submit)\b.{0,24}\b(?:otra|otra vez|de nuevo|again|another|twice|dos veces)\b/],
 ['otra_vez',/\b(?:vuelve|vuelven|otra vez|de nuevo|again)\b/],
 ['cv_nuevo',/\b(?:nuev\w*|viej\w*|corregid\w*|cambiad\w*|actualizad\w*|new|old|updated)\b/],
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
 ['vieron',/\b(?:(?:if|whether) (?:they|he|she|anyone)(?: has| have)? (?:see|seen|saw|read|open\w*|got)|(?:l[oa] |ya |me )*(?:vieron|vio|abrio|leyo|abrieron|leyeron|revisaron|han visto|ha visto)|(?:did|have|has) (?:they|he|she|anyone|somebody|someone|the \w+)(?: \w+)? (?:see|seen|read|open|opened|look\w*|view\w*|check\w*)|(?:they|someone|anyone) (?:saw|seen|read|opened))\b/],
 ['candidatos',/\b(?:(?:l[oa]s que|quien(?:es)?|cuant[oa]s|donde veo (?:a )?(?:l[oa]s|quien\w*)) (?:se )?(?:han )?(?:aplic\w*|postul\w*|mandaron|enviaron)|(?:\d+|un[oa]?|dos|tres|vari[oa]s|personas?|gente|alguien|one|two|three|several|some|people|someone|somebody|person) (?:ya |have |has |already |se )*(?:aplic(?:o|aron)|postul(?:o|aron)|applied)|postulantes|candidat[oa]s|applicants?|candidates?|who(?: has| have)? applied|the applications|(?:ver|veo) (?:los|las) (?:curriculums?|postulaciones))\b/],
 ['otros',/\b(?:(?:los|las|the ones) (?:que|who|that) (?:ya )?(?:me )?(?:escrib|mand|contest|respond|wrote|sent|repli)\w*|(?:los|las|the) (?:otr[oa]s|demas|others?|rest)(?: \w+){0,3} (?:se (?:dan cuenta|enteran|dan por enterad\w*)|saben|dig\w*|avis\w*|know|be told|notified|find out|told)|(?:se dan cuenta|se enteran|les avis\w*|les dig\w*|tengo que (?:decirles|avisarles))|(?:do|will|are) the others?|(?:tell|let|notify) the (?:others?|rest))\b/],
 ['elegir',/\b(?:(?:escog|elig|elij|eleg|decid|escoj)\w*|chose|choose|pick(?:ed)?|(?:me )?(?:quedo|quede|voy) con (?:un[oa]|el|la)|(?:me )?(?:escribieron|llegaron|mandaron|respondieron|contestaron|ofrecieron) (?:\d+|dos|tres|cuatro|cinco|vari[oa]s|much[oa]s|un[oa]s)|(?:got|have|received) (?:\d+|two|three|four|five|several|a few|some) (?:\w+ )?(?:proposals?|offers?|replies|responses?|quotes?|messages?|people))\b/],
 ['no_sale',/\b(?:(?:nadie|nobody|no one) (?:me |can |l[oa] )?(?:encuentr\w*|ve|find\w*|sees?)|(?:can|could) (?:customers?|clients?|people|anyone|they|others?) (?:\w+ )?(?:see|find)|(?:me|l[oa]) (?:ven|pueden ver)|(?:listing|perfil|profile|negocio|business|page) (?:\w+ ){0,3}(?:pending|pendiente|en revision|in review)|no (?:me |se |l[oa] |nos )*(?:sal[eg]\w*|aparec\w*|apare[sz]\w*|encuentr\w*|ve[oan]?|muestra\w*|busca)|no estoy (?:en|sal)|(?:im|i am|its|it is|my \w+ is|is|isnt|not|doesnt|dont|does not|do not|cant|cannot)(?: not)? (?:\w+ ){0,3}(?:show\w*|appear\w*|find|visible|there|listed|come up|coming up))\b/],
 ['subir',/\bcomo (?:l[oa]s )?(?:subo|pongo|agrego)\b|\bhow do i (?:upload|add|put)\b|\bcuant[oa]s puedo\b|\bhow many can i\b/],
 ['varias',/\b(?:vari[oa]s|mas de un[oa]|much[oa]s|otras mas|several|more than one|multiple|many|a few)\b/],
 ['dura',/\b(?:cuanto (?:dura|tarda|tiempo|falta)\w*|cuando (?:sale|se ve|aparece|cambia|estar?a)|how long|when (?:will|does|do)|(?:se ve|sale|aparece) (?:de una vez|ya|de inmediato)|right away)\b/],
 ['zonas',/\b(?:(?:pon\w*|agreg\w*|anad\w*|sum\w*|met\w*|add|put|cover|include|cubr\w*|atiend\w*|atender) (?:\w+ ){0,3}(?:zonas?|cant(?:on|ones)|provincias?|lugar(?:es)?|areas?|towns?|cities|provinces?|places|locations?)|(?:mas|otras|more|other) (?:zonas|areas|provincias|lugares|cantones))\b/],
 ['publico',/^(?:(?:y|and|pero|si|if) )*(?:(?:l[ea]s? |i )?(?:contesto|respondo|reply|answer)(?: it| that| them)?$|(?:contest|respond)[ae]rl\w*|(?:l[oa]s? )?(?:puedo|can i) (?:contest|respond|reply|answer)\w*|como (?:l[oa]s? )?(?:contesto|respondo)|how do i (?:reply|answer|respond)).*$|\b(?:se ve|sale|shows?|visible)\b.{0,16}\b(?:mi perfil|my profile)\b|\b(?:contest|respond|respuest|answer|repl)\w*\b.{0,30}\b(?:todo el mundo|todos|cualquiera|publico\w*|la gente|se ve|l[oa] ven?|everyone|everybody|anyone|public\w*|people|others|visible|see it)\b|\b(?:gente|todos|clientes|otros|people|everyone|others|customers)\b.{0,16}\b(?:ven?|veran|leen?|see|read)\b.{0,16}\b(?:respuest\w*|contest\w*|answer|reply|response)\b/],
 ['con_boton',/\b(?:(?:con|de|por|en|era|was|with|through|using) (?:\w+ ){0,3}(?:google|apple|gmail)|(?:google|apple) (?:creo|i think))\b|\b(?:me (?:pide|pidio)|asks?(?: me)? for|asking (?:me )?for) (?:una? |la |mi |a |my |the )?(?:contrasen\w*|clave|password)\b/],
 ['llaman',/\b(?:(?:me|nos) (?:\w+ ){0,2}(?:llam|escrib|contact|avis|contest|respond|busc)\w*|(?:call|contact|write|text|email|message|reach|notify|tell|get back to) (?:me|to me)|hear (?:back|from them))\b/],
 ['quitar',/\b(?:(?:l[oa] )?(?:puedo |quiero )?(?:retir|borr|quit|elimin|cerr|cierr)\w*|(?:delete|remove|close|withdraw|take) (?:it|that|the request|my request)(?: down| off)?)\b/],
 ['reciente',/^(?:(?:fue|es que|lo (?:puse|subi)|la (?:puse|subi)|apenas|recien|hace|desde|it was|just|only) )*(?:hoy|ayer|anoche|esta (?:manana|semana|tarde)|hace (?:\w+ ){1,2}(?:dias?|horas?|semanas?|ratos?)|this (?:morning|week)|today|yesterday|last night|\w+ (?:days?|hours?|weeks?) ago)\b/],
 ['completo',/\b(?:ya (?:le |lo |la |esta |tengo )*(?:puse|llene|complete|tod[oa]|listo|completo)|(?:its|it is|everything|all) (?:\w+ )?(?:complete|filled|done|there)|(?:i )?(?:already )?(?:filled|completed) (?:\w+ )?(?:it|everything|all))\b/],
 ['cambiar',/\b(?:cambi(?:o|ar|arl[oa])|edit(?:o|ar|arl[oa])?|corrij[oa]|corregir\w*|modific\w*|change|fix)\b/],
 ['corregir',new RegExp(`${MAL_PUESTO.source}|\\b(?:l[oa]s? )?(?:arregl[oa]\\w*|corrij[oa]|corregir\\w*|cambi(?:o|ar|arl[oa]))$|^(?:y |and )?(?:el|la|the|my|mi) (?:telefono|direccion|nombre|horario|numero|phone|address|name|hours)(?: number)?(?: tambien| too| also)?$|\\b(?:fix|correct|change) (?:it|that|the (?:name|address|phone|hours))\\b`)],
 ['donde',/^(?:(?:y|and|pero|but|ok) )*(?:donde (?:(?:l[oa]s?|me|se) )?(?:veo|ve|puedo ver|esta|queda|quedo|encuentro|sale|salgo|reviso)\w*|como (?:l[oa]s? )?veo|where (?:is|are|do i (?:see|find)|can i (?:see|find)))\b/],
 ['pocos',/\b(?:solo|solamente|apenas|only|just)\b.{0,24}\b(?:un[oa]?|dos|1|2|one|two)\b|\b(?:espero|esperar|wait)\b.{0,12}\b(?:mas|more)\b|\b(?:ningun[oa]|none of them)\b/],
 ['algo_mal',/\b(?:(?:esta|quedo|hay|hice|tengo|habra|sera) (?:\w+ ){0,3}(?:mal|malo|error)|(?:something|anything) (?:\w+ )?(?:wrong|missing)|did i do (?:something|it) wrong|que (?:sera|pasa|falta|me falta|le falta|estoy haciendo mal)|por ?que (?:sera|no)|why (?:not|is that|isnt)|whats wrong|(?:no se|nose|ni se) que (?:paso|pasa|sera)|(?:something|it) went wrong|what (?:am i|did i) (?:doing|do|miss\w*))\b/],
 ['sigue_igual',/\b(?:(?:la |el |lo |the )?(?:misma|mismo|same)(?: \w+)?|goes back|keeps|se devuelve|vuelve a|nada|nothing|no (?:me )?(?:sale|funciona|tengo)(?: \w+){0,2}|sigue|todavia|still|ya (?:intente|probe|lo hice)|intente|probe|(?:already |i )tried|ya (?:l[oa]s? )?(?:guarde|cambie|corregi|arregle)|(?:already|i) (?:already )?(?:saved|changed|fixed|updated)|dont have one|(?:doesnt|didnt|not) work\w*)\b/],
 ['ayuda',/\b(?:quien me (?:ayuda|puede)|con quien|a quien|who can (?:help|i)|who do i|can (?:you|someone) help|que hago|what (?:do|can|should) i do|ayud\w*|help)\b/],
];
const SOPORTE:Partial<Record<Duda,Clave>>={si_no:'escriba_soporte',sigue_igual:'escriba_soporte',ayuda:'escriba_soporte'};
const SUYO:Partial<Record<Duda,Clave>>={donde:'perfil_ya',precios:'precios_servicio',corregir:'negocio_corregir',fotos:'fotos_perfil',nadie:'negocio_sin_contactos',algo_mal:'negocio_sin_contactos',primero:'salir_primero',zonas:'negocio_zonas',categoria:'categoria_cambiar',borra:'categoria_no_borra',llaman:'negocio_contacto'};
const RESPUESTA:Record<Cosa,Partial<Record<Duda,Clave>>>={
 negocio:{...SUYO,si_no:'escriba_soporte',resenas_siguen:'negocio_resenas',ubicacion:'negocio_ubicacion',cuantas_fotos:'negocio_fotos',quitar_foto:'foto_quitar',entra_ella:'negocio_traspaso',sigue_igual:'negocio_viejo',sale_viejo:'negocio_viejo',hora_mal:'negocio_mio',corregir:'negocio_mio',fotos:'negocio_fotos',subir:'negocio_fotos',cambiar:'negocio_mio',no_sale:'negocio_aparece',completo:'negocio_aparece',dura:'negocio_aparece',ayuda:'escriba_soporte'},
 perfil:{...SUYO,ubicacion:'negocio_ubicacion',cuantas_fotos:'foto_cuantas',quitar_foto:'foto_quitar',subir:'fotos_perfil',cambiar:'negocio_corregir',no_sale:'perfil_no_sale',algo_mal:'perfil_no_sale',completo:'perfil_no_sale',dura:'negocio_aparece',...SOPORTE},
 solicitud:{desistir:'solicitud_ya_cerrada',fotos:'solicitud_fotos',cuantos_ven:'solicitud_quien',pocos:'solo_uno',donde:'ver_solicitud',siguen:'solicitud_siguen',otros:'solicitud_otros',elegir:'solicitud_elegir',quitar:'solicitud_ya_cerrada',no_sale:'ver_solicitud',nadie:'sin_avance',algo_mal:'sin_avance',llaman:'solicitud_contacto'},
 empleo:{desistir:'empleo_quitar',ya_tengo:'empleo_quitar',donde:'empleo_aparece',candidatos:'empleo_contacto',no_sale:'empleo_aparece',reciente:'empleo_reciente',dura:'empleo_aparece',nadie:'empleo_sin_postulantes',algo_mal:'empleo_sin_postulantes',llaman:'empleo_contacto',quitar:'empleo_quitar'},
 postulacion:{desistir:'postulacion_quitar',otra_misma:'postulacion_otra',cambiar:'postulacion_fija',corregir:'postulacion_fija',vieron:'postulacion_vista',llaman:'postulacion_contacto',nadie:'postulacion_contacto',dura:'postulacion_contacto',quitar:'postulacion_quitar'},
 propuesta:{vieron:'propuesta_estado',nadie:'propuesta_estado',llaman:'propuesta_estado',dura:'propuesta_estado',cambiar:'propuesta_cambiar'},
 cuenta:{con_boton:'con_google',corregir:'cambiar_datos',cambiar:'cambiar_datos',zonas:'negocio_zonas',otra_cuenta:'cuenta_misma',borra:'favoritos_siguen'},
 foto:{cuantas_fotos:'foto_cuantas',quitar_foto:'foto_quitar',vieja:'foto_vieja',varias:'foto_varias',dura:'foto_dura',no_sale:'foto_dura',sigue_igual:'foto_falla',algo_mal:'foto_falla'},
 acceso:{nueva:'google_otra',algo_mal:'google_falla',borra:'favoritos_siguen',con_boton:'con_google',sigue_igual:'google_falla',ayuda:'escriba_soporte'},
 correo:{con_boton:'con_google',...SOPORTE},
 resena:{publico:'resena_publica',falsa:'resena_en_mi_perfil',otra_vez:'reclamo_quien'},
 cv:{vieron:'cv_corregir',cv_nuevo:'cv_corregir',cambiar:'cv_corregir',corregir:'cv_corregir',donde:'cv_corregir',algo_mal:'cv_corregir'},
 escrito:{vieron:'mensaje_visto'},
 mensaje:{vieron:'mensaje_visto',nadie:'mensaje_sin_respuesta',algo_mal:'mensaje_sin_respuesta',dura:'mensaje_sin_respuesta',ayuda:'mensaje_sin_respuesta'},
 ajeno:{perderia:'negocio_traspaso',entra_ella:'negocio_traspaso',borra:'negocio_traspaso',cambiar:'negocio_traspaso',otra_cuenta:'negocio_traspaso'},
};
/** What it is answered when they only tell it. */
const SOLO:Partial<Record<Cosa,Clave>>={negocio:'negocio_aparece',solicitud:'ver_solicitud',mensaje:'mensaje_sin_respuesta',ajeno:'negocio_traspaso',perfil:'perfil_hecho',propuesta:'propuesta_estado',empleo:'empleo_aparece',cuenta:'cuenta_ya',postulacion:'postulacion_enviada',acceso:'google_falla'};
/** They look for somebody or something: the search goes on. */
const BUSCA=w('(?<!cuando |cuando me |lo |la |si |si me |al )busc(?:o|amos)|ocup(?:o|amos) (?:un|una|alguien|quien|que)|necesit(?:o|amos) (?:un|una|alguien|quien|que)|looking for|i need (?:a|an|some|someone)|hay (?:trabajos?|empleos?|bretes?|vacantes?)|any (?:\\w+ )?(?:jobs?|work|openings?)|(?<!can |cant |to |not )find me|quien (?:hace|haga|repara|arregla|vende)');
/** They do not only tell it. */
const CON_ALGO_MAS=/\b(?:y|and|pero|but|que|what|how|como|donde|where|no|not|nadie|nobody|nothing|nada|mal|wrong|twice|duplicad\w*|veces|doble|quote|cotizacion|nunca|never|quiero|want)\b/;
/** Asked again in other words: the next thing to say, and with none, the same. */
const LUEGO:Partial<Record<Clave,Clave>>={negocio_aparece:'negocio_pendiente',negocio_pendiente:'perfil_no_sale',negocio_corregir:'negocio_mio',solo_uno:'solicitud_aparece',solicitud_aparece:'solicitud_ya_cerrada',ver_solicitud:'solicitud_contacto',google_otra:'escriba_soporte',cuenta_misma:'pasar_profesional',solicitud_elegir:'ya_consegui',negocio_sin_contactos:'perfil_no_sale',categoria_cambiar:'categoria_elija',perfil_no_sale:'escriba_soporte',google_falla:'escriba_soporte',con_google:'google_falla',foto_falla:'escriba_soporte',postulacion_contacto:'postulacion_vista'};
export type YaLoHizo={/** What was answered just before, to not say it twice. */dichos:readonly string[];antes:readonly string[];/** A list on screen: what was told before it is over. */lista:boolean;/** The text of an answer. */texto:(c:Clave)=>string};
export function yaLoHizo(text:string,o:YaLoHizo):Clave|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>32)return null;
 // Another account, whatever it is for: the same one does.
 if(/\b(?:tengo que|debo|ocupo|necesito|hay que|tendria que|need|have to|should i|must i)\b.{0,24}\b(?:otra|segunda|nueva|second|another|separate|different|new) (?:cuenta|account)\b/.test(t)&&!/\b(?:borr\w*|elimin\w*|perdi\w*|bloque\w*|delet\w*|lost|locked|blocked)\b/.test(t))return 'cuenta_misma';
 // Only the visit, not the job.
 if(/\b(?:cuanto|cuesta|cobran?|how much|charge)\b.{0,30}\b(?:(?:solo |solamente )?(?:por )?(?:la |una )?visita(?: tecnica)?|service (?:call|visit)|(?<=\b(?:for|is|the|a|their|only|just) )visit|call out(?: fee)?|solo (?:por )?(?:venir|llegar|revisar)|just to (?:come|look))(?: (?:usually|normalmente|solo|sola|alone|only))?$/.test(t)&&!/\b(?:medic\w*|doctor\w*|vet\w*|dentist\w*|enfermer\w*|museo|tour|parque|volcan)\b/.test(t))return 'precio_visita';
 if(BUSCA.test(t)||/\b(?:talk to|speak (?:to|with)|hablar con)\b/.test(t))return null;
 // The reviews, when the name or another detail of their business is changed: asked before doing it.
 if(n<=16&&DUDAS.find(([k])=>k==='resenas_siguen')![1].test(t)&&/\b(?:nombre|direccion|telefono|horario|datos|ubicacion|name|address|phone|hours|details|location)\b/.test(t)&&/\b(?:cambi\w*|correg\w*|corrij\w*|chang\w*|edit\w*|updat\w*|fix\w*|renam\w*)\b/.test(t)&&new RegExp(`\\b${LOCAL}\\b`).test(t))return 'negocio_resenas';
 // «How do I come out first»: asked with nothing else said.
 if(n<=11&&/\b(?:como|how|que hago|what do i do)\b/.test(t)&&/\b(?:(?:sal\w*|aparec\w*|estar|quedar) (?:de |en )?(?:los )?primer\w*|(?:show up|appear|come up|rank|be) (?:\w+ )?(?:first|higher|at the top|on top))\b/.test(t))return 'salir_primero';
 // The button they used the first time.
 if(!o.lista&&n<=12&&/\b(?:entre|ingrese|registre|hice|cree|use|fue|era|signed|logged|used|was)\b.{0,24}\b(?:con|with|using|through|por) (?:el |la |the |mi |my )?(?:\w+ de )?(?:google|gmail|apple)\b/.test(t)&&!FALLA.test(t)&&!/\b(?:no se|nose|no (?:me acuerdo|recuerdo)|hotmail|outlook|quiero|cambi\w*|want|chang\w*|dont (?:know|remember))\b/.test(t))return 'con_google';
 const aqui=leerEstado(text),previo=aqui&&aqui.estado!=='quiere'||o.lista?null:o.antes.slice(-5).map(leerEstado).findLast(x=>x&&(x.estado!=='quiere'||x.cosa==='foto'))??null;
 const de=(x:{cosa:Cosa;estado:Estado}|null):Clave|null=>{if(!x)return null;const d=DUDAS.find(([k,r])=>RESPUESTA[x.cosa][k]&&r.test(t)&&(k!=='ubicacion'||!!lugarEnFrase(text))&&(k!=='quitar_foto'&&k!=='cuantas_fotos'||x.cosa==='foto'||[text,...o.antes.slice(-3)].some(y=>FOTO.test(fold(y)))));return d?RESPUESTA[x.cosa][d[0]]!:null;};
 // The reviews of their business, also before changing anything.
 if(aqui?.cosa==='negocio'&&n<=14&&DUDAS.find(([k])=>k==='resenas_siguen')![1].test(t)&&!/\bcategor/.test(t))return 'negocio_resenas';
 const dicha=(c:Clave)=>o.dichos.slice(-3).some(d=>d.startsWith(o.texto(c).slice(0,50)));
 if(aqui&&aqui.estado!=='quiere'){
  // The photo that does not upload, the button that does not sign in: said whole.
  if(aqui.cosa==='foto')return aqui.estado==='fallo'?'foto_falla':n<=8&&/\b(?:subi|puse|cambie|uploaded|added|changed)\b/.test(t)&&!/\b(?:como|how|donde|where|puedo|can)\b/.test(t)?/\b(?:fe[ao]|viej[ao]|borros[ao]|equivocada|ugly|old|blurry|wrong)\b/.test(t)?'foto_quitar':'foto_dura':null;
  if(aqui.cosa==='acceso')return /\b(?:otra|nueva|new|another|different|vacia|empty)\b/.test(t)?'google_otra':/\b(?:contrasen\w*|clave|password)\b/.test(t)?'con_google':'google_falla';
  if(aqui.cosa==='resena'&&/\b(?:mala|negativa|fea|bad|negative|nasty|terrible|1 (?:star|estrella)|una (?:sola )?estrella|one star)\b/.test(t)&&!de(aqui)&&!/\b(?:como|how|donde|where|que|what)\b/.test(t))return /\b(?:contest|respond|repl|answer)\w*\b/.test(t)?'resena_llego':'resena_en_mi_perfil';
  if(aqui.cosa==='resena'&&/\b(?:llego|llegaron|got|received)\b/.test(t)&&!/\b(?:mala|fals\w*|negativ\w*|bad|fake|negative|quit\w*|borr\w*|remove|delete)\b/.test(t))return 'resena_llego';
  if(aqui.cosa==='postulacion'&&/\b(?:equivocad\w*|equivoque|mal|viejo|wrong|old)\b/.test(t))return 'postulacion_fija';
  const c=de(aqui)??(n<=(aqui.cosa==='ajeno'?20:12)&&!((aqui.cosa==='negocio'||aqui.cosa==='solicitud')&&(n>9||CON_ALGO_MAS.test(t)||/* «Publique una solicitud», without the accent, may be asking for it. */aqui.cosa==='solicitud'&&/^publi[qk]u?e /.test(t)&&!/^\W*publiqué/i.test(text)&&!/\b(?:ya|ayer|hace|anoche|hoy)\b/.test(t)))&&!(aqui.cosa==='cuenta'&&/\b(?:como|donde|how|where|quiero|want|necesito|need|pero|but)\b/.test(t))?SOLO[aqui.cosa]??null:null);if(aqui.cosa!=='cuenta'||c&&c!=='cuenta_ya')return c;
  // «Ya tengo cuenta y quiero ofrecer clases»: the same account.
  return /\b(?:ofrec\w*|dar clases|trabajar|offer|provide|vender mis|registrar mi|poner mi|list my|servicios?|services?|also (?:do|work|offer)|tambien (?:hago|trabajo|soy|ofrezco))\b/.test(t)?/\b(?:otra|another|new one)\b/.test(t)?'cuenta_misma':'pasar_profesional':c;
 }
 // Only where it is, after saying they registered it: nobody is looked for there.
 if(previo&&(previo.cosa==='negocio'||previo.cosa==='ajeno')&&!aqui&&n<=7){const z=lugarEnFrase(text);if(z&&/^(?:(?:es|esta|estamos|queda|quedamos|somos|en|de|in|its|it|is|were|we|are|near|cerca|y|and|by) ?)*$/.test(t.replace(z.frase,' ').replace(/ +/g,' ').trim()))return 'negocio_lugar';}
 if(!previo||n>14||aqui&&aqui.cosa!=='foto'&&aqui.cosa!==previo.cosa)return null;
 const c=/\b(?:cuanto|cuando|how long|when)\b.*\b(?:cambi|corrig|corregi|actuali|chang|updat|fix)\w*/
  .test(t)&&(previo.cosa==='negocio'||previo.cosa==='perfil')||previo.cosa==='negocio'&&/^(?:(?:y|and|pero|but) )*(?:cuanto (?:tarda|dura|tiempo)|how long)/.test(t)&&[...o.antes.slice(-4)].some(x=>/\b(?:cambi|corregi|corrij|correct|actuali|guard|chang|updat|saved|equivo|wrong|mal|sigue|still)\w*/.test(fold(x))||OTRO_LUGAR.test(fold(x))||MAL_PUESTO.test(fold(x)))?'negocio_cambio':(x=>x==='negocio_resenas'&&[text,...o.antes.slice(-3)].some(y=>/\bcategor/.test(fold(y)))?'categoria_no_borra':x)(de(previo));if(!c||/* Nobody was chosen: closing it is the usual answer. */c==='solicitud_ya_cerrada'&&![...o.antes.slice(-4),text].some(x=>/\b(?:escog\w*|escoj\w*|elig\w*|eleg\w*|chose\w*|choose|pick\w*|escribieron|propuestas?|proposals?)\b/.test(fold(x))))return null;
 let x=c;for(let i=0;i<3&&dicha(x)&&LUEGO[x];i++)x=LUEGO[x]!;
 return x;
}
