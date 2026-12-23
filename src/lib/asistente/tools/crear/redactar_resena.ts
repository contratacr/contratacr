import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {l,prefijo} from '@/lib/asistente/tools/crear/_comun';

/**
 * Ayuda para escribir una reseña honesta. Es SOLO un borrador para copiar: el asistente nunca publica reseñas. La
 * persona la pega y la publica ella misma desde el perfil (/api/reviews y las pautas de reseñas).
 * Por eso write=false y no hay apply().
 */
const input=z.object({
 destino:textoObligatorio(200),
 experiencia:textoObligatorio(2000),
 estrellas:texto(10),
 texto:texto(1500),
});

export default defineTool({
 name:'redactar_resena',
 group:'crear',
 description:'Ayudar a escribir una reseña honesta sobre un profesional o negocio que la persona contrató o visitó. Devuelve un borrador para copiar; la persona la publica ella misma.',
 parameters:params({
  destino:'Nombre del profesional o negocio.',
  experiencia:'Lo que contó de su experiencia, con sus palabras.',
  estrellas:'De 1 a 5 si lo dijo; texto vacío si no.',
  texto:'La reseña en PRIMERA PERSONA y en el idioma en que escribió la persona, de 2 a 5 oraciones, honesta y respetuosa: solo lo que contó (lo bueno y lo malo), sin exagerar, sin inventar ni agregar datos personales o teléfonos.',
 },['estrellas','texto']),
 input,
 auth:'signed_in',
 write:false,
 status:'live',
 backedBy:'Solo borrador. La publica la persona desde el perfil (/api/reviews, pautas en /pautas-de-resenas).',
 async propose(i,ctx){
  const cuerpo=(i.texto||i.experiencia).replace(/\s+\n/g,'\n').trim();
  if(cuerpo.length<20)return {kind:'question',text:l(ctx,`¿Cómo le fue con ${i.destino}? Cuénteme qué trabajo le hicieron, si cumplieron lo acordado y qué le gustó o no le gustó.`,`How did it go with ${i.destino}? Tell me what they did, whether they kept to what was agreed, and what you liked or did not like.`)};
  const n=Number(/[1-5]/.exec(i.estrellas)?.[0]??0);
  const estrellas=n?l(ctx,`\n\nCalificación: ${n} de 5 estrellas.`,`\n\nRating: ${n} out of 5 stars.`):'';
  return {
   kind:'draft',
   title:l(ctx,`Borrador de reseña para ${i.destino}. Revísela y publíquela usted desde su perfil.`,`Draft review for ${i.destino}. Check it and post it yourself from their profile.`),
   text:cuerpo+estrellas,
   copyLabel:l(ctx,'Copiar reseña','Copy review'),
   href:`${prefijo(ctx)}/pautas-de-resenas`,
  };
 },
});
