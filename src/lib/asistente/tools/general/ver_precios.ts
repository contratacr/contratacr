import {z} from 'zod';
import {getCategoryLabel} from '@/lib/data/categories';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {priceGuideHref} from '@/lib/price-guides/guide-link';
import {money} from '@/lib/price-guides/format';
import resumen from '@/lib/price-guides/summary.json';
import {respuestaFija} from '@/lib/asistente/limites';
import {normalizeText} from '@/lib/data/categories';
import {categoriaDe} from '@/lib/asistente/tools/buscar/entender';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';

/** «¿Cuánto cuesta un plomero?» → the figures of the published price guide (/guias-de-precios), each with its source there.
 *  Nothing is calculated or estimated: without a range, which jobs have published prices and how many. */
const POR:Record<string,[string,string]>={visita:['por visita','per visit'],hora:['por hora','per hour'],m2:['por m²','per m²'],mes:['al mes','per month'],sesion:['por sesión','per session'],equipo:['por equipo','per unit'],unidad:['por unidad','each'],tramite:['por trámite','per procedure'],noche:['por noche','per night'],curso:['por curso','per course']};
type Precio={es:string;en:string;unit:string;currency:'CRC'|'USD';low:number;high:number;count:number};
type Guia={ranges:Precio[];/** Jobs with 2 to 4 sources: the guide lists each price, no range is said here. */others:{es:string;en:string;count:number}[]};
const VACIAS=new Set('cuanto cuesta cuestan cobra cobran precio precios sale vale para como persona hacer much does cost price charge should would with from this that casa house costa rica'.split(' '));
/** Numbers count: an iPhone 13 is not an iPhone 11. */
const raices=(t:string)=>new Set(normalizeText(t).replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>/^\d+$/.test(w)||w.length>=4&&!VACIAS.has(w)).map(w=>w.slice(0,5)));
/** The jobs of the guide that the question names («vaciar el tanque séptico»), without the words of the service itself. */
export function trabajosNombrados<T extends {es:string;en:string}>(pregunta:string,trabajos:readonly T[],servicio:string):T[]{
 const suyas=raices(servicio),dichas=[...raices(pregunta)].filter(w=>!suyas.has(w));
 const n=trabajos.map(j=>{const r=raices(`${j.es} ${j.en}`);return dichas.filter(w=>r.has(w)).length;}),max=Math.max(0,...n);
 return max?trabajos.filter((_,i)=>n[i]===max):[];
}
export default defineTool({
 name:'ver_precios',
 group:'buscar',
 description:'Decir cuánto cuesta un servicio con la guía de precios publicada, cuando la persona pregunta por precios de un servicio.',
 parameters:params({servicio:'El servicio, con sus palabras.',lugar:'La zona, si la dijo; texto vacío si no.'},['lugar']),
 input:z.object({servicio:textoObligatorio(80),lugar:texto(200).optional().default(''),/** The question as written, to say the price of that job and not of another. */trabajo:texto(200).optional().default('')}),
 auth:'public',write:false,status:'live',backedBy:'/guias-de-precios',
 async propose(i,ctx){
  const en=ctx.locale==='en',l=(es:string,english:string)=>en?english:es,servicio=priceGuideHref(i.servicio)||/^[a-z_]+$/.test(i.servicio)&&getCategoryLabel(i.servicio,'es')!==i.servicio?i.servicio:categoriaDe(i.servicio,ctx.locale)?.id??'',ruta=priceGuideHref(servicio);
  if(!servicio)return respuestaFija('precios',ctx.locale);
  const guia=(resumen as unknown as Record<string,Guia>)[servicio],nombre=getCategoryLabel(servicio,ctx.locale).toLowerCase(),donde=i.lugar?l(` en ${i.lugar}`,` in ${i.lugar}`):'';
  const followUps=[{label:l('Ver quién lo hace','See who does it'),text:l(`Busco ${nombre}${donde}`,`Find ${nombre}${donde}`),clave:`quien:${servicio}`},{label:l('Publicar una solicitud','Post a request'),text:l('Publicar una solicitud con esto','Post a request with this'),clave:`publicar:${servicio}`}];
  if(!ruta)return {kind:'answer',text:l(`Todavía no tengo un precio publicado de ${nombre}, y no quiero darle un monto que no es. Si publica una solicitud con lo que me contó, le llegan propuestas con precio para comparar. Es gratis.`,`I do not have a published price for ${nombre} yet, and I do not want to give you a wrong amount. If you post a request with what you told me, you get proposals with prices to compare. It is free.`),followUps};
  const otros=guia?.others??[],pedidos=i.trabajo?trabajosNombrados(i.trabajo,[...(guia?.ranges??[]),...otros],`${getCategoryLabel(servicio,'es')} ${getCategoryLabel(servicio,'en')}`):[];
  const sueltos=pedidos.filter((j):j is Guia['others'][number]=>!('low' in j)),conRango=pedidos.length?pedidos.filter((j):j is Precio=>'low' in j):guia?.ranges??[];
  if(!conRango.length&&sueltos.length===1){
   const s=sueltos[0]!,que=en?s.en:s.es;
   return {kind:'answer',text:l(`Encontré ${s.count} precios publicados de "${que}". Son pocos para darle un monto típico; en la guía puede ver cada uno con su fuente.`,`I found ${s.count} published prices for "${que}". They are too few to tell you a typical amount; the guide shows each one with its source.`),href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),followUps};
  }
  const filas=conRango.map(j=>`${en?j.en:j.es}: ${j.low===j.high?money(j.low,j.currency,en):l(`de ${money(j.low,j.currency,en)} a ${money(j.high,j.currency,en)}`,`${money(j.low,j.currency,en)} to ${money(j.high,j.currency,en)}`)}${POR[j.unit]?` ${POR[j.unit]![en?1:0]}`:''} (${j.count} ${l('fuentes','sources')})`);
  // Without a range, or with several jobs that fit: which ones have prices, never one of them as if it were what was asked.
  const lista=(sueltos.length?sueltos:otros).map(o=>`• ${en?o.en:o.es}: ${o.count} ${l('precios publicados','published prices')}`);
  const cierre=l('El precio final lo pone cada quien según el trabajo.','Each one sets the final price depending on the job.');
  const texto=filas.length?`${l('Estos son precios publicados en Costa Rica, no una cotización:','These are prices published in Costa Rica, not a quote:')}\n${filas.map(f=>`• ${f}`).join('\n')}\n${l('La mitad de los precios publicados está entre esos montos. No todos dicen si incluyen el IVA.','Half of the published prices are between those amounts. Not all of them say whether VAT is included.')} ${cierre}`
   :`${l('Todavía no hay precios suficientes para darle un monto típico. En la guía puede ver los publicados, cada uno con su fuente:','There are not enough published prices to tell you a typical amount yet. The guide shows the published ones, each with its source:')}\n${lista.join('\n')}\n${cierre}`;
  return {kind:'answer',text:texto,href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),
   followUps};
 },
});
