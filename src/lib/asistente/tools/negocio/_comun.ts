import {plegado} from '@/lib/asistente/plegar';
import type {ConfirmCard,CardField,ToolResult} from '@/lib/asistente/types';

/**
 * Piezas puras de las herramientas de «Mi negocio» (sin servidor, sin imports relativos: los tests de node las cargan
 * directo). Entienden montos en colones («45 mil», «₡45.000», «1,5 millones»), renglones de cotización («pintar 3
 * cuartos, 45 mil cada uno»), fechas y horas en español de Costa Rica («mañana a las 3», «el lunes») y los estados de
 * seguimiento de un trabajo. Hora de Costa Rica: UTC-6 todo el año.
 */

export const fold=(t:string)=>plegado(t);

// ------------------------------------------------------------------ números y montos
const PALABRAS:Record<string,number>={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,
 dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiuno:21,veintidos:22,veinticinco:25,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,
 cien:100,ciento:100,doscientos:200,trescientos:300,cuatrocientos:400,quinientos:500,seiscientos:600,setecientos:700,ochocientos:800,novecientos:900,medio:0.5,media:0.5};
const PALABRA_RE=Object.keys(PALABRAS).sort((a,b)=>b.length-a.length).join('|');
/** «45.000», «45 000», «1.250.000», «45,5», «45» → número (separadores de miles fuera; decimales con coma o punto). */
export function numeroCR(raw:string):number|null{
 const t=raw.trim().replace(/\s+/g,' ');
 if(/^\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?$/.test(t))return Number(t.replace(/,\d{1,2}$/,'').replace(/[.\s]/g,''));
 if(/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(t))return Number(t.replace(/\.\d{1,2}$/,'').replace(/,/g,''));
 if(/^\d+(?:[.,]\d+)?$/.test(t))return Number(t.replace(',','.'));
 const w=PALABRAS[fold(t)];return w===undefined?null:w;
}
const NUM=`(?:\\d{1,3}(?:[.\\s]\\d{3})+(?:,\\d{1,2})?|\\d{1,3}(?:,\\d{3})+|\\d+(?:[.,]\\d+)?|${PALABRA_RE})`;
/**
 * Un monto con marca de dinero: ₡, «colones», «mil», «millón» o 4+ cifras. «3 cuartos» no es un monto.
 * Grupos: 1 = ₡, 2 = número, 3 = mil/millones, 4 = «y medio».
 */
const MONTO_RE=new RegExp(`(₡\\s*)?\\b(${NUM})(?:\\s*(millones|mill[oó]n|mil|k)(?![a-záéíóúñ])(\\s+y\\s+medio)?)?(?:\\s*(?:colones|colon|cols?)\\b)?`,'gi');
type MontoHallado={value:number;index:number;end:number};
function montoDe(m:RegExpExecArray):number|null{
 const [whole,colon,num,unit,yMedio]=m;
 const n=numeroCR(num!);if(n===null)return null;
 const u=unit?fold(unit):'';
 const digits=num!.replace(/[.\s,]/g,'');
 const bigNumber=/^\d{4,}$/.test(digits)&&!/[.,]\d{1,2}$/.test(num!);
 const hasMoney=!!colon||!!u||/\bcol(?:on(?:es)?|s)?\b/.test(fold(whole))||bigNumber;
 if(!hasMoney)return null;
 const factor=u.startsWith('millon')?1_000_000:u==='mil'||u==='k'?1000:1;
 const value=(n+(yMedio?0.5:0))*factor;
 return Number.isFinite(value)&&value>0?Math.round(value):null;
}
/** «cuarenta y cinco mil» → «45 mil»; «medio millón» → «0.5 millon»; «un millón» → «1 millon». */
function sumaPalabras(text:string){
 // «Veintidós», «veintiún», «veintitrés».
 return text.replace(/(?<!\p{L})veinti(un[oa]?|[uú]n|d[oó]s|tr[eé]s|cuatro|cinco|s[eé]is|siete|ocho|nueve)(?!\p{L})/giu,(_,u:string)=>{const f=fold(u);return String(20+(f.startsWith('un')?1:PALABRAS[f]!));}).replace(new RegExp(`\\b(${PALABRA_RE})\\s+y\\s+(${PALABRA_RE})\\b`,'gi'),(all,a:string,b:string)=>{
  const x=PALABRAS[fold(a)],y=PALABRAS[fold(b)];
  return x!==undefined&&y!==undefined&&x>=20&&x%10===0&&y<10&&y>=1?String(x+y):all;
 }).replace(/\bmill[oó]n\s+y\s+medio\b/gi,'1.5 millones');
}
/** Todos los montos del texto, en orden. */
export function montosEn(text:string):MontoHallado[]{
 const src=sumaPalabras(text),out:MontoHallado[]=[];
 // La suma de palabras cambia el largo del texto: los índices son del texto normalizado.
 for(const m of src.matchAll(MONTO_RE)){const value=montoDe(m as RegExpExecArray);if(value!==null)out.push({value,index:m.index!,end:m.index!+m[0].length});}
 return out;
}
/** Un monto en colones («45 mil», «₡45.000», «45000», «1,5 millones», «medio millón»). Solo un número también vale (el campo ya es «monto»). */
export function parseMonto(raw:string|null|undefined):number|null{
 const t=(raw??'').trim();if(!t)return null;
 const found=montosEn(t);if(found.length)return found[0]!.value;
 const bare=t.replace(/^₡\s*/,'');if(!/^\d/.test(bare))return null;
 const n=numeroCR(bare);return n!==null&&n>=1?Math.round(n):null;
}
/** Como en el documento y en el resto de la app: ₡45.000, y ₡45,000 en un texto en inglés. */
export function colones(value:number,en=false){return '₡'+String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g,en?',':'.');}

// ------------------------------------------------------------------ renglones de cotización
export type Renglon={description:string;quantity:number;unit_price:number};
const CADA=/\b(cada\s+un[oa]|cada\s+cosa|cada|c\/u|c\.u\.|por\s+unidad|por\s+cada|la\s+unidad|unitario)\b/i;
const quitarNombre=(text:string,cliente:string)=>{
 const name=cliente.trim();if(!name)return text;
 const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return text.replace(new RegExp(`\\s*\\b(?:a|para|de|donde|con)\\s+(?:don\\s+|doña\\s+|dona\\s+)?${escaped}\\b`,'gi'),' ').replace(new RegExp(`\\b${escaped}\\b`,'gi'),' ');
};
const limpiar=(t:string)=>{
 const s=t.replace(/\b(?:cada\s+un[oa]|c\/u|por\s+unidad)\b/gi,' ').replace(/^(?:[\s,.;:+-]|y(?!\p{L}))+|[\s,.;:+-]+$/gu,'').replace(/^(?:y|e|mas|más|aparte|ademas|además)\s+/i,'').replace(/\s+(?:a|en|por|de)$/i,'').replace(/\s{2,}/g,' ').trim();
 return s?s.charAt(0).toUpperCase()+s.slice(1):'';
};
/**
 * Texto libre → renglones. Cada monto cierra un renglón con el texto que lo precede. «3 cuartos, 45 mil cada uno»
 * = 3 × ₡45.000; «135 mil por los 3 cuartos» = 1 × ₡135.000 (no se divide). Sin montos y con `montoTotal` = un renglón.
 */
export function parseRenglones(detalle:string,opts:{cliente?:string;montoTotal?:number|null}={}):Renglon[]{
 const text=sumaPalabras(quitarNombre(detalle.replace(/\s+/g,' ').trim(),opts.cliente??''));
 const amounts=montosEn(text),out:Renglon[]=[];
 let cursor=0;
 for(let i=0;i<amounts.length;i++){
  const a=amounts[i]!,nextStart=amounts[i+1]?.index??text.length;
  let before=text.slice(cursor,a.index);
  // Lo que sigue al monto hasta el próximo separador («cada uno», «c/u») pertenece a este renglón.
  const afterRaw=text.slice(a.end,nextStart),afterMatch=/^[^,;\n]*?(?=[,;\n]|\s+y\s+|$)/.exec(afterRaw);
  const after=afterMatch?afterMatch[0]:'';
  cursor=a.end+(CADA.test(after)?after.length:0);
  const perUnit=CADA.test(after)||CADA.test(before.slice(-25));
  before=before.replace(/(?<!\p{L})(?:cada\s+un[oa]\s+)?(?:a|en|por|de)\s*$/iu,'').replace(CADA,' ');
  const qty=new RegExp(`\\b(${NUM})\\s+(?!mil\\b|millon|colones)([a-záéíóúñ]{3,}|ac\\b|tv\\b)`,'i').exec(before);
  let quantity=1;
  if(perUnit&&qty){const q=numeroCR(qty[1]!);if(q!==null&&q>0&&q<=9999)quantity=Math.round(q*100)/100;}
  let description=limpiar(before);
  if(perUnit&&qty&&quantity!==1)description=limpiar(before.replace(qty[0]!,qty[2]!));
  // «135 mil por los 3 cuartos»: el trabajo viene después del monto (y es el total, no se divide).
  if(!description&&after&&!CADA.test(after)){description=limpiar(after.replace(/^\s*(?:por|para|de)\s+(?:(?:el|la|los|las)\s+)?/i,''));cursor=a.end+after.length;}
  if(!description)description=out.length?'Otro trabajo':'Trabajo';
  if(a.value>222_222_222)continue;
  out.push({description:description.slice(0,500),quantity,unit_price:Math.round(a.value)});
 }
 if(!out.length&&opts.montoTotal&&opts.montoTotal>0){
  const description=limpiar(text)||'Trabajo';
  out.push({description:description.slice(0,500),quantity:1,unit_price:Math.round(opts.montoTotal)});
 }
 return out.slice(0,20);
}
export type ModoIva='incluido'|'mas_iva'|'exento';
/** IVA como lo entiende el editor de cotizaciones: por defecto «incluido» (quote-editor-modal). */
export function parseIva(...texts:(string|null|undefined)[]):ModoIva{
 const t=fold(texts.filter(Boolean).join(' '));
 if(/\b(exent|sin iva|no lleva iva|no cobra iva)/.test(t))return 'exento';
 if(/(\bmas iva\b|\+\s*iva|\bmas el iva\b|\biva aparte\b|\bsin incluir (el )?iva\b|\bmas_iva\b|\bmas impuestos?\b)/.test(t))return 'mas_iva';
 return 'incluido';
}
export const IVA_LABEL:Record<ModoIva,string>={incluido:'IVA (13 %) incluido en los precios',mas_iva:'Más IVA (13 %)',exento:'Exento de IVA'};

// ------------------------------------------------------------------ fechas y horas (Costa Rica)
const DIAS=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const weekdayOf=(date:string)=>new Date(date+'T00:00:00Z').getUTCDay();
const validYmd=(y:number,m:number,d:number)=>{const s=`${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;const p=new Date(s+'T00:00:00Z');return Number.isFinite(p.getTime())&&p.toISOString().slice(0,10)===s?s:null;};
/** Una fecha se acepta solo entre hace un año y dentro de dos (igual que saneDate del asistente de Pro). */
export function fechaSana(value:string|null,today:string){return value&&value>=addDays(today,-366)&&value<=addDays(today,731)?value:null;}
export function diaSemana(date:string){return ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'][weekdayOf(date)]!;}
/** «miércoles 23 de diciembre de 2026». */
export function fechaLarga(date:string){const [y,m,d]=date.split('-').map(Number);return `${diaSemana(date)} ${d} de ${MESES[m!-1]} de ${y}`;}

/**
 * Fecha en español de Costa Rica → AAAA-MM-DD. «hoy», «mañana», «pasado mañana», «el lunes» (el próximo; si hoy es
 * lunes, el de la otra semana), «el otro lunes» / «el lunes de la otra semana» (+7), «en 3 días», «dentro de ocho días»,
 * «el 5 de enero», «5/1», «el 20» y AAAA-MM-DD.
 */
export function parseFecha(raw:string|null|undefined,today:string):string|null{
 const t=fold((raw??'').trim());if(!t)return null;
 const iso=/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);if(iso)return fechaSana(validYmd(+iso[1]!,+iso[2]!,+iso[3]!),today);
 if(/\bpasado\s+manana\b/.test(t))return addDays(today,2);
 // «mañana» como día, no «de/en/por la mañana».
 if(/(^|[^a-z])manana\b/.test(t)&&!/\b(?:de|en|por|esta|la)\s+manana\b/.test(t.replace(/\b(?:para\s+)?manana\s+(?:en|por|de)\s+la\s+manana\b/,'manana')))return addDays(today,1);
 if(/\bmanana\s+(?:en|por|de)\s+la\s+manana\b/.test(t))return addDays(today,1);
 if(/\bhoy\b/.test(t))return today;
 const en=/\b(?:en|dentro\s+de)\s+(\d{1,3}|[a-z]+)\s+(dias?|semanas?)\b/.exec(t);
 if(en){const n=numeroCR(en[1]!);if(n!==null&&n>0){const days=en[2]!.startsWith('semana')?n*7:n===8&&/ocho/.test(en[1]!)?7:n===15&&/quince/.test(en[1]!)?14:n;return fechaSana(addDays(today,days),today);}}
 const dm=new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${MESES.join('|')})(?:\\s+(?:de|del)\\s+(\\d{4}))?`).exec(t)??/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
 if(dm){
  const day=+dm[1]!,month=MESES.includes(dm[2]!)?MESES.indexOf(dm[2]!)+1:+dm[2]!;
  let year=dm[3]?+dm[3].padStart(4,'20'):+today.slice(0,4);
  let date=validYmd(year,month,day);
  if(date&&!dm[3]&&date<today){year++;date=validYmd(year,month,day);}
  return fechaSana(date,today);
 }
 const wd=new RegExp(`\\b(${DIAS.join('|')})\\b`).exec(t);
 if(wd){
  const target=DIAS.indexOf(wd[1]!);let diff=(target-weekdayOf(today)+7)%7;if(diff===0)diff=7;
  if(new RegExp(`\\b(?:el\\s+)?otro\\s+${wd[1]}\\b|\\b${wd[1]}\\s+de\\s+la\\s+(?:otra|proxima)\\s+semana\\b|\\b${wd[1]}\\s+de\\s+la\\s+semana\\s+que\\s+viene\\b`).test(t)&&diff<7)diff+=7;
  return addDays(today,diff);
 }
 const solo=/\b(?:el|para\s+el)\s+(\d{1,2})\b(?!\s*(?::|h\b|horas?|de\s+la|am|pm|y\s+media))/.exec(t);
 if(solo){
  const day=+solo[1]!;let [y,m]=[+today.slice(0,4),+today.slice(5,7)];
  let date=validYmd(y,m,day);if(!date||date<today){m++;if(m>12){m=1;y++;}date=validYmd(y,m,day);}
  return fechaSana(date,today);
 }
 return null;
}

/**
 * Hora en español de Costa Rica → HH:MM (24 h). «a las 3» = 15:00 (de 1 a 6 sin «mañana» es de la tarde), «a las 8» = 08:00,
 * «3 pm», «8 de la mañana», «7 de la noche», «3 y media», «4 y cuarto», «mediodía», «15:30».
 */
export function parseHora(raw:string|null|undefined):string|null{
 const t=fold((raw??'').trim());if(!t)return null;
 if(/\b(medio\s*dia|mediodia)\b/.test(t))return '12:00';
 if(/\bmedia\s*noche|medianoche\b/.test(t))return '00:00';
 const hm=/\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(t);
 let hour:number|null=null,minute=0;
 if(hm){hour=+hm[1]!;minute=+hm[2]!;}
 else{
  const words='una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce';
  const m=new RegExp(`\\b(?:a\\s+las?|las?|tipo|como\\s+a\\s+las?|eso\\s+de\\s+las?)\\s+(\\d{1,2}|${words})\\b|\\b(\\d{1,2})\\s*(?:am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?|h\\b|horas)|\\b(\\d{1,2}|${words})\\s+(?:de\\s+la\\s+(?:manana|tarde|noche|madrugada)|y\\s+media|y\\s+cuarto|en\\s+punto)`).exec(t);
  if(!m)return null;
  const n=numeroCR(m[1]??m[2]??m[3]!);if(n===null||n>23)return null;
  hour=n;
  if(/\by\s+media\b/.test(t))minute=30;else if(/\by\s+cuarto\b/.test(t))minute=15;
 }
 if(hour<=12){
  const pm=/\b(tarde|noche|pm|p\.\s?m)/.test(t),am=/\b(de\s+la\s+manana|en\s+la\s+manana|por\s+la\s+manana|madrugada|am\b|a\.\s?m)/.test(t);
  if(pm&&hour<12)hour+=12;
  else if(am&&hour===12)hour=0;
  else if(!pm&&!am&&!hm&&hour>=1&&hour<=6)hour+=12;
 }
 return `${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
}
/** 12 h para mostrar: «3:00 p. m.». */
export function horaLarga(hm:string){const [h,m]=hm.split(':').map(Number);const suffix=h!<12?'a. m.':'p. m.';const h12=h!%12===0?12:h!%12;return `${h12}:${String(m).padStart(2,'0')} ${suffix}`;}
/** Inicio y fin de una cita en hora de Costa Rica (UTC-6), como los guarda la agenda («…-06:00»). */
export function rangoCita(date:string,hm:string,minutes=60){
 const start=`${date}T${hm}:00-06:00`;
 const end=new Date(Date.parse(start)+minutes*60000-6*3600000).toISOString().slice(0,19)+'-06:00';
 return {start,end};
}

// ------------------------------------------------------------------ clientes y estados
/** Clientes activos que coinciden con el nombre (todas las palabras del nombre están en el cliente). */
export function clientesQueCoinciden<C extends {name:string;archived?:boolean}>(nombre:string,clientes:C[],score:(ref:string,cand:string)=>number):C[]{
 const active=clientes.filter(c=>!c.archived);
 const full=active.filter(c=>score(nombre,c.name)>=0.99);
 const exact=full.filter(c=>fold(c.name).trim()===fold(nombre).trim());
 return exact.length===1?exact:full;
}
export function preguntaCliente(nombre:string,candidatos:{name:string}[]):ToolResult{
 if(!candidatos.length)return {kind:'question',text:`No encontré a "${nombre}" entre sus clientes. ¿Desea registrarlo primero como cliente, o lo escribió con otro nombre?`};
 return {kind:'question',text:`Tiene varios clientes que coinciden con "${nombre}": ${candidatos.slice(0,6).map(c=>c.name).join('; ')}. ¿Con cuál desea hacerlo? Escriba el nombre completo.`};
}
export function preguntaProyecto(referencia:string,candidatos:{label:string}[],reason:'ambiguous'|'not_found'):ToolResult{
 if(reason==='not_found'||!candidatos.length)return {kind:'question',text:`No encontré un trabajo de "${referencia}". ${candidatos.length?`Sus trabajos recientes: ${candidatos.map(c=>c.label).join('; ')}. `:''}¿Cuál es?`};
 return {kind:'question',text:`Hay varios trabajos que coinciden con "${referencia}": ${candidatos.map(c=>c.label).join('; ')}. ¿Cuál es?`};
}
/** Palabras del profesional → estado. Primero un estado de SU lista con la misma raíz; si no hay, la posición típica. */
const SINONIMOS:[RegExp,(statuses:string[])=>string|undefined][]=[
 [/\b(entregad|entregamos|entregue|entrego|ya se entreg|retir|recogi)/,s=>s[s.length-1]],
 [/\b(listo|lista|termin|acab|finaliz|complet)/,s=>s[s.length-2]],
 [/\b(repuesto|material|pieza|esperando)/,()=>undefined],
 [/\b(diagnost|revis|evalu)/,()=>undefined],
 [/\b(proceso|trabajando|empez|inici|arranc|en ello|avanz)/,()=>undefined],
 [/\b(recibid|ingres|llego|recib)/,s=>s[0]],
];
/** Estado escrito libremente → uno de la lista del negocio (exacto), o null para preguntar. */
export function estadoDeSeguimiento(texto:string,statuses:string[]):string|null{
 const t=fold(texto).trim();if(!t)return null;
 const exact=statuses.find(s=>fold(s)===t);if(exact)return exact;
 const contains=statuses.filter(s=>t.includes(fold(s))||fold(s).includes(t)&&t.length>=4);if(contains.length===1)return contains[0]!;
 for(const [re,fallback] of SINONIMOS)if(re.test(t)){const found=statuses.find(x=>re.test(fold(x)))??fallback(statuses);if(found)return found;}
 return null;
}

// ------------------------------------------------------------------ tarjetas y respuestas
export function tarjeta(tool:string,title:string,fields:(CardField|null|false|undefined)[],input:Record<string,unknown>):ToolResult{
 const card:ConfirmCard={tool,title,fields:fields.filter((f):f is CardField=>!!f&&!!f.value),input,confirmLabel:'Confirmar'};
 return {kind:'confirm',card};
}
export const SIN_ACCESO:ToolResult={kind:'answer',text:'Esta acción de Mi negocio necesita una sesión de administrador verificada. Vuelva a entrar e intente de nuevo.'};
export const SIN_ACCESO_APPLY={ok:false as const,error:'No tiene acceso a esta acción. Vuelva a entrar e intente de nuevo.'};
export const FALLO_LECTURA:ToolResult={kind:'answer',text:'No pude leer sus datos de Mi negocio en este momento. Intente de nuevo en un momento.'};
export const FALLO_GUARDADO={ok:false as const,error:'No se pudo guardar. Revise Mi negocio antes de repetir: puede que el cambio ya esté hecho.'};
export const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
