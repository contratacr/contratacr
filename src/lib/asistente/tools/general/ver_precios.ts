import {sinPrecioDe} from '@/lib/asistente/sin-precio';
import {esOtroTrabajo} from '@/lib/asistente/es-ese-trabajo';
import {z} from 'zod';
import {getCategoryLabel} from '@/lib/data/categories';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {priceGuideHref} from '@/lib/asistente/guia-href';
import {canonicalServiceId} from '@/lib/data/service-id-aliases';
import {VARIES,dateLabel,money,noTypicalText,unitLabel,variesALot,type NoTypical,type PriceUnit} from '@/lib/price-guides/format';
import resumen from '@/lib/price-guides/summary.json';
import {officialInsteadOf,officialText,type OfficialPrice} from '@/lib/price-guides/official';
import {respuestaFija} from '@/lib/asistente/limites';
import {normalizeText} from '@/lib/data/categories';
import {categoriaDe} from '@/lib/asistente/tools/buscar/entender';
import type {ToolContext,ToolResult} from '@/lib/asistente/types';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';

/** «¿Cuánto cuesta un plomero?» → the figures of the published price guide (/guias-de-precios), said as estimated prices,
 *  without who published them. Nothing is calculated here: without a typical price, the estimate the guide shows. */
type Precio={es:string;en:string;unit:PriceUnit;currency:'CRC'|'USD';low:number;typical:number;high:number;count:number};
type Guia={/** When its own sources were last read: the date the guide shows. */updated:string;ranges:Precio[];/** Jobs with no typical price: one estimate each. */others:Suelto[]};
type Suelto={es:string;en:string;unit:PriceUnit;currency:'CRC'|'USD';count:number;/** All of them are from there. */area?:string;/** With 5 or more, why there is no typical one. */why?:NoTypical;low:number;high:number};
/** «de ₡15.000 a ₡45.000 por visita»: the estimate, as the guide shows it. */
const publicados=(o:Suelto,en:boolean):string=>`${o.low===o.high?money(o.low,o.currency,en):en?`${money(o.low,o.currency,en)} to ${money(o.high,o.currency,en)}`:`de ${money(o.low,o.currency,en)} a ${money(o.high,o.currency,en)}`} ${unitLabel(o.unit,en)}`;
/** Categories whose price is one line of the guide of another («dermatología» is in the one of medical specialists), and that line. */
export const EN_OTRA_GUIA:Record<string,[guia:string,trabajo:string]>={dermatologia:['medico_especialista','dermatólogo'],ginecologia:['medico_especialista','ginecólogo'],oftalmologia:['medico_especialista','oftalmólogo'],cardiologia:['medico_especialista','cardiólogo'],urologia:['medico_especialista','urólogo'],neurologia:['medico_especialista','neurólogo'],ortopedia:['medico_especialista','ortopedista'],
 limpieza_de_tanques_septicos:['plomeria','limpieza de un tanque séptico'],drenajes_y_alcantarillados:['plomeria','destaqueo de una tubería'],reparacion_de_televisores:['reparacion_electrodomesticos','revisión a domicilio']};
const VACIAS=new Set('cuanto cuesta cuestan cobra cobran precio precios sale vale para como persona hacer much does cost price charge should would with from this that casa house costa rica'.split(' '));
/** Numbers count: an iPhone 13 is not an iPhone 11. */
const raices=(t:string)=>new Set(normalizeText(t).replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>/^\d+$/.test(w)||w.length>=4&&!VACIAS.has(w)).map(w=>w.slice(0,5)));
/** What the name of a job leaves out: «sin contar cordales» is not a price for a wisdom tooth. */
const LO_QUE_NO=/,? (?:sin contar|sin esmaltado|not counting|without gel)\b.*$/i;
/** The jobs of the guide that the question names («vaciar el tanque séptico»), without the words of the service itself. */
export function trabajosNombrados<T extends {es:string;en:string}>(pregunta:string,trabajos:readonly T[],servicio:string,/** How many of its words have to be said. */minimo=1):T[]{
 const suyas=raices(servicio),dichas=[...raices(pregunta.replace(LO_QUE_NO,''))].filter(w=>!suyas.has(w));
 const n=trabajos.map(j=>{const r=raices(`${j.es.replace(LO_QUE_NO,'')} ${j.en.replace(LO_QUE_NO,'')}`);return dichas.filter(w=>r.has(w)).length;}),max=Math.max(0,...n);
 return max>=minimo?trabajos.filter((_,i)=>n[i]===max):[];
}
/** Every word of the question is in that guide («¿cuánto cuesta una consulta veterinaria?»), and one of them names the
 *  service («una consulta general» may be a doctor's): nothing is left to ask the model. */
export function todoEnLaGuia(pregunta:string,categoria:string):boolean{
 const servicio=EN_OTRA_GUIA[categoria]?.[0]??categoria;
 const guia=(resumen as unknown as Record<string,Guia>)[canonicalServiceId(servicio)];if(!guia)return false;
 const nombre=raices(`${getCategoryLabel(servicio,'es')} ${getCategoryLabel(servicio,'en')} ${EN_OTRA_GUIA[categoria]?.[1]??''}`),trabajos=raices([...guia.ranges,...guia.others].map(j=>`${j.es} ${j.en}`).join(' '));
 const dichas=[...raices(normalizeText(pregunta).replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>!NO_DICE.test(w)||trabajos.has(w.slice(0,5))).join(' '))];
 return dichas.every(w=>nombre.has(w)||trabajos.has(w))&&dichas.some(w=>nombre.has(w));
}
/** «¿Cuánto cuesta la castración de un perro?»: the thing whose price they ask. */
const PREGUNTADO=/\b(?:cuanto (?:me |nos |le )?(?:cobran?|cuesta|cuestan|sale|salen|vale|valen|cobraran|costaria|saldria)(?: (?:por|hacerse|hacerme|ponerse))?|precios? (?:de|del|por|para)|how much (?:is|are|for|does|do)|(?:price|cost) (?:of|for))((?: [a-z0-9]+){1,6})/;
const NO_DICE=/^(?:un|una|unos|unas|el|la|los|las|de|del|que|me|se|lo|a|an|the|my|mi|por|for|it|cost|does|do|to|in|en|buen|buena|good|private|professional|servicio|service|services|hacer|hacerse|hacerme|arreglar|reparar|reparacion|arreglo|instalar|instalacion|poner|cambiar|cambio|revisar|revision|contratar|mantenimiento|limpiar|limpieza|repair|fix|install|installing|get|hire|clean|cleaning|replace|change|trabajo|sesion|session|hora|hour|mes|month|visita|visit|cada|each|paquete|package|noche|night|dia|day|semana|week|secion|seccion|consulta|cita|appointment|solo|solamente|only|installation)$/;
/** Who does the work. */
const QUIEN=/(?:istas?|er[oa]s?|ador(?:es|as?)?|ari[oa]s?|log[oa]s?|ian|ists?|ers|er|ors?|men|man|lawyer|vets?)$/;
/** People's words for a job of the guide. */
const COMO_DICEN:[RegExp,string][]=[/* Round 118: only going to look, and a leak that is not seen. */[/\b(?:(?:ir|venir|llegar|venga|vaya|llegue)\b.{0,25}? a (?:ver|revisar)|come (?:out |over |by )?(?:just )?(?:(?:and|to) )?(?:take a )?look)\b/,'diagnostico'],[/\b(?:find|locate|detect)\w*\b.{0,30}\bleak/,'deteccion oculta'],/* «Men's haircut»: the word that says whose is too short to be read, and the women's one was said as theirs. */[/\b(?:m[ae]n|boys?|guys?)\W?s? (?:hair ?)?cuts?\b|\bhair ?cuts? for (?:a )?(?:m[ae]n|boys?|guys?)\b/,'hombre'],[/\bcortes? (?:de |para )?(?:caballeros?|varon(?:es)?)\b/,'hombre'],[/\bcortes? (?:de |para )?damas?\b/,'mujer'],/* Round 72: how each specialist and exam is called. */[/\b(?:ent(?: (?:doctor|specialist))?|otolaryngologist|ear,? nose)\b/,'otorrinolaringologo'],[/\b(?:traumatolog[oa]s?|orthop\w*)\b/,'ortopedista'],[/\b(?:un|al|el|del) gastro\b/,'gastroenterologo'],[/\bendoscop(?:ia|y)\b/,'gastroscopia'],/* Round 63: "Gel X" has no word long enough to be read. */[/\bgel ?x\b/,'extension gel'],/* Round 64: the plain words found only the classic ones. */[/\b(?:pestan\w*|lash\w*)\b.*\b(?:volumen|volume|rus[oa]s?|russian)\b|\b(?:volumen|volume|rus[oa]s?|russian)\b.*\b(?:pestan\w*|lash\w*)\b/,'volumen medio'],[/\b(?:destap\w*|destaqu\w*|desatasc\w*|desatranc\w*|tapad[oa]s?|unclog\w*|clogged|blocked)\b.{0,20}\b(?:inodoro|sanitario|servicio|excusado|pila|fregadero|lavatorio|desague|cano|ducha|tuberia|toilet|sink|drain|shower|pipes?)\b|\b(?:toilet|sink|drain|pipes?|inodoro|sanitario|pila|cano|desague)\b.{0,14}\b(?:clogged|blocked|tapad[oa]s?)\b/,'destaqueo tuberia'],[/\b(?:cort\w*|chape\w*|pod\w*|recort\w*|mow\w*|cut\w*|trim\w*)\b.{0,20}\b(?:[zs]acate|cesped|pasto|lote|jardin|patio|monte|grass|lawn|yard|lot|weeds)\b|\bchape\w*\b/,'mantenimiento basico jardin'],[/\b(?:sink|faucet|pipes?|toilet|shower|tap)\b.*\bleak\w*|\bleak\w*\b.*\b(?:sink|faucet|pipes?|toilet|shower|tap)\b|\b(?:fregadero|pila|grifo|tubo|tuberia|inodoro|lavatorio|cano)\b.*\b(?:gote\w*|sal\w* (?:el )?agua|bota\w* agua|se sale)\b/,'fuga de agua'],[/\b(?:sacar(?:se|me|le)?|quitar(?:se|me)?|extraer|pull(?:ing|ed)?|remove) (?:un|una|la|a|the|my)? ?(?:muela|diente|pieza|tooth|teeth)\b|(?<!wisdom )\btooth (?:pulled|out|removal)\b/,'extraccion dental'],[/\bcalzas?\b|\bempastes?\b|\brellenos? dental(?:es)?\b|\bfillings?\b/,'resina dental'],[/\bbarber(?:o|os|ia|ias|s|shops?)?\b(?!.*\b(?:mujer|dama|wom[ae]n)\b)/,'corte de hombre']];
const CHAPIA=COMO_DICEN.find(([,x])=>x==='mantenimiento basico jardin')![0];
/** «¿Y cuánto por la lámpara?», after a list: the question, when it names a job of that guide, and nothing when it does not («por noche», «el
 *  paquete»): then the prices of the guide are said, and that word is not taken for a job without a price. */
export function siNombraTrabajo(servicio:string,text:string):string{
 const guia=(resumen as unknown as Record<string,Guia>)[canonicalServiceId(EN_OTRA_GUIA[servicio]?.[0]??servicio)],t=normalizeText(text);if(!guia)return text;
 return COMO_DICEN.some(([r])=>r.test(t))||trabajosNombrados(text,[...guia.ranges,...guia.others],`${getCategoryLabel(servicio,'es')} ${getCategoryLabel(servicio,'en')}`).length?text:'';
}
/** The prices of building are of a house by its m²: a pool or a car port is not told as one. */
const OTRA_OBRA=/\b(?:cocheras?|garajes?|garages?|carports?|parqueos?|piscinas?|(?:swimming )?pools?|bodegas?|warehouses?|canchas?|(?:tennis|soccer|basketball) (?:courts?|fields?)|terrazas?)\b/i;
/** What they asked by its name, when the guide has no price with that name: another job is never said as if it were that one. */
export function sinPrecio(pregunta:string,trabajos:readonly {es:string;en:string}[],servicio:string,locale='es'):string{
 const t=normalizeText(pregunta).replace(/[^a-z0-9]+/g,' ').trim(),todo=PREGUNTADO.exec(t)?.[1]?.trim().split(' ')??[],por=todo.findIndex((w,x)=>x>0&&(w==='por'||w==='for')&&todo.length>x+1);
 // «Un dentista por una corona»: what they pay for.
 const dicha=por>0&&todo.slice(0,por).some(w=>QUIEN.test(w))?todo.slice(por+1):todo;
 // «Vaciar el tanque séptico»: the thing after the verb.
 const cola=dicha.filter((w,x)=>!(x<2&&w.length>4&&/[aei]r(?:se|me|le)?$/.test(w)&&/^(?:un|una|unos|unas|el|la|los|las|mi)$/.test(dicha[x+1]??''))),i=cola.findIndex(w=>!NO_DICE.test(w));
 const fin=cola.slice(i).findIndex(w=>/^(?:en|in|para|for|si|no|pero|but|con|y|and|cost|hoy|mas|menos|usually|normally|typically|generally|normalmente|generalmente|usualmente)$/.test(w)),frase=i<0?[]:cola.slice(i,fin<0?undefined:i+fin);
 // What the thing is comes first in Spanish («corona dental») and last in English («piano lessons»).
 const cabeza=frase.at(({en:-1} as Record<string,number>)[locale]??0)??'';
 // A verb or a word of the service itself («un dentista», «una limpieza») says the whole service.
 if(cabeza.length<4||VACIAS.has(cabeza)||/^(?:arregl|repar|cambi|instal|limpi|pint|revis|hac|pon|quit|lav|mont|mov)\w*[aei]r(?:me|se)?(?:l[aoe]s?)$/.test(cabeza)||cola.slice(0,i).some(w=>/^(?:hacer|arregl|repar|instal|cambi|revis|limpi|manten|repair|fix|install|clean|replace|change)/.test(w)))return '';
 const suyo=new Set(normalizeText(`${getCategoryLabel(servicio,'es')} ${getCategoryLabel(servicio,'en')} ${trabajos.map(j=>`${j.es} ${j.en}`).join(' ')}`).replace(/[^a-z0-9]+/g,' ').split(' ').map(w=>w.slice(0,4)));
 // A guide with one price for each kind of doctor: a neurologist who is not in it is not answered with the others.
 if(/log[oa]s?$/.test(cabeza)&&trabajos.some(j=>/\bcon \w+log[oa]\b/.test(normalizeText(j.es)))&&!suyo.has(cabeza.slice(0,4)))return cabeza;
 // «Un dentista», «a plumber»: who does it, so the whole service.
 if(suyo.has(cabeza.slice(0,4))||cola.slice(i).some(w=>QUIEN.test(w)&&categoriaDe(w)?.id===servicio))return '';
 const plana=frase.join(' ').replace(/ (?:de|del|a|un|una|the|of|cost)$/,'');
 // As they wrote it, with its accents.
 const palabras=pregunta.match(/[\p{L}\p{N}]+/gu)??[],n=plana.split(' ').length,k=palabras.findIndex((_,x)=>normalizeText(palabras.slice(x,x+n).join(' '))===plana);
 return k<0?plana:palabras.slice(k,k+n).join(' ').toLowerCase();
}
/** What a job of the guide is for, and what the person said that is the other one: a small dog is not a big one, a company is not somebody who works alone. */
const OPUESTOS:[trabajo:RegExp,dicho:RegExp][]=[
 // Grass that is bought is not grass that is cut.
 [/\b(?:zacate dulce|sod)\b/,/\b(?:cort\w*|chape\w*|recort\w*|mow\w*|cut\w*|trim\w*)\b/],
 [/\b(?:pequen\w*|small|chic[oa]s?)\b/,/\b(?:grand(?:e|es|ote|ota)|enorme|gigante|median[oa]s?|big|large|huge|giant|medium)\b/],
 // The breed says the size.
 [/\b(?:pequen\w*|small)\b.*\b(?:perr\w*|dogs?)\b|\b(?:perr\w*|dogs?)\b.*\b(?:pequen\w*|small)\b/,/\b(?:labs?|labrador\w*|golden|husky|huskies|pastor(?:es)? aleman\w*|german shepherds?|rottweiler\w*|pitbulls?|boxers?|dobermans?|gran danes|great danes?|akitas?)\b/],
 // A wall is not a house.
 [/\b(?:construir una casa|build(?:ing)? a house)\b/,/\b(?:tapias?|muros?|pared(?:es)?|acera|cochera|rancho|bodega|planche|cerca|gradas|(?:retaining |boundary |garden )?walls?|fence|sidewalk|carport|shed|deck|patio)\b/],
 [/\b(?:grandes?|large|big)\b/,/\b(?:pequen\w*|chiquit\w*|small|tiny|little|toy|mini)\b/],
 [/\b(?:empresas?|sociedad(?:es)?|compan(?:y|ies)|business(?:es)?|corporat\w*)\b/,/\b(?:independiente|persona fisica|asalariad\w*|por mi cuenta|freelanc\w*|self employed|individual|personal|sole)\b/],
];
/** Whether that job is of another size or kind than the one they told. */
export const esDeOtroCaso=(trabajo:{es:string;en:string},contado:string):boolean=>{const j=normalizeText(`${trabajo.es} ${trabajo.en}`),c=normalizeText(contado);return OPUESTOS.some(([a,b])=>a.test(j)&&b.test(c)&&!a.test(c));};
/** Words that say how big or how much, not which job: they name none of the guide. */
const CALIFICA=/\b(?:pequen\w*|grandes?|median\w*|complet\w*|enter\w*|inicial|small|large|big|medium|whole|entire|full|starting|regular|temporada|season)\b/g;
/** The job of that guide that is only going to look («visita de diagnóstico», «revisión a domicilio», «consulta»), when it has one. */
export function trabajoDeVisita(servicio:string,locale:'es'|'en'):string|null{
 const id=categoriaDe(servicio,locale)?.id??servicio,guia=(resumen as unknown as Record<string,Guia>)[canonicalServiceId(EN_OTRA_GUIA[id]?.[0]??id)];if(!guia||EN_OTRA_GUIA[id])return null;
 return [...guia.ranges,...guia.others].find(j=>/^(?:visita de|revision a domicilio|consulta|primera consulta)\b/.test(normalizeText(j.es)))?.es??null;
}
/** «Por metro cuadrado», «the square meter»: how it is measured and not another job, so what the guide has is of the same work. */
const POR_MEDIDA=/^(?:metros?|m2|square|sq|meters?|feet|foot|hectareas?|cuartos?|rooms?|habitacion(?:es)?|pisos?|floors?)\b/;
/** In place of the estimate, when it starts below the official minimum: the figure and who sets it. */
const delMinimo=(o:OfficialPrice,en:boolean)=>`${officialText(o,en).toLowerCase().replace(': ',' ')} (${en?o.sourceEn:o.sourceEs})`;
/** One line of a list of other jobs: its name and what is published for it. `sinMonto`: another model of the same thing, whose price is not theirs. */
const conSuPrecio=(o:Precio|Suelto,en:boolean,sinMonto:boolean,oficial?:OfficialPrice)=>`• ${en?o.en:o.es}${sinMonto?'':oficial?`: ${delMinimo(oficial,en)}`:`: ${'typical' in o?`${o.low===o.high?money(o.low,o.currency,en):en?`${money(o.low,o.currency,en)} to ${money(o.high,o.currency,en)}`:`de ${money(o.low,o.currency,en)} a ${money(o.high,o.currency,en)}`} ${unitLabel(o.unit,en)}`:publicados(o,en)}`}`;
/** How they want the price measured: by the hour, a month, a whole day, a metre. */
type Medida=PriceUnit|'dia'|'semana';
const MEDIDAS:[Medida,RegExp,es:string,en:string][]=[
 ['hora',/\b(?:(?:por|la|cada|x) horas?|an hour|per hour|hourly|by the hour)\b/,'por hora','per hour'],['dia',/\b(?:(?:por|el|al|x|cada) dia(?: completo| entero)?|(?:per|a|by the|the whole|a full) day|daily)\b(?! de)/,'por día','per day'],
 ['noche',/\b(?:(?:por|la|cada) noche|(?:per|a) night|nightly)\b/,'por noche','per night'],['semana',/\b(?:(?:por|a la|cada) semana|(?:per|a) week|weekly)\b/,'por semana','per week'],
 ['mes',/\b(?:(?:por|al|cada|el) mes|mensual\w*|(?:per|a) month|monthly)\b/,'por mes','per month'],['m2',/\b(?:(?:por|el|cada) metro(?: cuadrado)?|(?:per|a) (?:square )?(?:met(?:er|re)|foot)|por m2)\b/,'por metro','per meter'],
];
export function medidaPedida(pregunta:string):{u:Medida;es:string;en:string}|null{
 const t=normalizeText(pregunta).replace(/[^a-z0-9]+/g,' ').trim();if(!/\b(?:cuanto|precio|cobr\w*|sale|vale|how much|price|charge|rate|cost|y|and|what about)\b/.test(t)&&t.split(' ').length>4)return null;
 const x=MEDIDAS.find(([,r])=>r.test(t));return x?{u:x[0],es:x[2],en:x[3]}:null;
}
/** «How much an hour», with prices of a visit: that there is none by the hour, before the ones there are. */
function conMedida(r:ToolResult,pregunta:string|undefined,l:'es'|'en'):ToolResult{
 const m=pregunta?medidaPedida(pregunta):null;if(!m||r.kind!=='answer'||!/₡\d|\$\d/.test(r.text))return r;
 const dice=m.u==='dia'||m.u==='semana'?false:r.text.toLowerCase().includes(unitLabel(m.u,l==='en').toLowerCase());if(dice)return r;
 return {...r,text:`${l==='en'?`I have no published price ${m.en} for that. What is published is measured another way, so do not take it as a price ${m.en}: ask them.`:`No tengo un precio publicado ${m.es} de eso. Lo que hay se cobra de otra forma, así que no lo tome como precio ${m.es}: pregúnteles.`}\n\n${r.text}`};
}
const herramienta=defineTool({
 name:'ver_precios',
 group:'buscar',
 description:'Decir cuánto cuesta un servicio con la guía de precios publicada, cuando la persona pregunta por precios de un servicio.',
 parameters:params({servicio:'El servicio, con sus palabras.',lugar:'La zona, si la dijo; texto vacío si no.'},['lugar']),
 input:z.object({servicio:textoObligatorio(80),lugar:texto(200).optional().default(''),/** The question as written, to say the price of that job and not of another. */trabajo:texto(200).optional().default('')}),
 auth:'public',write:false,status:'live',backedBy:'/guias-de-precios',
 async propose(i,ctx){
  const en=ctx.locale==='en',l=(es:string,english:string)=>en?english:es,servicio=priceGuideHref(i.servicio)||/^[a-z_]+$/.test(i.servicio)&&getCategoryLabel(i.servicio,'es')!==i.servicio?i.servicio:categoriaDe(i.servicio,ctx.locale)?.id??'',otra=priceGuideHref(servicio)?undefined:EN_OTRA_GUIA[servicio],deLaGuia=otra?.[0]??servicio,ruta=priceGuideHref(deLaGuia);
  if(!servicio)return respuestaFija('precios',ctx.locale);
  const guia=(resumen as unknown as Record<string,Guia>)[canonicalServiceId(deLaGuia)],nombre=getCategoryLabel(servicio,ctx.locale).toLowerCase(),donde=i.lugar?l(` en ${i.lugar}`,` in ${i.lugar}`):'';
  const followUps=[{label:l('Ver quién lo hace','See who does it'),text:l(`Busco ${nombre}${donde}`,`Find ${nombre}${donde}`),clave:`quien:${servicio}`},{label:l('Publicar una solicitud','Post a request'),text:l('Publicar una solicitud','Post a request'),clave:`publicar:${servicio}`}];
  if(!ruta)return {kind:'answer',text:sinPrecioDe(nombre,ctx.locale,true),followUps};
  const oficial=(o:{es:string})=>officialInsteadOf(canonicalServiceId(deLaGuia),o.es);
  const otros=guia?.others??[],todos=[...(guia?.ranges??[]),...otros],porMedida=ctx.pregunta?medidaPedida(ctx.pregunta)?.u:undefined,dicho=COMO_DICEN.reduce((x,[r,es])=>r.test(normalizeText(i.trabajo))?`${x} ${es}`:x,i.trabajo),falta=deLaGuia==='construccion'&&OTRA_OBRA.test(i.trabajo)?OTRA_OBRA.exec(i.trabajo)![0].toLowerCase():i.trabajo&&dicho===i.trabajo?sinPrecio(i.trabajo,todos,deLaGuia,ctx.locale):'';
  if(falta&&todos.length)return {kind:'answer',text:`${l(`No tengo un precio publicado de "${falta}". En esa guía están los precios de:`,`I do not have a published price for "${falta}". That guide has the prices of:`)}\n${todos.slice(0,4).map(o=>conSuPrecio(o,en,!POR_MEDIDA.test(normalizeText(falta)),oficial(o))).join('\n')}\n${l('Si publica una solicitud con lo que necesita, le llegan propuestas con precio para comparar.','If you post a request with what you need, you get proposals with prices to compare.')}`,href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),followUps};
  const etiquetas=`${getCategoryLabel(deLaGuia,'es')} ${getCategoryLabel(deLaGuia,'en')}`,contado=normalizeText(`${ctx.contado??''} ${i.trabajo}`),buscado=otra?otra[1]:dicho,enLaPregunta=buscado?trabajosNombrados(buscado,todos,etiquetas):[];
  // Nothing named in the question: the job they told before («para la declaración de la renta»), by its own words and not by how big it is.
  const nombrados=enLaPregunta.length||otra?enLaPregunta:trabajosNombrados(COMO_DICEN.reduce((x,[r,es])=>r.test(contado)?`${x} ${es}`:x,contado).replace(CALIFICA,' '),todos.map(j=>({...j,es:normalizeText(j.es).replace(CALIFICA,' '),en:normalizeText(j.en).replace(CALIFICA,' ')})),etiquetas,/* One word in passing («el carro») names no job. */2).map(j=>todos.find(x=>normalizeText(x.es).replace(CALIFICA,' ')===j.es)!);
  // A price of another size or kind than theirs is never said as theirs.
  // Round 133: nor is one of another job. What was told before counts only when the question does not name the job.
  const actual=`${i.trabajo} ${ctx.pregunta??''}`,antes=enLaPregunta.length?'':(ctx.contado??'').split('. ').slice(-2).join(' '),ajeno=(j:{es:string;en:string})=>esDeOtroCaso(j,contado)||esOtroTrabajo(j.es,actual,antes,ctx.contado);
  const pedidos=nombrados.filter(j=>!ajeno(j)),/* Asked for the service and not for a job: the ones with a typical price, and then the ones with many prices and no typical one. */porDefecto:(Precio|Suelto)[]=[...(guia?.ranges??[]),...otros.filter(o=>o.why)].slice(0,3),suyos=porDefecto.filter(j=>!ajeno(j));
  if(!pedidos.length&&todos.length&&(nombrados.length||porDefecto.length&&!suyos.length||!porDefecto.length&&todos.every(ajeno)))return {kind:'answer',text:`${l('No tengo un precio publicado de ese trabajo como usted me lo contó. En esa guía están los precios de:','I do not have a published price for that job as you told it. That guide has the prices of:')}\n${todos.filter(o=>!ajeno(o)).concat(todos.filter(ajeno)).slice(0,4).map(o=>conSuPrecio(o,en,true)).join('\n')}\n${l('Si publica una solicitud con lo que necesita, le llegan propuestas con precio para comparar.','If you post a request with what you need, you get proposals with prices to compare.')}`,href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),followUps};
  const deEsaMedida=enLaPregunta.length||!porMedida||suyos.some(j=>j.unit===porMedida)?[]:todos.filter(j=>j.unit===porMedida&&!ajeno(j));if(deEsaMedida.length)pedidos.splice(0,pedidos.length,...deEsaMedida);
  // Every job that would be answered is below its official minimum: only the official figure, with its link.
  const mostrados:(Precio|Suelto)[]=pedidos.length?pedidos:suyos.length?suyos:otros.filter(j=>!ajeno(j)),minimos=mostrados.flatMap(o=>oficial(o)??[]);
  if(mostrados.length&&minimos.length===mostrados.length){
   const nota=[...new Set(minimos.flatMap(o=>(en?o.noteEn:o.noteEs)??[]))].join(' ');
   // Asked for the service and not for a job: the other jobs of the guide are still named («frenillos»), so the consultation is not taken as all there is.
   const demas=pedidos.length?[]:otros.filter(o=>!mostrados.includes(o)&&!oficial(o)&&!ajeno(o)),hayMas=demas.length?`${l('En la guía también hay precios de','The guide also has prices for')}: ${demas.slice(0,3).map(o=>en?o.en:o.es).join('; ')}. `:'';
   return {kind:'answer',text:`${mostrados.map(o=>conSuPrecio(o,en,false,oficial(o))).join('\n')}\n${nota?`${nota} `:''}${hayMas}${l('El precio final lo da quien hace el trabajo.','The final price is given by whoever does the job.')}`,href:minimos[0]!.url,ctaLabel:l('Ver la tarifa oficial','See the official fee'),followUps};
  }
  const sueltos=pedidos.filter((j):j is Guia['others'][number]=>!('typical' in j)),conRango=(pedidos.length?pedidos:suyos).filter((j):j is Precio=>'typical' in j),/* «Un corte de pelo» is a man's and a woman's: the one without a typical price is not left out. */conVarios=(pedidos.length?pedidos:suyos).filter((j):j is Suelto=>!('typical' in j)&&!!j.why);
  // An iPhone 12 is asked and the guide has the 11: no amount, it could be taken as theirs.
  const dela=raices((pedidos.length?pedidos:todos).map(j=>`${j.es} ${j.en}`).join(' ')+' '+etiquetas+' '+nombre),plana=normalizeText(i.trabajo).replace(/[^a-z0-9]+/g,' ').trim(),conMonto=!PREGUNTADO.test(plana)||![...raices(plana.slice(PREGUNTADO.exec(plana)?.index??0).replace(/ (?:no|pero|but|y|and|porque|because) .*$/,'').split(' ').filter(w=>!NO_DICE.test(w)&&/* «Sacarse una cordal». */!/^(?:sacar|quitar)(?:se|me|le|l[ao]s?)?$/.test(w)).join(' '))].some(w=>!dela.has(w));
  // The guide has one job and it is what they asked for («una niñera»): said as that one.
  if(!sueltos.length&&!conRango.length&&todos.length===1&&conVarios.length===1&&conMonto)sueltos.push(conVarios[0]!);
  // Chosen by what they told and not by the question: said so, it may not be their job.
  const parecido=!enLaPregunta.length&&pedidos.length&&!deEsaMedida.length?l('Por lo que me contó, esto es lo más parecido que tiene la guía. ','From what you told me, this is the closest the guide has. '):'';
  // Cutting the grass has no price of its own: the nearest is a visit of upkeep, and it is said.
  const casi=CHAPIA.test(normalizeText(`${i.trabajo} ${ctx.contado??''}`))&&(pedidos.length?pedidos:conRango).length>0&&(pedidos.length?pedidos:conRango).every(j=>/mantenimiento/i.test(j.es))&&!/\b(?:mantenimiento|maintenance|upkeep)\b/.test(normalizeText(`${i.trabajo} ${ctx.contado??''}`))?l('No tengo un precio publicado solo de cortar el zacate o chapear: esto es lo más parecido, y no es lo mismo. ','I have no published price just for cutting the grass: this is the closest, and it is not the same. '):'';
  const fecha=guia?l(`Actualizado el ${dateLabel(guia.updated,en)}.`,`Updated on ${dateLabel(guia.updated,en)}.`):'';
  const porQue=(o:Suelto)=>`${noTypicalText(o,en)}`;
  if(!conRango.length&&sueltos.length===1){
   const s=sueltos[0]!,que=en?s.en:s.es;
   return {kind:'answer',text:(casi||parecido)+l(`Encontré ${s.count} precios publicados de "${que}". El precio estimado es ${publicados(s,en)}. ${porQue(s)} El precio final lo da quien hace el trabajo. ${fecha}`,`I found ${s.count} published prices for "${que}". The estimated price is ${publicados(s,en)}. ${porQue(s)} The final price is given by whoever does the job. ${fecha}`),href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),followUps};
  }
  const filas=conRango.filter(j=>!oficial(j)).map(j=>`${en?j.en:j.es}: ${j.low===j.high?money(j.low,j.currency,en):l(`de ${money(j.low,j.currency,en)} a ${money(j.high,j.currency,en)}`,`${money(j.low,j.currency,en)} to ${money(j.high,j.currency,en)}`)} ${unitLabel(j.unit,en)}${j.low===j.high?'':l(`; el típico es ${money(j.typical,j.currency,en)}`,`; the typical price is ${money(j.typical,j.currency,en)}`)} (${j.count} ${l('fuentes','sources')})`);
  // The jobs of the guide that have prices but no typical one («solo las declaraciones»): named, so a range is not taken as the only price.
  const masOtros=otros.filter(o=>!conVarios.includes(o)&&!oficial(o)),tambien=filas.length&&!pedidos.length&&masOtros.length?`${l('En la guía también hay precios de','The guide also has prices for')}: ${masOtros.slice(0,3).map(o=>en?o.en:o.es).join('; ')}. `:'';
  // Round 64: «extensiones de pestañas» is the classic ones and the volume ones. The one that is not in the answer is named, unless they said which.
  const cabeza=(j:{es:string})=>normalizeText(j.es).split(/[^a-z0-9]+/).slice(0,3).join(' '),propias=(j:{es:string;en:string})=>normalizeText(`${j.es} ${j.en}`).split(/[^a-z0-9]+/).filter(w=>w.length>3&&!cabeza(j).includes(w)&&!/^(?:lash|extensions?)$/.test(w)),dicha=enLaPregunta.length&&conRango.length===1&&!conVarios.length?conRango[0]:undefined,hermano=dicha&&!propias(dicha).some(w=>normalizeText(i.trabajo).includes(w.slice(0,6)))?todos.find(o=>o.es!==dicha.es&&cabeza(o)===cabeza(dicha)):undefined,otroTipo=hermano?`${l('También hay precios de','There are also prices for')} "${en?hermano.en:hermano.es}": ${l('pregúnteme por esas si son las que quiere','ask me about those if they are the ones you want')}. `:'';
  // Without a range, or with several jobs that fit: which ones have prices, never one of them as if it were what was asked.
  const lista=[...(sueltos.length?sueltos:otros.filter(o=>!ajeno(o)))].sort((a,b)=>Number(!!b.why)-Number(!!a.why)).map(o=>oficial(o)?conSuPrecio(o,en,false,oficial(o)):`• ${en?o.en:o.es}: ${conMonto?`${publicados(o,en)} (${o.count} ${l('precios publicados','published prices')})`:`${o.count} ${l('precios publicados','published prices')}`}${o.why||o.area?`. ${noTypicalText(o,en)}`:''}`);
  const cierre=l('El precio final lo da quien hace el trabajo.','The final price is given by whoever does the job.');
  // A row with only the official minimum is not an estimate: what is said about the amounts is said of the others.
  const estimados=conRango.filter(j=>!oficial(j)),mezcla=estimados.length<conRango.length;
  const texto=filas.length?`${l('Estos son precios estimados a partir de precios publicados en Costa Rica, no una cotización:','These are estimated prices based on prices published in Costa Rica, not a quote:')}\n${[...filas.map(f=>`• ${f}`),...conVarios.filter(o=>!oficial(o)).map(o=>`${conSuPrecio(o,en,false)}${l(`, ${o.count} precios publicados`,`, ${o.count} published prices`)}${o.why||o.area?`. ${noTypicalText(o,en)}`:''}`),...[...conRango,...conVarios].filter(j=>oficial(j)).map(j=>conSuPrecio(j,en,false,oficial(j)))].join('\n')}\n${conVarios.length?l('Donde digo un típico, la mitad de los precios está entre esos montos.','Where I give a typical price, half of the prices are between those amounts.'):/* Round 63: one amount has nothing between. */estimados.every(j=>j.low===j.high)?l('La mayoría publica ese monto o uno muy parecido.','Most of them publish that amount or one very close to it.'):mezcla?l('En los estimados, la mitad de los precios publicados está entre esos montos.','In the estimates, half of the published prices are between those amounts.'):l('La mitad de los precios publicados está entre esos montos.','Half of the published prices are between those amounts.')} ${l('No todos dicen si incluyen el IVA.','Not all of them say whether VAT is included.')} ${estimados.some(variesALot)?`${VARIES[en?1:0]} `:''}${tambien}${otroTipo}${cierre} ${fecha}`
   :`${l('Todavía no hay precios suficientes para darle un monto típico.','There are not enough published prices to tell you a typical amount yet.')} ${/[₡$]/.test(lista.join(''))?l('Este es el precio estimado de cada trabajo:','This is the estimated price of each job:'):l('Esto es lo que hay de cada trabajo:','This is what there is for each job:')}\n${lista.join('\n')}\n${cierre} ${fecha}`;
  return {kind:'answer',text:(casi||parecido)+texto,href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),
   followUps};
 },
});
const conLaMedida={...herramienta,propose:async(i:Parameters<typeof herramienta.propose>[0],ctx:ToolContext)=>conMedida(await herramienta.propose(i,ctx),ctx.pregunta,ctx.locale)};
export default conLaMedida;
