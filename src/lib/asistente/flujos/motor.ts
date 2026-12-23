import {z} from 'zod';
import {defineTool,params} from '@/lib/asistente/define';
import {allowsAuth} from '@/lib/asistente/permiso';
import {temaFijo} from '@/lib/asistente/limites';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {cantonesDe,extraerValor,fold,formaValida,leerOpcion,leerValor,mostrarValor,noEntendi,partesDeZona} from '@/lib/asistente/flujos/leer';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {Campo,Datos,Fila,Flujo,Hecho,Opcion,Texto2,Valor} from '@/lib/asistente/flujos/tipos';
import type {AssistantTool,CardField,Chip,EstadoDeFlujo,ToolContext,ToolResult} from '@/lib/asistente/types';

/**
 * The engine of the guided flows. Pure: no state on the server. Each turn receives the state the browser kept, checks it again,
 * reads the message and answers with the next question, or with the summary card when nothing is missing.
 */
/** Reads open text with the model: receives the fields that are still empty and returns what it found, as text. */
export type ExtraerConModelo=(texto:string,campos:readonly Campo[])=>Promise<Record<string,unknown>|null>;
/** `duda`: the message is not an answer (a question, an emergency). The caller answers it and then repeats `pregunta`. */
export type Turno={via:'flujo';result:ToolResult}|{via:'cancelado';result:ToolResult}|{via:'duda';pregunta:ToolResult}|{via:'libre'};
/** An answer given by a control of the chat instead of by text (uploaded photos). */
export type RespuestaDirecta={campo:string;valor:string[]};

const di=(ctx:Pick<ToolContext,'locale'>,t:Texto2)=>t[ctx.locale];
const SI=/^(si|claro|correcto|ok|dale|yes|yep|sure|y)\b/,NO=/^(no|ninguna?|nada mas|eso es todo|ya no|listo|asi esta bien|nope|none|that is all|that ?s all|no more|done)\b/;
const CANCELAR=/^(cancelar|cancele|cancelelo|cancelar todo|salir|olvidelo|dejelo asi|ya no quiero|no quiero seguir|(?:ya no )?mejor (?:lo|la) dejo(?: asi| ahi| para despues)?|ya no (?:lo |la )?(?:ocupo|necesito|publico|publique)|(?:actually )?(?:dont|do not) post it|cancel|cancel it|stop|quit|exit|never mind|nevermind|forget it|(?:mejor (?:no )?)?(?:despues|luego|mas tarde|otro dia|manana) (?:lo|la) (?:hago|sigo|termino|veo)|mejor (?:no )?(?:despues|luego|mas tarde|otro dia)|maybe later|i ?ll (?:do|finish) it later|i (?:dont|do not) want (?:to continue|it anymore|this anymore))(?: (?:muchas )?gracias| thanks| thank you| por favor| please)?$/;
const OMITIR=/^(omitir|omitala|omitalo|saltar|sin eso|no tengo|no aplica|ninguno|ninguna|no por ahora|skip|skip it|none|not now|i dont have one|i don t have one)$/;
/** The same said with its name: «no tengo el anuncio», «I don't have the ad», «nunca he trabajado». Only where a question can be skipped. */
const SIN_ESO=/^(?:(?:no|aun no|todavia no) (?:lo |la |los |las )?tengo(?: \w+){0,3}|i (?:dont|don t|do not) have(?: \w+){0,3}|mejor no|(?:no|nunca) (?:he )?(?:trabajado|trabaje|estudiado|estudie)|i (?:have )?never worked)$/;
/** «No, eso es todo» in the middle of a row: the row stays as it is and there are no more. */
const TERMINA=/^(?:no )?(?:eso es todo|nada mas|solo eso|asi esta bien|that ?s all|that is all|nothing else|no more)$/;
const NO_ENTIENDE=/^(?:no (?:le )?entiendo|no entendi|(?:y )?que (?:significa|quiere decir|es)(?: eso| esto)?|what does (?:that|this|it) mean|what is that|i (?:dont|don t|do not) (?:get it|understand))(?: (?:eso|esto|la pregunta|that|this))?$/;
/** Back to what was being done: the same question again. */
const VOLVER=/^(?:(?:ok|bueno|listo|ahora si|now) )*(?:sigamos|seguimos|sigo|continuemos|continuar|volvamos|volver|volviendo|back to|lets continue|let s continue|continue)\b.{0,40}$/;
/** Another need said in the middle of an open answer: «espere, antes busque un dentista en Liberia». A person who looks for a job is
 *  answering, and in a flow about a service, «busco alguien que…» is its description. */
const ANTES_DE=/^(?:(?:ok|pero|but) )*(?:espere|espereme|un momento|antes|primero|wait|hold on|first)\b/,PIDE_BUSCAR=/\b(?:busco|busque(?:me)?|buscar|buscame|ocupo|necesito|donde (?:hay|queda)|hay (?:algun|una?)|find(?: me)?|look for|looking for|i need|where)\b/;
function esOtraNecesidad(texto:string,t:string,datos:Datos,ctx:ToolContext):boolean{
 if(datos.servicio!==undefined||!PIDE_BUSCAR.test(t)||/\b(?:trabajo|empleo|puesto|brete|job|work|position)\b/.test(t)||!objetivoDe(texto,ctx.locale))return false;
 return ANTES_DE.test(t)||/^(?:busco|busque(?:me)?|donde|find|where)\b/.test(t)&&!!lugarEnFrase(texto);
}
const CAMBIAR=/^(?:quiero |deseo |i want to |please )?(?:cambiar|cambie|corregir|corrija|editar|modificar|change|edit|fix)\b ?(?:algo|something|la respuesta|the answer)?(?: ?(.*))?$/;
const CORRIGE=/^(?:no,? |wait,? |espere,? |oops,? perdon,? |mejor |en realidad |disculpe,? |sorry,? |actually,? )/;
const PREGUNTA=/^(¿|(que|cual|cuales|como|cuando|cuanto|cuanta|cuantos|por que|para que|quien|donde|se puede|puedo|es gratis|hay que|tengo que|what|which|how|when|why|who|where|can i|do i|is it|does|should i)\b)/;

const camposDe=async(f:Flujo,datos:Datos,ctx:ToolContext)=>typeof f.campos==='function'?f.campos(datos,ctx):f.campos;
const opcionesDe=async(c:Campo,datos:Datos,ctx:ToolContext):Promise<readonly Opcion[]>=>typeof c.opciones==='function'?c.opciones(datos,ctx):c.opciones??[];
const preguntaDe=(c:Campo,datos:Datos,ctx:ToolContext)=>di(ctx,typeof c.pregunta==='function'?c.pregunta(datos,ctx):c.pregunta);
const aplica=(c:Campo,datos:Datos,ctx:ToolContext)=>!c.aplica||c.aplica(datos,ctx);

export const estadoVacio=(id:string):EstadoDeFlujo=>({id,datos:{},campo:null,omitidos:[],clave:crypto.randomUUID()});
/** Same data, same text, whatever the order of the keys. */
const huella=(d:Datos,sin:readonly string[])=>JSON.stringify(Object.keys(d).filter(k=>!sin.includes(k)).sort().map(k=>[k,d[k]]));
/** Shape of what the browser sends back; its content is checked field by field in `limpiar`. */
const valor=z.union([z.string().max(5000),z.array(z.string().max(2000)).max(40),z.array(z.record(z.string().max(40),z.string().max(5000))).max(40)]);
export const esquemaDeEstado=z.object({id:z.string().regex(/^[a-z][a-z0-9_]{2,40}$/),datos:z.record(z.string().max(60),valor),campo:z.string().max(60).nullable().default(null),omitidos:z.array(z.string().max(60)).max(60).default([]),fila:z.record(z.string().max(40),z.string().max(5000)).nullable().optional(),otra:z.boolean().optional(),cual:z.boolean().optional(),indice:z.number().int().min(0).max(100).optional(),clave:z.string().max(60).optional(),hecho:z.boolean().optional(),preparado:z.object({huella:z.string().max(30000),claves:z.array(z.string().max(60)).max(20)}).optional()});

function validarFila(c:Campo,fila:Fila,ctx:ToolContext):Campo|null{
 for(const x of c.campos??[]){
  if(!aplica(x,fila,ctx))continue;
  const v=fila[x.clave];
  if(!v){if(x.obligatorio!==false)return x;continue;}
  if(!formaValida(x,v,ctx,Array.isArray(x.opciones)?x.opciones:[])||x.validar?.(v,fila,ctx))return x;
 }
 return null;
}
async function problemaDe(c:Campo,v:Valor,datos:Datos,ctx:ToolContext):Promise<Texto2|null>{
 if(!formaValida(c,v,ctx,await opcionesDe(c,datos,ctx)))return noEntendi(c);
 if(c.tipo==='texto'&&c.min&&(v as string).trim().length<c.min)return {es:`Cuénteme un poco más (al menos ${c.min} caracteres).`,en:`Tell me a bit more (at least ${c.min} characters).`};
 if(c.tipo==='zona'&&c.precision==='canton'&&!partesDeZona(v)?.cantonId)return {es:'¿En qué cantón?',en:'In which canton?'};
 if(c.tipo==='grupo'){
  const filas=v as Fila[];
  if(filas.length<(c.min??(c.obligatorio===false?0:1)))return {es:'Falta agregar al menos una línea.',en:'Add at least one line.'};
  if(filas.some(f=>validarFila(c,f,ctx)))return {es:'Una de las líneas está incompleta.',en:'One of the lines is incomplete.'};
 }
 return c.validar?.(v,datos,ctx)??null;
}

/** Drops what is not a field of this flow, does not apply or is no longer valid, and fills what the account already has. */
async function limpiar(f:Flujo,e:EstadoDeFlujo,ctx:ToolContext):Promise<{campos:readonly Campo[];datos:Datos}>{
 let datos:Datos={};let campos=await camposDe(f,e.datos,ctx);
 // Twice: the fields may depend on the answers (the questions of a service).
 for(let i=0;i<2;i++){
  datos={};
  for(const c of campos){
   const v=e.datos[c.clave];
   if(v!==undefined&&aplica(c,datos,ctx)&&(c.tipo==='grupo'?formaValida(c,v,ctx,[]):!await problemaDe(c,v,datos,ctx)||(c.tipo==='zona'&&!!partesDeZona(v))))datos[c.clave]=v;
   else if(v===undefined&&c.deLaCuenta&&(ctx.user||c.deLaPagina)&&e.campo!==c.clave&&!e.omitidos.includes(c.clave)&&aplica(c,datos,ctx)){
    const suyo=await c.deLaCuenta(ctx,datos).catch(()=>null);
    if(suyo&&!await problemaDe(c,suyo,datos,ctx))datos[c.clave]=suyo;
   }
  }
  campos=await camposDe(f,datos,ctx);
 }
 const doc=f.documento,id=doc?e.datos[doc.campo]:null;
 if(doc&&typeof id==='string'&&id&&ctx.user&&await doc.esSuyo(id,ctx).catch(()=>false))datos[doc.campo]=id;
 return {campos,datos};
}

/** The next thing missing: field, and what is wrong with what there is. */
async function falta(campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,ctx:ToolContext):Promise<Campo|null>{
 for(const c of campos){
  if(c.generado||c.callado&&datos[c.clave]===undefined||!aplica(c,datos,ctx)||(c.conSesion&&!ctx.user))continue;
  const v=datos[c.clave];
  if(v===undefined){if(c.obligatorio!==false||!e.omitidos.includes(c.clave))return c;continue;}
  if(await problemaDe(c,v,datos,ctx))return c;
 }
 return null;
}

const LEYENDO:Texto2={es:'Leyendo su respuesta...',en:'Reading your answer...'};
/** One row of a group, in one line: the same words as the summary. */
function nombreDeFila(c:Campo,fila:Fila,datos:Datos,ctx:ToolContext):string{
 const t=c.mostrar?c.mostrar([fila],ctx,{...datos,[c.clave]:[fila]}):Object.values(fila).filter(Boolean).slice(0,2).join(', ');
 return t.split('\n')[0]!.trim()||Object.values(fila)[0]||'';
}
const AGREGAR:Texto2={es:'Agregar otra',en:'Add another'},QUITAR:Texto2={es:'Quitar',en:'Remove'};
const ES_AGREGAR=/^(agreg|sum|anad|add|otr[ao]\b|another)/,ES_QUITAR=/^(quit|elimin|borr|remov|delet)/;
const filasComoOpciones=(c:Campo,filas:readonly Fila[],datos:Datos,ctx:ToolContext):Opcion[]=>filas.map((f,i)=>{const n=nombreDeFila(c,f,datos,ctx);return {id:String(i),es:n,en:n};});
const partesDeFila=(c:Campo,fila:Fila,ctx:ToolContext):Opcion[]=>(c.campos??[]).filter(x=>fila[x.clave]!==undefined&&aplica(x,fila,ctx)).map(x=>({id:x.clave,...x.etiqueta}));
/** «Cambiar experiencia»: which row, then what of it; the other rows and the rest of that one stay. */
function preguntaCual(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,antes=''):ToolResult{
 const filas=datos[c.clave] as Fila[],fila=e.indice===undefined?undefined:filas[e.indice];
 const chips:Chip[]=[...(fila?partesDeFila(c,fila,ctx):filasComoOpciones(c,filas,datos,ctx)),fila?QUITAR:AGREGAR].map(o=>({label:di(ctx,o),text:di(ctx,o)}));
 const texto=fila?di(ctx,{es:`¿Qué cambia de "${nombreDeFila(c,fila,datos,ctx)}"?`,en:`What do you want to change in "${nombreDeFila(c,fila,datos,ctx)}"?`}):di(ctx,{es:'¿Cuál cambia?',en:'Which one do you want to change?'});
 return {kind:'question',text:[antes,texto].filter(Boolean).join('\n'),chips,flujo:{estado:{id:f.id,datos,campo:c.clave,omitidos:e.omitidos,clave:e.clave,preparado:e.preparado,cual:true,...(fila?{indice:e.indice}:{})},trabajando:di(ctx,LEYENDO)}};
}
/** A row was chosen. With a single field there is nothing to choose inside it: it is said again. */
function elegirFila(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,i:number,ctx:ToolContext):ToolResult|Promise<ToolResult>{
 const s={...e,campo:c.clave,fila:null,otra:undefined,cual:true,indice:i};
 return (c.campos??[]).length>1?preguntaCual(f,c,s,datos,ctx):pregunta(f,c,{...s,fila:{}},datos,ctx);
}

const SALTAR:Texto2={es:'Omitir',en:'Skip'};
async function pregunta(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,antes=''):Promise<ToolResult>{
 const chips:Chip[]=[];const chip=(t:Texto2)=>chips.push({label:di(ctx,t),text:di(ctx,t)});
 if(c.tipo==='grupo'&&e.cual&&!e.fila&&(datos[c.clave] as Fila[]|undefined)?.length)return preguntaCual(f,c,e,datos,ctx,antes);
 let texto=preguntaDe(c,datos,ctx),fila=e.fila?{...e.fila}:null,otra=false,indice:number|undefined;
 let actual=c;
 if(c.tipo==='grupo'){
  const filas=(datos[c.clave] as Fila[]|undefined)??[];
  // Rows that came incomplete: one by one, only what each is missing.
  let i=fila?e.indice:undefined;
  if(!fila){const j=filas.findIndex(x=>validarFila(c,x,ctx));if(j>=0){i=j;fila={...filas[j]};}}
  const vieja=e.cual&&i!==undefined?filas[i]:undefined;
  const pendiente=vieja&&fila?campoDeLaFila(c,fila,vieja,ctx):i!==undefined&&fila?validarFila(c,fila,ctx):null;
  if(pendiente&&fila){delete fila[pendiente.clave];indice=i;}
  const siguiente=pendiente??(fila||!filas.length||e.otra===false?(c.campos??[]).find(x=>aplica(x,fila??{},ctx)&&fila?.[x.clave]===undefined):undefined);
  if(siguiente){fila??={};actual=siguiente;texto=preguntaDe(siguiente,fila,ctx);const cual=indice===undefined||vieja?'':Object.values(fila)[0]??'';if(cual)texto=`${cual}: ${texto}`;
   if(vieja){const v=vieja[siguiente.clave]??'';antes=[antes,di(ctx,{es:'Ahora dice: ',en:'Now it says: '})+(siguiente.mostrar?.(v,ctx,vieja)||((c.campos??[]).length>1?v:nombreDeFila(c,vieja,datos,ctx)))].filter(Boolean).join('\n');chip(QUITAR);}}
  else{fila=null;otra=true;texto=di(ctx,c.otra??{es:'¿Agrega otra?',en:'Add another one?'});chip({es:'Sí, agregar',en:'Yes, add'});chip({es:'No, eso es todo',en:'No, that is all'});}
 }
 if(!otra){
  const opciones=await opcionesDe(actual,datos,ctx),zona=actual.tipo==='zona'?partesDeZona(datos[c.clave]):null;
  if(actual.tipo==='zona'&&zona&&!zona.cantonId&&actual.precision==='canton'){
   texto=di(ctx,{es:`¿En qué cantón de ${zona.provincia}?`,en:`In which canton of ${zona.provincia}?`});
   for(const o of cantonesDe(zona.provinciaId))chip(o);
  }else if(actual.tipo==='zona'&&!opciones.length)for(const p of ['San José','Alajuela','Cartago','Heredia','Guanacaste','Puntarenas','Limón'])chip({es:p,en:p});
  else for(const o of opciones.slice(0,24))chip(o);
  for(const s of actual.sugerencias??[])chip(s);
  if(actual.obligatorio===false)chips.push({label:di(ctx,actual.saltar??SALTAR),text:di(ctx,actual.saltar??SALTAR)});
 }
 return {kind:'question',text:[antes,texto].filter(Boolean).join('\n'),chips,
  flujo:{estado:{id:f.id,datos,campo:c.clave,omitidos:e.omitidos,clave:e.clave,preparado:e.preparado,...(fila?{fila}:{}),...(indice!==undefined?{indice}:{}),...(otra?{otra:true}:{}),...(e.cual&&fila?{cual:true}:{})},trabajando:di(ctx,await loQueHace(f,c,e,datos,ctx,actual.tipo==='grupo'||!!fila)),
   ...(actual.tipo==='archivo'&&actual.subida&&ctx.user?{subida:{campo:c.clave,tipo:actual.subida,max:actual.maxArchivos??1}}:{})}};
}

/** The field of the row being changed: the one taken out of it. */
const campoDeLaFila=(c:Campo,fila:Fila,vieja:Fila,ctx:ToolContext):Campo|null=>(c.campos??[]).find(x=>aplica(x,fila,ctx)&&fila[x.clave]===undefined&&((c.campos??[]).length===1||vieja[x.clave]!==undefined))??null;
/** What will take the time after this answer: writing, only if nothing else is left to ask. */
async function loQueHace(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,enFila:boolean):Promise<Texto2>{
 if(!f.preparar||!f.trabajando||enFila)return LEYENDO;
 const quedan=(await camposDe(f,datos,ctx)).some(x=>x.clave!==c.clave&&!x.generado&&!x.callado&&datos[x.clave]===undefined&&!e.omitidos.includes(x.clave)&&aplica(x,datos,ctx)&&!(x.conSesion&&!ctx.user)&&!!di(ctx,x.etiqueta));
 return quedan?LEYENDO:f.trabajando;
}

/** The summary card. Nothing is saved: applyConfirmed() is the only door. */
async function resumen(f:Flujo,campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,ctx:ToolContext):Promise<ToolResult>{
 const fields:CardField[]=[...(await f.encabezado?.(datos,ctx)??[])];
 for(const c of campos)if(datos[c.clave]!==undefined&&aplica(c,datos,ctx)){
  const value=c.mostrar?c.mostrar(datos[c.clave]!,ctx,datos):mostrarValor(c,datos[c.clave]!,ctx,await opcionesDe(c,datos,ctx));
  if(value)fields.push({label:di(ctx,c.etiqueta),value});
 }
 fields.push(...(await f.review?.(datos,ctx)??[]));
 const estado:EstadoDeFlujo={id:f.id,datos,campo:null,omitidos:e.omitidos,clave:e.clave??crypto.randomUUID(),preparado:e.preparado};
 return {kind:'confirm',card:{tool:f.id,title:di(ctx,f.titulo),fields,input:{datos,omitidos:e.omitidos,clave:estado.clave},confirmLabel:di(ctx,typeof f.confirmar==='function'?f.confirmar(datos,ctx):f.confirmar),flujo:estado,trabajando:di(ctx,f.trabajando??LEYENDO),...(!allowsAuth(f.auth,ctx.user)&&!ctx.user?{pideSesion:true}:{})}};
}

/** The next question or the summary, from a state. */
export async function seguir(f:Flujo,e:EstadoDeFlujo,ctx:ToolContext,antes=''):Promise<ToolResult>{
 const {campos,datos}=await limpiar(f,e,ctx);
 const no=await f.impide?.(datos,ctx);
 if(no)return {kind:'answer',text:no.text,href:no.href??null,ctaLabel:no.ctaLabel??null};
 const c=e.fila||e.otra||e.cual?campos.find(x=>x.clave===e.campo)??null:await falta(campos,datos,e,ctx);
 if(c)return pregunta(f,c,e,datos,ctx,antes);
 if(f.resultado)return f.resultado(datos,ctx);
 if(!f.preparar)return resumen(f,campos,datos,e,ctx);
 const previas=e.preparado?.claves??campos.filter(x=>x.generado).map(x=>x.clave),marca=huella(datos,previas);
 if(e.preparado?.huella===marca)return resumen(f,campos,datos,e,ctx);
 const listos=await f.preparar(datos,ctx).catch(()=>datos),claves=Object.keys(listos).filter(k=>JSON.stringify(listos[k])!==JSON.stringify(datos[k])||previas.includes(k));
 return resumen(f,campos,listos,{...e,preparado:{huella:huella(listos,claves),claves}},ctx);
}

const digitos=(t:string)=>t.replace(/\D/g,'');
/** What the model says it read has to be in the person's words: numbers digit by digit, names as written. */
function dicho(c:Campo,crudo:string,leido:Valor,texto:string,ctx:ToolContext):boolean{
 if(c.redactar)return true;
 const t=fold(texto);
 if(c.tipo==='texto')return t.includes(fold(crudo));
 if(c.tipo==='lista')return (leido as string[]).every(x=>t.includes(fold(x)));
 if(c.tipo==='fecha')return extraerValor(c,texto,ctx,[])===leido;
 if(c.tipo==='monto'||c.tipo==='numero'||c.tipo==='telefono')return digitos(texto).includes(digitos(String(leido)).replace(/0+$/,''));
 if(c.tipo==='correo')return texto.toLowerCase().includes(String(leido));
 return fold(crudo).split(' ').some(w=>w.length>2&&t.includes(w.slice(0,5)));
}

/** Facts of a message for the fields that are still empty. */
async function tomarHechos(campos:readonly Campo[],datos:Datos,texto:string,ctx:ToolContext,salvo:string|null):Promise<void>{
 for(const c of campos){
  if(datos[c.clave]!==undefined||c.clave===salvo||c.generado||c.extraer===false||!aplica(c,datos,ctx))continue;
  const v=c.extraer?await c.extraer(texto,ctx,datos):extraerValor(c,texto,ctx,await opcionesDe(c,datos,ctx));
  // A zone or a row that is not complete yet is kept: only what is missing is asked.
  if(v!==null&&(c.tipo==='zona'||(c.tipo==='grupo'?formaValida(c,v,ctx,[]):!await problemaDe(c,v,datos,ctx))))datos[c.clave]=v;
 }
}
/** The model gave back the request itself («Hágame una cotización para…») as a note or a description. */
function esElPedido(c:Campo,crudo:string,texto:string,f:Flujo):boolean{
 if(c.tipo!=='texto'||c.redactar)return false;
 const n=fold(crudo).split(' ').length,todo=fold(texto).replace(f.empieza,' ').trim().split(' ').length;
 return f.empieza.test(fold(crudo))||n>=8&&n>todo*0.6;
}
/** `inicio`: the flow it starts; null when it reads the answer to one question. */
async function tomarDelModelo(campos:readonly Campo[],datos:Datos,texto:string,ctx:ToolContext,extraer:ExtraerConModelo|undefined,inicio:Flujo|null):Promise<void>{
 const vacios=campos.filter(c=>(!inicio||c.delModelo!==false)&&datos[c.clave]===undefined&&!c.generado&&c.tipo!=='archivo'&&c.tipo!=='grupo'&&aplica(c,datos,ctx));
 if(!extraer||!vacios.length)return;
 const leido=await extraer(texto,vacios).catch(()=>null);if(!leido)return;
 for(const c of vacios){
  const crudo=leido[c.clave];if(typeof crudo!=='string'||!crudo.trim()||inicio&&esElPedido(c,crudo,texto,inicio))continue;
  const v=c.leer?await c.leer(crudo,ctx,datos):leerValor(c,crudo,ctx,await opcionesDe(c,datos,ctx));
  if(v!==null&&dicho(c,crudo,v,texto,ctx)&&!await problemaDe(c,v,datos,ctx))datos[c.clave]=v;
 }
}

/** Starts a flow with the first message: every fact in it is taken, and only what is missing is asked. */
export async function iniciar(f:Flujo,texto:string,ctx:ToolContext,o:{datos?:Datos;extraer?:ExtraerConModelo}={}):Promise<ToolResult>{
 const e=estadoVacio(f.id);
 const {campos,datos}=await limpiar(f,{...e,datos:o.datos??{}},ctx);
 await tomarHechos(campos,datos,texto,ctx,null);
 const conDatos=await camposDe(f,datos,ctx);
 await tomarHechos(conDatos,datos,texto,ctx,null);
 // The model takes 3 to 9 seconds: only for a long message of which the rules read nothing. What it could add is one question more.
 if(texto.trim().split(/\s+/).length>8&&campos.every(c=>c.conSesion||datos[c.clave]===undefined||o.datos?.[c.clave]!==undefined)){
  await tomarDelModelo(conDatos,datos,texto,ctx,o.extraer,f);
  // Some facts only apply once another is known («la hora», after the salary).
  await tomarHechos(await camposDe(f,datos,ctx),datos,texto,ctx,null);
 }
 return seguir(f,{...e,datos},ctx);
}

async function cambiar(f:Flujo,campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,resto:string,ctx:ToolContext):Promise<ToolResult|null>{
 const r=fold(resto).replace(/^(el|la|los|las|mi|the|my) /,'');
 const llenos=campos.filter(c=>di(ctx,c.etiqueta)&&datos[c.clave]!==undefined&&aplica(c,datos,ctx));
 if(!r)return {kind:'question',text:di(ctx,{es:'¿Qué quiere cambiar?',en:'What do you want to change?'}),
  chips:[...llenos,...campos.filter(c=>datos[c.clave]===undefined&&(e.omitidos.includes(c.clave)||c.callado)&&aplica(c,datos,ctx))].map(c=>({label:di(ctx,c.etiqueta),text:`${di(ctx,{es:'Cambiar',en:'Change'})} ${di(ctx,c.etiqueta).toLowerCase()}`})),flujo:{estado:{...e,datos,campo:null},trabajando:di(ctx,LEYENDO)}};
 const nombra=(c:Campo)=>[c.etiqueta.es,c.etiqueta.en,...(c.alias??[])].map(fold).filter(n=>` ${r} `.startsWith(` ${n} `)||` ${r} `.includes(` ${n} `)).sort((a,b)=>b.length-a.length)[0];
 const c=campos.filter(x=>nombra(x)).sort((a,b)=>nombra(b)!.length-nombra(a)!.length)[0];
 if(!c)return null;
 if(c.tipo==='grupo'&&(datos[c.clave] as Fila[]|undefined)?.length){
  const s={...e,campo:c.clave,fila:null,otra:undefined,cual:true,indice:undefined};
  return (datos[c.clave] as Fila[]).length===1?elegirFila(f,c,s,datos,0,ctx):preguntaCual(f,c,s,datos,ctx);
 }
 const omitidos=e.omitidos.filter(x=>x!==c.clave),sin={...datos};delete sin[c.clave];
 // «Cambiar precio a 30 mil»: the new answer is already there.
 const nuevo=/\b(?:a|por|es|to|is)\s+(.+)$/i.exec(resto)?.[1];
 if(nuevo&&c.tipo!=='grupo'&&c.tipo!=='archivo'){
  const v=c.leer?await c.leer(nuevo,ctx,datos):leerValor(c,nuevo,ctx,await opcionesDe(c,datos,ctx));
  if(v!==null&&!await problemaDe(c,v,sin,ctx))return seguir(f,{...e,datos:{...datos,[c.clave]:v},campo:null,omitidos,fila:null,otra:false,cual:undefined,indice:undefined},ctx);
 }
 return pregunta(f,c,{...e,omitidos,fila:null,otra:undefined,cual:undefined,indice:undefined},sin,ctx);
}

/** «Anotado: 2 años o más.» What was taken from an answer to another question. */
async function anotado(campos:readonly Campo[],antes:Datos,ahora:Datos,ctx:ToolContext):Promise<string>{
 const v:string[]=[];
 for(const c of campos)if(ahora[c.clave]!==undefined&&ahora[c.clave]!==antes[c.clave]){const t=(c.mostrar?c.mostrar(ahora[c.clave]!,ctx,ahora):mostrarValor(c,ahora[c.clave]!,ctx,await opcionesDe(c,ahora,ctx))).split('\n')[0]!.replace(/[.\s]+$/,''),n=di(ctx,c.etiqueta).toLowerCase();if(t)v.push(t.length>90?n:/^\d+$/.test(t)?`${n} ${t}`:t);}
 return v.length?`${di(ctx,{es:'Anotado',en:'Noted'})}: ${v.join(', ')}.`:'';
}

/** One turn: the message of the person on top of the state the browser kept. */
export async function turno(f:Flujo,previo:EstadoDeFlujo,texto:string,ctx:ToolContext,o:{respuesta?:RespuestaDirecta;extraer?:ExtraerConModelo}={}):Promise<Turno>{
 const e:EstadoDeFlujo={...previo,fila:previo.fila??null};
 const {campos,datos}=await limpiar(f,e,ctx);
 const t=fold(texto),c=campos.find(x=>x.clave===e.campo)??null;
 const listo=(result:ToolResult):Turno=>({via:'flujo',result});
 const avanzar=async(cambio:Partial<EstadoDeFlujo>,antes='')=>listo(await seguir(f,{...e,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,...cambio},ctx,antes));

 if(o.respuesta){
  const a=campos.find(x=>x.clave===o.respuesta!.campo&&x.tipo==='archivo');
  if(!a)return avanzar({datos});
  const mal=await problemaDe(a,o.respuesta.valor,datos,ctx);
  return mal?listo(await pregunta(f,a,e,datos,ctx,di(ctx,mal))):avanzar({datos:{...datos,[a.clave]:o.respuesta.valor}});
 }
 // Already done: only a change to that same record stays in the flow; anything else is a new message.
 if(e.hecho){
  const sigue={...e,hecho:undefined,clave:crypto.randomUUID()},cambia=CAMBIAR.exec(t);
  if(!t||!f.documento||!datos[f.documento.campo])return {via:'libre'};
  const nuevos=PREGUNTA.test(t)?null:await f.corregir?.(texto,datos,ctx);
  if(nuevos)return listo(await seguir(f,{...sigue,datos:nuevos,campo:null},ctx));
  const r=cambia?await cambiar(f,campos,datos,sigue,(cambia[1]??'').trim()?texto.trim().replace(/^\S+\s*/,''):'',ctx):null;
  return r?listo(r):{via:'libre'};
 }
 // Nothing said: the person came back (signed in, or reloaded). The same point of the flow.
 if(!t)return listo(c?await pregunta(f,c,e,datos,ctx):await seguir(f,{...e,datos},ctx));
 if(CANCELAR.test(t))return {via:'cancelado',result:{kind:'answer',text:di(ctx,{es:'Listo, lo dejamos ahí. No se guardó nada.',en:'Done, we stop here. Nothing was saved.'})}};
 const repetir=async()=>c?pregunta(f,c,e,datos,ctx):seguir(f,{...e,datos},ctx);
 // Emergencies, other people's data, instructions: the fixed answers win also in the middle of a flow.
 if(temaFijo(texto))return {via:'duda',pregunta:await repetir()};

 if(VOLVER.test(t))return listo(await repetir());
 if(c&&NO_ENTIENDE.test(t))return listo(await pregunta(f,c,e,datos,ctx,c.ayuda?di(ctx,c.ayuda):''));
 if(c&&(c.tipo==='texto'||c.tipo==='grupo')&&esOtraNecesidad(texto,t,datos,ctx))return {via:'duda',pregunta:await repetir()};

 const cambio=CAMBIAR.exec(t);
 if(cambio){
  // «Cambiar experiencia: en Walmart fue de 2018 a 2022» already says the new thing: the flow reads it, the rest stays.
  const nombre=fold(cambio[1]??'').replace(/^(el|la|los|las|mi|the|my) /,'');
  if(nombre&&f.corregir&&!campos.some(x=>[x.etiqueta.es,x.etiqueta.en].map(fold).includes(nombre))){const nuevos=await f.corregir(texto,datos,ctx);if(nuevos)return avanzar({datos:nuevos});}
  const resto=texto.trim().replace(/^\S*(?:quiero|deseo|please|i want to)?\s*/i,m=>/quiero|deseo|please/i.test(m)?'':m);
  const r=await cambiar(f,campos,datos,e,fold(cambio[1]??'')?resto.replace(/^\S+\s*/,''):'',ctx);
  if(r)return listo(r);
 }
 // «No, mejor un plomero»: another service, and the questions of the first one no longer apply.
 const oficio=campos.find(x=>x.tipo==='categoria'&&x!==c&&!x.generado&&typeof datos[x.clave]==='string');
 if(oficio&&CORRIGE.test(t)&&t.split(' ').length<=6){
  const otro=objetivoDe(texto,ctx.locale)?.servicio;
  if(otro&&otro!==datos[oficio.clave]&&!await problemaDe(oficio,otro,datos,ctx))return avanzar({datos:{...datos,[oficio.clave]:otro}},await anotado(campos,datos,{...datos,[oficio.clave]:otro},ctx));
 }
 // «Quite el transporte» while something else is asked.
 if(f.corregir&&c&&c.tipo!=='grupo'&&/^(?:por favor |please )?(?:quite|quitar|elimine|borre|remove|delete) \S/.test(t)){const nuevos=await f.corregir(texto,datos,ctx);if(nuevos)return avanzar({datos:nuevos});}
 // «No, el precio es 30 mil»: a correction names the answer it changes.
 if(CORRIGE.test(t)&&t.split(' ').length>2){
  const dice=texto.trim().replace(/^(?:(?:no|perd[oó]n|mejor|en realidad|disculpe|sorry|actually|wait|espere|oops)[, ]+)+/i,'');
  // «No, son 3 cuartos» at the next question: the flow knows what of the earlier answers it changes.
  const nuevos=c&&c.tipo!=='grupo'&&!PREGUNTA.test(t)?await f.corregir?.(dice,datos,ctx):null;
  if(nuevos)return avanzar({datos:nuevos});
  const r=await cambiar(f,campos.filter(x=>x!==c),datos,e,dice,ctx);
  if(r)return listo(r);
  // «Mejor en Barva» while something else is asked: a new value for what was already answered.
  if(c&&c.tipo!=='grupo'&&(c.tipo==='texto'?t.split(' ').length<=6:(c.leer?await c.leer(texto,ctx,datos):leerValor(c,texto,ctx,await opcionesDe(c,datos,ctx)))===null)){
   const otros:Datos={};await tomarHechos(campos.filter(x=>datos[x.clave]!==undefined&&['zona','fecha','opcion','numero','monto','telefono','correo'].includes(x.tipo)),otros,texto,ctx,c.clave);
   if(Object.keys(otros).length){const con={...datos,...otros};return listo(await pregunta(f,c,e,con,ctx,await anotado(campos,datos,con,ctx)));}
  }
 }
 if(!c){
  if(/^no$/.test(t)){const r=await cambiar(f,campos,datos,e,'',ctx);if(r)return listo(r);}
  const corregidos=PREGUNTA.test(t)?null:await f.corregir?.(texto,datos,ctx);
  if(corregidos)return avanzar({datos:corregidos});
  // On the summary: a new fact changes the answer it names; the rest is a question or something else.
  const nuevos:Datos={};await tomarHechos(campos.filter(x=>x.tipo!=='categoria'),nuevos,texto,ctx,null);
  if(Object.keys(nuevos).length&&!PREGUNTA.test(t))return avanzar({datos:{...datos,...nuevos}});
  // The same thing asked for again («quiero hablar con alguien» with the support case ready): its summary.
  if(f.empieza.test(t))return listo(await seguir(f,{...e,datos},ctx));
  return {via:'duda',pregunta:await seguir(f,{...e,datos},ctx)};
 }

 if(c.tipo==='grupo'){
  // Said where a list is asked, but it is another answer («Marta Solano, marta@…» where the work goes).
  const otro=!e.cual&&!(e.fila&&Object.keys(e.fila).length)?c.desvio?.(texto,ctx,datos):null;
  if(otro){const con={...datos,...otro.datos};return listo(await seguir(f,{...e,datos:con,campo:null,fila:null,otra:undefined},ctx,await anotado(campos,datos,con,ctx)));}
  return turnoDeGrupo(f,c,e,datos,texto,ctx);
 }
 if(OMITIR.test(t)||c.saltar&&[c.saltar.es,c.saltar.en].some(x=>fold(x)===t)||(c.obligatorio===false&&(/^(no|nada)$/.test(t)||TERMINA.test(t)||c.tipo!=='opcion'&&SIN_ESO.test(t)))){
  if(c.obligatorio!==false)return listo(await pregunta(f,c,e,datos,ctx,di(ctx,{es:'Este dato hace falta para continuar.',en:'This is needed to continue.'})));
  const sin={...datos};delete sin[c.clave];
  return avanzar({datos:sin,omitidos:[...new Set([...e.omitidos,c.clave])]});
 }
 const opciones=await opcionesDe(c,datos,ctx),duda=PREGUNTA.test(t)||/\?\s*$/.test(texto);
 if(c.tipo==='archivo')return duda?{via:'duda',pregunta:await repetir()}:listo(await pregunta(f,c,e,datos,ctx));
 // An open answer that is a question is a question; a closed one is tried first («¿puede ser el viernes?»).
 if(duda&&c.tipo==='texto')return {via:'duda',pregunta:await repetir()};
 const ajeno=c.desvio?.(texto,ctx,datos);
 if(ajeno){
  const con={...datos,...ajeno.datos},omitidos=ajeno.omitir?[...new Set([...e.omitidos,c.clave])]:e.omitidos;
  return listo(await seguir(f,{...e,datos:con,campo:null,omitidos},ctx,await anotado(campos,datos,con,ctx)));
 }
 // The canton after the province: «Central» only means something inside it.
 const zona=c.tipo==='zona'?partesDeZona(datos[c.clave]):null;
 const v=(zona&&!zona.cantonId?leerOpcion(texto,cantonesDe(zona.provinciaId)):null)??(c.leer?await c.leer(texto,ctx,datos):leerValor(c,texto,ctx,opciones));
 const con={...datos};
 // Several answers in one message: «Escazú, para hoy, 50 mil».
 if(v===null||c.conOtros||c.tipo!=='texto'||texto.length>80){if(v===null||c.conOtros||/[,;\n]|\s(y|and)\s/.test(texto)||texto.length>40)await tomarHechos(campos,con,texto,ctx,c.clave);}
 if(v===null){
  await tomarDelModelo([c],con,texto,ctx,t.split(' ').length>4?o.extraer:undefined,null);
  if(con[c.clave]!==undefined)return avanzar({datos:con});
  const largo=t.split(' ').length>5;
  if(duda||largo&&PIDE_BUSCAR.test(t)&&Object.keys(con).length===Object.keys(datos).length)return {via:'duda',pregunta:await pregunta(f,c,e,datos,ctx)};
  // «Atender mesas, cobrar y limpiar…» at the question before: it is the long answer the flow still needs, and it is not asked again.
  const abierta=largo&&(Object.keys(con).length===Object.keys(datos).length||/^[a-z]+(?:ar|er|ir)\b/.test(t))?campos.find(x=>x!==c&&x.tipo==='texto'&&(x.min??0)>=20&&x.obligatorio!==false&&con[x.clave]===undefined&&aplica(x,con,ctx)):undefined;
  if(abierta&&!await problemaDe(abierta,texto.trim(),con,ctx))con[abierta.clave]=texto.trim();
  return listo(await pregunta(f,c,{...e},con,ctx,await anotado(campos,datos,con,ctx)||di(ctx,noEntendi(c))));
 }
 const mal=await problemaDe(c,v,datos,ctx);
 if(mal){
  if(c.tipo==='zona')return listo(await pregunta(f,c,e,{...con,[c.clave]:v},ctx));
  return listo(await pregunta(f,c,e,con,ctx,di(ctx,mal)));
 }
 return avanzar({datos:{...con,[c.clave]:v}});
}

async function turnoDeGrupo(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,texto:string,ctx:ToolContext):Promise<Turno>{
 const t=fold(texto),filas=(datos[c.clave] as Fila[]|undefined)??[];
 const listo=(result:ToolResult):Turno=>({via:'flujo',result});
 if(e.cual&&filas.length){
  const i=e.indice,fila=i===undefined?undefined:filas[i];
  if(fila&&ES_QUITAR.test(t)){
   const quedan=filas.filter((_,n)=>n!==i),sin={...datos};if(quedan.length)sin[c.clave]=quedan;else delete sin[c.clave];
   return listo(await seguir(f,{...e,datos:sin,campo:null,fila:null,cual:undefined,indice:undefined,omitidos:quedan.length||c.obligatorio!==false?e.omitidos:[...new Set([...e.omitidos,c.clave])]},ctx));
  }
  if(!e.fila){
   if(!fila&&ES_AGREGAR.test(t))return listo(await pregunta(f,c,{...e,cual:undefined,fila:{},otra:undefined},datos,ctx));
   const elegida=leerOpcion(texto,fila?partesDeFila(c,fila,ctx):filasComoOpciones(c,filas,datos,ctx));
   if(elegida!==null&&!fila)return listo(await elegirFila(f,c,e,datos,Number(elegida),ctx));
   if(elegida!==null&&fila){const resto={...fila};delete resto[elegida];return listo(await pregunta(f,c,{...e,fila:resto},datos,ctx));}
   const nuevos=PREGUNTA.test(t)?null:await f.corregir?.(texto,datos,ctx);
   if(nuevos)return listo(await seguir(f,{...e,datos:nuevos,campo:null,cual:undefined,indice:undefined},ctx));
   if(PREGUNTA.test(t))return {via:'duda',pregunta:preguntaCual(f,c,e,datos,ctx)};
   return listo(preguntaCual(f,c,e,datos,ctx,di(ctx,{es:'Elija una de estas opciones.',en:'Choose one of these options.'})));
  }
 }
 const vieja=e.cual&&e.indice!==undefined?filas[e.indice]:undefined;
 /** A changed row: back to what was next (the summary). */
 const cambiada=async(nuevas:Fila[])=>listo(await seguir(f,{...e,datos:{...datos,[c.clave]:filas.flatMap((y,n)=>n===e.indice?nuevas:[y])},campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined},ctx));
 if(e.otra){
  if(NO.test(t)||OMITIR.test(t))return listo(await seguir(f,{...e,datos,campo:null,fila:null,otra:undefined},ctx));
  if(SI.test(t))return listo(await pregunta(f,c,{...e,fila:{},otra:undefined},datos,ctx));
 }
 // Whole rows at once, when the flow knows how to read them.
 const varias=e.fila&&Object.keys(e.fila).length?null:await c.leer?.(texto,ctx,datos);
 if(Array.isArray(varias)&&varias.length){
  const nuevas=(varias as Fila[]).filter(x=>x&&typeof x==='object').slice(0,(c.max??40)-filas.length);
  if(vieja)return cambiada(nuevas);
  const antes=c.aviso?.(texto);
  if(c.sigue?.(nuevas))return listo(await seguir(f,{...e,datos:{...datos,[c.clave]:[...filas,...nuevas]},campo:null,fila:null,otra:undefined},ctx,antes?di(ctx,antes):''));
  return listo(await pregunta(f,c,{...e,fila:null,otra:true},{...datos,[c.clave]:[...filas,...nuevas]},ctx));
 }
 const fila:Fila={...(e.fila??{})},i=e.fila&&e.indice!==undefined&&filas[e.indice]?e.indice:-1;
 const x=vieja?campoDeLaFila(c,fila,vieja,ctx):i>=0?validarFila(c,fila,ctx):(c.campos??[]).find(y=>aplica(y,fila,ctx)&&fila[y.clave]===undefined);
 if(!x)return listo(await pregunta(f,c,{...e,fila:null,otra:true},datos,ctx));
 const opciones=await opcionesDe(x,datos,ctx);
 if(PREGUNTA.test(t)&&/\?\s*$/.test(texto))return {via:'duda',pregunta:await pregunta(f,c,e,datos,ctx)};
 if(TERMINA.test(t)&&Object.keys(fila).length&&!vieja){
  // What is left of the row is skipped, if it can be.
  const cerrada:Fila={...fila};
  for(const y of c.campos??[])if(aplica(y,cerrada,ctx)&&cerrada[y.clave]===undefined){const v=y.obligatorio===false?'':await y.leer?.('omitir',ctx,cerrada);if(typeof v==='string'&&(!v||!y.validar?.(v,cerrada,ctx)))cerrada[y.clave]=v;}
  if((c.campos??[]).every(y=>!aplica(y,cerrada,ctx)||cerrada[y.clave]!==undefined)){
   const limpia=Object.fromEntries(Object.entries(cerrada).filter(([,v])=>v!==''));
   return listo(await seguir(f,{...e,datos:{...datos,[c.clave]:i>=0?filas.map((y,n)=>n===i?limpia:y):[...filas,limpia]},campo:null,fila:null,otra:undefined,indice:undefined},ctx));
  }
 }
 if(!Object.keys(fila).length&&!filas.length&&c.obligatorio===false&&(OMITIR.test(t)||/^no$/.test(t)||TERMINA.test(t)||SIN_ESO.test(t)))return listo(await seguir(f,{...e,datos,campo:null,fila:null,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx));
 if(OMITIR.test(t)&&x.obligatorio===false)fila[x.clave]='';
 else{
  const v=x.leer?await x.leer(texto,ctx,fila):leerValor(x,texto,ctx,opciones),valorTxt=typeof v==='string'?v:null;
  const mal=valorTxt===null?noEntendi(x):!formaValida(x,valorTxt,ctx,opciones)?noEntendi(x):x.validar?.(valorTxt,fila,ctx)??null;
  if(mal)return listo(await pregunta(f,c,{...e,fila},datos,ctx,di(ctx,mal)));
  fila[x.clave]=valorTxt!;
 }
 if(vieja)return cambiada([Object.fromEntries(Object.entries(fila).filter(([,v])=>v!==''))]);
 if(i>=0){
  // The row stays in the list; the next question is what it, or the next incomplete one, is missing.
  return listo(await pregunta(f,c,{...e,fila:null,indice:undefined,otra:true},{...datos,[c.clave]:filas.map((y,n)=>n===i?fila:y)},ctx));
 }
 if((c.campos??[]).some(y=>aplica(y,fila,ctx)&&fila[y.clave]===undefined))return listo(await pregunta(f,c,{...e,fila},datos,ctx));
 const completa=Object.fromEntries(Object.entries(fila).filter(([,v])=>v!==''));
 return listo(await pregunta(f,c,{...e,fila:null,otra:true},{...datos,[c.clave]:[...filas,completa]},ctx));
}

/** The fields of a flow as arguments for the model. */
export const parametrosDe=(campos:readonly Campo[])=>params(Object.fromEntries(campos.filter(c=>c.tipo!=='archivo'&&c.tipo!=='grupo').map(c=>[c.clave,`${c.paraElModelo??c.etiqueta.es}${c.redactar?': redactado claro, en el idioma de la persona, solo con lo que dijo':': con las palabras de la persona'}. Texto vacío si no lo dijo.`])),campos.map(c=>c.clave));

/** The tool of the registry: propose() = next question or summary; apply() = validates everything again and does it. */
export function herramientaDeFlujo(f:Flujo):AssistantTool{
 const entrada=z.preprocess(v=>v&&typeof v==='object'&&!('datos' in v)?{palabras:true,datos:Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==='string'&&x.trim()))}:v,
  z.object({datos:z.record(z.string().max(60),valor),omitidos:z.array(z.string().max(60)).max(60).optional().default([]),clave:z.string().max(60).optional(),palabras:z.boolean().optional()}));
 return defineTool({
  name:f.id,group:'crear',description:f.description,
  parameters:f.parameters??parametrosDe(Array.isArray(f.campos)?f.campos:[]),
  input:entrada,auth:'public',authParaAplicar:f.auth,write:true,status:'live',backedBy:`src/lib/asistente/flujos (${f.id})`,
  async propose(i,ctx){
   let datos=i.datos as Datos;
   // From the model: the person's words («fontanero», «Escazú»), read with the same readers as an answer.
   if(i.palabras){const leidos:Datos={};
    for(let n=0;n<2;n++)for(const c of await camposDe(f,leidos,ctx)){const crudo=datos[c.clave];if(typeof crudo!=='string'||leidos[c.clave]!==undefined)continue;
     const v=c.leer?await c.leer(crudo,ctx,leidos):leerValor(c,crudo,ctx,await opcionesDe(c,leidos,ctx));if(v!==null)leidos[c.clave]=v;}
    datos=leidos;}
   return seguir(f,{...estadoVacio(f.id),datos,omitidos:i.omitidos},ctx);},
  async apply(i,ctx){
   const e={...estadoVacio(f.id),datos:i.datos as Datos,omitidos:i.omitidos};
   const {campos,datos}=await limpiar(f,e,ctx);
   const no=await f.impide?.(datos,ctx);if(no)return {ok:false,error:no.text,href:no.href,ctaLabel:no.ctaLabel};
   if(await falta(campos,datos,e,ctx))return {ok:false,error:di(ctx,{es:'Falta un dato para terminar.',en:'One detail is missing.'}),siguiente:await seguir(f,{...e,datos},ctx)};
   if(f.documento&&i.datos[f.documento.campo]&&!datos[f.documento.campo])return {ok:false,error:di(ctx,{es:'Ese documento no es de su cuenta o ya no existe.',en:'That document is not in your account or no longer exists.'})};
   // A document has its id before being saved: a repeated «Confirmar» saves the same one again and gives the file.
   const mismo=!!f.documento&&!!datos[f.documento.campo];
   const vez=!mismo&&i.clave&&ctx.unaVez?await ctx.unaVez(`${f.id}:${i.clave}`):'nueva';
   const antes=vez==='repetida'?await f.yaHecho?.(datos,ctx).catch(()=>null):null;
   if(antes?.ok){return {ok:true,text:antes.text,href:antes.href,ctaLabel:antes.ctaLabel};}
   if(vez==='repetida')return {ok:false,error:di(ctx,{es:'Esto ya se envió una vez. Revise en Mi panel que haya quedado.',en:'This was already sent once. Check in My panel that it was saved.'}),href:`${prefijoDeIdioma(ctx.locale)}/dashboard/profesional`,ctaLabel:di(ctx,{es:'Abrir Mi panel',en:'Open My panel'})};
   if(vez==='sin_respuesta')return {ok:false,error:di(ctx,{es:'No se pudo guardar en este momento. Inténtelo de nuevo.',en:'It could not be saved right now. Try again.'})};
   let r:Hecho;
   try{r=await f.execute(datos,ctx);}catch(error){console.error('[flujo]',f.id,error instanceof Error?error.name:'error');r={ok:false,error:di(ctx,{es:'No se pudo terminar. Inténtelo de nuevo.',en:'It could not be finished. Try again.'})};}
   if(r.ok){const {datos:nuevos,...resto}=r;return {...resto,...(f.documento?{flujo:{id:f.id,datos:{...datos,...nuevos},campo:null,omitidos:i.omitidos,hecho:true}}:{})};}
   const clave=crypto.randomUUID();
   // The endpoint refused one answer: only that one is asked again.
   if(r.campos?.length){const sin={...datos};for(const k of r.campos)delete sin[k];const c=campos.find(x=>x.clave===r.campos![0]);if(c)return {ok:false,error:r.error,siguiente:await pregunta(f,c,e,sin,ctx)};}
   return {ok:false,error:r.error,href:r.href,ctaLabel:r.ctaLabel,clave,...(r.borrador?{borrador:r.borrador}:{})};
  },
 }) as unknown as AssistantTool;
}
