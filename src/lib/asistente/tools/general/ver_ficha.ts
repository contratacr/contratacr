import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {z} from 'zod';
import {getCategoryLabel} from '@/lib/data/categories';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {l as di} from '@/lib/asistente/tools/crear/_comun';
import {acceptsRequests} from '@/lib/data/accepts-requests';
import {weekSummary} from '@/lib/work-hours';
import type {ToolContext,ToolResult} from '@/lib/asistente/types';

/** Questions on an open page («¿Está abierto ahora?», «¿En qué zonas trabaja?»), answered only with what that page publishes.
 *  What is not there is said as such. The contact of a professional stays behind the buttons of the profile, with its rules. */
export const TEMAS=['horario','telefono','direccion','resenas','servicios','zonas','precio'] as const;
export type TemaDeFicha=typeof TEMAS[number];
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const LEE:[TemaDeFicha,RegExp][]=[
 ['zonas',/\b(que zonas?|cuales zonas|donde (trabaja|atiende)|atienden? en|what areas?|which areas?|where do they work|serve)\b/],
 ['precio',/\b(cuanto cobra\w*|cuanto (cuesta|sale|vale)|precios?|how much|prices?|charge)\b/],
 ['horario',/\b(abiert[oa]s?|abren?|cierran?|horarios?|a que hora|open|opens|close|closes|hours)\b/],
 ['telefono',/\b(telefono|whatsapp|(?<!con )(?<!con el )(?<!talla y )numero(?! (?:atras|\d))|llamar(les?)?|contacto|contactar\w*|phone|(?<!with )(?<!with a )number(?! (?:on|\d))|call|contact)\b/],
 ['direccion',/\b(como llego|como llegar|direccion|donde (queda|quedan|esta|estan)|ubicacion|address|directions|where is (it|this)|where are they|get there)\b/],
 ['resenas',/\b(resenas?|opiniones|opinan|que dicen|calificacion|reviews?|rating|people say)\b/],
 ['servicios',/\b(que (servicios )?(ofrecen?|hacen?|venden?)|servicios|what (services )?do (they|you) (offer|do|sell)|services)\b/],
];
export function temaDeFicha(text:string):TemaDeFicha|null{const t=fold(text);return t.split(' ').length>9?null:LEE.find(([,r])=>r.test(t))?.[0]??null;}
/** The same questions with nobody named: «¿Qué dicen las reseñas?». Without a page open they are about no one, and the last business seen is not assumed. */
const SIN_DUENO=/^(?:(?:y|and|pero|but) )?(?:que dicen (?:las|sus) (?:resenas|opiniones)|(?:tiene|tienen) (?:resenas|opiniones)|cual es (?:el|su) (?:telefono|numero|whatsapp|numero de telefono)|(?:como llego|como se llega|donde queda|cual es (?:la|su) direccion)|que servicios ofrecen?|(?:en|a) que zonas (?:trabajan?|atienden?)|what do (?:the|their) reviews say|(?:does it|do they) have reviews|(?:what is|whats) (?:the|their|its) (?:phone|phone number|number|address)|how do i get there|where is it|what services do they offer|what areas do they (?:work in|serve))(?: ahi| alli| there)?$/;
export const preguntaSinDueno=(text:string)=>SIN_DUENO.test(fold(text));
type Datos={nombre:string;lineas:Partial<Record<TemaDeFicha,string|null>>;/** Questions this page can answer: one whose answer is known to be empty is not here. */seguir:[TemaDeFicha|'cotizar',string][]};
const con=(...x:(false|[TemaDeFicha|'cotizar',string])[])=>x.filter((s):s is [TemaDeFicha|'cotizar',string]=>!!s);

async function negocio(slug:string,ctx:ToolContext):Promise<Datos|null>{
 const [{lugarPublico},{openStatus,openStatusText},{WEEKDAYS},{checkPlacePhone},{joinPlaceParts}]=await Promise.all([import('@/lib/directory/assistant-places'),import('@/lib/directory/open-status'),import('@/lib/directory/types'),import('@/lib/directory/phone'),import('@/lib/directory/place-address')]);
 const p=await lugarPublico(slug);if(!p)return null;
 const en=ctx.locale==='en',l=(es:string,e:string)=>en?e:es;
 if(p.status!=='published')return {nombre:p.name,lineas:{horario:l('Este lugar aparece como cerrado permanentemente.','This place is listed as permanently closed.')},seguir:[]};
 const estado=openStatus(p.hours),dicho=estado?openStatusText(estado,en,WEEKDAYS[en?'en':'es']):null,tel=checkPlacePhone(p.phone);
 const semana=p.hours.length?weekSummary({weekly:p.hours.map(h=>({weekday:h.weekday,start:h.opens,end:h.closes})),closedDates:[]},en).map(r=>`${r.days}: ${r.hours}`).join('\n'):'';
 const direccion=joinPlaceParts([p.address.line,p.address.locality,p.address.adminArea3,p.address.adminArea2,p.address.adminArea1]);
 return {nombre:p.name,seguir:con(!!dicho&&['horario',l('¿Está abierto ahora?','Is it open now?')],!!direccion&&['direccion',l('¿Cómo llego?','How do I get there?')],!!tel&&['telefono',l('¿Cuál es el teléfono?','What is the phone number?')],p.rating.count>0&&p.rating.average!=null&&['resenas',l('¿Qué dicen las reseñas?','What do the reviews say?')]),lineas:{
  horario:dicho?`${dicho.label}${dicho.detail?`, ${dicho.detail}`:''}.${semana?`\n${semana}`:''}`:null,
  telefono:tel?l(`El teléfono de ${p.name} es ${p.phone}.`,`The phone number of ${p.name} is ${p.phone}.`):null,
  direccion:direccion?`${direccion}. ${l('En su página está el botón Cómo llegar.','Its page has the Directions button.')}`:null,
  resenas:p.rating.count>0&&p.rating.average!=null?l(`${p.name} tiene ${Number(p.rating.average).toFixed(1)} de 5 con ${p.rating.count} ${p.rating.count===1?'reseña':'reseñas'}. Léalas en su página.`,`${p.name} has ${Number(p.rating.average).toFixed(1)} out of 5 from ${p.rating.count} ${p.rating.count===1?'review':'reviews'}. Read them on its page.`):l('Todavía no tiene reseñas.','It has no reviews yet.')}};
}
async function profesional(slug:string,ctx:ToolContext):Promise<Datos|null>{
 const [{fichaEnCache},{primaryPricingLabel}]=await Promise.all([import('@/lib/queries/professionals'),import('@/lib/pricing')]);
 const p=await fichaEnCache(slug);if(!p)return null;
 const en=ctx.locale==='en',l=(es:string,e:string)=>en?e:es,nombre=p.businessName?.trim()||p.fullName;
 const servicios=[...new Set((p.professions?.length?p.professions:[p.categoryId]).filter(Boolean).map(id=>getCategoryLabel(id,ctx.locale)))];
 const dichas=[...new Set([...(p.workplaces??[]).map(w=>w.name),...(p.coverage?.cantones??[]),...(p.coverage?.provincias??[])].filter(Boolean))],enteras=dichas.flatMap(z=>/^Toda la provincia de (.+)$/.exec(z)?.[1]??[]);
 // Every province is the country; a canton inside a whole province adds nothing.
 const zonas=p.coverage?.country||enteras.length>=7?[l('todo el país','the whole country')]:dichas.filter(z=>!enteras.includes(z)).map(z=>{const e=/^Toda la provincia de (.+)$/.exec(z)?.[1];return e?l(z,`all of ${e}`):z;}).slice(0,8);
 if(!zonas.length&&p.provinceName)zonas.push([p.cantonName,p.provinceName].filter(Boolean).join(', '));
 const precio=primaryPricingLabel(p.pricing,p.hourlyRate,ctx.locale);
 return {nombre,seguir:con((p.professions?.length?p.professions:[p.categoryId]).some(id=>!!id&&acceptsRequests(id))&&['cotizar',l('Pedir cotización a este profesional','Request a quote from this professional')],servicios.length>0&&['servicios',l('¿Qué servicios ofrece?','What services do they offer?')],zonas.length>0&&['zonas',l('¿En qué zonas trabaja?','What areas do they work in?')],p.reviewCount>0&&['resenas',l('¿Qué dicen las reseñas?','What do the reviews say?')]),lineas:{
  servicios:servicios.length?l(`${nombre} ofrece: ${servicios.join(', ')}.`,`${nombre} offers: ${servicios.join(', ')}.`):null,
  zonas:zonas.length?l(`${nombre} atiende en: ${zonas.join('; ')}.`,`${nombre} works in: ${zonas.join('; ')}.`):null,
  precio:precio?l(`En su perfil dice: ${precio}. El precio final depende del trabajo; puede pedirle una cotización aquí mismo.`,`The profile says: ${precio}. The final price depends on the job; you can ask for a quote right here.`):l('No publicó un precio. Puede pedirle una cotización aquí mismo.','No price is published. You can ask for a quote right here.'),
  telefono:l('Escríbale con los botones de contacto de su perfil, o pídale una cotización aquí mismo.','Use the contact buttons on the profile, or ask for a quote right here.'),
  direccion:zonas.length?l(`${nombre} atiende en: ${zonas.join('; ')}.`,`${nombre} works in: ${zonas.join('; ')}.`):null,
  resenas:p.reviewCount>0?l(`${nombre} tiene ${Number(p.ratingAvg).toFixed(1)} de 5 con ${p.reviewCount} ${p.reviewCount===1?'reseña':'reseñas'}. Léalas en su perfil.`,`${nombre} has ${Number(p.ratingAvg).toFixed(1)} out of 5 from ${p.reviewCount} ${p.reviewCount===1?'review':'reviews'}. Read them on the profile.`):l('Todavía no tiene reseñas.','No reviews yet.')}};
}
export default defineTool({
 name:'ver_ficha',group:'general',
 description:'Contestar sobre el negocio o el profesional cuya página está abierta: horario, teléfono, dirección, reseñas, servicios, zonas o precio.',
 parameters:params({tipo:'«negocio» o «profesional».',slug:'La página abierta.',tema:'Qué quiere saber.'}),
 input:z.object({tipo:textoObligatorio(20),slug:textoObligatorio(130),tema:texto(20)}),
 auth:'public',write:false,status:'live',backedBy:'dir_place_public / fichaEnCache',
 async propose(i,ctx):Promise<ToolResult>{
  const l=(es:string,e:string)=>di(ctx,es,e);
  const d=await (i.tipo==='negocio'?negocio:profesional)(i.slug,ctx).catch(()=>null);
  if(!d)return {kind:'answer',text:l('No pude leer esta página en este momento. Inténtelo de nuevo en un minuto.','I could not read this page right now. Try again in a minute.')};
  const clave=(que:string)=>`ficha:${i.tipo==='negocio'?'negocio':'profesional'}/${i.slug}:${que}`;
  const pagina=`${prefijoDeIdioma(ctx.locale)}/${i.tipo==='negocio'?'negocios':'profesionales'}/${i.slug}`;
  if(i.tema==='general'||i.tema==='otro'){
   const partes=(i.tipo==='negocio'?[d.lineas.direccion,d.lineas.horario?.split('\n')[0],d.lineas.resenas]:[d.lineas.servicios,d.lineas.zonas,d.lineas.resenas]).filter(Boolean);
   return {kind:'answer',text:`${i.tema==='otro'?l(`Eso no lo dice la página de ${d.nombre}; pregúnteselo directamente. Esto es lo que sí publica:`,`The page of ${d.nombre} does not say that; ask them directly. This is what it does say:`):`${d.nombre}:`}\n${partes.join('\n')}`,href:pagina,ctaLabel:l('Ver su página','See their page'),foco:pagina,
    hecho:['general','servicios','zonas'].map(clave),followUps:d.seguir.filter(([que])=>i.tipo==='negocio'?que==='telefono'||que==='direccion':que==='cotizar'||que==='resenas').map(([que,texto])=>({label:texto,text:texto,clave:que==='cotizar'?`cotizar:${i.slug}`:clave(que)}))};
  }
  const tema=(TEMAS as readonly string[]).includes(i.tema)?i.tema as TemaDeFicha:'servicios';
  return {kind:'answer',text:d.lineas[tema]??l('Ese dato no está publicado en esta página.','That is not published on this page.'),
   // Where a professional works is the same answer for its areas and its address.
   hecho:[tema,...(i.tipo!=='negocio'&&(tema==='direccion'||tema==='zonas')?['direccion','zonas']:[])].map(clave),
   followUps:d.seguir.filter(([que])=>que!==tema).map(([que,texto])=>({label:texto,text:texto,clave:que==='cotizar'?`cotizar:${i.slug}`:clave(que)}))};
 },
});
