import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {categoriaDe,lugarDe,nucleo,prefijo,publicarHref,qs,respuesta,dondeTxt,type Item,sinRepetir} from '@/lib/asistente/tools/buscar/entender';
import {buscarEnTablero} from '@/lib/asistente/tools/buscar/tablero';
import type {ProfessionalOffer} from '@/lib/offers';

// Reutiliza el tablero de /promociones (marketplacePage 'promociones', solo vigentes) con sus filtros de la dirección:
// q, location, categoria y descuento=1. propose() no guarda nada.
const GENERICO=/^(promo|promos|promociones?|ofertas?|descuentos?|todas?|todos?|cualquiera)$/i;
const si=(v:string)=>/^(s[ií]|si|yes|true|1)$/i.test(v.trim());

export default defineTool({
 name:'buscar_promociones',
 group:'buscar',
 description:"Buscar promociones y descuentos vigentes de profesionales y negocios, por tema y zona.",
 parameters:params({"tema":"Qué promoción busca, por ejemplo «limpieza», «uñas» o «aire acondicionado»; «todas» si no dijo.","lugar":"Provincia, cantón o distrito tal como lo escribió; texto vacío si no lo dijo.","solo_descuento":"«sí» si pidió solo las que tienen descuento; si no, texto vacío."},["lugar","solo_descuento"]),
 input:z.object({
 excluir:z.string().max(9000).optional().default(''),
 tema:textoObligatorio(200),
 lugar:texto(200),
 solo_descuento:texto(20).optional().default(''),
 }),
 auth:'public',
 write:false,
 status:'live',
 backedBy:"src/lib/marketplace/feed-server.ts (marketplacePage 'promociones')",
 async propose(input,ctx){
  const en=ctx.locale==='en',t=(es:string,english:string)=>en?english:es;
  const lugar=input.lugar?lugarDe(input.lugar):null;
  const generico=GENERICO.test(input.tema.trim());
  const categoria=generico?null:categoriaDe(input.tema,ctx.locale);
  const q=generico?'':nucleo(input.tema,['promo','promos','promocion','promociones','oferta','ofertas','descuento','descuentos'])||input.tema;
  const extra=si(input.solo_descuento)?{descuento:'1'}:{};
  const r=await buscarEnTablero<ProfessionalOffer>('promociones',{categoria:categoria?.id,q,extra,lugar,viewerId:ctx.user?.id,locale:ctx.locale});
  const {formatOfferPrice,offerDiscountPercent}=await import('@/lib/offers');
  const items:Item[]=sinRepetir(r.items,input.excluir,x=>`/promociones/${x.id}`).slice(0,5).map(o=>{
   const pct=offerDiscountPercent(o);
   return {title:o.title,subtitle:[o.professional_name,formatOfferPrice(o,ctx.locale),pct?t(`${pct} % de descuento`,`${pct}% off`):'',o.location_label].filter(Boolean).join(' · '),href:`${prefijo(ctx.locale)}/promociones/${o.id}`};
  });
  const que=categoria?t(`promociones de ${categoria.label.toLocaleLowerCase('es-CR')}`,`promotions for ${categoria.label.toLowerCase()}`):q?t(`promociones de "${q}"`,`promotions for "${q}"`):t('promociones','promotions');
  const filtros=r.items.length?r.filtros:{...extra,categoria:categoria?.id,q:categoria?undefined:q||undefined,location:lugar?(lugar.canton??lugar.provincia):undefined};
  const href=`${prefijo(ctx.locale)}/promociones${qs(filtros as Record<string,string|undefined>)}`;
  return respuesta({encontrados:items,repetidos:!!input.excluir&&r.items.length>0,que,pedido:lugar,usado:r.usado,href,locale:ctx.locale,ctaLabel:t('Ver todas las promociones','See all promotions'),
   vacio:{text:`${t('Por ahora no hay','For now there are no')} ${que} ${t('vigentes ','')}${dondeTxt(lugar,en)}${lugar?t(' ni en el resto del país',' or in the rest of the country'):''}. ${t('Publique una solicitud y le envían propuestas con su precio.','Post a request and you will get proposals with prices.')}`,href:publicarHref(ctx.locale,categoria,lugar),ctaLabel:t('Publicar solicitud','Post a request')}});
 },
});
