import {ACLARACIONES} from '@/lib/asistente/categoria';
import {nombreDe} from '@/lib/asistente/cabe';
import type {Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';
import {certezaDe,objetivoDe,palabrasDe,raizDe} from '@/lib/asistente/objetivo';
import {pidePrecio} from '@/lib/asistente/limites';
import {leerEstado} from '@/lib/asistente/ya-lo-hizo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';

/**
 * WHAT IN THE MESSAGE NAMES THAT NEED (25-Dec-2026, round 47). cabe.ts turns down what is known not to fit; here the burden is the other way: a
 * list, a price or «are you looking for…?» only goes out when the person said a thing, an action or a symptom that somebody works on. A message
 * made only of words about the site, the account, people, money, time or talking («el correo ya está en uso», «who do i call», «un tipo me pidió
 * 50 mil y desapareció») names none, whatever category the model puts to it.
 *   'suya': a word of the message is one of the words of that category (its name, its keywords, the sayings).
 *   'algo': it names something, though not with a word of the category: «me sale el agua café», «mi perro no come».
 *   null: nothing.
 * It says nothing of whether the category is right. Pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const palabras=(x:string)=>new Set(x.split(/\s+/).filter(Boolean));
/** Whole words that say nothing of what is needed. */
const VACIAS=palabras(`
 sin querer quiero quiere quieren quisiera quieres nadie empiezo han sido ser soy eres somos son estoy todas todos todo toda tan tanto tal vez solo sola solos mientras hacia segun sobre tras cuyo si te tu tus un una uno unas unos usted ustedes va vamos van voy y ya yo se sea ser sera seria su sus
 a al algo alguien algun alguna alguno algunas algunos alla alli ahi ahora ahorita ante antes apenas aqui asi aun aunque ay aca bien bueno buena buenas buenos cada casi cierto claro como con contra cosa cosas cual cuales cualquier cuando cuanta cuantas cuanto cuantos de del demas dentro desde despues detras diay donde dos durante e el ella ellas ellos en entonces entre era eran es esa esas ese eso esos esta estaba estaban estamos estan estar estas este esto estos estoy fue fueron ha habia hace hacen hacer hago hay han hasta he hola hoy igual iba ir la las le les lo los luego mae mal mala malo mas me mejor menos mi mia mio mis misma mismo mucha muchas mucho muchos muy nada nadie ni ningun ninguna ninguno no nos nosotros nuestra nuestro nunca o oiga ok okey otra otras otro otros para parece parte pero poco poca por porque pues puede pueden puedo podria podemos primer primera primero propio q que quede quedo quien quienes quiere quieren quiero quisiera sabe saben se sea segundo segun seguro sera seria ser si sido siempre sigue sin sino sobre solo sola son soy su sus tal tambien tampoco tan tanto te tengo tenemos tenia tercero tiene tienen toda todas todavia todo todos tras tres tu u un una unas uno unos usa usar uso usted ustedes va van varias varios vamos ve veces ver vez voy vos y ya yo
 mil millon millones numero numerito numeros cien
 ocupo ocupa ocupamos ocuparia necesito necesita necesitamos busco busca buscamos buscando ando queria favor porfa porfavor gracias disculpe perdon saludos
 am an and any anybody anyone anything are as at be because been before being but by can cant could did didnt do does doesnt doing done dont down each else even ever every everyone everything few for from get gets getting give go goes going gonna gone got had has hasnt have havent he hello her here hers hes hey hi him his how i id if ill im in into is isnt it its itll ive just keep kind know later let lets like lot lots made make makes many may maybe me might mine more most much must my myself need needs neither never new next nice no nobody none not nothing now of off oh ok okay on once one ones only or other others our out over own please really right said same say says see seem seems she shes should so some somebody someone something sometimes soon still stuff such sure take takes thank thanks that thats the their them then there theres these they theyre thing things think this those though through to too tried try trying two three under until up upon us use used using very want wanted wants was wasnt way we well went were werent what whats when where which while who whom whos whose why will with without wont would wouldnt wrong yes yet you your youre yours
 good bad better best great sorry actually already also always again ago after all almost along another around away back both
 first second third last big small long short able about above
`);
/** What is not work for somebody: the site and the account, people, talking, money, time, how it went. `x*`: also with another ending. */
const DE_OTRO_TEMA=new RegExp(`^(?:${`
 plan planes plans premium membres* suscrip* subscri* empresa empresas employer* empleador* patron patrono
 contratacr contrata pagina paginas sitio sitios site sites app apps aplicacion* website web platform plataforma asistente assistant bot chat
 cuenta cuentas account* usuari* user users username perfil* profile* registr* regist* sign signup signed login log logged sesion session clave claves contrasen* password* codig* code codes verific* verif* confirm* correo correos correito* email* mail mails gmail hotmail spam bandeja inbox notific* avis* arrepent* arrepient* regret* alert* link* enlace* boton* button* pantalla* formulario* form forms
 solicitud* solisitud* request* publiq* publica* publico publican public post posts posted posting anuncio* anuncie propuest* proposal* oferta* offer* resena* review* calific* estrella* star stars rating* sello badge check mark favorit* categoria* category lista listas list listed listing* opcion* option*
 pid* di dimos dio dan nota notas consulta english ingles saca* saco saque saquen sacar meto meter ponerle ponerlo hacerlo hacerla hubiera whatever posicion mio mios pretty digame digan digam* venir viene vienen worry thing mil idioma
 tipo tipa tipos guy guys man men woman women person persona* people gente senor senora senores muchach* mae maes hombre mujer client* customer* profesional* professional* pro pros dueno duena owner companer* amig* friend* vecin* neighbor* equipo team soporte support
 llam* call calls called calling escrib* escri* write writes writing wrote written contest* respond* respuest* answer* reply replies replied hablar hablo habla hable hablan hable talk* speak* tell told says said dij* dic* decir* digo diga pregunt* ask asks asked asking mensaj* messag* text texts texted texting whats whatsapp wasap contact* report* denunci* quej* complain* telefono* phone* celular cel numero* number* conversa* mando manda mandar mandan mande mandaron envio envia enviar envian enviaron send sent sending receiv* recib* llego llega llegan llegar llegue llegaron arriv* come comes coming came
 desaparec* disappear* vanish* aparec* aparez* appear* show* salio sale salen salir salgo salga salgan encontr* encuentr* find found look looks mostr* muestr* mirar veo vea vean vio vieron leer leyo leyeron read
 borr* elimin* delet* remov* quitar quito quite quiten quitarlo quitarla cancel* cerrar cerre cierro cierre close closed closes cambi* chang* edit* correg* corrij* corrig* equivoc* equivoq* ekivoc* ekivok* mistake* actualiz* updat* agreg* add added pongo pone poner ponga puse puso put puts subi subir subo suben upload* descarg* download* recuper* recover* volver vuelvo vuelve volvio deshac* undo switch* guard* save saved saving empez* empie* start* termin* finish* sirve sirven funcion* work works working worked pude pudo dejo deja dejar dejaron dejan haga hagan haria hizo hicieron hecho hecha hechos pasa pasar paso paso pase pasaron happen* quedan quedar quedo queda esperar espero espera esperando wait waiting waited saber entend* entiend* understand* explain* explic* ayud* help* sirv* acept* accept* escoj* escog* elij* eleg* choose chose choosing pick picked decid* prefer* prefier* gust* love interes*
 pago pagar pague paga pagan pagos pagado paid pay paying payment* plata dinero money deposit* adelant* anticip* sinpe tarjeta card cobr* charg* cost costs costo costos cuesta cuestan precio* price* expensive cheap* barat* caro cara* gratis free gratuit* vale valor fee fees comision commission devuel* devolv* refund* estaf* scam* robo robaron robar roba stole steal* fraud* engan* timar* timo real legit confi* trust* safe seguro segura garant* guarant* normal pesos colones dolar* dollar* mil
 dia dias day days today ayer yesterday tomorrow manana noche night tarde morning afternoon evening semana* week* mes meses month* ano anos year* hora horas hour* minut* rato pronto rapid* quick* fast urgen* lunes martes miercoles jueves viernes sabado* domingo* monday tuesday wednesday thursday friday saturday sunday dura duran durar tarda tardan tiempo time enero febrero marzo abril mayo junio julio agosto setiembre septiembre octubre noviembre diciembre
 lugar lugares zona zonas area areas place places cerca near lejos far closer provincia* canton* distrito* centro province vivo vivimos vive live lives living costa rica
 problem* error raro weird strange grande grandes chiquit* pequen* muchisim* total exact* perfect* idea razon reason forma manera caso dato datos data info informacion information nombre nombres name names apellido* direccion address foto photo picture letra
 trabajo trabajos trabajar trabaja trabajan job jobs empleo* vacante* brete* puesto* experien* curricul* cv resume postul* aplico aplicar aplique apply applied applying application* entrevist* interview* sueldo* salari* salary wage*
`.trim().split(/\s+/).map(x=>x.endsWith('*')?`${x.slice(0,-1)}\\w*`:x).join('|')}|\\d.*)$`);
/** The words that name something, without the place. */
export function loNombrado(text:string):string[]{
 const z=lugarEnFrase(text),t=z?` ${fold(text)} `.replace(` ${z.frase} `,' '):fold(text);
 return t.split(' ').filter(w=>w.length>1&&!VACIAS.has(w)&&!DE_OTRO_TEMA.test(w));
}
/** What is said of the site or of an account: with one of these, the thing named has to be of the category itself. */
const DEL_SITIO=/\b(?:contratacr|(?:la|esta|su|de) pagina|cuentas?|accounts?|usuario|username|perfil(?:es)?|profiles?|clave|contrasen\w*|passwords?|codigos?|codes?|resenas?|reviews?|favorit\w*|solicitud\w*|notificac\w*|notifications?|registr(?:o|ado|ada|arme|arse|e)|inscribirme|sign(?:ed)? (?:up|in)|log(?:ged)? ?(?:in|out)|sesion|borrar todo|delete everything)\b/;
const vocabulario=new Map<string,{de:Set<string>;v:Set<string>}>();
/** The roots of every word that category is known by. */
function suyas(cat:string):Set<string>{
 const de=palabrasDe(cat),ya=vocabulario.get(cat);if(ya?.de===de)return ya.v;
 const v=new Set(de);for(const w of fold(`${cat} ${ACLARACIONES[cat]??''}`).split(' '))if(w.length>3)v.add(raizDe(w));
 vocabulario.set(cat,{de,v});return v;
}
/** Talking to somebody, paying or typing: «con quien hablo» names no speech therapy, «me equivoqué en el teléfono» no repair. */
const TRATO=/\b(?:hablo|hablar|llamo|llamar|pago|pagar|digo|escribo|equivoq\w*|puse|avisan?|talk|speak|call|pay)\b/;
const SE_CONTRATA=/\b(?:ocup(?:o|amos)|necesit(?:o|amos)|busc(?:o|amos)|alguien q(?:ue)?|(?:i|we) need|looking for|someone to)\b/;
export type Evidencia='suya'|'algo'|null;
/** `cat`: the Spanish name of the category (cabe.ts, nombreDe). */
export function evidenciaDe(cat:string,text:string,l:'es'|'en'):Evidencia{
 if(certezaDe(text,l)==='segura'&&(!TRATO.test(fold(text))||loNombrado(text).length>0||SE_CONTRATA.test(fold(text)))&&nombreDe(objetivoDe(text,l)?.etiqueta.es??'')===cat)return 'suya';
 // Somebody is asked for, and the rules read that: «someone to make me a password manager app».
 if(SE_CONTRATA.test(fold(text))&&nombreDe(objetivoDe(text,l)?.etiqueta.es??'')===cat)return 'suya';
 const v=suyas(cat),dice=loNombrado(text),z=lugarEnFrase(text);
 // «Comprar flores»: a word that is also the name of a place.
 if(z&&z.frase.split(' ').some(w=>!VACIAS.has(w)&&!DE_OTRO_TEMA.test(w)&&v.has(raizDe(w))))return 'suya';
 if(!dice.length)return null;
 return dice.some(w=>v.has(raizDe(w)))?'suya':DEL_SITIO.test(fold(text))?null:'algo';
}
/** Who works with computers, sites and accounts: what the site itself is made of. */
const TECNOLOGIA=/^(?:ti|servicios de ti|consultoria ti|soporte tecnico|desarrollo (?:web|de apps.*|de software)|programacion|ciberseguridad|redes e internet|redes informaticas|diseno web|licencias de software|reparacion de (?:computadoras|celulares)|marketing digital|redes sociales)$/;
const TRATA_DEL_SITIO=(x:string)=>DEL_SITIO.test(fold(x))||(e=>!!e&&e.estado!=='quiere')(leerEstado(x));
/** The post office, not somebody's email. */
const OFICINA_DE_CORREOS=/\b(?:correos|oficina|sucursal|paquetes?|cartas?|encomiendas?|estampillas?|apartado|casillero|post office|post|mail (?:a|my|this)|package|parcel|letter|stamps?)\b/;
/** With their account, their page or anything of the site in the talk, that trade needs to be asked for by its word: «ya lo guardé dos veces» is about the page. */
const dejaTecnologia=(cat:string,text:string,antes:readonly string[],l:'es'|'en',abierto=false)=>!TECNOLOGIA.test(fold(cat))||!abierto&&![...antes.slice(-4),text].some(TRATA_DEL_SITIO)||(PIDE.test(fold(text))||SE_CONTRATA.test(fold(text)))&&evidenciaDe(cat,text,l)==='suya'||antes.slice(-4).some(x=>SE_CONTRATA.test(fold(x))&&evidenciaDe(cat,x,l)==='suya');
/** Whether this message, or the need the chat comes with, names it. A message that names nothing («en Heredia», «quién lo hace») is about the last one that did. */
export function nombraEso(que:string,text:string,antes:readonly string[],l:'es'|'en'):boolean{
 const cat=nombreDe(que);if(!dejaTecnologia(cat,text,antes,l)||fold(cat)==='correos'&&!OFICINA_DE_CORREOS.test([text,...antes.slice(-2)].map(fold).join(' ')))return false;
 if(evidenciaDe(cat,text,l))return true;
 if(DEL_SITIO.test(fold(text)))return false;
 // «Just find me one in Santa Ana»: the one of before, though something of the site was said in between.
 if(PIDE.test(fold(text))&&antes.slice(-4).some(x=>evidenciaDe(cat,x,l)))return true;
 const suya=antes.slice(-4).findLast(x=>loNombrado(x).length>0||DEL_SITIO.test(fold(x)));
 return !!suya&&evidenciaDe(cat,suya,l)!==null;
}
const nombraTrasElSitio=(que:string,text:string,antes:readonly string[],l:'es'|'en')=>dejaTecnologia(nombreDe(que),text,antes,l,true)&&(evidenciaDe(nombreDe(que),text,l)==='suya'||/* After the site, «is there», «where» or «also» ask for nobody: it takes «I need», «I am looking for». */(SE_CONTRATA.test(fold(text))||/\b(?:show me|muestr\w*|otr[oa]s|others?|mas opciones|more options)\b/.test(fold(text)))&&nombraEso(que,text,antes,l));
/** They ask for somebody or for something more. */
const PIDE=/\b(?:busc(?:o|amos|ando|a|ame|ueme)|ocup(?:o|amos|aria)|necesit(?:o|amos|aria)|quier(?:o|emos)|quisiera|tambien|ademas|aparte|de paso|otra cosa|(?:mejor|entonces|ahora|digo) (?:un[oa]?|el|la|alguien)|hay (?:un|una|algun|alguna|alguien|quien)|quien(?:es)?|alguien|donde|need|want|looking for|find|also|as well|another thing|instead|forget|who|anyone|someone|somebody|where|what about|how about|is there|are there)\b/;
const PIDE_ALGO=/\b(?:comprar|busco|ocupo|necesito|(?:un )?lugar (?:para|donde)|quien (?:me )?\w+|buy|looking for|i need|a place (?:to|for)|someone to|(?:o|or) (?:al menos|por lo menos|at least))\b/;
/** With a need open, another category needs a word of its own that the open one does not have («son 2 perros, uno es bravo» is still who looks after them), or to be asked for. */
export function esOtraNecesidad(que:string,actual:string,text:string,l:'es'|'en'):boolean{
 const cat=nombreDe(que),abierta=nombreDe(actual);if(cat===abierta)return true;
 const e=evidenciaDe(cat,text,l);if(!e)return false;
 if(PIDE.test(fold(text)))return true;
 // Its own name counts though the open one is also told with it: «cualquier restaurante», after «restaurante de mariscos».
 const v=suyas(cat),a=suyas(abierta),de=(x:string,r:string)=>fold(x).split(' ').some(w=>w.length>3&&r.length>3&&(raizDe(w).startsWith(r)||r.startsWith(raizDe(w))));
 return loNombrado(text).some(w=>{const r=raizDe(w);return v.has(r)&&(!a.has(r)||de(cat,r)&&!de(abierta,r));});
}
/** «How do I call the first one»: that one of the list. */
const DE_UNO=/\b(?:llam\w*|escrib\w*|contact\w*|call|text|reach|message)\b.{0,16}\b(primer|segund|tercer|first|second|third)/;
/** What was decided, without the categories that nothing names. 'nada': it was about a category and none has evidence. */
/** `delSitio`: the last answer was about the site or their account. Then something loosely named is not a search: it takes a word of the category, or asking for somebody. */
export function conEvidencia(a:Accion|null,m:Memoria|null,text:string,antes:readonly string[],l:'es'|'en',delSitio=false):Accion|null|'nada'{
 if(!a)return a;
 const abierta=m?.tool==='buscar_opciones'?m.input.que??'':'';
 /** «How much for the hemming again»: a need they already named for certain, and this message names something. */
 const deAntes=(que:string)=>loNombrado(text).length>0&&antes.some(x=>certezaDe(x,l)==='segura'&&nombreDe(objetivoDe(x,l)?.etiqueta.es??'')===nombreDe(que));
 const vale=(que:string)=>!nombreDe(que)||(abierta?esOtraNecesidad(que,abierta,text,l)||deAntes(que):delSitio?nombraTrasElSitio(que,text,antes,l):nombraEso(que,text,antes,l));
 const sigue=():Accion|'nada'=>{const lugar=lugarEnFrase(text)?.lugar.etiqueta;const uno=DE_UNO.exec(fold(text));return !abierta?'nada':uno&&m?.items.length?{a:'detalle',n:1+['primer','segund','tercer','first','second','third'].indexOf(uno[1]!)%3,tema:'telefono'}:pidePrecio(text)?{a:'precio'}:lugar?{a:'buscar',servicio:'',lugar}:{a:'dato'};};
 if(a.a==='buscar')return !a.servicio||a.otra||a.repite||vale(a.servicio)?a:sigue();
 if(a.a==='precio')return !a.servicio||vale(a.servicio)?a:abierta?{...a,servicio:''}:'nada';
 if(a.a==='duda')return vale(a.que)?a:sigue();
 // The open one is no option by itself: they already have its list.
 if(a.a==='entre'){const cuales=a.cuales.filter(x=>vale(x)||!!abierta&&[text,antes.at(-1)??''].some(t=>evidenciaDe(nombreDe(x),t,l)==='suya'));if(!abierta&&cuales.length===1&&a.cuales.length>1)return {a:'duda',que:cuales[0]!};if(cuales.some(x=>!abierta||nombreDe(x)!==nombreDe(abierta)))return {...a,cuales};return abierta&&PIDE_ALGO.test(fold(text))&&loNombrado(text).length?a:sigue();}
 return a;
}
