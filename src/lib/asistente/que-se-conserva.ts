import {certezaDe,esUnaClaseDe,loQueQueda,objetivoDe} from '@/lib/asistente/objetivo';
import {pidePrecio} from '@/lib/asistente/limites';
import {hayNegocio} from '@/lib/asistente/para-un-negocio';
import {esNombreDeLugar,lugarDe,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {temaDeFicha} from '@/lib/asistente/tools/general/ver_ficha';
import {etapas,nombrada} from '@/lib/asistente/volver';
import {pideQuienLoHaga} from '@/lib/asistente/quien-lo-hace';
import type {Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';

/**
 * WHAT IS KEPT OF THE TURN BEFORE (25-Dec-2026, round 42). The one place that decides it. A message after a list is read by its parts: the
 * words that only join it to what came before, a place, and a need. Then:
 *   only a place            → the same need, there
 *   a need that is asked for → that need, in the place it says or in the one already said
 *   a need of before, named  → that one again, with the new place if there is one
 *   the last need, for theirs or as a fixed job → their business, or the form of the job
 *   something about the need → kept as a detail (continuar.ts)
 * The words are looked up one by one, in any order: there is no rule per sentence. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const palabras=(x:string)=>new Set(x.split(/\s+/));
/** Past this a message tells more than what changes, and is read whole by the rest. */
const CORTO=160;
/** They join the message to the one before and ask for nothing. */
const UNE=palabras('y e o u no si ok okay oki bueno pero mejor bien ahora tambien ademas aparte entonces digo perdon perdone disculpe sorry actually also and but or well wait instead then now oh ah ay uy mae diay sino hey oiga oigan mmm hmm yes yeah please porfa rather maybe nah listo dele gracias thanks great perfecto luego despues');
const UNE_VARIAS=/^(?:mas bien|de paso|es que|la verdad|eso si|por cierto|by the way|(?:lo )?que (?:yo )?(?:en realidad )?(?:ocupo|necesito|quiero|busco|ocupaba|queria|buscaba) (?:en realidad )?(?:es|era)(?: a)?|what i (?:really |actually )?(?:need|want|meant|needed|wanted) (?:is|was)|i mean|i meant|quise decir|quiero decir|me refiero a|(?:me )?equivoque|my bad|voy a ocupar|como) /;
/** Around a place, they change nothing of what is looked for. */
const RODEA=palabras('en por para de del a al el la los las lo que es era sea seria esta estan queda quede este hay hubiera habra tiene tienen tendra tendran cerca zona zonas lado parte partes area canton distrito provincia barrio centro pueblo solo solamente nada donde todo toda todos entero entera cualquier alrededores igual quien quienes alguien alguno alguna algo uno una un unos busque busqueme busquen muestreme deme digame vea ver ponga cambie cambielo prefiero quiero quisiera busco ocupo me mi mude mudamos nos vivo vivimos estoy estamos vive ando seria sirve sirven lugar mas aqui alla ahi '
 +'in at on of to the for near around close by is are it its thats that there any anyone anything someone something one ones some do does you your have has how what about could can would check look search show me see try find i im we were live lives moved make made move switch change just only whole entire all over across province town city county side place where anywhere everywhere same too as');
/** What a place is called with in English: «Drake Bay». */
const APELLIDO=/ (?:bay|beach|area|town|city|village|downtown)$/;
const TODA_LA_PROVINCIA=/\b(?:(?:tod[oa]|cualquier (?:lado|lugar|parte)(?: de)?|(?:el )?resto(?: de)?) (?:la )?(?:misma )?provincia|(?:whole|entire|rest of the|same) province|(?:across|all over|anywhere in) the province)\b/;
/** «En Heredia no», «menos Heredia»: the place they do not want. */
const FUERA=/\b(?:menos|excepto|salvo|except|but not|que no sea|fuera de|outside(?: of)?|not in) (?:en |in )?$/;
type Zona={etiqueta:string;/** The message without it. */resto:string};
/** «No cobro iva», «no quiero dar mi teléfono»: here «no» is not a word that joins. */
const NIEGA=/^no (?:se |me |le |nos |lo |la )?(?!estoy )[a-z]+o /;
const sinUnir=(t:string):string=>{
 let x=`${t} `;
 for(let n=0;n<10;n++){const v=UNE_VARIAS.exec(x);if(v){x=x.slice(v[0].length);continue;}const w=x.slice(0,x.indexOf(' '));if(!w||!UNE.has(w)||w==='no'&&NIEGA.test(x))break;x=x.slice(w.length+1);}
 return x.trim();
};
const soloRodea=(t:string)=>t.split(' ').every(w=>!w||UNE.has(w)||RODEA.has(w));
function zonaDicha(text:string,t:string,m:Memoria):Zona|null{
 const toda=TODA_LA_PROVINCIA.exec(t),hit=lugarEnFrase(text);
 if(toda){
  const l=hit?.lugar??lugarDe(m.input.lugar??''),resto=` ${t} `.replace(toda[0],' ');
  return l?{etiqueta:l.provincia,resto:(hit?resto.replace(` ${hit.frase} `,' '):resto).replace(/\s+/g,' ').trim()}:null;
 }
 if(hit){
  const i=` ${t} `.indexOf(` ${hit.frase} `),antes=i<0?'':t.slice(0,i),despues=i<0?'':t.slice(i+hit.frase.length+1).trim();
  if(FUERA.test(antes)||/^no\b/.test(despues))return null;
  return {etiqueta:hit.lugar.etiqueta,resto:`${antes} ${despues.replace(/^(?:bay|beach|area|town|city)\b/,'')}`.replace(/\s+/g,' ').trim()};
 }
 // A town with no «en» before it: what is left once the words around it are taken from both ends.
 const w=t.split(' ');let a=0,b=w.length;
 while(a<b&&(UNE.has(w[a]!)||RODEA.has(w[a]!)))a++;
 while(b>a&&(UNE.has(w[b-1]!)||RODEA.has(w[b-1]!)))b--;
 if(b-a<1||b-a>4)return null;
 for(let i=a;i>=Math.max(0,a-1);i--){
  const n=w.slice(i,b).join(' ');
  for(const x of [n,n.replace(APELLIDO,'')])if(x.length>3&&esNombreDeLugar(x)&&!objetivoDe(n,'es')){const l=lugarDe(x);if(l&&!FUERA.test(`${w.slice(0,i).join(' ')} `))return {etiqueta:l.etiqueta,resto:[...w.slice(0,i),...w.slice(b)].join(' ')};}
 }
 return null;
}

/** They ask for it: «ocupo…», «quien alquile…», «donde venden…», «alguien que…». */
const PIDE=/^(?:(?:(?:yo |i |we |id )?(?:really |just |also |tambien |still )?(?:ocup(?:o|amos|aria)|necesit(?:o|amos|aria)|busc(?:o|amos)|quier(?:o|emos)|quisiera|need|want|like|looking for|am looking for|deme|digame|muestreme|busqueme|find me|show me|get me|hay|is there|are there|do you have|tienen?) |(?:que tal|what about|how about|and what about) )(?:a |al |algun |alguna |some |any |to find )?|(?:a )?(?:alguien|quien|uno|una|someone|somebody|anyone|one|who|people|gente) (?=(?:que|who|that|to|can|could|for|me|nos|se|le|does|[a-z]+[aeo]n?)\b)|(?:donde|where) (?:(?:puedo|podria|can i|could i|do i|to|me|se|hay|venden?|vendan|consigo|compro|encuentro|hacen|arreglan|reparan|alquilan) ?)+)/;
/** «Un pintor», «flowers», «las sillas y mesas»: the name of it and little else. */
const NOMBRE=/^(?:(?:un|una|unos|unas|a|an|some|el|la|los|las|the|mi|my|otro|otra|another) )?(?!(?:que|para|con|sin|for|with|from|es|son|its|it|is|are|tengo|tiene|i|yo|he|she|they|se|me|no|not|en|in|at|de|estoy|estamos|trabaj\w*|worked|mas|plus|cual|which|what|how|como|cuanto|cuando|when)\b)(?!.* (?:es|son|is|are) )[a-z]/;
/** It says something of the need they already had. */
const HABLA_DE=/^(?:(?:es|son|era|seria|sera|esta|estan|its|it|is|are|they|he|she|tiene|tienen|tengo|have|i have|para|for|con|with|sin|without|que (?:sea|sean|tenga|tengan|hable|hablen|no|me|le)|somos|we are)\b)/;
/** «What about parking?»: something the places of the list may have. */
const LO_QUE_TIENEN=/^(?:(?:que tal|what about|how about|and what about|hay|tienen?|is there|do you have) )(?:a |an |any |the |el |la )?(?:parking|parqueo|wifi|breakfast|desayuno|piscina|pool)\b/;
/** «Their phone number»: of the ones shown. */
const SU_DATO=/\b(?:su|sus|their|his|her|its) (?:phone|telefono|numero|number|whatsapp|email|correo|address|direccion)\b|\b(?:con|with) (?:el |su |a |their )?(?:telefono|phone)\b/;
/** «Uno que tenga piscina»: how the place has to be. */
const CUALIDAD=/^\w+ only $|\b(?:(?:por|by|on|over) (?:video|zoom)|virtual|online|en linea) $|^(?:\w+ ){0,5}(?:que|q|that|which) (?:teng\w*|tiene\w*|has|have) /;
/** «Lo del abogado lo veo después»: said to leave it out for now. */
const PARA_DESPUES=/\b(?:lo veo|lo vemos|i can see|ill see|leave) .{0,16}\b(?:despues|luego|later)$|\b(?:despues|luego|later)$/;
/** What a truck takes is not another need. */
const CARGA=/^(?:Mudanzas?|Fletes?)/;
const nombreDe=(que:string)=>objetivoDe(que,'es')??objetivoDe(que,'en');

/** «Condominio Las Flores», «cliente Colegio Monte Verde»: the name of somebody, not something they look for. */
const esNombrePropio=(text:string):boolean=>{
 const z=lugarEnFrase(text),w=text.trim().split(/\s+/).slice(1).filter(x=>/^\p{Lu}\p{Ll}/u.test(x));
 return w.some(x=>!z||!` ${z.frase} `.includes(` ${fold(x)} `))||!!z&&w.length>1&&!new RegExp(`(?:^| )(?:en|in|de|por|near|around|at|to|a) (?:la |el |los |las )?${z.frase}\\b`).test(fold(text))&&w.length<text.trim().split(/\s+/).length-2;
};
/** How sure its name is, without the place: «catering en Heredia para 40 personas» names it as well as «catering para 40 personas». */
export function certezaSinLugar(text:string,l:'es'|'en'):ReturnType<typeof certezaDe>{
 const c=certezaDe(text,l);if(c!=='dudosa'||esNombrePropio(text))return c;
 const z=lugarEnFrase(text);return z?certezaDe(` ${fold(text)} `.replace(new RegExp(` (?:(?:en|in|de|por|near|around|at) )?${z.frase} `),' ').trim(),l):c;
}
const SI=palabras('si yes yeah yep sure claro dele dale hagale hagalo hagamoslo eso esa ese ok okay bueno listo please porfa por favor perfecto go ahead do it that lets correcto exacto asi me parece bien gracias thanks'),DICE_SI=/\b(?:si|yes|yeah|yep|sure|claro|dele|dale|haga(?:le|lo|moslo)|go ahead|do it|correcto|exacto|me parece)\b/;
/** «Sí, eso», «yes please»: only a yes, in any words. */
export const asiente=(text:string):boolean=>{const t=fold(text);return !/\?\s*$/.test(text)&&DICE_SI.test(t)&&t.split(' ').every(w=>SI.has(w));};

/** «No quiero dar mi teléfono», «uno que tenga piscina»: said of the need they have, though it names another thing. */
export const esDeLaMisma=(text:string):boolean=>{const t=sinUnir(fold(text));return NIEGA.test(t)||/\bcon telefono$/.test(t)||CUALIDAD.test(`${t} `);};

/** Another need, asked for in this message: read as if it were the first one, in the place already said. `duda`: also when its name is not certain. */
export function pideOtra(text:string,l:'es'|'en',m:Memoria|null=null,duda=false):boolean{
 if(text.length>CORTO)return false;
 const t=fold(text),z=lugarEnFrase(text),sin=sinUnir(z?` ${t} `.replace(` ${z.frase} `,' ').trim().replace(/ (?:en|in|de|por|near|at)$/,''):t);
 if(!sin||temaDeFicha(text)&&!PIDE.test(`${sin} `))return false;
 const c=certezaDe(sin,l),o=c?objetivoDe(sin,l):null;if(!o||c!=='segura'&&!duda)return false;
 if(LO_QUE_TIENEN.test(sin)||m&&SU_DATO.test(t)||CUALIDAD.test(`${sin} `)||PARA_DESPUES.test(sin))return false;
 if(m&&/ (?:que|q) /.test(sin)&&CARGA.test(nombreDe(m.input.que??'')?.etiqueta.es??''))return false;
 // A name that is not certain is only taken when hardly anything else is said: «alguien que selle los huecos» is not about eggs.
 const pedido=(`${sin} `).replace(PIDE,'').trim(),sobra=(x:string)=>loQueQueda(x).filter(w=>!RODEA.has(w)&&!UNE.has(w)&&!/^\d/.test(w)).length;
 if(PIDE.test(`${sin} `))return c==='segura'||!/^(?:que|q) /.test(pedido)&&sobra(pedido)<=(/^(?:que|q|who|that) /.test(pedido)?0:1);
 if(HABLA_DE.test(sin)||!NOMBRE.test(sin)||esNombrePropio(text)||m&&CARGA.test(nombreDe(m.input.que??'')?.etiqueta.es??''))return false;
 // Only the name: what is left over is at most one word that describes it.
 const n=sin.split(' ').length,indefinido=/^(?:un|una|unos|unas|a|an|some|otro|otra|another) /.test(sin);
 if(c!=='segura')return n<=5&&sobra(sin)<=(indefinido?1:0);
 return indefinido?n<=8:n<=5&&sobra(sin)<=(n<=3&&certezaDe(text,l)==='segura'?1:0);
}

/** «Para contratarlo en mi empresa», «fija, para mi oficina», «to work full time»: what was looked for as a service is a job they offer. */
const DE_PLANTA=/\b(?:contratar(?:l[oae]s?)?|contrate|(?:que|q|quien|alguien) (?:me |nos )?trabajen?|fij[oa]s?|de planta|en planilla|tiempo completo|medio tiempo|to (?:work|hire)|hire|hiring|full time|part time|on payroll|permanent(?:ly)?|employees?|emplead[oa]s?)\b/;
const EN_LO_SUYO=/\b(?:mi|mis|nuestr[oa]s?|la|el|my|our|the) (?:\w+ )?(?:empresa|oficina|negocio|local|compania|fabrica|finca|company|office|business|factory|farm|firm|store|shop)\b/;
/** «La mía no sale», «yo tengo una y no aparece», «mine is not there»: one of those is theirs. */
const LO_MIO=/\b(?:(?:el|la|lo|los|las) (?:mi[oa]s?|nuestr[oa]s?)|mine|ours|(?:tengo|tenemos|i have|we have|i own|i run) (?:un[oa]|one)(?! (?:que|who|that|en mente|visto|cita)\b)(?= (?:y|and|but|pero|ahi|aqui|there|here|tambien|too|alli|no|not)\b|$))\b/;
const NO_ESTA=/\b(?:no (?:me )?(?:sale|salgo|aparec\w*|esta|estoy|la veo|lo veo|figura)|falta|not (?:there|here|listed|showing|on)|isnt|doesnt (?:show|appear)|missing|como (?:la|lo|me) (?:pongo|agrego|registro|meto|anoto|incluyo)|how (?:do|can) i (?:add|list|register|put))\b/;
/** «Cuanto», «el segundo», «y su teléfono»: about the list. */
const DE_LA_LISTA=/\b(?:primer[oa]?s?|segund[oa]|tercer[oa]?|ultim[oa]s?|first|second|third|last|telefono|phone|whatsapp|numero|number|horario|hours|direccion|address|resenas?|reviews?)\b/;

const DE_LO_SUYO=/^(?:(?:casi|siempre|tambien|eso|ese|esa|no|it|does it|will it) )*(?:gastan?|consumen?|pesan?|miden?|uses?|weighs?|measures?) (?!(?:otr|un )\w*)/;
/** What the message keeps and what it changes. null = nothing certain: the rest of the rules, or the model, read it. */
export function queSeConserva(text:string,antes:readonly string[],m:Memoria|null,l:'es'|'en'):Accion|null{
 if(!m||text.length>CORTO)return null;
 const t=fold(text),n=t.split(' ').length;if(!t||n>18)return null;
 const lista=m.tool==='buscar_opciones',actual=lista?nombreDe(m.input.que??''):null;
 if(lista){
  if(LO_MIO.test(t)&&(NO_ESTA.test(t)||hayNegocio(text)))return {a:'negocio_propio'};
  if(!actual?.pagina&&DE_PLANTA.test(t)&&(EN_LO_SUYO.test(t)||hayNegocio(text))&&!pideOtra(text,l,m))return {a:'flujo',id:'publicar_empleo'};
 }else if(m.tool!=='buscar_empleos')return null;
 if(pidePrecio(text)||DE_LA_LISTA.test(t))return null;
 const z=zonaDicha(text,t,m),flotante=z?z.resto:t;
 // Only a place. «Flores» alone may be the thing.
 // «A Jacó», after a move from Escazú: where it goes, not where they are.
 const destino=CARGA.test(actual?.etiqueta.es??'')&&!!m.input.lugar&&/^(?:a|to|hasta|hacia) /.test(sinUnir(t));
 if(z&&!destino&&m.items.length&&soloRodea(flotante)&&!(flotante===''&&t.split(' ').length===1&&objetivoDe(text,'es')))return {a:'buscar',servicio:'',lugar:z.etiqueta};
 // Round 61: «hay alguien que lo entrene», «busqueme uno en Santa Ana»: the trade is the one they were talking about, whatever word comes with it.
 if(actual&&!destino&&pideQuienLoHaga(z?flotante:t)&&!(certezaDe(flotante,l)==='segura'&&objetivoDe(flotante,l)?.etiqueta.es!==actual.etiqueta.es&&/* «Entrene», after dog training: its own verb. */!fold(`${actual.etiqueta.es} ${actual.etiqueta.en}`).split(' ').some(w=>w.length>5&&flotante.split(' ').some(v=>v.length>4&&v.slice(0,5)===w.slice(0,5)))))return z?{a:'buscar',servicio:actual.etiqueta.es,lugar:z.etiqueta,elegida:true,mismo:true}:{a:'buscar',servicio:'',lugar:'',repite:true,mismo:true};
 if(!lista){
  // «También de chofer», after jobs: another position in the same place.
  const puesto=/^(?:de|como|as an?|as) ((?:[a-z]+ ){0,2}[a-z]+)$/.exec(sinUnir(flotante).replace(/ (?:en|in)$/,''))?.[1];
  return puesto&&!soloRodea(puesto)&&objetivoDe(puesto,l)?{a:'empleo',puesto,lugar:z?.etiqueta??m.input.lugar??''}:null;
 }
 const sin=sinUnir(flotante);
 // A need of before: «el contador tiene que ser de Heredia», «déjelo en el abogado».
 if(n<=12&&/\b(?:el|la|los|las|the)\b/.test(sin)&&!pideOtra(text,l,m)||/^(?:dej|qued|stick|stay|keep)/.test(sin)){
  const de=certezaDe(sin,l)==='segura'?nombrada(sin,etapas(antes,l),l):null;
  if(de&&de.etiqueta!==actual?.etiqueta.es&&nombreDe(de.etiqueta)&&(z||/^(?:dej|qued|stick|stay|keep|prefier|mejor)/.test(sin)))return {a:'buscar',servicio:de.etiqueta,lugar:z?.etiqueta??de.lugar,elegida:true};
 }
 // Round 61: «gasta mucha luz», after an air conditioner: of that same thing, not an electrician.
 if(actual&&!z&&n<=8&&DE_LO_SUYO.test(sin))return {a:'dato'};
 // «Que sea de mariscos», after restaurants: that kind of them.
 const clase=actual&&n<=8&&!/\b(?:no|not|sin|without)\b/.test(t)&&loQueQueda(sin).filter(w=>!RODEA.has(w)).length<=1&&certezaDe(sin,l)==='segura'?objetivoDe(sin,l):null;
 if(clase&&clase.etiqueta.es!==actual!.etiqueta.es&&esUnaClaseDe(clase,actual))return {a:'buscar',servicio:clase.etiqueta.es,lugar:z?.etiqueta??m.input.lugar??'',elegida:true};
 // «Es para una moto», after a workshop: the kind of the same thing that is called so.
 const cosa=actual&&!z&&/^(?:(?:que|sea|sean|es|son|its|it is|para|for|de|a|an|un|una|el|la|the|mi|my) )+([a-z]{3,}(?: [a-z]{3,})?)$/.exec(sin)?.[1];
 if(cosa&&HABLA_DE.test(sin)){
  const cabeza=fold(actual.etiqueta.es).split(' ')[0]!,otra=[cosa,`${cosa}s`].map(x=>`${cabeza} de ${x}`).filter(x=>certezaDe(x,'es')==='segura').map(x=>objetivoDe(x,'es')).find(x=>x&&x.etiqueta.es!==actual.etiqueta.es);
  if(otra&&fold(otra.etiqueta.es).split(' ').some(w=>w.length>3&&cosa.slice(0,4)===w.slice(0,4)))return {a:'buscar',servicio:otra.etiqueta.es,lugar:m.input.lugar??'',elegida:true};
 }
 return null;
}
