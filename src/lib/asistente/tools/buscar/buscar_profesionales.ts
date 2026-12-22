import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {categoriaDe,lugarDe,niveles,nucleo,prefijo,publicarHref,respuesta,dondeTxt,type Item,type Lugar} from '@/lib/asistente/tools/buscar/entender';

// Reutiliza la misma búsqueda de /profesionales y del asistente público (searchProfessionals, como realProfessionalMatches
// en src/app/api/ai-assistant/route.ts) y la dirección bonita de rutaDeBusqueda. propose() no guarda nada.
export default defineTool({
 name:'buscar_profesionales',
 group:'buscar',
 description:"Buscar profesionales de un servicio (plomería, electricidad, limpieza, aire acondicionado, mecánica…) en una zona de Costa Rica. Úsela cuando la persona ocupa que alguien le haga un trabajo.",
 parameters:params({"servicio":"Servicio u oficio con las palabras de la persona, por ejemplo «fontanero» o «arreglar aires».","lugar":"Provincia, cantón, distrito o barrio de Costa Rica tal como lo escribió; texto vacío si no lo dijo.","cuando":"Cuándo lo necesita («hoy», «mañana», «ahora»); texto vacío si no lo dijo.","modalidad":"«video» si pidió consulta en línea o virtual; si no, texto vacío."},["lugar","cuando","modalidad"]),
 input:z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 cuando:texto(200),
 modalidad:texto(40).optional().default(''),
 }),
 auth:'public',
 write:false,
 status:'live',
 backedBy:"src/lib/queries/professionals.ts (searchProfessionals) + src/lib/buscar-url.ts (rutaDeBusqueda)",
 async propose(input,ctx){
  const categoria=categoriaDe(input.servicio,ctx.locale);
  const lugar=input.lugar?lugarDe(input.lugar):null;
  const video=/\b(video|videoconsulta|en linea|virtual|online|remot)/.test(`${input.modalidad} ${input.servicio}`.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase());
  const q=categoria?undefined:(nucleo(input.servicio)||input.servicio);
  const [{searchProfessionals},{rutaDeBusqueda},{workFilterFromText},{getCategoryLabel}]=await Promise.all([
   import('@/lib/queries/professionals'),import('@/lib/buscar-url'),import('@/lib/work-hours'),import('@/lib/data/categories')]);
  let usado:Lugar|null=lugar,encontrados:Awaited<ReturnType<typeof searchProfessionals>>=[];
  for(const nivel of niveles(lugar,{pais:video})){
   encontrados=await searchProfessionals({categoryId:categoria?.id,provinceId:nivel?.provinciaId,cantonId:nivel?.cantonId??undefined,modality:video?'video':nivel?'in_person':'any',query:q});
   usado=nivel;if(encontrados.length)break;
  }
  const que=categoria?`profesionales de ${categoria.label.toLocaleLowerCase('es-CR')}`:`profesionales para «${q}»`;
  const items:Item[]=encontrados.slice(0,5).map(p=>{
   const servicio=categoria?.label??(p.categoryId?getCategoryLabel(p.categoryId,ctx.locale):'Servicio profesional');
   // With a place asked for, the card says that place (each result covers it), not the professional's first area elsewhere.
   const pedida=usado&&!video?[usado.canton,usado.provincia].filter(Boolean).join(', '):'';
   const donde=pedida||p.workplaces?.[0]?.name?.trim()||[p.cantonName,p.provinceName].filter(Boolean).join(', ')||(p.videoconsulta?'Videoconsulta':'Costa Rica');
   const nota=typeof p.ratingAvg==='number'&&p.reviewCount>0?`${p.ratingAvg.toFixed(1)} ★ (${p.reviewCount} ${p.reviewCount===1?'reseña':'reseñas'})`:'';
   return {title:p.businessName?.trim()||p.fullName,subtitle:[servicio,donde,nota,p.verificationStatus==='verified'?'Identidad verificada':''].filter(Boolean).join(' · '),href:`${prefijo(ctx.locale)}/profesionales/${p.slug}`};
  });
  const atiende=workFilterFromText(input.cuando);
  const ruta=rutaDeBusqueda({categoria:categoria?.id,provincia:usado?.provinciaId,canton:usado?.cantonId??undefined,q,modalidad:video?'video':undefined,atiende:atiende??undefined});
  return respuesta({encontrados:items,que,pedido:lugar,usado,href:`${prefijo(ctx.locale)}${ruta}`,ctaLabel:'Ver todos los profesionales',
   vacio:{text:`Todavía no encontré ${que} ${dondeTxt(lugar)}${lugar?.cantonId?` ni en ${lugar.provincia}`:''}. Publique una solicitud: los profesionales que atienden su zona le escriben con su propuesta.`,href:publicarHref(ctx.locale,categoria,lugar),ctaLabel:'Publique una solicitud'}});
 },
});
