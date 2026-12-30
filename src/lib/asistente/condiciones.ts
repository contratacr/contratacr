import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import type {AsistenteReply} from '@/lib/asistente/respuesta';
import {pideDia} from '@/lib/asistente/dias';
import {sinElNegocio} from '@/lib/asistente/para-un-negocio';
import {alFumigar} from '@/lib/asistente/fumigacion';
import {piscinaTurbia} from '@/lib/asistente/antes-de-volver';
import {pideConsejo} from '@/lib/asistente/toca';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';

/**
 * What a search cannot filter by and the person did say (24-Dec-2026): somebody who moves in a wheelchair, an invoice for the work. It is
 * not the thing looked for («un restaurante para ir con mi mamá, que anda en silla de ruedas» is a restaurant), and it is not ignored
 * either: the answer says it has to be asked. Pure.
 */
const APOYO='(?:sillas? de ruedas|muletas?|andaderas?|wheel ?chairs?|crutches|walking frame)';
/** The chair itself is what is bought, rented or repaired. */
const ES_LA_COSA=new RegExp(`\\b(?:compr\\p{L}*|alquil\\p{L}*|rent(?:o|a|ar|al|als|ing)?|vend\\p{L}*|ventas?|repar\\p{L}*|arregl\\p{L}*|repuestos?|taller\\p{L}*|prest\\p{L}*|don(?:ar|an|aci[oó]n)\\p{L}*|consig\\p{L}*|buy\\p{L}*|sell\\p{L}*|sale|fix\\p{L}*|repair\\p{L}*|parts|borrow|hire|lend\\p{L}*|donat\\p{L}*)\\b(?: [\\p{L}\\d]+){0,4} ${APOYO}`,'iu');
const SU=`(?:(?:una?|la|el|su|mi|sus|a|an|the|his|her|my|their) )?`;
const LLEVA=new RegExp(`(?:[,]?\\s*\\b(?:que|quien|porque|who|that|and|y|ya que|because)\\s+)?(?:(?:\\b(?:se )?(?:anda|ando|andan|va|viaja|est[aá]|estoy|mueve|usa|usan|uso|ocupa llevar|lleva|tiene|uses?|using|is|has|am|travels?|gets? around)\\s+)?\\b(?:en|con|in|on|with)\\s+${SU}|\\b(?:usa|usan|uso|uses?|using|lleva)\\s+${SU}|\\b(?:(?:accesibles?|apt[oa]s?|adaptad[oa]s?|accessible|adapted|suitable|acceso|accesos|entrada|access|rampas?|ramps?|espacio|room)\\s+)?(?:para|for|de)\\s+(?:gente |personas? |people |someone |una persona )?(?:en |in |con |with )?${SU}|\\b(?:que\\s+)?(?:quepa|cabe|entre|suba|pase|fits?|takes?)\\s+${SU})${APOYO}(?:\\s+(?:access|users?|ramps?))?|\\bwheel ?chair[ -](?:access\\w*|friendly|ramps?|users?|adapted)\\b|\\b(?:uses?|with|using|on) (?:a|his|her|my) walker\\b`,'giu');
const COMPANIA=/\s*(?:para|a) (?:ir|comer|salir) con mi \p{L}+|\s*(?:to (?:go|eat|dine) with|to take) my \p{L}+/giu;
const FACTURA=/(?:[,]?\s*\b(?:y |and )?(?:pero |but )?(?:que|who|that)\s+)(?:me |le |nos )?(?:d[eé]n?|dan?|haga|hagan|entreguen?|emitan?|gives?|provides?|issues?|does)\s+(?:me )?(?:las? |una? |an? )?(?:facturas?|invoices?|receipts?)(?:\s+electr[oó]nicas?)?/giu;
/** Who takes care of them: the condition is already the need. */
const OTRA_COSA=/\b(?:cuid\w*|enfermer\w*|terap\w*|care|caring|caregiver|nurse|therap\w*)\b/iu;
/** «Quien haga rampas para silla de ruedas»: the ramp is the job, unless it is something the place has («con rampa»). */
const ES_LA_RAMPA=(t:string)=>/\b(?:rampas?|ramps?)\b/iu.test(t)&&!/\b(?:con|with|teng\p{L}*|tien\p{L}*|hay|has|have|having)\s+(?:\p{L}+\s+){0,3}(?:rampas?|ramps?)\b/iu.test(t);
const deApoyo=(t:string)=>new RegExp(LLEVA.source,'iu').test(t)&&!ES_LA_COSA.test(t)&&!ES_LA_RAMPA(t);
const quitar=(t:string,r:RegExp)=>{const x=t.replace(r,' ').replace(/\s+([,.;?!])/g,'$1').replace(/\s+/g,' ').trim();return /\p{L}{3}/u.test(x)?x:t;};
/**
 * «Y sillas no, ya tengo, pero sí alguien que haga chicharrones», «I already have a plumber, need tiles»: what is denied or already
 * solved is not a need. Only whole pieces of the message go, and never all of them.
 */
const NEGADO=/^\s*(?:(?:y|and|pero|but|es que|bueno|ok)\s+)*(?:(?:[\p{L}\d]+\s+){1,4}no|(?:ya\s+(?:lo |la |los |las )?(?:tengo|tenemos|compr[eé]|compramos|consegu[ií]|conseguimos)|(?:i|we)\s+already\s+(?:have|got)|(?:i\s+|we\s+)?(?:don['’]?t|do not)\s+(?:need|want)|(?:yo\s+)?no\s+(?:necesito|ocupo|quiero|busco|necesitamos|ocupamos|queremos))(?:\s+(?!(?:que|quien|who|someone|alguien)\b)[\p{L}\d]+){0,5})\s*[.!]*\s*$/iu;
export function sinNegado(text:string):string{
 const partes=text.split(/(?<=[,;.])\s+|\s+(?=(?:pero|but|mejor|instead)\b)/iu);if(partes.length<2)return text;
 const quedan=partes.filter(p=>!NEGADO.test(p.replace(/[,;.]+\s*$/,'')));
 return quedan.length&&quedan.length<partes.length&&/\p{L}{3}/u.test(quedan.join(' '))?quedan.join(' ').replace(/^(?:(?:pero|but|y|and)\s+)+(?:s[ií]\s+)?/iu,'').trim():text;
}
/**
 * «Fotos de restaurantes en Heredia», «hotel prices»: what they want to see of a kind of place is that place, not a photographer or a
 * printer. Not when it is to be made («tomar fotos de», «diseñar el menú») nor when the place is theirs («fotos de mi restaurante»).
 */
const LUGAR='(?:restaurantes?|restaurants?|sodas?|caf[eé]s?|cafeter[ií]as?|coffee shops?|bar(?:es|s)?|pizzer[ií]as?|marisquer[ií]as?|cevicher[ií]as?|helader[ií]as?|panader[ií]as?|baker(?:y|ies)|hotel(?:es|s)?|hostal(?:es)?|hostels?|caba[nñ]as?|cabinas?|cabins?|ferreter[ií]as?|hardware stores?|farmacias?|pharmac(?:y|ies)|supermercados?|supermarkets?|pulper[ií]as?|veterinarias?|talleres|taller|barber[ií]as?|barber ?shops?|sal(?:[oó]n|ones) de belleza|beauty salons?|spas?|gimnasios?|gyms?|lavacars?|car wash(?:es)?|tiendas?|museos?|museums?)(?![\\p{L}])';
const SE_VE='(?:fotos?|fotograf[ií]as|im[aá]genes|photos?|pictures?|images|men[uú]s?|horarios?|hours|parqueos?|parking|precios?|prices?|rese[nñ]as?|reviews?)',VER_DE=new RegExp(`(?<![\\p{L}])(?:(?:ver|see|show me|mu[eé]streme|ense[nñ]eme|quiero|i want|want) )*(?:(?:las?|los|el|unas?|the|some) )?${SE_VE}(?: (?:y|e|and) (?:(?:las?|los|el|the) )?${SE_VE})? (?:del|de|of|from)(?: (?:las?|los|el|un[oa]?s?|the|an?|some))? (?=(?:(?!(?:mis?|nuestr[oa]s?|my|our|tu|su)(?![\\p{L}]))[\\p{L}]+ )?${LUGAR})`,'iu');
const VER_EN=new RegExp(`(?<![\\p{L}])(${LUGAR}) (?:photos?|pictures?|images|menus?|hours|prices|reviews)(?![\\p{L}])`,'iu');
const SE_HACE=/(?<![\p{L}])(?:tom(?:ar|e|en|o)|sac(?:ar|ue|uen)|ha(?:cer|ga|gan|ce|cen|go)|dise[nñ]\p{L}*|imprim\p{L}*|edit\p{L}*|fot[oó]graf[oa]s?|cambi\p{L}*|sub(?:ir|a|o)|pon(?:er|go|ga)|take|taking|shoot|make|design\p{L}*|print\p{L}*|photograph\p{L}*|upload|change|mis?|nuestr[oa]s?|my|our)(?![\p{L}])/iu;
const sinLoQueSeVe=(t:string)=>SE_HACE.test(t)?t:t.replace(VER_DE,'').replace(VER_EN,'$1').trim();
/** «Apartar campo en la barbería», «cita para uñas el viernes»: how and when they go, not what they look for. */
const CITA=/^(\s*(?:(?:hola|buenas|quiero|quisiera|necesito|ocupo|puedo|me gustar[ií]a|i want to|i need to|i need|can i|id like to)[\s,]+)*)(?:(?:reservar|apartar|sacar|agendar|pedir|hacer|separar|book|reserve|make|get|schedule)\s+)?(?:(?:una?|an?|el|la|mi|my)\s+)?(?:cita|campo|cupo|espacio|turno|spot|appointment)\s+(?:en|con|para|at|with|in|for)\s+(?=\p{L}{2})/iu;
const CUANDO=/[\s,]+(?:(?:para|for|on)\s+)?(?:(?:el|la|este|esta|this|next|pr[oó]ximo|pr[oó]xima)\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|semana|fin de semana|ma[nñ]ana|hoy|(?:mon|tues|wednes|thurs|fri|satur|sun)day|week|weekend|today|tomorrow)(?:\s+(?:en|por|a) la (?:ma[nñ]ana|tarde|noche)|\s+(?:morning|afternoon|evening))?\s*[.?!]*$/iu;
const sinCita=(t:string)=>CITA.test(t)?t.replace(CITA,'$1').replace(CUANDO,''):t;
/** «Un plomero por la iglesia de Barva», «near the school»: where it is, and not a church nor a school to look for. Only with something else asked. */
const REFERENCIA=/(?<!\p{L})(?:(?:por|cerca de|a la par de|a un lado de|frente a|al lado de|detr[aá]s de|atr[aá]s de|contiguo a|diagonal a|por donde est[aá]) (?:la |los |las |el )|(?:por el|cerca del|a la par del|a un lado del|frente al|al lado del|detr[aá]s del|contiguo al|diagonal al) |(?:near|next to|by|behind|across from|close to|beside) (?:the |my )?)(?:iglesia|parque|escuela|colegio|cole|plaza|cancha|ebais|gasolinera|bomba|cementerio|correo|hospital|cl[ií]nica|mall|terminal|estadio|muni(?:cipalidad)?|parada|universidad|church|school|high school|park|square|gas station|cemetery|hospital|clinic|stadium|bus stop|university)(?!\p{L})/iu;
const PIDE_ALGO=/(?<!\p{L})(?:busc\p{L}*|ocup\p{L}*|necesit\p{L}*|quier\p{L}*|need|looking|find|want|plomer\p{L}*|electricist\p{L}*|\p{L}{4,}(?:ero|era|ista|dor|dora))(?!\p{L})/iu;
const sinReferencia=(t:string):string=>{const x=t.replace(REFERENCIA,' ').replace(/\s+/g,' ').trim();return x!==t&&PIDE_ALGO.test(x)&&x.split(' ').length>=2&&/\p{L}{4,}/u.test(x.replace(/(?<!\p{L})(?:busc|ocup|necesit|quier|need|looking|find|want|algo|alguien|some)\p{L}*/giu,' '))?x:t;};
/** The need without the condition, what is denied, nor the business it is for (para-un-negocio.ts); the same text when there is none. */
/** Not together with sinElNegocio: that one can be cut short inside another message, and a half answer must not be kept. */
const sinLoDeAlrededor=unaVezPorTexto((dice:string):string=>{
 const text=sinReferencia(sinNegado(dice)),t=deApoyo(text)?quitar(quitar(text,LLEVA),COMPANIA):text;return sinLoQueSeVe(t.search(FACTURA)>=0?quitar(t,FACTURA):t);
});
export function sinCondiciones(dice:string):string{return sinCita(sinElNegocio(sinLoDeAlrededor(/* «Looking for a pharmacy»: its «for a pharmacy» was read as whom it is for (round 125). */dice.replace(/\blooking for (?=\S)/i,'need '))));}
/** What people ask for and no list can be filtered by: said, with the rest of the need kept. [words, not when the category is about it, es, en] */
const NO_SE_FILTRA:[RegExp,RegExp|null,string,string][]=[
 [/\b(?:sin gluten|libre de gluten|gluten[ -]?free|cel[ií]ac[oa]s?|celiacs?|coeliacs?|sin lactosa|lactose[ -]free|dairy[ -]free|kosher|halal|keto)\b/iu,null,'si tienen opciones de esa dieta','if they have options for that diet'],
 [/\b(?:hablen?|(?:que|who|that) (?:hablan?|speaks?)|speaks|(?:lawyer|doctor|dentist|someone|person|guide) speaking) (?:un poco de |algo de |some |good |a bit of )?(?:ingl[eé]s|franc[eé]s|alem[aá]n|english|french|german|spanish)\b|\benglish[ -]speaking\b/iu,/idioma|ingl|franc|alem|traducc|language|class|translat/iu,'qué idioma hablan','which language they speak'],
 [/\b(?:que )?(?:acepten?|admitan?|admiten|dejen? (?:entrar|llevar)|permitan?|allows?|accepts?|takes?) (?:(?:a |con |el |mi |los |las |my |our )*)(?:perr[oa]s?|perrit[oa]s?|gat[oa]s?|mascotas?|dogs?|pets?|cats?)\b|\b(?:pet|dog)[ -]friendly\b/iu,/mascota|veterinari|canin|\bpet|\bdog/iu,'si aceptan mascotas','if they allow pets'],
 [/\b(?:que )?(?:acepten?|reciban?|cobren? con|takes?|accepts?) (?:el |con |la )?(?:tarjetas?|sinpe|d[oó]lares|(?:credit )?cards?|dollars)\b/iu,null,'cómo se puede pagar','how you can pay'],
];
/** The nearest there is, and not what they asked (round 53): said, with what to ask. `que`: the category of the list and its address. */
const ACTIVIDAD=/(?<!\p{L})(nataci[oó]n|nadar|swim(?:ming)?|surf(?:ear|ing)?|bodyboard|kite ?surf(?:ing)?|skate(?:boarding)?|patinaje|escalada|climbing|equitaci[oó]n|horse(?:back)? riding|golf|p[aá]del|voleibol|volleyball|remo|kayak|gimnasia|gymnastics|esgrima|fencing|tiro con arco|archery|ciclismo|cycling|buce(?:o|ar)|scuba(?: diving)?|diving|dive|snorkel(?:ing)?|sailing)(?!\p{L})/iu,APRENDER=/(?<!\p{L})(?:clases?|lecci\p{L}*|curso|aprend\p{L}*|ense[nñ]\p{L}*|instructor\p{L}*|profe\p{L}*|lessons?|class(?:es)?|courses?|learn\p{L}*|teach\p{L}*|coach)(?!\p{L})/iu;
function noEsJusto(text:string,que:string,l:'es'|'en'):string{
 const a=ACTIVIDAD.exec(text)?.[1]?.toLowerCase().replace(/^surfear$/,'surf').replace(/^natacion$|^nadar$/,'natación').replace(/^equitacion$/,'equitación').replace(/^padel$/,'pádel').replace(/^swim$/,'swimming').replace(/^nadar$/,'natación');
 if(a&&!new RegExp(a.slice(0,4),'iu').test(que.split(' /')[0]!)&&/entrenamiento[_ -]deportivo|entrenamiento-deportivo|sports training/iu.test(que))return {es:`No tengo una lista solo de ${a}: esto es entrenamiento deportivo en general. Pregúnteles si dan ${a} antes de decidir.`,en:`I do not have a list just for ${a}: this is sports training in general. Ask them if they teach it before you decide.`}[l];
 if(a&&APRENDER.test(text)&&/\/(?:tiendas|deportes|articulos)/u.test(que))return {es:`Son tiendas y negocios de esa actividad, no todos dan clases: pregúnteles si enseñan ${a} o quién lo hace.`,en:`These are shops and businesses for that activity, and not all of them teach: ask them if they give lessons or who does.`}[l];
 if(/(?<!\p{L})(?:agarraderas?|agarradores|barras? de (?:apoyo|seguridad)|grab ?(?:bars?|rails?))(?!\p{L})/iu.test(text)&&/remodel/iu.test(que))return {es:'No tengo una lista solo para agarraderas de baño: son personas que remodelan. Pregúnteles si las instalan y cuánto peso aguantan en esa pared.',en:'I do not have a list just for bathroom grab bars: these people do remodeling. Ask them if they fit the bars and how much weight that wall can hold.'}[l];
 const v=/(?<!\p{L})(vacun\p{L}*|vaccin\p{L}*|castr\p{L}*|desparasit\p{L}*|spay\p{L}*|neuter\p{L}*)(?!\p{L})/iu.exec(text)?.[1]?.toLowerCase();
 if(v&&/veterinari/iu.test(que))return /^(?:vac)/.test(v)?{es:'Son veterinarias: llame antes para saber si tienen la vacuna que necesita, el precio y si es con cita.',en:'These are vets: call first to check that they have the vaccine you need, the price and whether you need an appointment.'}[l]:{es:'Son veterinarias: llame antes para saber si hacen eso, el precio y si es con cita.',en:'These are vets: call first to check that they do it, the price and whether you need an appointment.'}[l];
 return '';
}
const avisoDe=(text:string,locale:'es'|'en',lugares:boolean,que='',/** What the list already says it cannot filter by. */dicho=''):string=>{const t=(es:string,en:string)=>({es,en})[locale],ya=/No puedo filtrar por eso;|I cannot filter by that;/.test(dicho),otras=ya?[]:[...NO_SE_FILTRA.filter(([r,no])=>r.test(text)&&!no?.test(que)).map(([,,es,en])=>t(es,en)),];return [
 alFumigar(text,que,locale),
 /piscina|pool/i.test(que)?piscinaTurbia(text,locale):'',
 !ya&&porHora(text)?t('No puedo filtrar la lista por hora: el horario está en la página de cada uno, si lo publicó. Confírmelo antes de ir.','I cannot filter the list by time: the hours are on the page of each one, if they published them. Check before you go.'):!ya&&pideDia(text)&&(lugares||!urge(text))?t('No puedo filtrar la lista por día: el horario está en la página de cada uno, si lo publicó.','I cannot filter the list by day: the hours are on the page of each one, if they published them.'):'',
 otras.length?t(`No puedo filtrar la lista por eso; pregúnteles antes ${otras.join(' y ')}.`,`I cannot filter the list by that; ask them first ${otras.join(' and ')}.`):'',
 deApoyo(text)&&!OTRA_COSA.test(text)?t('No puedo filtrar la lista por acceso para silla de ruedas o movilidad reducida: confírmelo antes con ellos. Si un lugar lo tiene anotado, sale en su página.','I cannot filter the list by wheelchair or limited mobility access: please check with them first. If a place has it noted, its page shows it.'):'',
 noEsJusto(text,que,locale),
 lugares?'':delViaje(text,que,dicho,locale),
 !lugares&&PERMISO.test(text)?t('Lo del permiso confírmelo en la municipalidad antes de empezar; quien haga el trabajo también se lo puede decir.','Check the permit with the municipality before you start; whoever does the work can tell you too.'):!lugares&&HACE_FALTA.test(text)?t('Si le hace falta o no depende de su caso: pregúnteselo antes de contratar.','Whether you need one depends on your case: ask before you hire.'):'',
 !lugares&&pideConsejo(text,que)==='cambiar'?t('Quien lo revise le puede decir si conviene arreglarlo o cambiarlo.','Whoever checks it can tell you whether to fix it or replace it.'):'',
 !lugares&&urge(text)?SE_VA_DONDE.test(que)||/legal|abogad|law|notar|contab|account/i.test(que)?t('Si es urgente, escríbales a varios y pregunte si le pueden atender hoy. Desde aquí no veo quién está disponible.','If it is urgent, write to several and ask if they can see you today. I cannot see who is available from here.'):/(?<!\p{L})(?:noche|night|tonight|feriado|holiday|domingo|sunday)(?!\p{L})/iu.test(text)?t('Escríbales a varios y pregunte dos cosas: si pueden ir ya, y si cobran más por la hora o el día. Desde aquí no veo quién está disponible.','Write to several and ask two things: whether they can come now, and whether they charge more for the hour or the day. I cannot see who is available from here.'):t('Si es urgente, escríbales a varios y pregunte si pueden ir hoy y si cobran más por la urgencia. Desde aquí no veo quién está disponible.','If it is urgent, write to several and ask whether they can come today and whether they charge more for it. I cannot see who is available from here.'):'',
 VA_A_LA_CASA.test(text)&&SE_VA_DONDE.test(que)?t('Pregúnteles antes si van a su casa: no puedo filtrar la lista por eso.','Ask them first if they come to your home: I cannot filter the list by that.'):lugares&&LLEVAN.test(text)?t('Pregúnteles antes si llevan a domicilio: no puedo filtrar la lista por eso.','Ask them first if they deliver: I cannot filter the list by that.'):'',
 /\b(?:d[eé]n?|dan?|entreguen?|emitan?|gives?|provides?|issues?) (?:me )?(?:las? |una? |an? )?(?:facturas?|invoices?|receipts?)/iu.test(text)&&text.search(FACTURA)>=0?t('Pregúnteles antes si dan factura: no puedo filtrar la lista por eso.','Ask them first if they give an invoice: I cannot filter the list by that.'):''].filter(Boolean).join(' ');};
/** «¿También ocupo un abogado?»: whether, before who. */
const HACE_FALTA=/^\W*(?:(?:y|and|pero|but|so|ok)\s+)*(?:(?:do|will|would|should) (?:i|we) (?:also |really |even )?(?:need|hire|have to (?:hire|get|have)) (?:an? |the )?\p{L}+|(?:tambi[eé]n )?(?:me hace falta|hace falta|es necesario|tengo que (?:contratar|pagar|llevar)|necesito tambi[eé]n) (?:un[oa]? |contratar )?\p{L}+).*\?\s*$/iu;
const PERMISO=/(?<!\p{L})(?:(?:necesito|ocupo|requiero|hace falta|se ocupa|se necesita|hay que (?:sacar|pedir)|need|requires?|get) (?:(?:un|una|alg[uú]n|an?|any|the|sacar|pedir|to get) )*(?:permisos?|permits?))(?!\p{L})/iu;
/** «De Heredia a Limón», for what travels: the list is of one of the two. */
const VIAJA=/flete|carga|mudanza|transport|moving|freight|chofer|driver|taxi|shuttle/iu;
export function delViaje(text:string,que:string,lista:string,locale:'es'|'en'):string{
 if(!VIAJA.test(que))return '';
 const m=/(?<!\p{L})(?:desde|de|del|from)\s+(?:(?:el|la|the)\s+)?([\p{L} ]{3,40}?)\s+(?:a|al|hasta|hacia|para|to)\s+(.{3,60})$/iu.exec(text);if(!m)return '';
 const nombre=(x:string)=>(lugarEnFrase(x)??lugarEnFrase(`en ${x}`))?.lugar.etiqueta??/^\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)?/u.exec(x)?.[0]??'',[sale,llega]=[nombre(m[1]!),nombre(m[2]!)];if(!llega)return '';
 const y=/\d/.test(text)?{es:', y lo demás que me contó',en:', and the rest of what you told me'}[locale]:'',en=(x:string)=>!!x&&lista.split(':')[0]!.includes(` ${x.split(',')[0]}`);
 // Which of the two the list is of.
 if(en(llega))return sale&&!en(sale)?{es:`Esta lista es de donde termina el viaje; al escribirles, dígales que sale de ${sale}${y}.`,en:`This list is for where the trip ends; when you write to them, say that it starts in ${sale}${y}.`}[locale]:'';
 // No area yet: the list is of the whole country.
 if(!sale||!en(sale))return {es:`Al escribirles, dígales que el viaje es hasta ${llega}${y}.`,en:`When you write to them, say that the trip is to ${llega}${y}.`}[locale];
 return {es:`Al escribirles, dígales que el viaje es hasta ${llega}${y}: esta lista es por el lugar de salida.`,en:`When you write to them, say that the trip is to ${llega}${y}: this list is by the starting point.`}[locale];
}
/** An hour, early or at night, of a place that opens. */
const porHora=(text:string)=>/(?<!\p{L})(?:abr\p{L}*|abiert[oa]s?|cierr\p{L}*|atiend\p{L}*|open\p{L}*|clos(?:e|es|ing))(?!\p{L}).{0,24}(?<!\p{L})(?:tempran\p{L}*|a las? \d|desde las? \d|de noche|(?:hasta )?tarde|medianoche|madrugada|early|late|at \d|by \d|until \d|at night|midnight|\d ?(?:am|pm|a\.? ?m|p\.? ?m))/iu.test(text)&&!/(?<!\p{L})(?:ahora|ahorita|now|24 horas|24 hours)(?!\p{L})/iu.test(text);
/** It cannot wait, or it is already night. */
const URGE=/(?<!\p{L})(?:urgen\p{L}*|urge|ahora mismo|ya mismo|(?:es|ya es) de noche|a esta hora|de emergencia|emergency|asap|right now|at this hour)(?!\p{L})/iu;
const urge=(t:string)=>URGE.test(t)||/(?<!\p{L})(?:esta noche|tonight)(?!\p{L})/iu.test(t)&&/(?<!\p{L})(?:ocup\p{L}*|necesit\p{L}*|busc\p{L}*|qui[eé]n|alguien|venga\p{L}*|venir|need|someone|who|looking|find|come)(?!\p{L})/iu.test(t);
/** Trades that one usually goes to: whether they come home is what has to be asked. */
const SE_VA_DONDE=/mec[aá]nic|mechanic|peluquer|barber|hair|belleza|beauty|u[nñ]as|nail|manicur|veterinari|\bvets?\b|masaj|massage|est[eé]tic|maquilla|make ?up|m[eé]dic|doctor|fisio|physio|enferm|nurs|terap|therap|lavacar|car wash|llant|tire|costur|sewing|tailor|odonto|dent|[oó]ptic|entren|training|clases|class|tutor/iu;
const VA_A_LA_CASA=/(?<!\p{L})(?:a domicilio|(?:venga|vengan|vaya|vayan|llegue|lleguen|viene|vienen|va|van|llega) (?:hasta |aqu[ií] )?a (?:la|mi) casa|en mi casa|mobile (?=\p{L})|house calls?|home visits?|(?:come|comes|coming|go|goes) to (?:my|our|your) (?:house|home|place|hotel)|at (?:my )?home)(?!\p{L})|\bmobile\b/iu;
/** Only of places: who works at one's home does it by trade. */
const LLEVAN=/\b(?:(?:hac(?:en?|er|ga|gan)|tienen?|con) env[ií]os|env[ií]an|a domicilio|a (?:la|mi) casa|express|delivery|delivered|deliver|me l[oa]s? (?:trae|traen|traiga|traigan|lleva|llevan)|to my (?:house|home|place|door|hotel|room))\b/iu;
/** The results, saying what the list does not know. */
export function conCondiciones<R extends AsistenteReply>(r:R,dice:string,locale:'es'|'en',/** The need told just before, when this message is only the place and no list was shown for it. */previa=''):R{
 const text=previa?`${previa}. ${dice}`:dice;
 if(r.kind!=='answer'||!('items' in r)||!r.items?.length)return r;
 const aviso=avisoDe(text,locale,!(r.href??'').includes('/profesionales'),`${r.busqueda?.input.que??''} ${r.href??''}`,r.text);return aviso&&!r.text.includes(aviso)?{...r,text:`${aviso} ${r.text}`}:r;
}
