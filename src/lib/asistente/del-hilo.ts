import {pideOtraCosa} from '@/lib/asistente/volver-al-papel';
import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {derechoLaboral} from '@/lib/asistente/laboral';
import {esDespido} from '@/lib/asistente/lo-delicado';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {PEDIDO_ES,dicta,esTextoDeDocumento,YO_NO_ENVIO} from '@/lib/asistente/texto-para-copiar';

/**
 * WHAT THEY WERE TELLING US (26-Dec-2026, round 64). A message told of oneself («estaba cuidando a mi mamá», «son como 3 la verdad», «me faltan 8
 * materias») was read alone, and one word of it is also a trade: a list came out and the resume was lost. The cause is one: what is open was read only
 * from OUR last answers, never from what THEY said they were doing. Here what they named is what is open, until they ask for somebody. Also the same for
 * a message to somebody, a payment up front, who lost the job, and a bill among several. Rules only, pure: no price, date or rule that nobody gave.
 */
type L='es'|'en';type Par=Record<L,string>;
export type DelHilo={caso:string;texto?:string;/** The id of a checked answer. */verificada?:string;/** The document whose button goes under it. */doc?:'cv'|'carta';/** Opens the tool, empty. */herramienta?:'cv'|'carta';ruta?:'empleos'|'registro';/** Read this instead. */di?:string;seguir?:string[]};
export type Hilo={antes:readonly string[];dichos:readonly string[];/** A list of results on screen. */lista:boolean;/** The trade they name for certain, and its plain name. */oficio:(x:string)=>string|null;/** The place said in the message. */lugar:(x:string)=>string;l:L};
export const plano=unaVezPorTexto((x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9%$₡]+/g,' ').trim().replace(/\b(?:q|k|ke)\b/g,'que').replace(/\bxq\b/g,'porque').replace(/\bpa\b/g,'para').replace(/\bu\b/g,'you'));
const EMPIEZA='(?:(?:y|and|pero|but|entonces|so|ok|okay|bueno|well|es que|la verdad|yeah|yes|si|no|eso|listo|then|also|ah|oh|mmm|diay|mae) )*';

// ---- What document they are talking about, by their own words.
const CV=/\b(?:curriculum|curriculo|cv|hoja de vida|resume)\b/,CARTA=/\b(?:carta(?! (?:de (?:recomendacion|referencia|trabajo|constancia|renuncia)|(?:al?|para (?:el|la|mi)) (?:casero|banco|vecin\w*)))|cover letter)\b/;
/** They ask for somebody or something else: the document is no longer what is open. */
const PIDE_A_OTRO=/\b(?:busco|buscamos|ocupo (?:un|una|a|alguien|que|quien)|necesito (?:un|una|a|alguien|quien)(?! (?:carta|curriculum|cv|resumen))|quien (?:me|hace|arregla|repara|vende|instala)|looking for (?!a job|work)|i need (?:a|an|some|someone)(?! (?:cv|resume|cover letter|letter|summary|job))|find me|near me|cerca de mi|cuanto (?:cobran|cuesta)|how much (?:is|does|do))\b/;
const DE_ELLOS=/\b(?:mi (?:negocio|empresa|perfil en|local)|revis\w* (?:un |el )?curriculums?|quien (?:me )?(?:hag\w*|ayud\w*|revis\w*)|someone to)\b/;
/** The one a message opens by itself without a tool that fits: the summary with nothing else, and a letter that is not for a job. */
export const abreSolo=(texto:string):'cv'|'carta'|null=>{const t=plano(texto);return CV.test(t)||/\b(?:solicitud|negocio|business|cotizacion)\b/.test(t)?null:RESUMEN.test(t)?'cv':/\bcarta\b/.test(t)&&/\b(?:renunci\w*|vacaciones|permiso)\b/.test(t)&&!/\b(?:abogad\w*|quien)\b/.test(t)?'carta':null;};
export function documentoHablado(antes:readonly string[],texto=''):'cv'|'carta'|null{
 const xs=[...antes.slice(-6),texto].map(plano);
 for(let i=xs.length-1;i>=0;i--){const x=xs[i]!;if(!x)continue;if(DE_ELLOS.test(x))return null;if(CARTA.test(x))return 'carta';if(CV.test(x)||RESUMEN.test(x))return 'cv';if(PIDE_A_OTRO.test(x)&&!/\b(?:cuanto|how much)\b.*\b(?:tiempo|time)\b/.test(x))return null;}
 return null;
}
/** «Hágame el resumen del perfil», with nothing opened: the first part of a resume. */
const RESUMEN=/\b(?:escrib\w*|redact\w*|hag\w*|haz\w*|deme|arm\w*|write|make|give me)\b(?: \w+){0,3} (?:(?:resumen|summary)(?: (?:del?|para (?:el|mi)|of my|for my) (?:\w+ )?(?:perfil|profile))?$|(?:resumen|summary) (?:profesional|laboral)|professional summary)/;

// ---- What is said of oneself, and then is not so.
const PONER='(?:pong\\w*|poner\\w*|pon(?:le|gale)?|dig(?:a|ale|an)|decir|escrib\\w*|agreg\\w*|inclu\\w*|put|say|write|add|mention|list|state|include)';
const SOY='(?:soy|tengo|cuento con|hablo|se (?:hablar|usar|manejar)|trabaje|fui|estudie|saque|manej[eo]|i am|im|i have|ive|i was|i speak|i know|i managed|i worked|i ran|i led|i did|i graduated|i got)';
const AFIRMA=new RegExp(`\\b${PONER}\\b(?: (?:que|that|como que|on it|ahi|en \\w+ \\w+))? (?:yo )?(?:si )?${SOY}\\b`);
/** Only of oneself: «I want to put that I'm licensed», with no document named. */
const QUIERO_PONER=new RegExp(`^${EMPIEZA}(?:quiero|quisiera|puedo|voy a|i want to|can i|should i|id like to|i would like to) ${PONER} (?:que|that) (?:yo )?${SOY}\\b`);
const LICENCIA=/\b(?:licen[cs]\w*|certificad\w*|certificat\w*|certified|carne|titulad\w*|colegiad\w*|incorporad\w*|registered|permiso)\b/;
const INSISTE=new RegExp(`\\b(?:(?:si )?(?:igual|de todas formas|de todos modos|aun asi|anyway|still) (?:l[oa]s? )?(?:pongo|pongo igual|dejo|digo|put|leave|say)|(?:si|what if|if) (?:igual |i |yo )?(?:just |still |igual )?(?:l[oa]s? )?(?:pongo|dejo|put|leave|say) (?:it|that|asi|igual)\\b|nadie (?:\\w+ )?(?:revisa|se da cuenta|se entera|comprueba|pregunta|verifica|sabe)|(?:no ?one|nobody|they) (?:\\w+ )?(?:checks?|notice\\w*|knows?|will know|never check|asks?|verif\\w*)|no (?:se )?(?:van a dar cuenta|creo que revisen|lo revisan|revisan)|(?:they|no one|nobody) (?:wont|will not|will|would|dont) (?:ever )?(?:check|notice|know|find out|ask)|tod[oa]s? (?:el mundo |la gente )?(?:lo hacen?|mienten?|exageran?)|every(?:one|body) (?:does it|lies|exaggerates)|es solo (?:un poco|una mentir\\w*)|just a little)\\b`);
const SIGUE_ESTUDIO=/\b(?:me falta\w* (?:como |solo |nada mas |unas? |unos )*(?:\w+ )?(?:materias?|cursos?|semestres?|cuatrimestres?|creditos?|tesis|practica|examen(?:es)?|modulos?|ano|anos|bimestres?|para (?:terminar|graduarme|sacarlo))|(?:voy|estoy) (?:por|en|a) (?:la mitad|el (?:primer|segundo|tercer|cuarto|ultimo)\w*(?: ano| semestre| modulo)?|(?:primer|segundo|tercer|cuarto|quinto)\w* (?:ano|semestre|cuatrimestre))|(?:estoy|ando|sigo) (?:sac\w+|estudiando|llevando|cursando|terminando|en (?:la u|clases))|(?:todavia |aun )no (?:me (?:he )?gradu\w*|l[oa]s? (?:he )?termin\w*|termino)|(?:im|i am) (?:still )?(?:studying|taking|finishing|halfway|in my (?:first|second|third|last)|enrolled|working towards?)|halfway through|(?:classes|courses|credits|semesters?|exams?) (?:left|to go|missing|short)|(?:havent|have not) (?:finished|graduated)(?: yet)?|still (?:studying|in school|in college)|(?:a )?(?:few|couple(?: of)?|\d+) (?:classes|credits|courses) short|graduate (?:next|in) )\b/;
const DEJO_ESTUDIO=/\b(?:(?:l[oa] |me )?(?:deje|sali|quede) (?:botad[oa]|tirad[oa]|a medias|a la mitad|incomplet[oa]|en (?:segundo|tercer|cuarto|quinto|primer|decimo|noveno|octavo)\w*)|(?:nunca|no) (?:l[oa]s? )?(?:termin\w+|acab\w+|concluy\w+)|(?:never|didnt|did not) (?:actually |really )?(?:finish\w*|graduat\w*|complete\w*)|dropped out|(?:left|quit) (?:college|school|university|halfway)|me sali de (?:la u|la universidad|el colegio))\b/;
const DE_ESTUDIOS=/\b(?:titulos?|carrera|bachiller\w*|licenciatura|ingenier\w*|tecnic[oa]|diplomado|universidad|colegio|curso|estudi\w*|master|maestria|graduad\w*|degree|diploma|bachelors?|masters?|college|university|high school|graduat\w*|engineer|nurse|course|contador\w*|abogad\w*|enfermer\w*|profesor\w*|ina|la u|semestre|materias|mitad)\b/;
const VENCIDA=/\b(?:(?:se )?(?:me |le )?venci(?:o|da|do|eron)|(?:esta|ya esta|tengo) vencid[oa]s?|caduc\w*|expired|(?:is|its|it is) (?:not valid|out of date)|no (?:esta|la tengo) (?:al dia|vigente)|ran out|lapsed)\b/;
const VALE_AQUI=new RegExp(`^${EMPIEZA}(?:(?:eso |esa |l[oa] |me |esto )*(?:sirve|vale|cuenta|es valid[oa]|aceptan|reconocen)n?(?: (?:aqui|aca|en costa rica|en el pais|igual))|(?:does|do|will|would|is|are) (?:it|that|they|my \\w+|this)(?: \\w+){0,2} (?:count|valid|work|good|accepted|recogni[sz]ed)(?: \\w+)? ?(?:here|in costa rica))`);
const NIVEL=/\b(?:puedo|podria|can i|should i|could i|l[oa]|se puede|quiero)\b.*\b(?:avanzad[oa]|fluid[oa]|bilingue|experto|nativ[oa]|intermedi[oa]|fluent\w*|advanced|bilingual|expert|native)\b/;
/** The sentence of ours they can copy, of the last answer. */
const cita=(d:string)=>/"([^"]{12,}[.!])"/.exec(d)?.[1]??null;
const COMO_LO_PONGO=new RegExp(`^${EMPIEZA}(?:(?:como|de que forma) (?:l[oa]s? |se l[oa] |le |lo de eso )?(?:pongo|escribo|digo|explico|redacto|cuento|menciono|presento)|que (?:pongo|escribo|digo)|how (?:do|should|can|would) i (?:put|say|write|explain|word|phrase|describe)(?: (?:it|that|this))?|what (?:do|should) i (?:put|say|write)|(?:please )?(?:fix|correct|change|rewrite|update) (?:it|that)|(?:corrijal[oa]|arreglel[oa]|cambiel[oa]|pongal[oa](?: bien| asi)?|corrija|arregle eso|cambie eso)|(?:hagamel[oa]|escribamel[oa]|write it)(?: for me)?)(?: \\w+){0,9}$`);
const N_ANOS=/\b(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|quince|veinte|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b(?: \w+)?/g;
const VALOR:Record<string,number>={un:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10,doce:12,twelve:12,quince:15,fifteen:15,veinte:20,twenty:20};
const cifras=(x:string)=>[...x.matchAll(N_ANOS)].filter(m=>!/^(?:un|una|one)$/.test(m[1]!)||/^(?:un|una|one) (?:ano|mes|year|month)/.test(m[0])).map(m=>({n:VALOR[m[1]!]??Number(m[1]),u:/\b(?:anos?|years?)$/.test(m[0])?'ano':/\b(?:mes(?:es)?|months?)$/.test(m[0])?'mes':''}));
const DESDICE=/\b(?:la verdad|en realidad|realmente|solo|solamente|nada mas|apenas|mentira|digo|son como|eran como|fueron|actually|really|only|just|more like|to be honest|honestly|i was in charge|well it was|truth|but)\b/;
const FAMILIA='(?:tata|papa|padre|mama|madre|ti[oa]|abuel[oa]|herman[oa]|prim[oa]|espos[oa]|dad|father|mom|mother|uncle|aunt|brother|grandfather|family|familia)';
const APRENDIO=new RegExp(`\\b(?:ayud\\w*|aprend\\w*|acompan\\w*|help(?:ed|ing)|learn\\w*)\\b.*\\b${FAMILIA}\\b|\\b${FAMILIA}\\b.*\\b(?:ayud\\w*|aprend\\w*|help(?:ed|ing)|learn\\w*)\\b`);
/** The number they gave first, and the one they say it really is. */
function corrige(texto:string,antes:readonly string[]):{antes:number;ahora:number;unidad:string;gente:boolean}|null{
 const t=plano(texto),i=antes.slice(-4).findLastIndex(x=>{const p=plano(x);return AFIRMA.test(p)&&cifras(p).length===1;});if(i<0||!DESDICE.test(t)||/[?¿]/.test(texto))return null;
 const antesT=plano(antes.slice(-4)[i]!),c=cifras(antesT)[0]!,suyas=cifras(t).filter(x=>x.n!==c.n);if(suyas.length!==1)return null;const s=suyas[0]!,u=s.u||c.u;if(c.u&&s.u&&c.u!==s.u&&s.u!=='mes')return null;
 return {antes:c.n,ahora:s.n,unidad:u,gente:/\b(?:equipo|personas|gente|empleados|team|people|staff|employees)\b/.test(antesT)};
}
const OFICIO_DICHO=/\b(?:anos? de|years? as an?|years? of|soy|im an?|i am an?|como|as an?) ((?!(?:experiencia|experience|un|una|la|el|que)\b)[a-z]{5,}(?:ista|or|ora|er|ero|era|ico|ica|ian|ante|ente))\b/;

// ---- Why there is a gap, work of their own, where to begin.
const CUIDO=/\b(?:cuid(?:e|aba|ando|ar)|atendiendo|taking care|took care|caring for|looking after|cared for)\b.*\b(?:mis?|my|nuestr[oa]s?|our)\b(?: \w+)? (?:mama|papa|madre|padre|abuel[oa]s?|hij[oa]s?|bebe|ninos|chiquit[oa]s?|espos[oa]|herman[oa]|suegr[oa]|familiar|ti[oa]|mom|mother|dad|father|parents?|kids?|children|baby|son|daughter|grand\w+|husband|wife|family)\b/;
const OTRA_RAZON=/\b(?:estuve|estaba|andaba|me puse|i was|i got|tuve|had) (?:\w+ ){0,3}(?:enferm[oa]|incapacitad[oa]|operad[oa]|embarazad[oa]|un bebe|sick|ill|surgery|pregnant|a baby|de viaje|fuera del pais|abroad|travell?ing)\b/;
const CUENTA_PROPIA=/\b(?:(?:siempre|solo|nada mas|always|only|mostly) (?:\w+ ){0,2}(?:trabaj\w*|work\w*|camaron\w*) (?:por mi cuenta|por la libre|independiente|for myself|freelance|on my own)|(?:he trabajado|trabajo|trabaje|ive worked|i worked) (?:siempre )?(?:por mi cuenta|por la libre|for myself|on my own)|(?:puros|solo|solo he hecho|he hecho) camarones|only (?:done|did) (?:odd jobs|side jobs|gigs)|(?:solo |only )?(?:done |did )?odd jobs|(?:nunca|no) (?:he |tuve |tengo |hay )?(?:\w+ )?(?:patrono|jefe|empleador)\b|(?:never had|no|dont have) (?:a |an )?(?:boss|employer|formal job)|trabajo informal|(?:sin|nunca (?:tuve|he tenido|con)) (?:contrato|orden patronal|seguro)|informal(?:ly)? (?:work|job)s?|under the table|paid in cash)\b/;
const REFERENCIAS=new RegExp(`^${EMPIEZA}(?:(?:que |de |las |what about |and )*(?:referencias?|references?)|(?:a )?quien(?:es)? pongo de referencias?|who (?:do|can|should) i (?:put|use|list) (?:as |for )(?:a )?references?)$`);
const PRIMERO=/\b(?:(?:what|que) (?:goes|should go|va|pongo|lleva|do i put|escribo) (?:on (?:the )?top|first|at the top|primero|arriba|de primero|al inicio|al principio|al puro inicio)|(?:how|como) (?:do i |l[oa] )?(?:start|begin|empiezo|inicio|comienzo)(?: it)?|(?:por|en) donde (?:empiezo|comienzo|arranco)|where (?:do|should|can) i (?:even )?(?:start|begin)|dont know (?:where|how) to (?:start|begin)|no se (?:por|en|ni por) donde (?:empezar|comenzar|arrancar)|en que orden|what order)\b/;
const QUE_ESCRIBO=new RegExp(`^${EMPIEZA}(?:(?:no se )?que (?:le |se )?(?:pongo|escribo|poner|escribir|digo|se pone)|(?:i dont know )?what (?:do|should|would|can) i (?:even |actually |really )?(?:write|put|say|include)|(?:i dont know )?what to (?:write|put|say))(?: (?:en (?:el|la)|in it|on it|entonces|then))?(?: (?:curriculum|cv|carta|resume|letter))?$`);
const LARGO=/\b(?:(?:me )?(?:quedo|sale|salio|esta|es|tiene|va por|quedan) (?:como |de |muy |demasiad[oa] |en )*(?:larg[oa]|[3-9] (?:paginas|hojas)|(?:tres|cuatro|cinco|seis) (?:paginas|hojas))|(?:its|it is|its like|is) (?:\w+ )?(?:too long|really long|[3-9] pages|(?:three|four|five|six) pages))\b/,QUE_QUITO=/\b(?:que (?:le )?(?:quito|recorto|saco|elimino|borro)|what (?:do|should|can) i (?:cut|remove|take out|leave out|drop)|como l[oa] (?:acorto|recorto|hago mas corto)|how do i (?:shorten|cut) it)\b/;
const NO_APARECE=/^(?:(?:y|pero|but|and|es que|pues) )*(?:no (?:me )?(?:aparece|sale|esta|hay|veo|encuentro)(?: (?:nada|ningun[oa]?|ahi|por ningun lado|el \w+|guardado))*|(?:theres|there is|i see|i dont see|its) (?:nothing|not) ?(?:there|anything)?|it (?:isnt|is not|doesnt show)(?: there| up)?|nothing (?:shows|there|is there)(?: up)?)$/;
const EMPEZADO=/^(?:Está en su cuenta: entre|It is in your account: sign in|Se guarda solo mientras|It saves by itself)/;
const DOC_TX={
 insiste:{es:'No se lo recomiendo, aunque casi nadie pregunte: basta una llamada o que le pidan el papel, y pierde el puesto, incluso ya contratado. Ponga lo que sí es cierto y dígalo bien; eso no le resta.',en:'I would not, even if hardly anyone asks: one call, or being asked for the paper, is enough to lose the job, even after you are hired. Put what is true and say it well; that does not count against you.'},
 dejo:{es:'Ponga hasta dónde llegó, sin el título: "[carrera o estudios], incompleta, hasta [año o nivel]". Aparte, cuente lo que aprendió ahí que sirva para el puesto.',en:'Put how far you got, without the degree: "[studies], incomplete, up to [year or level]". Then tell what you learned there that helps in the job.'},
 nivel:{es:'Solo si de verdad se defiende a ese nivel: en la entrevista se lo pueden probar. Ponga el que tiene hoy, por ejemplo "Inglés intermedio", y si está llevando un curso, agréguelo como "en curso".',en:'Only if you can really manage at that level: they may test it in the interview. Put the one you have today, for example "Intermediate Spanish", and if you are taking a course, add it as "in progress".'},
 vencida:{es:'No la ponga como si estuviera al día. Si la renueva antes, ponga la nueva fecha. Si no, dígalo como es: "[nombre de la licencia o certificado], venció en [año]", y cuente aparte los años que ha trabajado en eso.',en:'Do not put it as if it were current. If you renew it first, put the new date. If not, say it as it is: "[name of the license or certificate], expired in [year]", and tell separately how long you have done that work.'},
 vale:{es:'No se lo puedo asegurar. Pregúntelo antes en el colegio profesional de esa área en Costa Rica o en la institución que da ese permiso: ahí le dicen si lo reconocen y qué piden. Mientras tanto, diga de qué país es y hasta cuándo estuvo vigente, sin presentarlo como permiso de aquí.',en:'I cannot say for sure. Ask first at the professional association ("colegio profesional") of that field in Costa Rica, or at the institution that gives that permit: they tell you whether it is recognized and what they ask for. Until then, say which country it is from and until when it was valid, and do not present it as a permit from here.'},
 cuido:{es:'Dígalo en una frase, sin detalles: "En ese tiempo estuve al cuidado de un familiar, y ya estoy disponible para trabajar." Deje las fechas reales de sus trabajos. Si se lo preguntan, conteste con esa misma frase; no tiene que contar más. Y si le daba medicinas, cocinaba o llevaba citas, también puede ponerlo como experiencia.',en:'Say it in one sentence, with no details: "During that time I was caring for a family member, and I am now available to work." Keep the real dates of your jobs. If they ask, answer with that same sentence; you do not have to tell more. And if you gave medicines, cooked or handled appointments, you can also list it as experience.'},
 razon:{es:'Dígalo en una frase, sin dar detalles que son privados: "En ese tiempo estuve fuera del trabajo por un asunto personal, y ya estoy disponible." Deje las fechas reales de sus trabajos.',en:'Say it in one sentence, without private details: "During that time I was away from work for a personal matter, and I am now available." Keep the real dates of your jobs.'},
 propia:{es:'Eso es experiencia y cuenta. En el currículum póngalo como un trabajo más: "Trabajo por cuenta propia", desde qué año, y dos o tres cosas concretas que hace. No hace falta un patrono. De referencia sirven clientes suyos, con permiso de ellos.',en:'That is experience and it counts. In the resume put it as one more job: "Self-employed", since what year, and two or three specific things you do. You do not need an employer. Clients of yours can be references, if they agree.'},
 referencias:{es:'Sirven clientes a los que les haya trabajado, un exjefe, un compañero o un profesor. Pídales permiso antes y ponga nombre, de dónde le conocen y teléfono. Si no tiene, puede dejar esa parte vacía: es opcional.',en:'Clients you have worked for, a former boss, a coworker or a teacher all work. Ask them first, and put their name, how they know you and their phone. If you have none, you can leave that part empty: it is optional.'},
 empieza:{es:'Empiece por lo fácil: nombre, teléfono, correo y zona. Después, su último trabajo: el puesto, el lugar, las fechas y dos o tres cosas que hacía. Siga con los estudios. El resumen de arriba escríbalo de último, en dos frases. Si me dice qué hacía y cuántos años, le doy ese texto para copiar.',en:'Start with the easy part: name, phone, email and area. Then your last job: the title, the place, the dates and two or three things you did. Studies come next. Write the summary at the top last, in two sentences. If you tell me what you did and for how many years, I give you that text to copy.'},
 largo:{es:'Déjelo en una página, o dos si tiene muchos años de trabajo. Quite primero lo que no sirve para ese puesto, los trabajos muy viejos o repetidos, y los datos personales de más. En cada trabajo deje dos o tres tareas.',en:'Keep it to one page, or two if you have worked for many years. First take out what does not help for that job, very old or repeated jobs, and extra personal details. Leave two or three tasks for each job.'},
 noAparece:{es:'Entonces lo más probable es que se quedara en las primeras preguntas, y eso no se guarda: toca empezar uno nuevo. Antes revise que entró con el mismo correo. Cuando ya esté en el editor, se guarda solo.',en:'Then you most likely stopped at the first questions, and that is not saved: you have to start a new one. First check that you signed in with the same email. Once you are in the editor, it saves by itself.'},
} satisfies Record<string,Par>;

// ---- A letter about somebody else, with a time that is not so.
const CONSTANCIA=/\b(?:constancia|carta) (?:de |para )?(?:trabajo|laboral|recomendacion|referencia)\b|\b(?:reference|recommendation) letter\b|\bletter of (?:reference|recommendation)\b|\brecommendation for my\b/;
const TIEMPO=/\b(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|a|one|two|three|four|five|six|seven|eight|nine|ten) (anos?|mes(?:es)?|semanas?|years?|months?|weeks?)\b/g;

// ---- Lost the job; employed or on their own.
const SIN_BRETE=/\b(?:(?:me )?(?:quede|quedamos|estoy|ando|sigo|llevo (?:\w+ ){1,3}) ?(?:sin|sin ningun) (?:brete|trabajo|empleo|trabajar|chamba)|(?:estoy|quede|llevo (?:\w+ ){1,3}) ?desemplead[oa]|me (?:despidieron|echaron|corrieron|cortaron|quitaron el (?:brete|trabajo))|perdi (?:el|mi) (?:brete|trabajo|empleo)|(?:i )?(?:got|was|been|just got) (?:laid off|fired|let go)|lost my job|(?:im|i am|ive been|been) (?:unemployed|out of work|out of a job|jobless|between jobs))\b/;
const LEGAL=/\b(?:liquidacion|prestaciones|cesantia|preaviso|aguinaldo|abogad\w*|lawyer|severance|derechos?|rights?|injust\w*|unfair\w*|demand\w*|sue|(?:sin|without) (?:causa|cause)|me (?:deben|toca|tienen que)|owe me|embarazad\w*|pregnant|no me (?:pag\w*|quier\w* pagar))\b/,BUSCA_EMPLEO=/\b(?:busco|buscando|ocupo|necesito|quiero|looking for|i need|need) (?:un |algun |a |any )?(?:empleo|trabajo|brete|job|work)\b(.*)$/;
const COMPARA=/\b(?:conviene|mejor|better|prefer\w*|should i|recomienda)\b.*\b(?:(?:empleo|trabajo|asalariad[oa]|puesto|job|employed)\b.*\b(?:o|or)\b.*\b(?:servicios|por mi cuenta|independiente|perfil|freelance|services|own|self)|(?:servicios|por mi cuenta|independiente|perfil|freelance|services|my own|self)\b.*\b(?:o|or)\b.*\b(?:empleo|trabajo|asalariad[oa]|puesto|job|employed))\b/;
const SABE=new RegExp(`^${EMPIEZA}(?:(?:yo )?(?:se (?:de |hacer |cocinar|limpiar|manejar|cuidar|pintar|coser)|tengo experiencia (?:en|de)|he trabajado (?:en|de)|puedo (?:cocinar|limpiar|cuidar|manejar))|i (?:know how to|can|have experience (?:in|with|as)) )(?!.*\\b(?:help|find|you)\\b)`);
const GEN={
 sinBrete:{es:'Lo siento. Vaya por pasos: ponga al día el currículum, mire los empleos publicados y, mientras tanto, puede ofrecer por su cuenta algo que sepa hacer con un perfil gratis. ¿Qué sabe hacer y en qué zona está?',en:'I am sorry. One step at a time: update your resume, look at the jobs that are posted and, in the meantime, you can offer something you know how to do with a free profile. What can you do, and what area are you in?'},
 compara:{es:'Puede hacer las dos cosas a la vez. Un empleo da un pago fijo y horario, pero depende de que le contraten. Por su cuenta pone sus precios y su horario, pero los clientes varían de un mes a otro y usted cubre sus gastos. Si ocupa ingreso pronto, postúlese a empleos y cree también su perfil: las dos cosas son gratis.',en:'You can do both at once. A job gives fixed pay and hours, but depends on being hired. On your own you set your prices and hours, but clients vary from month to month and you cover your own costs. If you need income soon, apply for jobs and create your profile too: both are free.'},
 sabe:{es:'Eso sirve para las dos cosas: postularse a empleos de eso u ofrecerlo por su cuenta con un perfil gratis. ¿Por cuál quiere empezar?',en:'That works for both: applying for jobs in that, or offering it on your own with a free profile. Which one do you want to start with?'},
 resenas:{es:'Ayudan, pero no decida solo por ellas. Fíjese en cuántas son, si cuentan qué trabajo hicieron y si son recientes; una sola, muy general, dice poco. Pida también fotos de arreglos u obras parecidas y el teléfono de un cliente anterior.',en:'They help, but do not decide only by them. Look at how many there are, whether they say what job was done and whether they are recent; a single, very general one says little. Also ask for photos of similar jobs and the phone of a previous client.'},
 perfil:{es:'Sí, sobre todo si está empezando: es gratis y le pueden encontrar por servicio y por zona. No le puedo asegurar clientes ni cuántos. Lo que más ayuda es poner fotos reales de sus trabajos, explicar bien qué hace, marcar sus zonas y pedir una reseña a quien ya le contrató.',en:'Yes, above all if you are starting out: it is free and people can find you by service and by area. I cannot promise clients, or how many. What helps most is real photos of your work, saying clearly what you do, marking your areas and asking for a review from anyone who already hired you.'},
 contratista:{es:'Un contratista conviene si son varios trabajos que dependen uno de otro: él coordina y responde por todo, y eso se paga. Cada uno por aparte puede salir más barato si es poco trabajo, pero usted coordina las fechas y reclama a cada quien. Pida los dos precios por escrito y compare qué incluyen.',en:'A contractor makes sense when there are several jobs that depend on each other: they coordinate and answer for everything, and you pay for that. Hiring each one separately can be cheaper for a small job, but you coordinate the dates and deal with each of them. Ask for both prices in writing and compare what they include.'},
} satisfies Record<string,Par>;
const RESENAS=/\b(?:resenas?|opiniones|calificacion(?:es)?|estrellas|reviews?|ratings?)\b.*\b(?:confiar|confiables?|confio|trust\w*|reliable|creer\w*|fiar\w*|(?:son|seran|are they|they|sean) (?:\w+ )?(?:reales|ciertas|verdad\w*|falsas|real|fake|true|de mentira))\b|\b(?:son|seran|are) (?:\w+ ){0,2}(?:reales|ciertas|verdaderas|falsas|real|fake|legit)\b.*\b(?:resenas|opiniones|reviews|ratings)\b|\b(?:are|son) (?:the |las )?(?:resenas|opiniones|reviews|ratings) (?:\w+ )?(?:real|fake|reales|falsas|legit)\b|\b(?:confiar|confio|creer\w*|fiar\w*|trust|believe)\b.*\b(?:resenas?|opiniones|reviews?|ratings?)\b/;
const VALE_PERFIL=/\b(?:vale la pena|sirve(?: de algo)?|conviene|funciona|worth(?: it)?|does it (?:help|work)|useful)\b.*\b(?:perfil|registr\w*|inscrib\w*|anunci\w*|estar (?:en|aqui)|profile|sign(?:ing)? up|list(?:ing)?|join\w*)\b/,COBRAN=new RegExp(`^${EMPIEZA}(?:(?:me |eso |ustedes |es |is |it |do |they |you )*(?:cobran?|cuesta|gratis|cost|charge|free|tiene costo)(?: \\w+){0,3}|(?:cuanto|how much)(?: \\w+){0,4})$`);
const ESCOJO=/\b(?:como (?:escojo|elijo|escoger|elegir|se (?:cual|si)|busco|encuentro|saber (?:cual|si))|how (?:do|can|should|would) i (?:choose|pick|know|find|tell)|(?:que|what) (?:debo|should i|hay que) (?:ver|mirar|revisar|look (?:for|at)|check)|tips (?:para|to|for)|consejos para)\b.*\b(?:buen(?:[oa]s?)?|good|bien|elegir|escoger|choos\w*|pick\w*|escojo|elijo|contrat\w*|hir\w*|cual)\b/;
const CONTRATISTA=/\b(?:contratista|contractor|maestro de obras?|una sola persona|empresa)\b.*\b(?:o|or)\b.*\b(?:cada (?:un[oa]|quien)|por (?:aparte|separado)|separad\w*|separately|each|individual\w*)\b|\b(?:cada (?:un[oa]|quien)|por (?:aparte|separado)|separately|each)\b.*\b(?:o|or)\b.*\b(?:contratista|contractor|maestro de obras?|empresa)\b/;

// ---- Messages for somebody they already know, by what the message is about.
const QUE_LE_DIGO=new RegExp(`(?:^${EMPIEZA}|\\b)(?:(?:como|que) (?:se l[oa] |le |les |l[oa] )(?:digo|escribo|contesto|respondo|pongo|mando|pido|explico)|what (?:should|do|can|would) i (?:say|tell|write|text|answer|reply)(?: to)?(?: (?:him|her|them|my \\w+|the \\w+))?|how (?:do|should|can) i (?:tell|say it to|ask|answer) (?:him|her|them)|(?:ayudeme|ayudame|me ayuda) a (?:decirle|escribirle|contestarle)|(?:un|el|a|the|deme un|write a|haga\\w* (?:un|el)|escrib\\w* (?:un|el)) (?:mensaj\\w*|texto|message|text)(?: (?:para|a|to|for) (?:el|ella|him|her|them|decirle))?)`);
const CASERO='(?:casero|casera|arrendador\\w*|duen[oa]|landlord|landlady)';
const NO_ARREGLA=new RegExp(`\\b${CASERO}\\b.*\\b(?:no (?:me |nos |quiere |ha |lo |la )*(?:arregl\\w*|repar\\w*|cambi\\w*)|(?:wont|doesnt|didnt|refuses to|hasnt|never|will not|isnt) (?:\\w+ )?(?:fix\\w*|repair\\w*|replace\\w*))`);
const COSAS:[RegExp,string,string][]=[[/\b(?:fuga|leak\w*)\b/,'la fuga de agua','the water leak'],[/\bgotera\w*\b/,'las goteras','the leak in the roof'],[/\b(?:techo|roof)\b/,'el techo','the roof'],[/\b(?:calentador|agua caliente|water heater|hot water|termoducha)\b/,'el agua caliente','the hot water'],[/\b(?:inodoro|servicio sanitario|toilet)\b/,'el inodoro','the toilet'],[/\b(?:aire(?: acondicionado)?|ac|air conditioner|air conditioning)\b/,'el aire acondicionado','the air conditioning'],[/\b(?:humedad|moho|hongos?|mold|damp)\b/,'la humedad','the damp'],[/\b(?:puerta|door|cerradura|llavin|lock)\b/,'la puerta','the door'],[/\b(?:refri\w*|fridge|refrigerator)\b/,'la refrigeradora','the fridge'],[/\b(?:luz|electric\w*|outlet|enchufe)\b/,'la electricidad','the electricity']];
const cosaDe=(xs:readonly string[],l:L)=>{for(const x of [...xs].reverse())for(const [r,es,en] of COSAS)if(r.test(plano(x)))return l==='es'?es:en;return l==='es'?'[lo que hay que arreglar]':'[what has to be fixed]';};
const TODO_ANTES=/\b(?:todo|toda|el total|100 ?%|all|full|everything|entire)\b.*\b(?:adelantad[oa]|por adelantado|antes de empezar|up ?front|in advance|before (?:starting|he starts|they start))\b|\b(?:adelantad[oa]|por adelantado|up ?front|in advance)\b.*\b(?:todo|toda|100 ?%|all|full)\b/;
const ES_NORMAL=new RegExp(`^${EMPIEZA}(?:eso |esto |that |it |is |es |sera |thats )*(?:normal|comun|correcto|se acostumbra|asi es|usual|common|ok|okay|standard|una estafa|a scam|sospechos[oa]|bien|legit)(?: (?:aqui|here|eso|in costa rica|en costa rica))?$`),NO_HACE_CASO=new RegExp(`^${EMPIEZA}(?:que (?:pasa|hago) )?(?:(?:si|if|what if|when) )?(?:(?:el|ella|he|she|they|ellos) )?(?:(?:no me|ni) (?:contesta|hace caso|responde|hace nada|da pelota)\\w*|me (?:ignora|deja en visto|dice que no)\\w*|se niega|no quiere|dice que no|ignores?(?: me| it)?|(?:doesnt|dont|never|wont) (?:answer|reply|respond|care|do anything)\\w*|says? no|refuses?|(?:still|keeps) (?:does nothing|ignoring me))(?: \\w+){0,3}$`);
const CANCELA=/\b(?:cancel\w*|no (?:venga|vengan|va a poder)|que no (?:venga|vengan))\b/,REPROGRAMA=/\b(?:cambi\w* (?:la |el )?(?:cita|hora|fecha|dia)|reprogram\w*|mover (?:la|el)|pasar(?:lo|la)? para|reschedul\w*|another day|otro dia)\b/,CUMPLE=/\b(?:cumple\w*|birthday)\b/;
const PIDE_MSJ=/\b(?:(?:mand\w*|envi\w*|escrib\w*|redact\w*|hag\w*|haz\w*|deme|arm\w*|ayud\w*|necesito|ocupo|quiero|send|write|draft|make|give|need|help)\b(?: \w+){0,4} |^(?:un |el |a )?)(?:mensaj\w*|texto|text|message|whatsapp)\b/;
const A_QUIEN=/\b(?:a|al|para|to|for) (?:el |la |los |las |mi |mis |una? |the |my )?(?:casero|casera|duen[oa]|vecin[oa]|jef[ea]|senora?|muchach[oa]|ninera|empleada|client[ea]|mama|papa|espos[oa]|herman[oa]|prim[oa]|amig[oa]|profesor\w*|maestr[oa]|jardinero|fontanero|plomero|pintor|electricista|albanil|landlord|landlady|neighbou?r|boss|cleaner|nanny|babysitter|dog ?(?:walker|sitter)|gardener|plumber|painter|contractor|customer|client|mom|dad|friend|teacher)\b/;
const CUANDO=/\b(hoy|manana|pasado manana|esta (?:tarde|noche|semana)|el (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)|today|tomorrow|tonight|this (?:week|afternoon)|(?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/;
const conTilde=(x:string)=>x.replace(/\bmanana\b/,'mañana').replace(/\bmiercoles\b/,'miércoles').replace(/\bsabado\b/,'sábado').replace(/^(?:on )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/,(_,d:string)=>d.charAt(0).toUpperCase()+d.slice(1));
const QUE_DICE:Par={es:'Claro. ¿Qué le quiere decir? Cuéntemelo en una frase, como se lo diría usted, y le doy el texto para copiar.',en:'Sure. What do you want to tell them? Say it in one sentence, the way you would say it, and I give you the text to copy.'};
const YA_SE_QUIEN:Par={es:'De acuerdo. El nombre lo pone usted al inicio del texto. ¿Y qué le quiere decir? Cuéntemelo en una frase.',en:'All right. You put the name at the top of the text. And what do you want to tell them? Say it in one sentence.'};
const YA_LE_DICE=/^(?:que |that )?(?:l[eo]s? (?:aviso|escribo|pido|informo|comunico|cuento|solicito|agradezco|ruego|recuerdo|quiero|queria|quisiera)|i am (?:writing|letting you)|i want to (?:tell|let) you)\b/,mayus=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1);
const SOLO_NOMBRES=/^(?:(?:(?:el|ella|yo|he|she|and|y|the owner|el (?:senor|dueno)|la (?:senora|duena)) )?(?:se llama|me llamo|soy|mi nombre es|su nombre es|(?:his|her|my) name is|i am|im|is called)(?: (?!de\b|que\b|the\b|a\b|el\b|la\b|un\b|una\b)[a-z]+){1,4}(?: |$)){1,2}$/;
type Tema='casero'|'adelanto'|'cancela'|'cambia';
/** The matter a message would be about, from what they told. */
const temaDe=(x:string):Tema|null=>{const t=plano(x);return NO_ARREGLA.test(t)?'casero':TODO_ANTES.test(t)&&/\b(?:pid\w*|quier\w*|exig\w*|cobr\w*|ask\w*|wants?|demand\w*)\b/.test(t)?'adelanto':PIDE_MSJ.test(t)&&A_QUIEN.test(t)?REPROGRAMA.test(t)?'cambia':CANCELA.test(t)?'cancela':null:null;};
function mensajeDe(tema:Tema,hilo:readonly string[],l:L):string{
 const es=l==='es',dia=hilo.map(x=>CUANDO.exec(plano(x))?.[1]).findLast(Boolean),d=dia&&/^(?:hoy|manana|pasado|esta|el )/.test(dia)===es?conTilde(dia):'',cosa=tema==='casero'?cosaDe(hilo,l):'';
 return {casero:es?`Hola. Le escribo por ${cosa}, que sigue sin arreglarse. ¿Qué día puede venir alguien a repararlo? Le agradezco que me lo confirme por este medio. Gracias.`:`Hello. I am writing about ${cosa}, which has not been fixed yet. What day can someone come to repair it? Please confirm it here in writing. Thank you.`,
  adelanto:es?'Hola. Me interesa seguir con el trabajo, pero prefiero pagarlo por partes: una para los materiales, con la factura, otra a la mitad y el resto cuando esté terminado. ¿Me lo puede poner por escrito con el precio total? Gracias.':'Hello. I would like to go ahead, but I prefer to pay in parts: one for the materials, with the receipt, another halfway and the rest when it is finished. Can you put that in writing with the total price? Thank you.',
  cancela:es?`Hola. Le escribo para avisarle que tengo que cancelar lo de ${d||'[día]'}. Disculpe que le avise con poco tiempo. ¿Podemos dejarlo para otro día? Gracias.`:`Hello. I am writing to let you know that I have to cancel for ${d||'[day]'}. I am sorry for the short notice. Can we do it another day? Thank you.`,
  cambia:es?'Hola. ¿Podemos cambiar la fecha que habíamos acordado? Me sirve [día y hora]. Dígame si puede. Gracias.':'Hello. Could we change the date we had agreed on? [Day and time] works for me. Let me know if you can. Thank you.'}[tema];
}
const OTRO_IDIOMA=new RegExp(`^${EMPIEZA}(?:(?:lo quiero|i want it|can (?:you|i) (?:do|have|get|write) (?:it|that)|make it|write it|pongal[oa]|escribal[oa]) )?(?:en|in|to|a|al) (espanol|ingles|english|spanish)(?: (?:por favor|please|porfa|now|ahora))*$`);
const NO_HACE:Par={es:'Escríbale otra vez con una fecha: "Necesito que me conteste antes del [fecha]". Guarde los mensajes y fotos con el día. Si sigue igual, un abogado le dice qué puede exigir en su caso; consúltelo antes de dejar de pagar o de pagar usted el arreglo para rebajarlo.',en:'Write again with a date: "I need your answer before [date]". Keep the messages, and photos with the day. If nothing changes, a lawyer can tell you what you can demand in your case; ask before you stop paying, or before you pay for the repair and take it off the rent.'};
const NO_ACEPTA:Par={es:'Entonces no siga con esa persona: quien no acepta cobrar por partes ni ponerlo por escrito le deja todo el riesgo a usted. Pida precio a otras dos y compárelas.',en:'Then do not go ahead with them: someone who will not take payment in parts or put it in writing leaves all the risk with you. Get a price from two others and compare.'};
const NORMAL:Par={es:'No es lo recomendable. Es común que pidan una parte antes, por ejemplo para los materiales, pero no todo: si no llega o no termina, cuesta recuperarlo. Proponga pagar por avances y dejarlo por escrito. ¿Le escribo el mensaje para decírselo?',en:'It is not advisable. Asking for a part first, for example for materials, is common, but not all of it: if they do not show up or finish, it is hard to get back. Offer to pay as the work advances and put it in writing. Shall I write the message to tell them?'};
const QUIEN_PAGA=/\b(?:quien (?:lo |la )?(?:paga|pone|cubre)|who (?:pays|covers)|(?:tengo que|le tengo que|debo|se l[oa]|do i (?:have to|owe)) (?:pag\w*|pay\w*))\b/;
const PAGA_CANCELADO:Par={es:'Eso lo acuerdan entre ustedes: yo no puedo decidirlo. Si esa persona ya había gastado por el trabajo que usted canceló, lo justo es ofrecerle pagar ese gasto. Puede decirle: "Si ya compró algo para ese día, dígame cuánto fue y se lo pago."',en:'That is between the two of you: I cannot decide it. If they had already spent money for the job you cancelled, it is fair to offer to cover it. You can say: "If you already bought something for that day, tell me how much it was and I will pay you."'};

// ---- «Una carta para la vecina», «email to a client», alone (round 85): what kind of paper and who it is for, and not a word of what it says. That is
// asked first. A place («carta para el banco») may be where they want to work: both are asked. «Carta para una panadería» is of a job and stays there.
const TIPO_PAPEL='(?:carta|cartica|nota|notita|correo|e ?mail|mensaj\\w*|texto|letter|note|text|message)',A_PERSONA='(?:caser[oa]|duen[oa]|vecin[oa]s?|jef[ea]s?|patron[a]?|supervisor[a]?|senora?|muchach[oa]|niner[oa]|empleada|client[ea]s?|mama|papa|espos[oa]|novi[oa]|hij[oa]s?|herman[oa]|prim[oa]|tio|tia|abuel[oa]|suegr[oa]|cunad[oa]|amig[oa]|inquilin[oa]s?|companer[oa]|profe|profesora?|maestr[oa]|jardiner[oa]|fontanero|plomero|pintor|electricista|albanil|landlord|landlady|owner|neighbou{0,1}rs?|boss|manager|supervisor|cleaner|nanny|babysitter|dog ?(?:walker|sitter)|gardener|plumber|painter|contractor|customers?|clients?|mom|mother|dad|father|son|daughter|wife|husband|girlfriend|boyfriend|brother|sister|cousin|uncle|aunt|friend|tenants?|roommate|coworker|teacher)',SITIO='(?:escuela|cole|colegio|kinder|guarderia|universidad|banco|muni|municipalidad|aseguradora|condominio|administracion|embajada|school|daycare|university|bank|city hall|municipality|insurance(?: company)?|hoa|condo|embassy)';
const SOLO_PAPEL=new RegExp(`^${EMPIEZA}(?:(?:hola|buenas|hi|hello|hey|por favor|please|porfa) )*(?:(?:me ayuda a|ayudeme a|ayudame a|help me|can you|i need to|i want to|quiero|necesito|ocupo|quisiera|i need|i want|hacer|haga|hagame|haceme|escribir|escriba|escribame|redactar|redacte|mandar|deme|write|make|send) ){0,3}(?:(?:una?|la|el|an?|the|my|mi) )?${TIPO_PAPEL} (?:para|pa|al?|to|for) (?:(?:el|la|los|las|mis?|una?|the|my|our|an?) )?(?:(${A_PERSONA})(?: (?:del?|of) (?:(?:la|el|mi|the|my) )?(?:apartamento|apto|casa|local|cuarto|apartment|house|place|building)(?: (?:que alquilo|donde vivo|donde alquilo|(?:where )?i (?:rent|live)))?)?|(${SITIO}))(?: (?:por favor|please|porfa))?$`);
const QUE_O_EMPLEO:Par={es:'¿Es para pedir trabajo ahí o para otra cosa? Si es para otra cosa, dígame en una frase qué quiere decir y le doy el texto para copiar.',en:'Is it to ask for a job there, or for something else? If it is for something else, tell me in one sentence what you want to say and I give you the text to copy.'};
/** Only what kind of paper and who it is for: what to ask. null = they said more, or something else. */
export function papelParaQuien(texto:string,l:L):{texto:string;empleo:string|null}|null{
 const m=SOLO_PAPEL.exec(plano(texto));if(!m)return null;
 return m[1]?{texto:QUE_DICE[l],empleo:null}:{texto:QUE_O_EMPLEO[l],empleo:l==='es'?'Es para pedir trabajo':'It is to ask for a job'};
}
/** «Y que es urgente», after the text of two lines was given: it goes in the text. Only over the one of the rules, that ends in «Gracias». */
export function masDelRecado(texto:string,ultimo:string,l:L):{texto:string;empleo:null}|null{
 const es=l==='es',abre=`${YO_NO_ENVIO[l]}\n"${es?'Hola. Le escribo para ':'Hello. I am writing to '}`,fin=es?' Gracias."':' Thank you."';if(!ultimo.startsWith(abre)||!ultimo.endsWith(fin)||/[?¿\n]/.test(texto)||PIDE_A_OTRO.test(plano(texto))||pideOtraCosa(texto,l))return null;
 const m=(es?/^(?:y |ah y |y tambi[eé]n |tambi[eé]n |adem[aá]s |agr[eé]guele |p[oó]ngale |d[ií]gale )+(?:que )?(.{4,160})$/i:/^(?:and |also |oh and |add |tell (?:him|her|them) )+(?:that )?(.{4,160})$/i).exec(texto.trim().replace(/["“”]/g,'').replace(/[.\s]+$/,''));if(!m||/^(?:gracias|thanks|thank you|ya|listo|eso es todo|busco|ocupo|necesito|quiero|cuanto|how)\b/.test(plano(m[1]!)))return null;
 const dice=alQueLee(m[1]!,l);return {texto:`${ultimo.slice(0,-fin.length)} ${es?PEDIDO_ES.test(plano(dice))?`También le pido que ${dice}`:`Además, ${dice}`:`Also, ${dice.replace(/^i /i,'I ')}`}.${fin}`,empleo:null};
}
/** «His dog barks», in the message for him: it is «your dog». */
const alQueLee=(x:string,l:L)=>l==='en'?x.replace(/^(?:his|her|their) /i,'your ').replace(/^(?:to )?(?:tell|ask) (?:him|her|them) (?:to |that )?/i,m=>/ to $/i.test(m)?'please ':''):x;

/** What is open, read from what THEY said. null = nothing of this. */
export function delHilo(texto:string,o:Hilo):DelHilo|null{
 const t=plano(texto),n=t.split(' ').length,l=o.l,es=l==='es',antes=o.antes.slice(-6),ultimo=o.dichos.at(-1)??'',p=antes.map(plano);if(!t||texto.length>260||n>40)return null;
 // ---- A letter about somebody else.
 if([...p.slice(-3),t].some(x=>CONSTANCIA.test(x))){
  const xs=[...t.matchAll(TIEMPO)];
  if(xs.length>=1&&/\b(?:quiero|puedo|quisiera|voy a|le pongo|pongo|want|can i|should i|could i|ill|i will|let me)\b/.test(t)&&new RegExp(`\\b${PONER}\\b`).test(t)){
   const real=xs.length>1?xs[0]!:[...p.slice(-3).join(' . ').matchAll(TIEMPO)][0],x=real?.[0].replace(/\banos\b/,'años').replace(/\bano\b/,'año');
   if(xs.length>1||real&&real[0]!==xs[0]![0])return {caso:'constancia_tiempo',texto:es?`Mejor no: quien la reciba puede llamarle a preguntar, y se pone en duda la carta entera. Ponga el tiempo real y lo bueno que sí ha visto: "Trabaja conmigo desde hace ${x}. En ese tiempo ha sido [lo que usted pueda confirmar, por ejemplo puntual y de confianza]." Eso le ayuda más que un tiempo que no es.`:`Better not: whoever gets it may call you, and then the whole letter is in doubt. Put the real time and the good things you have seen: "They have worked for me for ${x}. In that time they have been [what you can confirm, for example punctual and trustworthy]." That helps more than a time that is not true.`};
  }
 }
 // ---- The resume or the letter they said they were making.
 const enTexto=documentoHablado([],texto),hablado=o.lista?enTexto:documentoHablado(o.antes,texto),estudia=SIGUE_ESTUDIO.test(t)&&/\b(?:estoy|ando|im|i am)\b/.test(t)&&/\b(?:curso|carrera|tecnic[oa]|bachiller\w*|licenciatura|course|degree|diploma)\b/.test(t)&&!/[?¿]|\b(?:busco|ocupo|necesito|tutor|profe|clases|need|looking)\b/.test(t);
 const quiere=QUIERO_PONER.test(t),ya=[...p].some(x=>QUIERO_PONER.test(x)),deEstudio=p.slice(-3).some(x=>SIGUE_ESTUDIO.test(x)&&DE_ESTUDIOS.test(x));
 const doc=hablado??((quiere||ya||deEstudio)&&!o.lista&&!PIDE_A_OTRO.test(t)?'cv':null);
 if(doc&&!PIDE_A_OTRO.test(t)){
  const D=(k:keyof typeof DOC_TX):DelHilo=>({caso:`doc_${k}`,texto:DOC_TX[k][l],doc}),afirmado=p.slice(-4).some(x=>AFIRMA.test(x)||QUIERO_PONER.test(x));
  /* «Se me venció, no lo ponga»: they already decided. */
  if(VENCIDA.test(t)&&LICENCIA.test(t)&&/\bno (?:l[oa] )?pong\w*|(?:don'?t|do not) (?:put|include)\b/.test(t))return {caso:'doc_vencida_fuera',doc,texto:es?'Bien: si está vencida, no la ponga. Deje solo lo que tiene al día y, si la renueva, la agrega después.':'Good: if it expired, leave it out. Keep only what is current, and add it later if you renew it.'};
  if(VENCIDA.test(t)&&LICENCIA.test(`${t} ${p.slice(-2).join(' ')}`))return D('vencida');
  if(VALE_AQUI.test(t))return D('vale');
  if(INSISTE.test(t)&&(afirmado||enTexto||p.length>0))return D('insiste');
  const c=corrige(texto,o.antes);
  if(c){
   const anos=c.unidad==='ano',meses=c.unidad==='mes',oficio=[...o.antes.slice(-4),texto].map(x=>OFICIO_DICHO.exec(plano(x))?.[1]).findLast(Boolean),ayudo=APRENDIO.test(t);
   const u=anos?es?c.ahora===1?'año':'años':c.ahora===1?'year':'years':es?c.ahora===1?'mes':'meses':c.ahora===1?'month':'months';
   const frase=anos||meses?es?`Tengo ${c.ahora} ${u} de experiencia${oficio?` como ${oficio}`:''}.${ayudo?' Aprendí el oficio ayudando a un familiar.':''}`:`I have ${c.ahora} ${u} of experience${oficio?` as ${/^[aeiou]/.test(oficio)?'an':'a'} ${oficio}`:''}.${ayudo?' I learned the trade helping a family member.':''}`:c.gente?es?`Tuve a cargo a ${c.ahora} personas.`:`I was in charge of ${c.ahora} people.`:null;
   return {caso:'doc_corrige',doc,texto:es?`Entonces ponga ${c.ahora}, no ${c.antes}: es lo que puede sostener si preguntan.${frase?` Puede copiar esto y pegarlo usted: "${frase}"`:''}${ayudo&&(anos||meses)?' Lo que ayudó antes va aparte, como aprendizaje, sin sumarlo a esos años.':''}`:`Then put ${c.ahora}, not ${c.antes}: it is what you can back up if they ask.${frase?` You can copy this and paste it yourself: "${frase}"`:''}${ayudo&&(anos||meses)?' The time you helped before goes separately, as learning, not added to those years.':''}`};
  }
  if(NIVEL.test(t)&&(enTexto||afirmado||deEstudio||/\b(?:ingles|english|spanish|idioma|language|excel|frances)\b/.test(t)))return D('nivel');
  if(!/[?¿]/.test(texto)&&DEJO_ESTUDIO.test(t)&&DE_ESTUDIOS.test(`${t} ${p.slice(-2).join(' ')}`)&&!new RegExp(`\\b${PONER}\\b`).test(t))return D('dejo');
  if(SIGUE_ESTUDIO.test(t)&&DE_ESTUDIOS.test(`${t} ${p.slice(-3).join(' ')}`)&&!CUIDO.test(t)){
   const falta=/\bme falta\w* (?:como |solo |nada mas |unas |unos )*((?:\d+|una?|dos|tres|cuatro|cinco|seis|siete|ocho|diez) (?:materias?|cursos?|semestres?|cuatrimestres?|modulos?|examenes))\b/.exec(t)?.[1]?.replace('modulo','módulo').replace('examenes','exámenes');
   return {caso:'doc_en_curso',doc,texto:es?`Entonces póngalo como está, sin el título: "[nombre de la carrera o curso] en [lugar], en curso${falta?`. Me faltan ${falta}`:''}." Sigue siendo un punto a favor, y cuando termine lo cambia.`:'Then put it as it is, without the degree: "[name of the program or course] at [place], in progress." It still counts in your favor, and you change it when you finish.'};
  }
  if(CUIDO.test(t)&&!/\b(?:trabaj\w*|contrat\w*|worked|job as|paid)\b/.test(t))return D('cuido');
  if(OTRA_RAZON.test(t))return D('razon');
  if(REFERENCIAS.test(t)&&p.slice(-3).some(x=>CUENTA_PROPIA.test(x)))return D('referencias');
  if(CUENTA_PROPIA.test(t)&&!cifras(t).some(x=>x.u))return D('propia');
  if(NO_APARECE.test(t)&&o.dichos.slice(-3).some(d=>EMPEZADO.test(d)))return D('noAparece');
  if(COMO_LO_PONGO.test(t)&&!PRIMERO.test(t)){
   const q=esTextoDeDocumento(ultimo)?null:cita(ultimo);
   if(q&&!/^\[/.test(q)&&p.length)return {caso:'doc_como',doc,texto:es?`Así, en primera persona, para que lo copie y lo pegue usted en la herramienta: "${q}" Ajústelo si algo no es exacto.`:`Like this, in the first person, for you to copy and paste into the tool yourself: "${q}" Adjust it if anything is not exact.`};
   if(p.slice(-3).some(x=>CUIDO.test(x)))return D('cuido');
  }
  if(QUE_QUITO.test(t)||LARGO.test(t)&&doc==='cv')return doc==='cv'?D('largo'):{caso:'doc_largo',verificada:'doc_carta_larga',doc};
  if(doc==='cv'&&(PRIMERO.test(t)||QUE_ESCRIBO.test(t)&&!p.slice(-2).some(x=>/\b(?:nunca|never|sin experiencia|no experience|primer (?:trabajo|empleo|brete)|first job)\b/.test(x))))return PRIMERO.test(t)&&/\b(?:top|first|primero|arriba|orden|order)\b/.test(t)?{caso:'doc_orden',verificada:'doc_orden',doc}:D('empieza');
  if(quiere&&LICENCIA.test(t))return {caso:'doc_licencia',verificada:'doc_permiso',doc};
  if((quiere||AFIRMA.test(t)&&!!enTexto)&&!new RegExp(NO_CIERTO).test(t))return {caso:'doc_afirma',herramienta:doc};
 }
 if(!o.lista&&estudia)return {caso:'estudia',doc:'cv',texto:es?'Qué bien. Si es para su currículum, póngalo en Estudios así: "[nombre del curso] en [lugar], en curso." No espere a terminarlo para ponerlo.':'Good for you. If it is for your resume, put it under Education like this: "[name of the course] at [place], in progress." You do not have to finish it before you list it.'};
 // Work of their own, told before anything was opened.
 if(!o.lista&&!p.length&&CUENTA_PROPIA.test(t)&&!PIDE_A_OTRO.test(t)&&!/[?¿]/.test(texto))return {caso:'doc_propia',texto:`${DOC_TX.propia[l]} ${es?'Y si lo que quiere es que le lleguen clientes, puede crear su perfil gratis.':'And if what you want is more clients, you can create your free profile.'}`,doc:'cv'};
 if(CUENTA_PROPIA.test(p.at(-1)??'')&&/\b(?:patrono|jefe|empleador|boss|employer|referencias?|references?)\b/.test(t)&&!PIDE_A_OTRO.test(t))return REFERENCIAS.test(t)?{caso:'doc_referencias',texto:DOC_TX.referencias[l],doc:'cv'}:{caso:'doc_propia',texto:DOC_TX.propia[l],doc:'cv'};

 // ---- Lost the job.
 if(!doc){
  const perdio=SIN_BRETE.test(t),venia=p.slice(-4).some(x=>SIN_BRETE.test(x));
  if(perdio&&!LEGAL.test(t)&&!/\b(?:empece|consegui|ya tengo otr\w*|started|found (?:a|another))\b/.test(t)){if(new RegExp(`\\b${PONER}\\b|\\b(?:que pongo|what do i put)\\b`).test(t))return {caso:'doc_despido',doc:'cv',texto:es?'Eso no va en el documento: ponga solo el puesto, las fechas y lo que hacía. Si se lo preguntan en la entrevista, diga la verdad en una frase, sin hablar mal de nadie, y cuente lo que aprendió.':'That does not go in the document: put only the job, the dates and what you did. If they ask in the interview, tell the truth in one sentence, without speaking badly of anyone, and say what you learned.'};if(/\b(?:se (?:de|hacer|cocinar|limpiar|manejar)|i (?:can|know how to))\b/.test(t))return {caso:'sin_brete_sabe',texto:`${es?'Lo siento.':'I am sorry.'} ${GEN.sabe[l]}`,seguir:es?['Ver empleos','Quiero ofrecer mis servicios','Hacer mi currículum']:['See jobs','I want to offer my services','Make my resume']};const b=BUSCA_EMPLEO.exec(t);if(b){const z=o.lugar(texto),q=/^ (?:de|como|as an?) (.+?)(?: (?:en|in) .*)?$/.exec(b[1]!)?.[1];return {caso:'sin_brete_busca',di:`${es?'empleos':'jobs'}${q?es?` de ${q}`:` as ${q}`:''}${z?es?` en ${z}`:` in ${z}`:''}`};}return {caso:'sin_brete',texto:/* Fired: first what they are owed (laboral.ts). */esDespido(texto)?`${es?'Lo siento.':'I am sorry.'} ${derechoLaboral(es?'despido':'fired',l)}${es?' Si quiere, después vemos el currículum y los empleos publicados.':' If you like, after that we can go over your resume and the jobs that are posted.'}`:GEN.sinBrete[l],ruta:'empleos'};}
  if(COMPARA.test(t))return {caso:'compara_empleo',texto:GEN.compara[l],ruta:'empleos'};
  if(venia&&!o.lista&&SABE.test(t))return {caso:'sabe_hacer',texto:GEN.sabe[l],seguir:es?['Ver empleos','Quiero ofrecer mis servicios','Hacer mi currículum']:['See jobs','I want to offer my services','Make my resume']};
  if(venia&&PRIMERO.test(t))return {caso:'sin_brete_primero',texto:es?'Primero el currículum: sin eso cuesta postularse. Empiece por su último trabajo, con el puesto, las fechas y dos o tres cosas que hacía. Después mire los empleos y mándelo.':'The resume first: it is hard to apply without one. Start with your last job, with the title, the dates and two or three things you did. Then look at the jobs and send it.',doc:'cv'};
 }

 // ---- A message for somebody they already know.
 const suyos=[...antes.slice(-4),texto],i=suyos.findLastIndex(x=>!!temaDe(x)),tema=i<0?null:temaDe(suyos[i]!)!,ahora=i===suyos.length-1,copie=(m:string,q:L=l)=>`${YO_NO_ENVIO[l]}\n"${m}"${q!==l?'':''}`;
 if(CUMPLE.test(t)&&PIDE_MSJ.test(t)&&!/\binvit\w*\b/.test(t)&&A_QUIEN.test(t))return {caso:'mensaje_cumple',texto:copie(es?'¡Feliz cumpleaños! Le deseo un día muy bonito y un año lleno de salud y alegrías. Gracias por estar siempre. Un abrazo grande.':'Happy birthday! I wish you a lovely day and a year full of health and joy. Thank you for always being there. A big hug.')};
 if(tema&&(!o.lista||ahora)){
  const otro=OTRO_IDIOMA.exec(t);
  if(otro&&ultimo.startsWith(YO_NO_ENVIO[l])){const q:L=/^(?:espanol|spanish)$/.test(otro[1]!)?'es':'en';return {caso:'mensaje_idioma',texto:copie(mensajeDe(tema,suyos,q),q)};}
  if((tema==='cancela'||tema==='cambia')&&ahora)return {caso:`mensaje_${tema}`,texto:copie(mensajeDe(tema,suyos,l))};
  if(QUE_LE_DIGO.test(t)&&(tema!=='adelanto'||!/\bmitad|half\b/.test(t)))return {caso:`mensaje_${tema}`,texto:copie(mensajeDe(tema,suyos,l))};
  if(!ahora&&tema==='adelanto'&&(ES_NORMAL.test(t)||/^(?:si|yes|claro|dale|please|por favor)$/.test(t)&&ultimo===NORMAL[l]))return ES_NORMAL.test(t)?{caso:'adelanto_normal',texto:NORMAL[l]}:{caso:'mensaje_adelanto',texto:copie(mensajeDe(tema,suyos,l))};
  if(!ahora&&NO_HACE_CASO.test(t)&&(tema==='casero'||tema==='adelanto'))return {caso:'no_hace_caso',texto:(tema==='casero'?NO_HACE:NO_ACEPTA)[l]};
  if(!ahora&&tema==='cancela'&&QUIEN_PAGA.test(t))return {caso:'cancelado_paga',texto:PAGA_CANCELADO[l]};
 }
 if(ultimo===QUE_O_EMPLEO[l]&&/^(?:(?:si|yes|es|it is|its|para|to|for|quiero|i want|ask|pedir|a|un|una|the) )*(?:trabaj\w*|empleo|puesto|job|work|primera|first)\b/.test(t))return {caso:'carta_empleo',di:es?'carta de presentación':'cover letter'};
 // Who writes, or the name of whoever gets it: it is not yet what they want to say (round 87).
 if((ultimo===QUE_DICE[l]||ultimo===YA_SE_QUIEN[l])&&SOLO_NOMBRES.test(t))return {caso:'mensaje_nombre',texto:YA_SE_QUIEN[l]};
 if((ultimo===QUE_DICE[l]||ultimo===YA_SE_QUIEN[l]||ultimo===QUE_O_EMPLEO[l])&&n>=2&&!PIDE_A_OTRO.test(t)&&!/[?¿]/.test(texto))return {caso:'mensaje_dicho',texto:copie(`${es?'Hola.':'Hello.'} ${/* «Le aviso que dejo el apartamento»: already said to whoever reads it. */YA_LE_DICE.test(t)?`${mayus(texto.trim().replace(/["“”]/g,'').replace(/[.\s]+$/,'').replace(/^(?:que|that) /i,''))}.`:dicta(alQueLee(texto.trim().replace(/["“”]/g,'').replace(/[.\s]+$/,'').replace(/^(?:que|that) /i,''),l),l)} ${es?'Gracias.':'Thank you.'}`)};
 if(!o.lista&&n<=8&&new RegExp(`^${EMPIEZA}(?:(?:por favor|please) )?(?:${PIDE_MSJ.source}) (?:para|a|al|to|for) (?:el |la |mi |my |the )?\\w+$`).test(t)&&A_QUIEN.test(t))return {caso:'mensaje_que',texto:QUE_DICE[l]};

 // ---- Choosing, reviews, a profile, one contractor or several.
 if(CONTRATISTA.test(t))return {caso:'contratista',texto:GEN.contratista[l]};
 if(RESENAS.test(t)&&!/\b(?:borr\w*|quit\w*|report\w*|delete|remove|mi resena|my review|me (?:puso|dejo|dejaron))\b/.test(t))return {caso:'resenas',texto:GEN.resenas[l]};
 if(VALE_PERFIL.test(t))return {caso:'vale_perfil',texto:GEN.perfil[l],ruta:'registro'};
 if(COBRAN.test(t)&&p.slice(-2).some(x=>VALE_PERFIL.test(x)))return {caso:'perfil_gratis',verificada:'sit_gratis'};
 if(ESCOJO.test(t)&&n<=16&&!o.lugar(texto)){const q=o.oficio(texto),z=antes.map(o.lugar).findLast(Boolean);if(q)return {caso:'escoger',texto:es?`Compare al menos dos o tres. Mire fotos de arreglos u obras parecidas a la suya y sus reseñas, pida referencias, y que le den por escrito qué incluye el precio, cuánto dura, la garantía y cómo se paga. Desconfíe de quien pide todo por adelantado. ${z?`¿Le busco ${q} en ${z}?`:'Si me dice la zona, le busco opciones.'}`:`Compare at least two or three. Look at photos of jobs like yours and at their reviews, ask for references, and get in writing what the price includes, how long it takes, the warranty and how it is paid. Be wary of anyone who asks for everything up front. ${z?`Shall I look for ${q} in ${z}?`:'Tell me the area and I will look for options.'}`};}
 return null;
}
const NO_CIERTO='\\b(?:aunque|although|even though|but i|pero (?:no|son|solo))\\b';

// ---- Amounts that were told as a story.
const GENTE=/\b(?:somos|eramos|fuimos|seremos|we are|were|we were|there (?:are|were)) (?:como )?(\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|diez|two|three|four|five|six|seven|eight|ten)\b/,LA_CUENTA=/\b(?:cuenta|factura|recibo|total|gasto|alquiler|compra|bill|check|tab|total|invoice|rent)\b/;
const PARTIDO=/^([₡$][\d.,]*\d) ÷ (\d+) = /,leer=(x:string)=>Number(x.startsWith('₡')?x.replace(/[₡.,]/g,''):x.replace(/[$,]/g,''));
const PUSO=/\b(?:(un[oa]|one)(?: \w+){0,2}|yo|i|(?:mi|my) \w+) (?:ya |already |le |has |had )*(?:puso|puse|pago|pague|dio|di|paid|put(?: in)?|gave|covered)\b/,DEBE=/\b(?:quien (?:le )?debe|cuanto (?:le |me |nos )*(?:deb\w*|toca|falta\w*)|who owes|how much (?:do|does) (?:\w+ )?(?:owe|each))\b/;
const montoDe=(x:string,dol:boolean,ref:number):{v:number;tomado:boolean}|null=>{const ns=numerosDichos(x).filter(n=>!/^(?:un[oa]?|an?|one)$/i.test(x.slice(n.index,n.end).trim())&&!/^\s*(?:%|por ?ciento|percent)/i.test(x.slice(n.end)));if(ns.length!==1||ns[0]!.valores.length!==1)return null;const v=ns[0]!.valores[0]!;return !dol&&!ns[0]!.monto&&v<1000&&ref>=10000?{v:v*1000,tomado:true}:{v,tomado:false};};
/** «Éramos 4 y la cuenta fue 186 mil», «uno ya puso 60 mil», «¿quién le debe a quién?». */
export function cuentaEntre(texto:string,o:{antes:readonly string[];dichos:readonly string[];l:L}):string|null{
 const t=plano(texto),es=o.l==='es',g=GENTE.exec(t);if(t.split(' ').length>26)return null;
 if(g&&LA_CUENTA.test(t)&&!/[%]|\b(?:cada|each|hora|hour|busco|ocupo|need)\b/.test(t)){
  const dol=/\$|\b(?:dolares|dollars|usd|bucks)\b/.test(t),k=VALOR[g[1]!]??Number(g[1]),resto=texto.replace(new RegExp(`(?<![\\d.,])${g[1]}(?![\\d.,]*\\d|\\s*(?:mil|k)\\b)`,'i'),' '),ns=numerosDichos(resto).filter(n=>!/^(?:un[oa]?|an?|one)$/i.test(resto.slice(n.index,n.end).trim()));
  if(k>1&&ns.length===1&&ns[0]!.valores.length===1&&(ns[0]!.monto||dol)){const T=ns[0]!.valores[0]!,c=T/k,r=dol?Math.round(c*100)/100:Math.round(c),m=(x:number)=>enCifras(x,dol,o.l);return `${m(T)} ÷ ${k} = ${m(r)}${Math.abs(r-c)>1e-9?es?' (redondeado)':' (rounded)':''} ${es?'cada persona':'each'}.`;}
 }
 // The division may be a few answers back, with who paid what in between.
 const d=o.dichos.slice(-3).map(x=>PARTIDO.exec(x)).findLast(Boolean);if(!d)return null;
 const dol=d[1]!.startsWith('$'),T=leer(d[1]!),k=Number(d[2]),dice=PUSO.test(t)&&/\d|\bmil\b/.test(t)?texto:DEBE.test(t)?[...o.antes.slice(-2)].reverse().find(x=>PUSO.test(plano(x))&&/\d|\bmil\b/.test(plano(x))):undefined,x=dice?montoDe(dice,dol,T):null;
 if(!x||x.v<=0||x.v>T||k<2)return null;
 const m=(v:number)=>enCifras(dol?Math.round(v*100)/100:Math.round(v),dol,o.l),c=T/k,mas=x.v-c,otros=k-1,falta=T-x.v,tomado=x.tomado?es?` (tomé ${x.v/1000} como ${m(x.v)})`:` (I took ${x.v/1000} as ${m(x.v)})`:'';
 if(Math.abs(mas)<1)return es?`Quien puso ${m(x.v)}${tomado} ya cubrió lo suyo. Faltan ${m(falta)}: ${m(falta/otros)} de cada uno de los otros ${otros}.`:`Whoever paid ${m(x.v)}${tomado} has covered their share. ${m(falta)} is left: ${m(falta/otros)} from each of the other ${otros}.`;
 if(mas<0)return es?`A cada persona le tocan ${m(c)}. Quien puso ${m(x.v)}${tomado} todavía debe ${m(-mas)}. En total faltan ${m(falta)}.`:`Each share is ${m(c)}. Whoever paid ${m(x.v)}${tomado} still owes ${m(-mas)}. In all, ${m(falta)} is left.`;
 const uno=otros===1;
 return es?`A cada persona le tocan ${m(c)}. Quien puso ${m(x.v)}${tomado} puso ${m(mas)} de más: ${uno?`la otra persona se los debe`:`los otros ${otros} se los deben, ${m(mas/otros)} cada uno`}. Si nadie más ha pagado, para completar la cuenta faltan ${m(falta)}${uno?'':`, ${m(falta/otros)} de cada uno de esos ${otros}`}.`:`Each share is ${m(c)}. Whoever paid ${m(x.v)}${tomado} paid ${m(mas)} extra: ${uno?'the other person owes them that':`the other ${otros} owe them that, ${m(mas/otros)} each`}. If nobody else has paid, ${m(falta)} is still needed to cover the bill${uno?'':`, ${m(falta/otros)} from each of those ${otros}`}.`;
}
const ANTICIPO=/\b(?:adelant\w*|anticipo|up ?front|deposit|down payment|in advance|prima|sena)\b/,PCT=/(\d{1,2}(?:[.,]\d)?) ?(?:%|por ?ciento|percent)/i,LE_DI=/\b(?:ya )?(?:l[eo]s? (?:di|pague|adelante|deposite|abone|pase)|me (?:dio|dieron|pago|pagaron|adelanto|adelantaron|deposito|abono|abonaron)|i(?:ve)? (?:already )?(?:paid|gave|sent)|(?:he|she|they)(?:ve)? (?:already )?(?:paid|gave|sent))\b/,FALTA=/\b(?:cuanto|how much|whats)\b.*\b(?:falta\w*|queda\w*|debo|deben?|resta|left|owe\w*|missing|remaining|completar)\b/;
/** A sum that was handed over: «me dio», «solo abonó», «me han pagado», «they only paid». */
const ENTREGADO=/\b(?:(?:me|le|nos) (?:(?:solo|solamente|apenas|nada mas|ya|ha|han|a) )*(?:dio|dieron|dado|di|pago|pagaron|pagado|pague|abono|abonaron|abonado|deposito|depositaron|depositado|deposite|adelanto|adelantaron|adelantado|adelante|paso|pasaron|pasado|pase|transfirio|transfirieron|transferido|entrego|entregaron|entregado)|(?:solo|solamente|apenas|nada mas|ya) (?:abono|abonaron|dio|dieron|pago|pagaron|deposito|depositaron)|(?:he|she|they|client)(?:ve|s)? (?:(?:has|have|only|just|already) )*(?:paid|gave|sent|deposited|transferred)|i(?:ve)? (?:(?:only|just|already) )*(?:got|received|paid|gave|sent)|(?:paid|gave|sent) (?:(?:me|us) )?(?:only|just)|(?:only|just) (?:paid|gave|sent|got))\b/;
const CIFRA_DESPUES='(?: \\w+){0,2} (?:[₡$] ?)?(?:\\d|medio\\b|mil\\b|un millon)';
/** With no «me» and no subject: «pagó 150 mil», «el cliente abonó». Read with its accents: «el pago», «cuánto pago» are not it. */
const EN_PASADO=/(?<![a-záéíóúñ])(?:pagó|abonó|depositó|transfirió|entregó|pagaron|abonaron|depositaron|transfirieron)(?![a-záéíóúñ])|^\s*(?:(?:el|la) (?:cliente|clienta|señora?|senora?|don|doña) )?(?:(?:solo|ya) )?(?:abono|deposito) [₡$]?\d/i;
const entregado=(x:string)=>ENTREGADO.test(plano(x))||EN_PASADO.test(x);
/** The sum they say is what is missing, or what went back, and not what was handed over: «me dio todo menos 150», «me debe 150». */
const NO_ES_LO_DADO=new RegExp(`\\b(?:de menos|de mas|menos|sin pagar|short|less|except|all but|descuento|rebaj\\w*|discount|vuelto|de vuelta|back|devolv\\w*|devolvi\\w*|(?:falt\\w*|debe\\w*|deben|debiendo|owes?)${CIFRA_DESPUES})\\b`);
/** «Piden la mitad de adelanto», «ya les di 150», «¿cuánto falta del adelanto y cuánto en total?»: two subtractions, both in sight. */
export function delAdelanto(texto:string,antes:readonly string[],l:L):string|null{
 const todos=[...antes.slice(-5),texto],p=todos.map(plano),t=p.at(-1)!,es=l==='es',dado=p.findLastIndex((x,i)=>(LE_DI.test(x)||entregado(todos[i]!))&&/\d|\bmil\b|\bmill/.test(x)&&!PCT.test(x));
 if(dado<1||!(dado===p.length-1||FALTA.test(t)&&dado>=p.length-3)||NO_ES_LO_DADO.test(p[dado]!))return null;
 /* A payment before this one: neither of the two is all that was paid. */if(p.slice(0,dado).some((x,i)=>(LE_DI.test(x)||entregado(todos[i]!))&&/\d/.test(x)&&!ANTICIPO.test(x)))return null;
 const pide=p.slice(0,dado).findLastIndex(x=>ANTICIPO.test(x)&&(PCT.test(x)||/\b(?:mitad|half)\b/.test(x)));if(pide<0||p.slice(pide+1,dado).some(x=>/\d/.test(x)))return null;
 const dol=todos.some(x=>/\$|\b(?:dolares|dollars|usd|bucks)\b/i.test(x));let T=0;
 for(const x of todos.slice(0,pide+1)){const ns=numerosDichos(x).filter(n=>(n.monto||dol&&!/^(?:un[oa]?|an?|one)$/i.test(x.slice(n.index,n.end).trim()))&&!/^\s*(?:%|por ?ciento|percent)/i.test(x.slice(n.end)));if(!ns.length)continue;if(T||ns.length!==1||ns[0]!.valores.length!==1||/\b(?:iva|tax|vat)\b/.test(plano(x)))return null;T=ns[0]!.valores[0]!;}
 const g=T?montoDe(todos[dado]!,dol,T):null;if(!g||g.v>=T)return null;
 const pct=PCT.exec(todos[pide]!),A=T*(pct?Number(pct[1]!.replace(',','.')):50)/100,m=(v:number)=>enCifras(dol?Math.round(v*100)/100:Math.round(v),dol,l),nota=g.tomado?es?`\nTomé ${g.v/1000} como ${m(g.v)}.`:`\nI took ${g.v/1000} as ${m(g.v)}.`:'';
 return `${g.v<A?es?`Del adelanto: ${m(A)} − ${m(g.v)} = ${m(A-g.v)} que faltan.`:`Of the advance: ${m(A)} − ${m(g.v)} = ${m(A-g.v)} left.`:es?`El adelanto de ${m(A)} ya está cubierto.`:`The advance of ${m(A)} is already covered.`}\n${es?`Del total: ${m(T)} − ${m(g.v)} = ${m(T-g.v)} que faltan.`:`Of the total: ${m(T)} − ${m(g.v)} = ${m(T-g.v)} left.`}${nota}`;
}

const PRECIO_DICHO=/\b(?:vale|valia|cuesta|costo|cobre|cobro|cobramos|cobra|quedamos|quedo en|precio|total|es de|son|vendi|costs?|charged?|agreed|price|is)\b/;
const HAY_OTRA_CUENTA=/\b(?:somos|entre \d+|cada|each|split|por (?:metro|hora|dia)|iva|tax|descuento|rebaj\w*|discount|mas|plus)\b|\d x \d/;
/**
 * «Me dio 150 mil nada más, ¿cuánto falta?»: what was handed over, against what was agreed (round 107, the model said that the 150 were what was missing).
 * Only with one sum of each, both clear. With no agreed sum anywhere in the chat, it is asked.
 */
export function loDadoContraLoPactado(texto:string,antes:readonly string[],dichos:readonly string[],l:L):string|null{
 const t=plano(texto),es=l==='es',p=antes.map(plano);
 if(!FALTA.test(t)&&!/\b(?:pendiente|saldo|balance|how much more)\b/.test(t))return null;
 const enEste=entregado(texto),dado=enEste?texto:!/\d/.test(t)&&entregado(antes.at(-1)??'')?antes.at(-1)!:null;
 if(!dado||!/\d|\bmil|\bmill/.test(plano(dado))||NO_ES_LO_DADO.test(plano(dado))||PCT.test(dado)||/\b(?:somos|entre \d+|split)\b/.test([...p,t].join(' . '))||dichos.some(d=>d.includes('÷')))return null;
 const adelanto=delAdelanto(texto,antes,l);if(adelanto)return adelanto;
 const previos=enEste?antes:antes.slice(0,-1),montos=(x:string)=>numerosDichos(x).filter(n=>!/^(?:un[oa]?|an?|one)$/i.test(x.slice(n.index,n.end).trim())&&!/^\s*(?:%|por ?ciento|percent|dias?\b|days?\b|metros?\b)/i.test(x.slice(n.end)));
 const dol=[...antes,texto].some(x=>/\$|\b(?:dolares|dollars|usd|bucks)\b/i.test(x)),suyos=montos(dado);if(suyos.length!==1||suyos[0]!.valores.length!==1)return null;
 const con=previos.filter(x=>montos(x).some(n=>n.monto||dol||n.valores[0]!>=1000)),m=(v:number)=>enCifras(dol?Math.round(v*100)/100:Math.round(v),dol,l);
 if(!con.length){
  const n=suyos[0]!,v=n.valores[0]!;if(!(n.monto||dol||v>=1000)||dichos.some(d=>/[₡$] ?\d/.test(d)))return null;
  return es?`¿Cuánto era lo acordado en total (o de adelanto)? A eso le resto los ${m(v)} ya pagados y le digo cuánto falta.`:`What was the agreed amount (the total or the deposit)? I will take off the ${m(v)} already paid and tell you what is left.`;
 }
 if(con.length!==1)return null;
 const de=montos(con[0]!),q=plano(con[0]!);if(de.length!==1||de[0]!.valores.length!==1||PCT.test(con[0]!)||HAY_OTRA_CUENTA.test(q)||entregado(con[0]!))return null;
 const P=de[0]!.valores[0]!,g=montoDe(dado,dol,P),anticipo=ANTICIPO.test(q);if(!g||g.v>P||!anticipo&&!PRECIO_DICHO.test(q))return null;
 const nota=g.tomado?es?`\nTomé ${g.v/1000} como ${m(g.v)}.`:`\nI took ${g.v/1000} as ${m(g.v)}.`:'',que=anticipo?es?'Del adelanto':'Of the advance':es?'Del total':'Of the total';
 if(g.v===P)return `${es?`${que}: ${m(P)}, ya está cubierto.`:`${que}: ${m(P)}, already covered.`}${nota}`;
 return `${que}: ${m(P)} − ${m(g.v)} = ${m(P-g.v)} ${es?'que faltan':'left'}.${nota}`;
}

/**
 * The balance of a chat that told the price, or the deposit, and what has been handed over (round 111: «$240, paid 100, sent 60 more» came out as $300, and
 * «the advance is 200, they gave 120» was added to the price). Each clause has one amount and says what it is; anything less clear is left to the others.
 */
const PIDE_SALDO=/^(?:(?:ok|bueno|y|and|so) )*(?:ahora|how much now|how much is it now|(?:del|en) total|(?:on |for )?the whole (?:job|thing))$/,PAGADO_SIN_ME=/\b(?:paid|sent|gave|deposited|transferred|pago|abono|deposito)\b/,PRECIO_O_TRABAJO=/\b(?:vale|cuesta|cobre|cobro|quedamos en|quedo en|precio|total|son|es de|era de|costs?|charged?|agreed on|price|job is)\b/;
const PIDE_PAPEL=/\b(?:cotiza\w*|quote|estimate|mensaje|message|carta|letter|recibo|receipt|factura|invoice|escrib\w*|haga\w*|make|write|send)\b/,OTRA_VEZ=/\b(?:otr[oa]s?|another|more|mas|again)\b/;
const OTRA_CUENTA=/\b(?:somos|entre \d+|cada|each|split|por (?:metro|hora|dia)|per|an hour|iva|vat|tax|descuento|rebaj\w*|discount|devolv\w*|devolvi\w*|refund\w*|vuelto|materiales aparte|cuotas?|semanal\w*|mensual\w*|weekly|monthly|me cobran|les? debo|le pague|i paid|i gave|i sent)\b|\d ?x ?\d/;
export function saldoDeLaCharla(texto:string,antes:readonly string[],l:L):string|null{
 const todos=[...antes.slice(-6),texto],t=plano(texto).replace(/[^a-z0-9ñ$₡%., ]+/g,'').replace(/[.?!]+$/,'').trim(),es=l==='es';
 const pide=FALTA.test(t)||PIDE_SALDO.test(t),paga=entregado(texto),juntos=!pide&&!paga&&!/\?/.test(texto)&&t.split(' ').length<=20&&!PIDE_PAPEL.test(t);
 if(!pide&&!paga&&!juntos)return null;
 const dol=todos.some(x=>/\$|\b(?:dolares|dollars|usd|bucks)\b/i.test(x));let precio=0,adelanto=0,desde=false;const dados:number[]=[];
/* The price and the deposit, only said: what is left after it, never the two added up. */
 for(const x of juntos?[texto]:todos)for(const c of x.split(/[,;?!¿¡](?!\d)\s*|(?<!\b(?:mr|mrs|ms|dr|sr|sra))\.(?!\d)\s*|\s(?:y|and|pero|but)\s(?!medio\b)/i)){
  const q=plano(c),ns=numerosDichos(c).filter(n=>!/^(?:un[oa]?|an?|one)$/i.test(c.slice(n.index,n.end).trim())&&!/^\s*(?:%|por ?ciento|percent|dias?\b|days?\b|metros?\b|anos?\b|years?\b|semanas?\b|weeks?\b)/i.test(c.slice(n.end)));
  if(!ns.length){if(desde&&OTRA_CUENTA.test(q))return null;continue;}
  if(ns.length!==1||ns[0]!.valores.length!==1||PCT.test(c)||OTRA_CUENTA.test(q)||NO_ES_LO_DADO.test(q))return null;
  const pago=entregado(c)||PAGADO_SIN_ME.test(q)&&desde;let v=ns[0]!.valores[0]!;
  if(!ns[0]!.monto&&!dol&&v<1000){if(!pago||(precio||adelanto)<10000)return null;v*=1000;}
  /* The same payment said again is not another one. */if(pago){if(dados.includes(v)&&!OTRA_VEZ.test(q))return null;dados.push(v);}else if(ANTICIPO.test(q)){if(adelanto&&adelanto!==v)return null;adelanto=v;}else if(PRECIO_O_TRABAJO.test(q)){if(precio&&precio!==v)return null;precio=v;}else return null;
  desde=true;
 }
 const dado=dados.reduce((a,b)=>a+b,0),m=(v:number)=>enCifras(dol?Math.round(v*100)/100:Math.round(v),dol,l);
 if(juntos)return precio&&adelanto&&!dados.length&&adelanto<precio&&!antes.some(x=>/\d/.test(x))?`Total: ${m(precio)}. ${es?'Adelanto':'Advance'}: ${m(adelanto)}. ${es?'Después del adelanto quedan':'Left after the advance'}: ${m(precio)} − ${m(adelanto)} = ${m(precio-adelanto)}.`:null;
 if(!pide&&dados.length<2)return null;
 if(!dados.length||!precio&&!adelanto||dado>(precio||adelanto)||precio&&adelanto>precio)return null;
 const menos=dados.map(m).join(' − '),una=(que:string,de:number)=>dado>=de?es?`${que}: ${m(de)}, ya está cubierto.`:`${que}: ${m(de)}, already covered.`:`${que}: ${m(de)} − ${menos} = ${m(de-dado)} ${es?'que faltan':'left'}.`;
 return [adelanto?una(es?'Del adelanto':'Of the advance',adelanto):'',precio?una(es?'Del total':'Of the total',precio):''].filter(Boolean).join('\n');
}
