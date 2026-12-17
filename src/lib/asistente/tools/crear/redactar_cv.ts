import {z} from 'zod';
import {defineTool,params,texto} from '@/lib/asistente/define';
import type {ToolContext} from '@/lib/asistente/types';
import {lista,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';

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

function armar(i:Entrada){
 const exp=entradas(i.experiencia),edu=entradas(i.educacion);
 const habilidades=lista(i.habilidades,30),idiomas=lista(i.idiomas,10);
 const linea=(e:Entrada3)=>[[e.title,e.organization].filter(Boolean).join(' — ')+(e.period?` (${e.period})`:''),e.description].filter(Boolean).join('\n');
 const secciones:[string,string][]=[
  ['Perfil',i.resumen],
  ['Experiencia',exp.map(linea).join('\n\n')],
  ['Educación',edu.map(linea).join('\n\n')],
  ['Habilidades',habilidades.join(', ')],
  ['Idiomas',idiomas.join(', ')],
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
 description:'Redactar un currículum en español y en primera persona con los datos que dio la persona (perfil, experiencia, estudios, habilidades e idiomas). Se puede guardar en Mi panel › Currículum.',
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
 async propose(i){
  const a=armar(i);
  if(!i.resumen&&!a.exp.length)return {kind:'question',text:'Cuénteme a qué se dedica, dónde ha trabajado y por cuánto tiempo, y qué estudió. Con eso le preparo el currículum.'};
  return {kind:'confirm',card:{
   tool:'redactar_cv',
   title:i.titular?`Borrador de currículum: ${i.titular}`:'Borrador de currículum',
   fields:[...a.secciones.map(([label,value])=>({label,value})),{label:'Antes de usarlo',value:'Revise que todo sea correcto. Si lo guarda, queda como un currículum nuevo en Mi panel, donde puede editarlo y descargarlo en PDF.'}],
   input:i,
   confirmLabel:'Guardar en mi currículum',
  }};
 },
 async apply(i,ctx){
  const a=armar(i);
  if(!i.resumen&&!a.exp.length)return {ok:false,error:'El currículum está vacío.'};
  const db=await servidor.db();
  const cuenta=await datosDeLaCuenta(ctx,db);
  if(!cuenta)return {ok:false,error:'Su sesión expiró. Inicie sesión nuevamente.'};
  const {prellenar,cartaInicial,LIMITES}=await import('@/lib/cv/documento');
  const base=prellenar({nombre:cuenta.nombre,correo:cuenta.correo,cv:{experience:a.exp,education:a.edu,skills:a.habilidades}},'es');
  const cv={...base,titular:i.titular||base.titular,resumen:i.resumen.slice(0,LIMITES.resumen),idiomas:a.idiomas};
  const titulo=(i.titular?`Currículum: ${i.titular}`:'Currículum del asistente').slice(0,120);
  const {error}=await db.from('cv_documents').insert({tipo:'cv',titulo,datos:{cv,carta:cartaInicial(cv),etiqueta:titulo}});
  if(error)return {ok:false,error:/cv_documents_limit/.test(String(error.message??''))?'Ya llegó al máximo de currículums y cartas guardados. Borre uno en Mi panel para guardar este.':'No se pudo guardar el currículum. Intente de nuevo.'};
  return {ok:true,text:'Listo: el currículum quedó guardado en Mi panel. Ahí puede editarlo y descargarlo en PDF.',href:`${prefijo(ctx)}/dashboard/profesional?tab=cv`};
 },
});
