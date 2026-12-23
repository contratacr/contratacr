import {z} from 'zod';
import {getCategoryLabel} from '@/lib/data/categories';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {priceGuideHref} from '@/lib/price-guides/guide-link';
import {money} from '@/lib/price-guides/format';
import resumen from '@/lib/price-guides/summary.json';
import {respuestaFija} from '@/lib/asistente/limites';
import {categoriaDe} from '@/lib/asistente/tools/buscar/entender';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';

/** «¿Cuánto cuesta un plomero?» → the figures of the published price guide (/guias-de-precios), each with its source there.
 *  Nothing is calculated or estimated: without a range or an official rate, only the link. */
const POR:Record<string,[string,string]>={visita:['por visita','per visit'],hora:['por hora','per hour'],m2:['por m²','per m²'],mes:['al mes','per month'],sesion:['por sesión','per session'],equipo:['por equipo','per unit'],unidad:['por unidad','each'],tramite:['por trámite','per procedure'],noche:['por noche','per night']};
export default defineTool({
 name:'ver_precios',
 group:'buscar',
 description:'Decir cuánto cuesta un servicio con la guía de precios publicada, cuando la persona pregunta por precios de un servicio.',
 parameters:params({servicio:'El servicio, con sus palabras.',lugar:'La zona, si la dijo; texto vacío si no.'},['lugar']),
 input:z.object({servicio:textoObligatorio(80),lugar:texto(200).optional().default('')}),
 auth:'public',write:false,status:'live',backedBy:'/guias-de-precios',
 async propose(i,ctx){
  const en=ctx.locale==='en',l=(es:string,english:string)=>en?english:es,servicio=priceGuideHref(i.servicio)?i.servicio:categoriaDe(i.servicio,ctx.locale)?.id??'',ruta=priceGuideHref(servicio);
  if(!ruta)return respuestaFija('precios',ctx.locale);
  const guia=(resumen as unknown as Record<string,{ranges:{es:string;en:string;unit:string;currency:'CRC'|'USD';low:number;high:number}[];official:{es:string;en:string;low:number;unitEs:string;unitEn:string}|null}>)[servicio],nombre=getCategoryLabel(servicio,ctx.locale).toLowerCase(),donde=i.lugar?l(` en ${i.lugar}`,` in ${i.lugar}`):'';
  const filas=(guia?.ranges??[]).map(j=>`${en?j.en:j.es}: ${j.low===j.high?money(j.low,j.currency,en):l(`de ${money(j.low,j.currency,en)} a ${money(j.high,j.currency,en)}`,`${money(j.low,j.currency,en)} to ${money(j.high,j.currency,en)}`)}${POR[j.unit]?` ${POR[j.unit]![en?1:0]}`:''}`);
  if(!filas.length)filas.push(...(guia?.official?[guia.official]:[]).map(o=>`${en?o.en:o.es}: ${money(o.low,'CRC',en)} ${en?o.unitEn:o.unitEs}`));
  const cierre=l('El precio final lo pone cada quien según el trabajo.','Each one sets the final price depending on the job.');
  const texto=filas.length?`${l('Estos son precios publicados en Costa Rica, no una cotización:','These are prices published in Costa Rica, not a quote:')}\n${filas.map(f=>`• ${f}`).join('\n')}\n${cierre}`
   :`${l(`En la guía de precios de ${nombre} hay precios publicados, cada uno con su fuente.`,`The ${nombre} price guide has published prices, each with its source.`)} ${cierre}`;
  return {kind:'answer',text:texto,href:`${prefijoDeIdioma(ctx.locale)}${ruta}`,ctaLabel:l('Ver la guía de precios','See the price guide'),
   followUps:[{label:l('Ver quién lo hace','See who does it'),text:l(`Busco ${nombre}${donde}`,`Find ${nombre}${donde}`)},{label:l('Publicar una solicitud','Post a request'),text:l('Publicar una solicitud con esto','Post a request with this')}]};
 },
});
