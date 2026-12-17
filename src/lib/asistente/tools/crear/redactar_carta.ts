import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Carta de presentación en español y en primera persona (regla del dueño), solo con lo que la persona contó.
 * propose() muestra la carta completa y no guarda; «Guardar carta en Mi panel» (apply) la crea como una carta nueva en
 * Mi panel › Carta (`cv_documents` tipo 'carta', solo del dueño, con la forma {cv, carta} del editor cv-builder.tsx),
 * repartida en sus cuatro partes: apertura, por qué encaja, por qué ese lugar y cierre.
 */
const PARRAFO_MAX=900; // tope de cada parte en el editor de la carta
const CARTA_MAX=2200; // LIMITES.carta
const input=z.object({puesto:textoObligatorio(160),lugar_trabajo:texto(160),destinatario:texto(160),carta:texto(6000)});
type Entrada=z.infer<typeof input>;

function partes(i:Entrada){
 const parrafos=i.carta.split(/\n\s*\n|\n/).map(p=>p.trim()).filter(Boolean)
  // Saludo y despedida los pone la plantilla de la carta; si el modelo los escribió, no se repiten.
  .filter(p=>!/^(estimad[oa]s?|se[ñn]or(a|es)?|a quien corresponda)\b.{0,80}[,:]$/i.test(p)&&!/^(saludos|atentamente|cordialmente|muchas gracias)[^.]{0,40}[,.]?$/i.test(p));
 return parrafos;
}
function revisar(i:Entrada):{pregunta:string}|{parrafos:string[]}{
 const parrafos=partes(i);
 const total=parrafos.join('\n\n');
 if(parrafos.length<2||total.length<200)return {pregunta:'Cuénteme un poco de usted para la carta: su experiencia, qué sabe hacer y por qué le interesa este puesto.'};
 if(total.length>CARTA_MAX||parrafos.some(p=>p.length>PARRAFO_MAX))return {pregunta:`La carta quedó muy larga (el máximo es ${CARTA_MAX} caracteres). ¿La resumo en menos párrafos?`};
 return {parrafos};
}

export default defineTool({
 name:'redactar_carta',
 group:'crear',
 description:'Redactar una carta de presentación en español y en primera persona para un puesto, con lo que contó la persona. Se puede guardar en Mi panel.',
 parameters:params({
  puesto:'Puesto al que aplica.',
  lugar_trabajo:'Nombre del negocio o institución donde aplica, si lo dijo; texto vacío si no.',
  destinatario:'A quién va dirigida, si lo dijo; texto vacío si no.',
  carta:'El cuerpo de la carta en PRIMERA PERSONA, de 3 a 4 párrafos separados por una línea en blanco: por qué escribe, qué experiencia y logros tiene (solo los que contó, sin inventar cifras ni títulos), por qué ese lugar y un cierre cordial. Sin saludo ni despedida ni firma. Máximo 2200 caracteres.',
 },['lugar_trabajo','destinatario']),
 input,
 auth:'signed_in',
 write:true,
 status:'live',
 backedBy:'cv_documents tipo carta (migración 268) con la forma de cv-builder.tsx; cartaInicial() de src/lib/cv/documento.ts',
 async propose(i){
  const r=revisar(i);
  if('pregunta' in r)return {kind:'question',text:r.pregunta};
  return {kind:'confirm',card:{
   tool:'redactar_carta',
   title:`Carta de presentación: ${i.puesto}${i.lugar_trabajo?` en ${i.lugar_trabajo}`:''}`,
   fields:[
    ...(i.destinatario?[{label:'Para',value:i.destinatario}]:[]),
    {label:'Carta',value:r.parrafos.join('\n\n')},
    {label:'Antes de usarla',value:'Revise que todo sea correcto. Si la guarda, queda como una carta nueva en Mi panel, donde puede editarla, firmarla y descargarla en PDF.'},
   ],
   input:i,
   confirmLabel:'Guardar carta en Mi panel',
  }};
 },
 async apply(i,ctx){
  const r=revisar(i);
  if('pregunta' in r)return {ok:false,error:r.pregunta};
  const db=await servidor.db();
  const {data:{user}}=await db.auth.getUser();
  if(!user||user.id!==ctx.user?.id)return {ok:false,error:'Su sesión expiró. Inicie sesión nuevamente.'};
  const {data:perfil}=await db.from('profiles').select('full_name').eq('id',user.id).maybeSingle();
  const {prellenar,cartaInicial}=await import('@/lib/cv/documento');
  const cv={...prellenar({nombre:String(perfil?.full_name??''),correo:String(user.email??'')},'es'),titular:i.puesto};
  const p=r.parrafos;
  // Cuatro partes del editor: la primera abre, la última cierra y lo del medio se reparte en las otras dos.
  const medio=p.slice(1,-1);
  const carta={
   ...cartaInicial(cv,{puesto:i.puesto,empresa:i.lugar_trabajo}),
   ...(i.destinatario?{destinatario:i.destinatario}:{}),
   apertura:p[0]!,
   porQueEncajo:medio.length>1?medio.slice(0,-1).join('\n\n'):medio[0]??'',
   porQueLaEmpresa:medio.length>1?medio[medio.length-1]!:'',
   cierre:p.length>1?p[p.length-1]!:'',
  };
  const titulo=[i.puesto,i.lugar_trabajo].filter(Boolean).join(' · ').slice(0,120);
  const {error}=await db.from('cv_documents').insert({tipo:'carta',titulo,datos:{cv,carta}});
  if(error)return {ok:false,error:/cv_documents_limit/.test(String(error.message??''))?'Ya llegó al máximo de currículums y cartas guardados. Borre uno en Mi panel para guardar esta.':'No se pudo guardar la carta. Intente de nuevo.'};
  return {ok:true,text:'Listo: la carta quedó guardada en Mi panel. Ahí puede editarla y descargarla en PDF.',href:`${prefijo(ctx)}/dashboard/profesional?tab=carta`};
 },
});
