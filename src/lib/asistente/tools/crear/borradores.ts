import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {laHerramienta} from '@/lib/asistente/a-la-herramienta';
import {INTENTO} from '@/lib/asistente/tools/crear/_comun';

/**
 * The four drafting tools of before the assistant only guided (Isaac, 25-Dec-2026). What is left of each is what the model reads to
 * choose it; the answer is the manual tool (a-la-herramienta.ts). The drafting itself (propose and apply) is in git, up to round 139.
 */
type Declarada=Pick<Parameters<typeof defineTool>[0],'name'|'description'|'parameters'|'input'|'auth'>;
const soloGuia=(t:Declarada)=>defineTool({...t,group:'crear',write:false,status:'live',backedBy:'a-la-herramienta.ts',propose:async(_,ctx)=>laHerramienta(t.name,ctx)});

const TEMAS=['descripcion','nombre_negocio','horario','zonas','fotos','verificar_cedula'] as const;
export const configurar_perfil=soloGuia({
 name:'configurar_perfil',
 description:'Completar el perfil profesional: escribir la descripción o el nombre comercial (se guardan al confirmar), o llevar al editor del horario, las zonas, las fotos o la verificación de cédula. Para agregar o cambiar un servicio o su precio use agregar_servicio.',
 parameters:params({
  tema:{description:'Qué parte del perfil.',enum:TEMAS},
  contenido:'Para descripcion: la descripción completa en primera persona, clara y profesional, solo con lo que la persona contó (sin inventar años, títulos ni precios), máximo 800 caracteres. Para nombre_negocio: el nombre tal como lo escribió. Texto vacío para los demás temas.',
 },['contenido']),
 input:z.object({tema:textoObligatorio(40).pipe(z.enum(TEMAS)),contenido:texto(2000)}),
 auth:'professional',
});

export const redactar_carta=soloGuia({
 name:'redactar_carta',
 description:'Redactar una carta de presentación en primera persona, en el idioma en que escribe la persona, para un puesto, con lo que contó la persona. Se puede guardar en Mi panel.',
 parameters:params({
  puesto:'Puesto al que aplica.',
  lugar_trabajo:'Nombre del negocio o institución donde aplica, si lo dijo; texto vacío si no.',
  destinatario:'A quién va dirigida, si lo dijo; texto vacío si no.',
  carta:'El cuerpo de la carta en PRIMERA PERSONA, de 3 a 4 párrafos separados por una línea en blanco: por qué escribe, qué experiencia y logros tiene (solo los que contó, sin inventar cifras ni títulos), por qué ese lugar y un cierre cordial. Sin saludo ni despedida ni firma. Máximo 2200 caracteres.',
 },['lugar_trabajo','destinatario']),
 input:z.object({puesto:textoObligatorio(160),lugar_trabajo:texto(160),destinatario:texto(160),carta:texto(6000),id:INTENTO}),
 auth:'signed_in',
});

export const redactar_cv=soloGuia({
 name:'redactar_cv',
 description:'Redactar un currículum en primera persona, en el idioma en que escribe la persona, con los datos que dio la persona (perfil, experiencia, estudios, habilidades e idiomas). Se puede guardar en Mi panel › Currículum.',
 parameters:params({
  titular:'Puesto u oficio que busca o ejerce («Electricista residencial»); texto vacío si no lo dijo.',
  resumen:'Perfil profesional de 2 a 4 oraciones en PRIMERA PERSONA («Soy…», «Tengo…»), claro y profesional, solo con lo que contó: no invente años, títulos, logros ni cifras. Máximo 600 caracteres.',
  experiencia:'Un trabajo por renglón con el formato «Puesto | Lugar de trabajo | Período | Logros en primera persona». Solo lo que dijo; texto vacío si no dijo nada.',
  educacion:'Un estudio por renglón con el formato «Título | Institución | Período». Solo lo que dijo; texto vacío si no hay.',
  habilidades:'Habilidades separadas por comas, solo las que mencionó; texto vacío si no hay.',
  idiomas:'Idiomas separados por comas con su nivel si lo dijo; texto vacío si no hay.',
 },['titular','experiencia','educacion','habilidades','idiomas']),
 input:z.object({
 titular:texto(160),
 resumen:texto(600),
 experiencia:texto(4000),
 educacion:texto(3000),
 habilidades:texto(800),
 idiomas:texto(300),
 id:INTENTO,
}),
 auth:'signed_in',
});

export const redactar_resena=soloGuia({
 name:'redactar_resena',
 description:'Ayudar a escribir una reseña honesta sobre un profesional o negocio que la persona contrató o visitó. Devuelve un borrador para copiar; la persona la publica ella misma.',
 parameters:params({
  destino:'Nombre del profesional o negocio.',
  experiencia:'Lo que contó de su experiencia, con sus palabras.',
  estrellas:'De 1 a 5 si lo dijo; texto vacío si no.',
  texto:'La reseña en PRIMERA PERSONA y en el idioma en que escribió la persona, de 2 a 5 oraciones, honesta y respetuosa: solo lo que contó (lo bueno y lo malo), sin exagerar, sin inventar ni agregar datos personales o teléfonos.',
 },['estrellas','texto']),
 input:z.object({
 destino:textoObligatorio(200),
 experiencia:textoObligatorio(2000),
 estrellas:texto(10),
 texto:texto(1500),
}),
 auth:'signed_in',
});
