import {z} from 'zod';
import {defineTool,params,texto} from '@/lib/asistente/define';
import type {ToolContext} from '@/lib/asistente/types';
import {guardarUnaVez,INTENTO,l,SESION,lista,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Borrador de currículum en español, en primera persona (regla del dueño: el texto del CV y de la carta va en primera
 * persona), armado SOLO con lo que la persona contó. propose() muestra el borrador completo en la tarjeta y no guarda
 * nada; «Guardar en mi currículum» (apply) lo crea como un currículum nuevo en Mi panel › Currículum: la tabla
 * `cv_documents` (solo del dueño, RLS, tope de 20 documentos), con la misma forma que guarda el editor (cv-builder.tsx:
 * {cv: CvDocumento, carta: Carta}). Ahí se edita y se descarga en PDF.
 */
const input=z.object({
 titular:texto(160),
 resumen:texto(600),
 experiencia:texto(4000),
 educacion:texto(3000),
 habilidades:texto(800),
 idiomas:texto(300),
 id:INTENTO,
});
type Entrada=z.infer<typeof input>;
type Entrada3={title:string;organization:string;period:string;description:string};

/** Un puesto o estudio por renglón: «Puesto | Lugar | Período | Logros». Los campos de más van a la descripción. */
function entradas(texto:string):Entrada3[]{
 return texto.split('\n').map(l=>l.trim().replace(/^[-•]\s*/,'')).filter(Boolean).slice(0,12).map(l=>{
  const [title='',organization='',period='',...resto]=l.split('|').map(v=>v.trim());
  return {title:title.slice(0,160),organization:organization.slice(0,160),period:period.slice(0,80),description:resto.join(' | ').slice(0,1000)};
 }).filter(e=>e.title);
}

function armar(i:Entrada,ctx:Pick<ToolContext,'locale'>){
 const exp=entradas(i.experiencia),edu=entradas(i.educacion);
 const habilidades=lista(i.habilidades,30),idiomas=lista(i.idiomas,10);
 const linea=(e:Entrada3)=>[[e.title,e.organization].filter(Boolean).join(' — ')+(e.period?` (${e.period})`:''),e.description].filter(Boolean).join('\n');
 const secciones:[string,string][]=[
  [l(ctx,'Perfil','Profile'),i.resumen],
  [l(ctx,'Experiencia','Experience'),exp.map(linea).join('\n\n')],
  [l(ctx,'Educación','Education'),edu.map(linea).join('\n\n')],
  [l(ctx,'Habilidades','Skills'),habilidades.join(', ')],
  [l(ctx,'Idiomas','Languages'),idiomas.join(', ')],
 ];
 return {exp,edu,habilidades,idiomas,secciones:secciones.filter(([,v])=>v.trim())};
}

async function datosDeLaCuenta(ctx:ToolContext,db:Awaited<ReturnType<typeof servidor.db>>){
 const {data:{user}}=await db.auth.getUser();
 if(!user||user.id!==ctx.user?.id)return null;
 const {data:perfil}=await db.from('profiles').select('full_name').eq('id',user.id).maybeSingle();
 return {nombre:String(perfil?.full_name??'').trim(),correo:String(user.email??'')};
}

export default defineTool({
 name:'redactar_cv',
 group:'crear',
 description:'Redactar un currículum en primera persona, en el idioma en que escribe la persona, con los datos que dio la persona (perfil, experiencia, estudios, habilidades e idiomas). Se puede guardar en Mi panel › Currículum.',
 parameters:params({
  titular:'Puesto u oficio que busca o ejerce («Electricista residencial»); texto vacío si no lo dijo.',
  resumen:'Perfil profesional de 2 a 4 oraciones en PRIMERA PERSONA («Soy…», «Tengo…»), claro y profesional, solo con lo que contó: no invente años, títulos, logros ni cifras. Máximo 600 caracteres.',
  experiencia:'Un trabajo por renglón con el formato «Puesto | Lugar de trabajo | Período | Logros en primera persona». Solo lo que dijo; texto vacío si no dijo nada.',
  educacion:'Un estudio por renglón con el formato «Título | Institución | Período». Solo lo que dijo; texto vacío si no hay.',
  habilidades:'Habilidades separadas por comas, solo las que mencionó; texto vacío si no hay.',
  idiomas:'Idiomas separados por comas con su nivel si lo dijo; texto vacío si no hay.',
 },['titular','experiencia','educacion','habilidades','idiomas']),
 input,
 auth:'signed_in',
 write:true,
 status:'live',
 backedBy:'cv_documents (migración 268) con la forma de cv-builder.tsx; prellenar() y cartaInicial() de src/lib/cv/documento.ts',
 async propose(i,ctx){
  const a=armar(i,ctx);
  if(!i.resumen&&!a.exp.length)return {kind:'question',text:l(ctx,'Cuénteme a qué se dedica, dónde ha trabajado y por cuánto tiempo, y qué estudió. Con eso le preparo el currículum.','Tell me what you do, where you have worked and for how long, and what you studied. With that I will prepare your résumé.')};
  return {kind:'confirm',card:{
   tool:'redactar_cv',
   title:i.titular?l(ctx,`Borrador de currículum: ${i.titular}`,`Draft résumé: ${i.titular}`):l(ctx,'Borrador de currículum','Draft résumé'),
   fields:[...a.secciones.map(([label,value])=>({label,value})),{label:l(ctx,'Antes de usarlo','Before you use it'),value:l(ctx,'Revise que todo sea correcto. Si lo guarda, queda como un currículum nuevo en Mi panel, donde puede editarlo y descargarlo en PDF.','Check that everything is correct. If you save it, it becomes a new résumé in My panel, where you can edit it and download it as a PDF.')}],
   input:{...i,id:crypto.randomUUID()},
   confirmLabel:l(ctx,'Guardar en mi currículum','Save to my résumés'),
  }};
 },
 async apply(i,ctx){
  const a=armar(i,ctx);
  if(!i.resumen&&!a.exp.length)return {ok:false,error:l(ctx,'El currículum está vacío.','The résumé is empty.')};
  const db=await servidor.db();
  const cuenta=await datosDeLaCuenta(ctx,db);
  if(!cuenta)return {ok:false,error:SESION(ctx)};
  const {prellenar,cartaInicial,LIMITES}=await import('@/lib/cv/documento');
  const base=prellenar({nombre:cuenta.nombre,correo:cuenta.correo,cv:{experience:a.exp,education:a.edu,skills:a.habilidades}},ctx.locale);
  const cv={...base,titular:i.titular||base.titular,resumen:i.resumen.slice(0,LIMITES.resumen),idiomas:a.idiomas};
  const titulo=(i.titular?`${l(ctx,'Currículum','Résumé')}: ${i.titular}`:l(ctx,'Currículum del asistente','Résumé from the assistant')).slice(0,120);
  const error=await guardarUnaVez(db,'cv_documents',i.id,{tipo:'cv',titulo,datos:{cv,carta:cartaInicial(cv),etiqueta:titulo}});
  if(error)return {ok:false,error:/cv_documents_limit/.test(String(error.message??''))?l(ctx,'Ya llegó al máximo de currículums y cartas guardados. Borre uno en Mi panel para guardar este.','You reached the maximum of saved résumés and letters. Delete one in My panel to save this one.'):l(ctx,'No se pudo guardar el currículum. Intente de nuevo.','The résumé could not be saved. Try again.')};
  return {ok:true,text:l(ctx,'Listo: el currículum quedó guardado en Mi panel. Ahí puede editarlo y descargarlo en PDF.','Done: the résumé is saved in My panel. You can edit it there and download it as a PDF.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=cv`};
 },
});
