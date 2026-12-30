import {deMas,type Papel} from '@/lib/asistente/solo-lo-dicho';
import {objetivoDe} from '@/lib/asistente/objetivo';

/**
 * A PAPER OF THE MODEL, WORD BY WORD (27-Dec-2026, round 94). The first check of modelo-primero.ts looked for the claims it knew: «baño» in the resume of who
 * cuts dogs' hair, «seria y cuidadosa con las plantas» of a gardener and «licencia vigente» went through. Here each word with content has to be theirs
 * (solo-lo-dicho.ts), of the same trade, or language that says nothing of anybody. In a resume and a letter for a job, any other word counts; in a letter or
 * a message, a whole clause without one word of theirs. What can be taken out without touching the grammar is; the rest is told to the model, once. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
const lista=(x:string)=>new Set(x.trim().split(/\s+/));
/** What a model writes around the facts, and no document of before did. It does not say how anybody is, what they did, or how something was left. */
const FORMULA=lista(`
 parte interesada interesado interesados solicitud extiende extiendo presente constancia constar efectos fines cedula convengan convenientes estime manifiesto firmo gusto alrededor calculo llegando modelo cambie corchetes hueco huecos conmigo tiempo similar similares hacerla hacerlo hacerme salida perfil experiencia experiencias formacion capacitacion conocimientos habilidades estudios referencias licencia licencias disponibilidad disponible formar parte completo completa version final listo lista copiar convenga convengan convenir indicaciones oficio propia propio propios actualidad vivido dirijo dirigimos anterior anteriores encargue encargo encargaba encargarse encargarme encargo ocupo ocupe ocupaba dedico dedique dedicado dedicada corresponda corresponde confirmar confirme confirmacion disposicion recomiendo recomendar recomendarla recomendarlo recomendamos recomendado conozco conoci conocemos cualquiera quisiera interes total ultimos ultimas primeros reciban cordial cordiales salga salgan lecciones cuidado independiente cuenta casa casas hogar lugar lugares mantenimiento tareas tarea datos personales vecino vecina residente actual necesito necesitamos solicito need requesting busco buscando hoy junto mujer hombre texto conto curriculum queda costa rica laboral objetivo motivo asunto comunicarse comunicarme llamarme escribirme ofrecerme postularme puesto atte hijas hijos familia sirva sirvase presente recibir recibirlos agradecere quedare estare estaremos avisare entrego entregare dejare dejo alquilo inmueble ubicado partir efecto ultimo dia sera
 statement declare declared state stated certify hereby signed signature address residence number whom concern concerns confirm confirmed recommend recommended recommending happy glad pleased meet talk answer include includes including services service training available availability experience experiences similar tasks skills studies education profile summary references trade based resident located currently independent independently freelance total roughly years known knew family home household whenever convenient further welcome share hire hiring hired future position note letter resume last week next looking duties role self
`);
/** Irregular verbs, and what is always true with the other. */
const TAMBIEN:readonly [RegExp,RegExp][]=[
 /* A permit to carry, in a resume, is of weapons. */[/\bportacion\b/,/^(?:armas?|porta\w*)$/],[/\b(?:vend\w*|sold|sell\w*)\b/,/^(?:ventas?|vend\w*|sales?|sold|sell\w*)$/],[/\bal dia\b|\bup to date\b|\bcurrent\b/,/^(?:vigentes?|current|valid)$/],[/\b(?:ven(?:ia|ian|ir|go)|vien\w*|vino|came|comes?|coming)\b/,/^(?:ven(?:ia|ir|go|ido)|vien\w*|vino|vinieron|came|comes?|coming|asist\w*|lleg\w*|visit\w*)$/],[/\b(?:vo?y|va|iba|fui|fue|went|goes)\b/,/^(?:iba|iban|fui|fue|asist\w*|went)$/],
 [/\b(?:empec\w*|empez\w*|empiez\w*|started|began)\b/,/^(?:comenc\w*|comenz\w*|inici\w*|started|began|begun)$/],[/\b(?:cook\w*|chef|cociner\w*|cocin\w*)\b/,/^(?:kitchens?|cocinas?|cook\w*|prepar\w*)$/],[/\b(?:bread|pan|panaderia|bakery|reposteria)\b/,/^(?:bak\w*|horne\w*)$/],[/\b(?:escuela|cole|colegio|school)\b/,/^(?:escolar(?:es)?)$/],
 [/\b(?:cos\w{1,4}|costur\w*|coser|sew\w*)\b/,/^(?:cos\w{1,4}|costur\w*|confec\w*|sew\w*|seamstress)$/],[/\b(?:canin\w*|perr\w*|dogs?)\b/,/^(?:canin\w*|perr\w*|dogs?|canine)$/],[/\bgat[oa]s?\b|\bcats?\b/,/^(?:felin\w*|gat[oa]s?|cats?)$/],
 [/\b(?:nan\w{1,2}|niner\w*|cuid\w*|nanny|babysit\w*|took care|looked after)\b/,/^(?:cuid\w*|cared|caring|care|looked)$/],[/\b(?:maneja|manejo|manejaba|chofer|trailer|drives?|drove|driver)\b/,/^(?:conduc\w*|conductor\w*|chofer\w*|driv\w*|drove)$/],
 [/\b(?:no hay|sin|corta\w*|quit\w*|no water)\b/,/^(?:suspen\w*|servicio|interrup\w*|habra)$/],[/\b(?:clases?|kinder|escuela|class(?:es)?|school)\b/,/^(?:lecciones|clases|centro|educativo|padres|madres|estudiantes|alumnos|parents|students)$/],
 [/\b(?:mi|my) \w+|\b(?:apartamento|casa|apartment|house)\b/,/^(?:vivienda|propiedad|property|residencia|residence)$/],[/\b(?:regres\w*|vuelv\w*|volv\w*|hasta|back|until)\b/,/^(?:reanud\w*|retom\w*|regres\w*|resume\w*)$/],[/\b(?:me voy|irme|mud\w*|leaving|moving)\b/,/^(?:dejar\w*|traslad\w*|mud\w*|desocup\w*|entreg\w*|move\w*|vacat\w*|leav\w*)$/],
 /* What a letter asks for, in other words (round 100): «más plazo» lost its «mayor», and asked the bank for «un plazo». */[/\b(?:mas (?:plazo|tiempo|meses|despacio)|alarg\w*|ampli\w*|extend\w*|extension|longer|more time|extra time)\b/,/^(?:mayor(?:es)?|mas|ampli\w*|extend\w*|extens\w*|prorrog\w*|alarg\w*|adicional(?:es)?|longer|more|extra|additional)$/],
 [/\b(?:me |nos |que )?(?:rebaj\w*|baj(?:en|e|ar|aron|o)|reduj\w*|reduzc\w*|reduc\w*|recort\w*|cut|lower\w*)\b/,/^(?:rebaj\w*|reduc\w*|reduj\w*|reduzc\w*|baj\w*|dismin\w*|menor(?:es)?|cut|lower\w*)$/],
 [/\b(?:prestamo|credito|cuotas?|tarjeta|hipoteca|mensualidad|deuda|loan|mortgage|installments?|tuition|pagar\w*|pay)\b/,/^(?:pag(?:ar|arlo|arla|os?)|cuotas?|loan|payments?|pay|paying|repay\w*)$/],
 [/\b(?:dentistas?|dental|odontolog\w*|dentists?|veterinari\w*|vet|doctor\w*|medic\w*)\b/,/^(?:consultorios?|clinicas?|dental(?:es)?|office|practice|clinics?|veterinari\w*)$/],
 /* «I, [name], of truck [plate]»: whoever lends it is its owner. */[/\b(?:prest(?:e|o|amos|ado)|lent|lend\w*|loaned) (?:\w+ ){0,2}|\b(?:mi|my) \w+/,/^(?:owner|duen[oa]|propietari[oa])$/],
 [/\b(?:depositos?|deposit|alquil\w*|rent|landlord|duen[oa] de (?:la )?casa)\b/,/^(?:entreg\w*|devol\w*|devuel\w*|alquil\w*|rent\w*|deposit\w*)$/]];
/** Said by them with another word. */
export const conOtraPalabra=(w:string,dicho:string):boolean=>TAMBIEN.some(([si,y])=>y.test(w)&&si.test(dicho));
const CONTENIDO=/[a-zñ][a-z0-9ñ]{2,}/g;
/** Of the same trade as something they said, by the catalogue: «costurera», of who sews. */
const OFICIOS=new Map<string,string|null>();
const oficioDe=(w:string,l:L):string|null=>{const k=`${l}${w}`;let v=OFICIOS.get(k);if(v===undefined){v=objetivoDe(w,l)?.etiqueta.es??null;if(OFICIOS.size>4000)OFICIOS.clear();OFICIOS.set(k,v);}return v;};
const esperaOficio=/(?:er[oa]s?|or[ae]?s?|istas?|er|ist|ia|eria|cion|ing|ura)$/;
/** The words of `x` that they did not say, in any way. */
export function palabrasDeMas(x:string,suyo:readonly string[],papel:Papel,l:L):string[]{
 const f=llano(suyo.join(' . ')),suyas=[...new Set(f.match(CONTENIDO)??[])];
 return [...new Set(deMas(x,suyo,papel))].filter(w=>/^[a-zñ][a-z0-9ñ]+$/.test(w)&&!FORMULA.has(w)&&!TAMBIEN.some(([si,y])=>y.test(w)&&si.test(f))&&!(esperaOficio.test(w)&&suyas.length<=80&&(o=>!!o&&suyas.some(s=>s.length>3&&oficioDe(s,l)===o))(oficioDe(w,l))));
}
/** Without the blanks, and without what only leads to one: «atendí [a quién]» says nothing yet. */
const cuerpo=(x:string)=>x.replace(/(?:\p{L}+ ){0,2}\[[^\]]*\]/gu,' ');
/** Thanks, a greeting, a request: they claim nothing. */
const CORTESIA=/^\s*(?:(?:les?|se|de antemano|desde ya|y|and) )*(?:agrade\w*|gracias|quedo|quedamos|espero|esperamos|estimad\w*|atentamente|saludos|reciban?|cualquier|con (?:mucho )?gusto|favor|por favor|si (?:tiene|necesita|desea)\w*|me (?:avis\w*|dic\w*|dig\w*|escrib\w*|llam\w*|cuent\w*)(?=(?: y .{0,3})?[.!]*$)|puede\w* (?:llamar|escribir|confirmar|contactar|comunicar)\w*|please|thank\w*|dear|sincerely|regards|best|if you|feel free|i(?: a|')?m happy|i(?: woul|')d be|you can (?:call|reach|contact)|let me know)\b/;
/** What the clause says: [with a word of theirs, words that nobody said]. */
const clausulas=(x:string)=>cuerpo(x).split(/[,;:()]| (?:y|e|and|but|pero|ya que|porque|because|which|donde|where) /).map(y=>y.trim()).filter(Boolean);
/** «Para la patente», and it writes «la patente de licores»: which one it is, only they know. */
const TRAMITE=/\b(?:patente|permiso|tramite|gestion|beca|permit|procedure|application|scholarship)s?(?=((?: (?:de|del|para|la|el|los|las|of|for|the|a))* [a-zñ]{4,}(?: (?:de|del|la|el|los|las|y) (?:[a-zñ]{2,3} )?[a-zñ]{4,})*))/g;
export function noDicho(x:string,suyo:readonly string[],papel:Papel,l:L):string[]{
 const y=cuerpo(x);if(papel!=='escrito')return CORTESIA.test(llano(y))?[]:palabrasDeMas(y,suyo,papel,l);
 const f=llano(suyo.join(' . '));return clausulas(x).flatMap(c=>{const t=llano(c);if(CORTESIA.test(t))return [];const mal=palabrasDeMas(c,suyo,papel,l);if(!mal.length)return [];const cual=[...t.matchAll(TRAMITE)].flatMap(m=>m[1]!.match(CONTENIDO)??[]).filter(w=>mal.includes(w));if(cual.length)return [...new Set(cual)];
  /* A clause with something of theirs is their fact told with other words; one with nothing of theirs is new. */const suya=(t.match(CONTENIDO)??[]).some(w=>w.length>3&&!mal.includes(w)&&!FORMULA.has(w)&&new RegExp(`\\b${w.slice(0,Math.max(4,w.length-2))}`).test(f)),propias=new Set((t.match(CONTENIDO)??[]).filter(w=>w.length>3&&!mal.includes(w)&&!FORMULA.has(w)&&new RegExp(`\\b${w.slice(0,Math.max(4,w.length-2))}`).test(f))).size;
  /* «No tengo nada que objetar sobre su comportamiento como inquilina»: one word of theirs does not make it theirs. */return suya&&!(mal.length>=2&&mal.length>propias)?[]:mal;});
}
/** «Licencia vigente», «corte, baño y cejas»: the word goes out and the sentence stays well written. What cannot be cut so is left as it is. */
export function sinPalabras(x:string,mal:readonly string[]):string{
 const malas=new Set(mal),esMala=(w:string)=>malas.has(llano(w));let t=x;
 t=t.replace(/(?<=(?:^|[\s,])(?:con|tengo|cuento con|mi|la|el|una?|de|y|with|my|a|have) (?:\p{L}+ (?:de |y |para )?){0,4}?\p{L}+) (\p{L}+)(?=\s*(?:[.,;]|$|\n| (?:y|and|para|for) ))/giu,(todo,w:string)=>esMala(w)&&/(?:nte|ntes|ada|ado|adas|ados|ida|ido|idas|idos|al|ales|ble|bles|iva|ivo|ivas|ivos|osa|oso|osas|osos)$/.test(llano(w))?'':todo);
 /* A list: each thing in it stands alone. */t=t.split('\n').map(r=>{const fin=/[.\s]*$/.exec(r)![0],s=r.slice(0,r.length-fin.length),cab=/^[^:]{2,30}: /.exec(s)?.[0]??'',items=s.slice(cab.length).split(/, | (?:y|e|and) /);if(items.length<2||items.some(i=>i.split(' ').length>3||/\d|\[/.test(i)))return r;const queda=items.filter(i=>!i.split(' ').some(esMala));if(!queda.length||queda.length===items.length)return r;const y=/ and /.test(s)?' and ':' y ',texto=queda.length>1?`${queda.slice(0,-1).join(', ')}${y}${queda.at(-1)}`:queda[0]!;return `${cab}${cab?texto:texto.replace(/^\p{Ll}/u,z=>z.toUpperCase())}${fin}`;}).join('\n');
 return t;
}
/** «[Lo que hace: baño, corte, razas]»: a blank says what goes in it. Its examples came out as facts in the next version. */
const ELOGIO=/\b(?:puntual\w*|responsab\w*|cuidados\w*|honest\w*|honrad\w*|amable\w*|confiab\w*|trabajador\w*|ordenad\w*|punctual\w*|careful|reliab\w*|trustworth\w*|friendly|hard-?working|kind)\b/;
export const sinEjemplos=(t:string):string=>t.replace(/\[([^\][:]{3,60}?)(?::[^\][]*|,? (?:por ejemplo|for example|such as|e\.g\.)[^\][]*|,? (?:como|like)[^\][]*[,/][^\][]*)\]/gi,(todo,a:string)=>/\d\s*$/.test(a)?todo:`[${a.trim()}]`)
 /* «She is [punctual and careful]»: the praise is theirs to give. */.replace(/\[([^\][]{3,90})\]/g,(todo,a:string)=>ELOGIO.test(llano(a))&&!/\b(?:que|what|how|como)\b/.test(llano(a))?/\b(?:and|only|if|careful|reliable|punctual)\b/.test(a)?'[in your words, how they work]':'[en sus palabras, cómo trabaja]':todo);
/** What the correction did not take out: the clauses that hold it go, and the rest of the sentence stays. null = nothing worth reading is left. */
export function sinClausulas(todo:string,mal:readonly string[]):string|null{
 /* A blank with a comma inside is one piece. */const hs:string[]=[],x=todo.replace(/\[[^\]]*\]/g,h=>`\u0005${hs.push(h)-1}\u0006`);const malas=new Set(mal),fin=/[.!\s]*$/.exec(x)![0],xs=x.slice(0,x.length-fin.length).split(/((?:, | y | e | and |; |: |, y |, and ))/),out:string[]=[];
 for(let i=0;i<xs.length;i+=2){if(llano(xs[i]!).split(/[^a-z0-9ñ]+/).some(w=>malas.has(w))){/* «… y acordar el día y la hora»: what hung from it goes too. */while(/^ (?:y|e|and) $/.test(xs[i+1]??'')&&/^(?:el|la|los|las|su|sus|the|your)(?: \p{L}+){1,2}$/iu.test(xs[i+2]??''))i+=2;continue;}if(out.length)out.push(xs[i-1]!);out.push(xs[i]!);}
 const t=out.join('').trim();return t.split(/\s+/).length>=3&&t!==x?`${t.replace(/^\p{Ll}/u,y=>y.toUpperCase())}${fin}`.replace(/\u0005(\d+)\u0006/g,(_,i:string)=>hs[Number(i)]!):null;
}
