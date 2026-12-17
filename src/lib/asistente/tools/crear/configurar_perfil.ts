import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import type {ToolContext} from '@/lib/asistente/types';
import {prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Completar el perfil profesional. Escribe solo dos campos de texto, con la sesión de la persona (RLS sobre
 * `professionals`, la misma fila que guarda Mi perfil en profile-editor.tsx): la descripción (`bio`, hasta 800) y el
 * nombre comercial (`business_name`, hasta 80). Horario, zonas, fotos y verificación tienen su propio editor (mapa,
 * revisión optimista del horario, subida de fotos, padrón): ahí se lleva a la persona con el enlace a esa parte.
 */
const BIO_MAX=800; // PROFILE_BIO_MAX_LENGTH
const NOMBRE_MAX=80; // NAME_MAX_LENGTH
const TEMAS=['descripcion','nombre_negocio','horario','zonas','fotos','verificar_cedula'] as const;
const input=z.object({tema:textoObligatorio(40).pipe(z.enum(TEMAS)),contenido:texto(2000)});
type Entrada=z.infer<typeof input>;

const ENLACES:Record<'horario'|'zonas'|'fotos'|'verificar_cedula',{ruta:string;texto:string;cta:string}>={
 horario:{ruta:'/dashboard/profesional?tab=profile&mode=offer&focus=hours',texto:'Su horario de atención se edita en Mi perfil, día por día, y es el mismo que ven los clientes al buscar.',cta:'Editar mi horario'},
 zonas:{ruta:'/dashboard/profesional?tab=profile&mode=offer&focus=location',texto:'Las zonas donde trabaja se eligen en Mi perfil, en «Ubicación». Puede marcar cantones, provincias o todo el país.',cta:'Editar mis zonas'},
 fotos:{ruta:'/dashboard/profesional?tab=photos',texto:'Sus fotos se suben en la sección Fotos de Mi panel. Use fotos reales de su trabajo: generan más confianza.',cta:'Subir fotos'},
 verificar_cedula:{ruta:'/dashboard/profesional?tab=profile&mode=offer&focus=verification',texto:'La verificación confirma su identidad con su cédula y le da la insignia «Verificado» en su perfil.',cta:'Verificar mi identidad'},
};

function revisar(i:Entrada):{campo:'bio'|'business_name';valor:string;etiqueta:string}|{pregunta:string}{
 const valor=i.contenido.replace(/[ \t]+/g,' ').trim();
 if(i.tema==='descripcion'){
  if(valor.length<20)return {pregunta:'¿A qué se dedica? Cuénteme sus servicios, su experiencia y dónde trabaja, y le preparo la descripción.'};
  if(valor.length>BIO_MAX)return {pregunta:`La descripción quedó de ${valor.length} caracteres y el máximo es ${BIO_MAX}. ¿Qué quiere dejar por fuera?`};
  return {campo:'bio',valor,etiqueta:'Descripción'};
 }
 if(valor.length<2)return {pregunta:'¿Cuál es el nombre comercial de su negocio?'};
 if(valor.length>NOMBRE_MAX)return {pregunta:`El nombre puede tener hasta ${NOMBRE_MAX} caracteres. ¿Cómo lo acortamos?`};
 return {campo:'business_name',valor:valor.replace(/\s+/g,' '),etiqueta:'Nombre comercial'};
}

async function miFicha(ctx:ToolContext){
 const db=await servidor.db();
 const {data:{user}}=await db.auth.getUser();
 if(!user||user.id!==ctx.user?.id)return {db,id:null as string|null};
 const {data}=await db.from('professionals').select('id').eq('profile_id',user.id).maybeSingle();
 return {db,id:(data?.id as string|undefined)??null};
}

export default defineTool({
 name:'configurar_perfil',
 group:'crear',
 description:'Completar el perfil profesional: escribir la descripción o el nombre comercial (se guardan al confirmar), o llevar al editor del horario, las zonas, las fotos o la verificación de cédula. Para agregar o cambiar un servicio o su precio use agregar_servicio.',
 parameters:params({
  tema:{description:'Qué parte del perfil.',enum:TEMAS},
  contenido:'Para descripcion: la descripción completa en primera persona, clara y profesional, solo con lo que la persona contó (sin inventar años, títulos ni precios), máximo 800 caracteres. Para nombre_negocio: el nombre tal como lo escribió. Texto vacío para los demás temas.',
 },['contenido']),
 input,
 auth:'professional',
 write:true,
 status:'live',
 backedBy:'professionals.bio / business_name (profile-editor.tsx, RLS del dueño); enlaces a Mi perfil para horario, zonas, fotos y verificación',
 async propose(i,ctx){
  if(i.tema in ENLACES){const e=ENLACES[i.tema as keyof typeof ENLACES];return {kind:'answer',text:e.texto,href:prefijo(ctx)+e.ruta,ctaLabel:e.cta};}
  const r=revisar(i);
  if('pregunta' in r)return {kind:'question',text:r.pregunta};
  return {kind:'confirm',card:{
   tool:'configurar_perfil',
   title:r.campo==='bio'?'Nueva descripción de su perfil':'Nombre comercial de su perfil',
   fields:[{label:r.etiqueta,value:r.valor},{label:'Al confirmar',value:r.campo==='bio'?'Reemplaza la descripción actual de su perfil público.':'Reemplaza el nombre comercial que se ve en su perfil.'}],
   input:{tema:i.tema,contenido:r.valor},
   confirmLabel:r.campo==='bio'?'Guardar descripción':'Guardar nombre',
  }};
 },
 async apply(i,ctx){
  if(i.tema in ENLACES)return {ok:false,error:'Esa parte del perfil se edita en Mi perfil.'};
  const r=revisar(i);
  if('pregunta' in r)return {ok:false,error:r.pregunta};
  const {db,id}=await miFicha(ctx);
  if(!id)return {ok:false,error:'No encontramos su perfil profesional. Ábralo desde Mi panel.'};
  const {error}=await db.from('professionals').update({[r.campo]:r.valor}).eq('id',id);
  if(error)return {ok:false,error:'No se pudo guardar. Intente de nuevo.'};
  await servidor.refrescarPerfiles();
  return {ok:true,text:r.campo==='bio'?'Listo: su descripción quedó guardada.':'Listo: su nombre comercial quedó guardado.',href:`${prefijo(ctx)}/dashboard/profesional?tab=profile&mode=offer`};
 },
});
