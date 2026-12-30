import {unaVezConTodo} from '@/lib/asistente/una-vez';
/**
 * WHAT IS SAID TO WHOEVER TAKES THE DICTATION IS NOT OF THE DOCUMENT (round 122). «Primero:», «de idiomas ponga», «ármelo»: they come off, and
 * the part they named keeps what follows. Words that are theirs («primero fui mensajero y después chofer», «mi primer trabajo») stay. Pure.
 */
export type Dictado={texto:string;parte?:'experiencia'|'estudios'|'habilidades'};
const ORDINAL=/(?<=^\W*|[?.!]\s+)(?:(?:bueno|ok|listo|entonces|so|well)[\s,]+)?(?:(?:lo )?primero|de primero|primera cosa|first(?: of all| thing)?|para empezar|to start)\s*[:,;.-]\s*(?=\S)/i;
const PARTE='idiomas?|estudios|educaci[oó]n|habilidades|destrezas|experiencia';
const EN_PARTE=new RegExp(`^\\W*(?:(?:y|ah|ahora|luego|despu[eé]s|tambi[eé]n)[\\s,]+)*(?:(?:de|en|para|como) )?(?:(?:la|el|las|los) )?(?:parte de |secci[oó]n de )?(${PARTE})\\s*[,:]?\\s*(?:p[oó]ng\\w*|pon\\w*|agregu?\\w*|agr[eé]gue\\w*|escrib\\w*|incluy\\w*|an[oó]te\\w*|ap[uú]nt[ea]\\w*|meta\\w*|va(?=\\s*:))(?:le|me)?[\\s:]+(?:que )?(?=\\S)`,'i');
const IN_PART=/^\W*(?:(?:and|also|now|then)[\s,]+)*(?:under|for|in|on) (?:the )?(languages?|education|studies|skills|experience)(?: (?:part|section))?\s*[,:]?\s*(?:you (?:can )?)?(?:put|add|write|list|include|say)\s+(?:that )?(?=\S)/i;
/** «Ya estuvo, eso es todo, ármelo»: the order to put it together, after what they said. */
const ARMELO=/[\s,.;]+(?:(?:y|and) )?(?:ya )?(?:[aá]rmel[oa]|[aá]rmemel[oa]|arm[ea] (?:eso|todo)|(?:j[uú]nte(?:me)?l[oa]|haga el documento)(?: todo)?)(?: ya| as[ií]| pues| porfa| por favor)?\s*[.!]*$/i;
/** «De estudios: bachillerato», «después le pone que…», «ah y apunte que…», «primero el nombre: X». «Ponga que» stays: it asks for a claim. */
const SOLO_PARTE=new RegExp(`^\\W*(?:de )?(${PARTE})\\s*:\\s*(?=\\S)`,'i'),APUNTE=/^\W*(?:(?:y|ah|despu[eé]s|luego|tambi[eé]n)[\s,]+)*(?:le pone|ap[uú]nte(?:me|le)?|an[oó]te(?:me|le)?) que\s+(?=\S)/i,EL_NOMBRE=/^\W*(?:primero )?(?:(?:el|mi) )?nombre\s*:\s*(?=\p{Lu})/iu;
/** «Para mi cv: fui guarda…»: what follows the colon is theirs, not part of the asking. */
const PARA_EL_PAPEL=/^(\W*(?:(?:para|en) (?:mi |el )?(?:cv|curr[ií]culum|hoja de vida)|(?:for )?(?:my )?(?:resume|cv)))(?: help)?\s*:\s*(?=\S)/i;
/** «Cv largo por favor. Luis…» (round 124): how they want it is not a fact. */
const COMO_LO_QUIERE=/^\W*(?:(?:quiero|ocupo|necesito|i need|i want) )?(?:(?:un|una|mi|a|my) )?(?:cv|curr[ií]culum|hoja de vida|resume) (?:largo|larga|complet[oa]|cort[oa]|sencill[oa]|long|short|simple|full)?(?:[ ,]*(?:por favor|porfa|please))?\s*[.:;]\s*(?=\S)/i;
const nombre=(p:string):Dictado['parte']=>/^(?:estudio|educa|educat|stud)/i.test(p)?'estudios':/^experi/i.test(p)?'experiencia':'habilidades';
function leerSinAndamio(x:string):Dictado{
 if(/^\W*(?:(?:ok|okay|listo|bueno|ya|as[ií](?: nom[aá]s| no m[aá]s)?)[\s,]+)*(?:[aá]rm(?:e|a)(?:me)?l[oa]|j[uú]nte(?:me)?l[oa](?: todo)?|haga el documento)(?: ya| as[ií]| porfa| por favor)?\W*$/i.test(x))return {texto:'hágalo'};
 if(/^\W*nada m[aá]s,? con eso\W*$/i.test(x))return {texto:'con eso'};
 const z=x.replace(COMO_LO_QUIERE,'').replace(PARA_EL_PAPEL,'$1. ').replace(EL_NOMBRE,'me llamo '),/* Both look at every place of the text: only when their word is in it. */w=(/primer|first|para empezar|to start/i.test(z)?z.replace(ORDINAL,''):z).replace(APUNTE,''),y=/rmel|rmemel|arm[ea] |j[uú]nte|haga el documento/i.test(w)?w.replace(ARMELO,', hágalo'):w,m=EN_PARTE.exec(y)??IN_PART.exec(y)??SOLO_PARTE.exec(y);
 return m?{texto:y.slice(m[0].length),parte:nombre(m[1]!)}:{texto:y};
}
export const sinAndamio=unaVezConTodo(leerSinAndamio,100);
