/**
 * A resume or a letter told bit by bit (round 85): who answers with two words, skips a question or never had a job. Each message is read with the
 * question it answers, what completes the job of before goes with it, and no question is asked twice. Nothing here writes a fact of its own.
 */
type L='es'|'en';
export type Pide='puesto'|'fechas'|'trabajo'|'empresa'|'sirve'|'estudios'|'habilidades'|'nombre'|'abre';
export const PREGUNTA_DE:Record<Exclude<Pide,'abre'>,Record<L,string>>={
 puesto:{es:'¿Para qué puesto es?',en:'What job is it for?'},
 fechas:{es:'¿Dónde fue y en qué años?',en:'Where was it, and in what years?'},
 trabajo:{es:'¿Qué ha trabajado o hecho, aunque fuera en la casa o sin contrato?',en:'What work have you done, even at home or without a contract?'},
 empresa:{es:'¿Para qué empresa es?',en:'What company is it for?'},
 sirve:{es:'¿Qué hacía ahí que le sirva para este puesto?',en:'What did you do there that helps in this job?'},
 estudios:{es:'¿Tiene estudios o cursos, hasta donde haya llegado?',en:'Do you have studies or courses, as far as you got?'},
 habilidades:{es:'¿Habla otro idioma, o sabe usar algún programa o máquina?',en:'Do you speak another language, or use any program or machine?'},
 nombre:{es:'¿Qué nombre va arriba en el documento?',en:'What name goes at the top of the document?'},
};
/** What an answer of the assistant left asked. */
export function pideDe(dicho:string):Pide|null{
 for(const [k,v] of Object.entries(PREGUNTA_DE) as [Exclude<Pide,'abre'>,Record<L,string>][])if(dicho.includes(v.es)||dicho.includes(v.en))return k;
 return /^(?:El curr[ií]culum se hace en|Resumes are made in|La carta se hace en|Letters are made in|Ponga lo que s[ií] tiene|Put what you do have)/.test(dicho)?'abre':null;
}
const VA='(?:(?:ok|okay|pos|pues|bueno|mmm|ah|y|and|well|no|la verdad|uh|um) )*';
/** «Skip», «paso», «no sé qué más poner»: the next one, and nothing is written of it. */
export const SALTA=new RegExp(`^${VA}(?:skip(?: (?:it|this|this one|that one|that question))?|next(?: one| question)?|paso|(?:la )?siguiente|omitir|nada(?: mas)?|ningun[oa]?|tampoco(?: tengo)?|no (?:tengo|hay) (?:ninguno|ninguna|nada)|no tengo$|i (?:dont|do not) have (?:any|one|anything|none)|nothing(?: else)?|none|nope|idk|dunno|no se|no se que (?:mas )?(?:poner|decir)|no se me ocurre(?: nada)?|(?:i )?(?:dont|do not) know(?: what (?:else )?to (?:put|say))?|not sure what (?:else )?to (?:put|say)|(?:antes(?: de eso)?|before(?: that)?) (?:nada|nothing)|no (?:me acuerdo|recuerdo) (?:de )?(?:cuanto|cuando|que ano)(?: \\w+){0,2}|(?:i )?(?:dont|do not) want to (?:say|talk)(?: \\w+){0,5}|idk (?:the|what|when|how) \\w+(?: \\w+){0,2}|no se (?:cuanto|cuando)(?: \\w+){0,2}|(?:prefiero no|no quiero) (?:decir|contar|hablar)\\w*(?: \\w+){0,4}|(?:i )?(?:dont|do not|cant) remember (?:when|how long)(?: \\w+){0,2})$`);
/** «Eso no lo quiero poner», «skip that»: what was told just before. */
export const QUITA=/^(?:(?:no|mejor|actually|ah|bueno|pero|but|eso|esto|that) )*(?:no l[oa] (?:quiero|quisiera) (?:poner|incluir|decir)|no quiero (?:poner|incluir) (?:eso|esto)|(?:quite|borre|saque) eso|skip that|i (?:dont|do not) want (?:to (?:put|include) (?:that|it)|that (?:in|on) (?:it|there)))$/;
const N='(?:\\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|varios|varias|one|two|three|four|five|six|seven|eight|nine|ten|a|an|several|a few|a couple(?: of)?)';
/** What completes the job of before and says nothing alone: how long, how often, for whom, without pay. */
export const COMPLETA=new RegExp(`^(?:(?:y|and|pues|eran?|fue|fueron|it was|for|por|como|unos|unas|about|like|around|casi|almost) )*(?:${N} (?:anos?|mes(?:es)?|semanas?|veranos?|temporadas?|years?|months?|weeks?|summers?|seasons?)|(?:solo |only |just )?(?:(?:los|todos los|cada|every|on|in|en|en los|por las|en las|over the|during the) )(?:fin(?:es)? de semana|sabados?|domingos?|veranos?|vacaciones|mananas|tardes|noches|dias?|summers?|weekends?|saturdays?|sundays?|mornings?|afternoons?|evenings?|holidays|day|week)|(?:sabados|domingos|saturdays|sundays|weekends)|(?:gratis|sin (?:paga|pago|cobrar)|no me pagaban nada|for free|unpaid|free)|(?:de|para|con) (?:una?|unos|unas|mi|mis|la|el|los|las) \\w+(?: \\w+)?|(?:for|with) (?:an?|my|the|some) \\w+(?: \\w+)?|\\d{1,2} (?:casas?|familias?|vecin[oa]s|personas?|clientes|nin[oa]s?|perros?|houses?|homes|families|neighbou{0,1}rs|people|clients|customers|kids|children|dogs))$`);
/** «Y antes en una soda»: one more job, with no verb in it. */
export const ANTES_EN=/^(?:(?:y|and|also|tambien) )*(?:antes(?: de eso)?|despues(?: de eso)?|luego|before(?: that)?|after(?: that)?|then) (?:estuve |i was )?(?:(?:en|con|at|in|with|for) (?:una?|unos|mi|la|el|los|an?|my|the|some)? ?|una? |an? )\w+(?: \w+){0,5}$/;
/** «Ama de casa toda la vida», «crié 4 hijos», «i was in the army»: done, and with no trade in it. */
export const HECHO=/^(?:(?:yo|pues|he sido|fui|soy|im|i am|ive been|i was) )*(?:(?:ama|amo) de casa|crie|criando|estuve (?:en|con)|stay at home (?:mom|dad|parent|mother|father)|housewife|homemaker|raised|raising|i raised|(?:in )?the (?:army|navy|military)|in the (?:army|navy|military)|i served in)\b/;
/** «Quiero trabajar limpiando casas», «looking for mechanic work», with the document open: what they want to do. The position, or their words. */
export function loQueQuiere(t:string):{puesto:string}|{frase:true}|null{
 const p=/^(?:(?:y|and|pues) )*(?:im |i am )?(?:looking for|i want|i need) (?:an? )?([a-z]+(?: [a-z]+)?) (?:work|jobs?|position)$/.exec(t)?.[1]??/^(?:(?:y|and|pues) )*(?:busco|quiero|quisiera) (?:un )?(?:trabajo|empleo|brete|trabajar) (?:de|como) ([a-z]+(?: (?!en\b)[a-z]+){0,2})$/.exec(t)?.[1];
 if(p&&!/\b(?:any|some|remote|more|new|other|the|good)\b/.test(p))return {puesto:p};
 return /^(?:(?:y|and|pues) )*(?:quiero|quisiera|me gustaria) trabajar (?:[a-z]+(?:ando|iendo)|con|en (?!san\b))\b.{3,60}$/.test(t)||/^(?:(?:y|and|so) )*(?:i want|id like|i would like) to work (?:with|in|clean|cook|doing)\w*\b.{3,60}$/.test(t)?{frase:true}:null;
}
/** «Rosa», alone, when it was not asked: it may be the name, or not. */
export const PALABRA_SOLA=/^\s*\p{Lu}\p{Ll}{2,}\s*$/u;
/** «Cierre la carta ya», «finish it»: the whole text, not one more question nor a line to close with. Round 93. */
export const CIERRELO=/^(?:(?:(?:ya )?no (?:tengo|hay|es) (?:nada )?mas|nothing else|nada mas),? )?(?:(?:ok|okay|bueno|listo|ya|dele|si|yes|and|y|entonces|ahora|now|please|porfa|por favor|can you|puede|me) )*(?:asi (?:dej[ea]l[oa]|dejemosl[oa])|dej[ea]l[oa] asi|(?:solo|nomas) hag[ae]l[oa]|hag[ae]l[oa] asi(?: como (?:esta|sea))?|just (?:do|finish|write) it|(?:me )?l[oa] (?:termina|cierra)|(?:cierr[ae]|termin[ae]|cerremos|terminemos|finalice|complete|finish|complete|close|wrap(?: up)?)(?:l[oa])?(?: (?:it|that|this|(?:the|my|la|el|mi|esa|ese) (?:letter|resume|cv|text|carta|curriculum|texto|hoja de vida)))?(?: up)?|(?:deje|dej[ea]me)l[oa] (?:list[oa]|terminad[oa]|complet[oa]))(?: (?:ya|de una vez|asi|now|up|please|porfa|por favor|then|gracias|thanks))*$/;
/** «Ya», «done», «ya eso es todo»: they have no more to tell. */
export const TERMINO=/^(?:(?:ok|okay|bueno|listo|y|and|no|pues|gracias|thanks) )*(?:ya|ya (?:eso )?(?:es|seria) todo|eso (?:es|seria) todo|eso seria|no quiero (?:poner|agregar|decir) (?:nada )?mas|i dont want to (?:add|put) (?:any ?thing )?(?:else|more)|asi (?:esta|queda) bien|(?:creo que )?(?:eso|ya) es todo|nada mas|no (?:hay|tengo) (?:nada )?mas|ya no tengo mas|ya termine|thats (?:it|all|everything|enough|good enough)|(?:con )?eso (?:basta|es suficiente)|con eso|that is (?:it|all)|(?:im |i am |all )?(?:done|finished|set)|ya estuvo|no mas|that will be all|(?:creo que )?con eso (?:basta|esta(?: bien)?)|nothing else|no more|(?<!\w )listo)(?: (?:gracias|thanks|please|porfa|por favor|creo|i think|(?:pase|haga|escriba)(?:me)?l[oa](?: (?:a|en) limpio)?))*$/;
