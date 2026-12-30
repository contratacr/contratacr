import {plegado} from '@/lib/asistente/plegar';
import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {getCantonsByProvince,getCantonById,getProvinceById} from '@/lib/data/cr-geography';
import {getCategoryLabel} from '@/lib/data/categories';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {fechaDelTexto} from '@/lib/asistente/fechas';
import {lugarDe,lugarDudoso,lugarEnFrase,type Lugar} from '@/lib/asistente/tools/buscar/entender';
import {colones,fechaValida,lista,montos} from '@/lib/asistente/tools/crear/_comun';
import type {Campo,Fila,Opcion,Texto2,Valor} from '@/lib/asistente/flujos/tipos';
import type {ToolContext} from '@/lib/asistente/types';

/** Readers by type of field. Rules only (0 neurons); null = not understood, never a guess. */
export const fold=unaVezPorTexto((t:string)=>plegado(t).replace(/[^a-z0-9@.+]+/g,' ').replace(/(^|\s)[.]+|[.]+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim(),400);

const COMUNES=new Set('para otro otra este esta estos estas hasta desde solo sobre algo with this that from into only just other some more menos mas than tengo have necesito need quiero want electrico electrica electric techo techos roof profesional professional'.split(' '));
/** One form for «goteras» and «gotera», and for «labadora» and «lavadora»: as it sounds. */
const singular=(w:string)=>(w.length>4?w.replace(/([a-z]{4})(?:ing|ed)$/,'$1').replace(/e?s?$/,''):w).replace(/v/g,'b').replace(/z|c(?=[eiy])/g,'s').replace(/(^|[^cs])h/g,'$1').replace(/ll/g,'y'),ACCION=/^(?:cambi|repar|arregl|instal|pon|acer|limpi|constru|rebis|mantenimient|replac|repair|install|chang|clean|build|check|nueb|new)/;
export function leerOpcion(texto:string,opciones:readonly Opcion[],suelto=false):string|null{
 const t=fold(texto);if(!t)return null;
 const nombres=(o:Opcion)=>[o.es,o.en,...(o.alias??[])].map(fold);
 const igual=opciones.find(o=>o.id===texto||nombres(o).includes(t));if(igual)return igual.id;
 // «Son 3 cuartos y la sala» is «Varios cuartos».
 const cuantos=/\b(?:[2-9]|[1-9]\d|dos|tres|cuatro|cinco|seis|two|three|four|five|six) ([a-z]{4,}s)\b/.exec(t)?.[1],algunos=cuantos?opciones.filter(o=>nombres(o).some(n=>new RegExp(`^(?:varios|varias|several) ${cuantos}\\b`).test(n))):[];
 if(algunos.length===1)return algunos[0]!.id;
 // «4 cuartos y 3 baños»: the option with that number of rooms.
 const cuartos=/\b(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|one|two|three|four|five|six) (?:cuartos?|habitacion(?:es)?|dormitorios?|recamaras?|bedrooms?|rooms?)\b/.exec(t)?.[1];
 if(cuartos&&opciones.some(o=>/\bhabitaciones\b|\bbedrooms\b/.test(nombres(o).join(' ')))){
  const n=Number(cuartos)||NUMEROS[cuartos]||0,suya=opciones.find(o=>{const e=fold(o.es);if(/oficina|local|piso/.test(e))return false;const v=(e.match(/\d+/g)??[]).map(Number);return v.includes(n)||/ o mas\b/.test(e)&&v.length>0&&n>=v[0]!;});
  if(suya)return suya.id;
 }
 // Inside a longer answer: the longest name said, and only if one option is named.
 const dichos=opciones.filter(o=>!suelto||!/^(other|any|unknown|several)$/.test(o.id)).flatMap(o=>nombres(o).filter(n=>n.length>=(suelto?3:2)&&!(suelto&&/^\d+$/.test(n))&&` ${t} `.includes(` ${n} `)).map(n=>({o,n})));
 // «Inside and outside» is «Interior y exterior».
 const varios=[...new Set(dichos.map(d=>d.o))],juntos=varios.length>1?opciones.filter(o=>!varios.includes(o)&&varios.every(x=>` ${fold(o.es)} `.includes(` ${fold(x.es)} `))):[];
 if(juntos.length===1)return juntos[0]!.id;
 const max=Math.max(0,...dichos.map(d=>d.n.length)),mejores=new Set(dichos.filter(d=>d.n.length===max).map(d=>d.o.id));
 if(mejores.size===1)return [...mejores][0]!;
 if(mejores.size)return null;
 // «arreglar una fuga» is «Una fuga o goteo»: a word that only one option has.
 const palabras=(o:Opcion)=>new Set(nombres(o).flatMap(n=>n.split(' ')).filter(w=>w.length>=4&&!COMUNES.has(w)).map(singular));
 const juegos=opciones.map(o=>({id:o.id,w:palabras(o)})),en=new Set(t.split(' ').map(singular));
 const toca=(vale:(w:string)=>boolean)=>juegos.filter(j=>!/^(other|any|unknown|several)$/.test(j.id)&&[...j.w].some(w=>vale(w)&&en.has(w)&&juegos.every(k=>k===j||!k.w.has(w))));
 // The thing says more than the verb: «cambiar unas canoas» is the gutters, not «Cambiar el techo».
 const cosas=toca(w=>!ACCION.test(w)),tocadas=cosas.length?cosas:toca(()=>true);
 return tocadas.length===1?tocadas[0]!.id:null;
}
/** «Una fuga y cambiar la ducha»: every option said, as ids joined by commas. One that does not combine («No sé») goes alone. */
export function leerOpciones(texto:string,opciones:readonly Opcion[],solas:readonly string[]=[],suelto=false):string|null{
 const partes=texto.split(/\s*(?:[,;/\n+]|\s(?:y|e|and|adem[aá]s|tambi[eé]n|also|plus)\s)\s*/i).filter(p=>p.trim().length>1);
 const entero=leerOpcion(texto,opciones,suelto),ids=new Set(partes.length>1?partes.flatMap(p=>leerOpcion(p,opciones,suelto)??[]):[]);
 if(entero&&(!ids.size||fold(texto)===fold(opciones.find(o=>o.id===entero)?.es??'')||fold(texto)===fold(opciones.find(o=>o.id===entero)?.en??'')))return entero;
 if(entero)ids.add(entero);
 const con=opciones.filter(o=>ids.has(o.id)&&!solas.includes(o.id)).map(o=>o.id);
 return con.length?con.join(','):[...ids][0]??null;
}
const NUMEROS:Record<string,number>={un:1,uno:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10};
Object.setPrototypeOf(NUMEROS,null);

const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const DIAS:Record<string,string>={monday:'lunes',tuesday:'martes',wednesday:'miercoles',thursday:'jueves',friday:'viernes',saturday:'sabado',sunday:'domingo',today:'hoy','day after tomorrow':'pasado manana',tomorrow:'manana'};
/** «el 15 de enero», «15/1», «mañana», «next Friday», «en 2 semanas», «fin de mes» → AAAA-MM-DD, today or later. */
export function leerFecha(texto:string,hoy:string):string|null{
 let t=fold(texto).replace(/setiembre/g,'septiembre');
 const iso=/\b(\d{4}) (\d{2}) (\d{2})\b/.exec(t);if(iso)return fechaValida(`${iso[1]}-${iso[2]}-${iso[3]}`,hoy)||null;
 const [ano,,]=hoy.split('-').map(Number) as [number,number,number];
 const arma=(d:number,m:number,a?:number)=>{
  if(m<1||m>12||d<1||d>31)return null;
  const f=(y:number)=>fechaValida(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`,hoy)||null;
  return a?f(a<100?2000+a:a):f(ano)??f(ano+1);
 };
 const mes=(n:string)=>{const i=MESES.findIndex(m=>n===m||(n.length===3&&m.startsWith(n))),j=MONTHS.findIndex(m=>n===m||(n.length===3&&m.startsWith(n)));return (i>=0?i:j)+1;};
 const nombre=`(${[...MESES,...MONTHS].join('|')}|${[...MESES,...MONTHS].map(m=>m.slice(0,3)).join('|')})`;
 const a=new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: de| of)? ${nombre}\\b(?:(?: de| del|) (\\d{4}))?`).exec(t);if(a)return arma(Number(a[1]),mes(a[2]!),a[3]?Number(a[3]):undefined);
 const b=new RegExp(`\\b${nombre} (\\d{1,2})(?:st|nd|rd|th)?\\b(?: (\\d{4}))?`).exec(t);if(b)return arma(Number(b[2]),mes(b[1]!),b[3]?Number(b[3]):undefined);
 const c=/(?:^|\s)(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s|$|[.,])/.exec(texto);if(c)return arma(Number(c[1]),Number(c[2]),c[3]?Number(c[3]):undefined);
 const mas=(n:number)=>new Date(Date.parse(hoy+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 const d=/\b(?:en|dentro de|in) (\d{1,2}|[a-z]+) (dias?|days?|semanas?|weeks?|mes(?:es)?|months?)\b/.exec(t);
 if(d){const n=Number(d[1])||NUMEROS[d[1]!];if(n)return mas(n*(/^(d)/.test(d[2]!)?1:/^(s|w)/.test(d[2]!)?7:30));}
 if(/\b(fin de mes|final de mes|end of the month)\b/.test(t)){const [y,m]=hoy.split('-').map(Number) as [number,number];return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);}
 for(const [en,es] of Object.entries(DIAS))t=t.replace(new RegExp(`\\b${en}\\b`,'g'),es);
 return fechaDelTexto(t.replace(/\bmanana\b/g,'mañana').replace(/pasado mañana/g,'pasado mañana'),hoy);
}
export const fechaDicha=(iso:string,en:boolean)=>{const [y,m,d]=iso.split('-').map(Number) as [number,number,number];return en?`${MONTHS[m-1]![0]!.toUpperCase()}${MONTHS[m-1]!.slice(1)} ${d}, ${y}`:`${d} de ${MESES[m-1]} de ${y}`;};

export const zonaDe=(l:Lugar)=>l.cantonId?`canton:${l.cantonId}`:`provincia:${l.provinciaId}`;
/** «canton:sj-es» → its ids and its name; null when it is not a real place. */
export function partesDeZona(v:Valor|undefined):{provinciaId:string;cantonId:string|null;provincia:string;canton:string|null;etiqueta:string}|null{
 const m=/^(canton|provincia):([a-z0-9-]{1,20})$/.exec(typeof v==='string'?v:'');if(!m)return null;
 if(m[1]==='provincia'){const p=getProvinceById(m[2]!);return p?{provinciaId:p.id,cantonId:null,provincia:p.name,canton:null,etiqueta:p.name}:null;}
 const c=getCantonById(m[2]!),p=c&&getProvinceById(m[2]!.split('-')[0]!);
 return c&&p?{provinciaId:p.id,cantonId:c.id,provincia:p.name,canton:c.name,etiqueta:c.name===p.name?c.name:`${c.name}, ${p.name}`}:null;
}
export const cantonesDe=(provinciaId:string):Opcion[]=>getCantonsByProvince(provinciaId).map(c=>({id:`canton:${c.id}`,es:c.name,en:c.name}));

export const leerTelefono=(t:string)=>{const m=/(?:\+?\s?506[\s-]?)?([245678]\d{3})[\s.-]?(\d{4})(?!\d)/.exec(t);return m&&!/\d$/.test(t.slice(0,m.index))?m[1]!+m[2]!:/^\+\d[\d\s-]{7,17}$/.test(t.trim())?'+'+t.replace(/\D/g,''):null;};
export const leerCorreo=(t:string)=>/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i.exec(t)?.[0].toLowerCase()??null;
export function leerNumero(t:string):string|null{const f=fold(t),m=/\b\d{1,9}\b/.exec(f.replace(/(\d)[.\s](?=\d{3}(\D|$))/g,'$1'));if(m)return String(Number(m[0]));const w=f.split(' ').find(x=>NUMEROS[x]);return w?String(NUMEROS[w]):null;}

/** The direct answer to a question. */
export function leerValor(c:Campo,texto:string,ctx:ToolContext,opciones:readonly Opcion[]):Valor|null{
 const t=texto.trim();if(!t)return null;
 switch(c.tipo){
  case 'texto':return t.slice(0,c.max??2000);
  case 'opcion':return c.varias?leerOpciones(t,opciones,c.solas):leerOpcion(t,opciones);
  case 'categoria':return leerOpcion(t,opciones)??objetivoDe(t,ctx.locale)?.servicio??null;
  case 'zona':{if(partesDeZona(t))return t;if(lugarDudoso(t))return null;const l=lugarDe(t)??lugarEnFrase(t)?.lugar;return l?zonaDe(l):null;}
  case 'fecha':return leerFecha(t,ctx.today.date);
  // «450» after a price question is not 450 mil: it stays as said and the validation asks when it makes no sense.
  case 'monto':{const m=montos(t.replace(/₡|crc|colones/gi,' '))[0];return m?String(m):null;}
  case 'numero':return leerNumero(t);
  case 'telefono':return leerTelefono(t);
  case 'correo':return leerCorreo(t);
  case 'lista':return lista(t.replace(/\s+(y|and)\s+(?=[^,]*$)/i,', '),c.max??30);
  default:return null;
 }
}
/** The same fact inside a longer message. Open texts and numbers are never taken from there without their own `extraer`. */
export function extraerValor(c:Campo,texto:string,ctx:ToolContext,opciones:readonly Opcion[]):Valor|null{
 switch(c.tipo){
  case 'opcion':return c.varias?leerOpciones(texto,opciones,c.solas,true):leerOpcion(texto,opciones,true);
  case 'categoria':{const z=lugarEnFrase(texto);return objetivoDe(z?` ${fold(texto)} `.replace(` ${z.frase} `,' '):texto,ctx.locale)?.servicio??null;}
  case 'zona':{const x=lugarDudoso(texto);if(x&&!x.habitual)return null;const l=lugarEnFrase(texto)?.lugar;return l?zonaDe(l):null;}
  case 'fecha':return leerFecha(texto,ctx.today.date);
  case 'telefono':return leerTelefono(texto);
  case 'correo':return leerCorreo(texto);
  default:return null;
 }
}
const NO_ENTENDI:Partial<Record<Campo['tipo'],Texto2>>={
 opcion:{es:'Elija una de las opciones.',en:'Choose one of the options.'},
 categoria:{es:'No reconocí ese servicio. Dígalo de otra forma, por ejemplo "fontanería" o "pintura".',en:'I did not recognize that service. Say it another way, for example "plumbing" or "painting".'},
 zona:{es:'No reconocí ese lugar. Escriba un cantón o una provincia de Costa Rica.',en:'I did not recognize that place. Type a canton or a province of Costa Rica.'},
 fecha:{es:'No entendí la fecha. Escríbala así: "15 de enero". Tiene que ser de hoy en adelante.',en:'I did not understand the date. Write it like this: "January 15". It must be today or later.'},
 monto:{es:'Escriba el monto en colones, por ejemplo "25 000" o "25 mil".',en:'Write the amount in colones, for example "25,000".'},
 numero:{es:'Escriba un número.',en:'Type a number.'},
 telefono:{es:'Escriba un número de 8 dígitos.',en:'Type an 8-digit number.'},
 correo:{es:'Ese correo no parece completo.',en:'That email does not look complete.'},
};
/** «San Rafael» as an answer: a known place, in several cantons. */
export function noEntendiEsto(c:Campo,texto:string):Texto2{
 const x=c.tipo==='zona'?lugarDudoso(texto):null;if(!x)return noEntendi(c);
 const l=[...new Set(x.sitios.map(s=>s.canton).filter(Boolean))].slice(0,6).join(', ');
 return {es:`Hay varios lugares llamados ${x.nombre}. Escriba el cantón, por ejemplo: ${l}.`,en:`There are several places called ${x.nombre}. Type the canton, for example: ${l}.`};
}
export const noEntendi=(c:Campo)=>c.noEntendi??NO_ENTENDI[c.tipo]??{es:'No entendí la respuesta.',en:'I did not understand the answer.'};

/** The reader accepts it back as it is: what arrives from the browser or the model has the right shape. */
export function formaValida(c:Campo,v:Valor,ctx:ToolContext,opciones:readonly Opcion[]):boolean{
 if(c.tipo==='grupo')return Array.isArray(v)&&v.length<=(c.max??40)&&v.every(f=>!!f&&typeof f==='object'&&Object.values(f as Fila).every(x=>typeof x==='string'&&x.length<=5000));
 if(c.tipo==='lista'||c.tipo==='archivo')return Array.isArray(v)&&v.length<=(c.maxArchivos??c.max??30)&&v.every(x=>typeof x==='string'&&x.length<=2000);
 if(typeof v!=='string'||!v||v.length>(c.max??5000))return false;
 switch(c.tipo){
  case 'opcion':{const ids=c.varias?v.split(','):[v];return ids.every(i=>opciones.some(o=>o.id===i))&&(ids.length<2||!ids.some(i=>c.solas?.includes(i)));}
  case 'categoria':return opciones.length?opciones.some(o=>o.id===v):getCategoryLabel(v,'es')!==v&&/^[a-z0-9_-]{2,80}$/.test(v);
  case 'zona':return !!partesDeZona(v);
  case 'fecha':return !!fechaValida(v,ctx.today.date);
  case 'monto':case 'numero':return /^\d{1,12}$/.test(v);
  case 'telefono':return /^\+?\d{8,18}$/.test(v);
  case 'correo':return leerCorreo(v)===v.toLowerCase();
  default:return true;
 }
}
export function mostrarValor(c:Campo,v:Valor,ctx:ToolContext,opciones:readonly Opcion[]):string{
 const en=ctx.locale==='en';
 if(c.tipo==='archivo')return Array.isArray(v)?en?`${v.length} ${v.length===1?'photo':'photos'}`:`${v.length} ${v.length===1?'foto':'fotos'}`:'';
 if(c.tipo==='grupo')return (v as Fila[]).map(f=>(c.campos??[]).filter(x=>f[x.clave]).map(x=>x.mostrar?x.mostrar(f[x.clave]!,ctx,f):mostrarValor(x,f[x.clave]!,ctx,Array.isArray(x.opciones)?x.opciones:[])).join(' · ')).join('\n');
 if(Array.isArray(v))return (v as string[]).join(', ');
 switch(c.tipo){
  case 'opcion':{const ids=c.varias?v.split(','):[v],o=opciones.filter(x=>ids.includes(x.id));return o.length?o.map(x=>x[ctx.locale]).join('; '):v;}
  case 'categoria':return getCategoryLabel(v,ctx.locale);
  case 'zona':return partesDeZona(v)?.etiqueta??v;
  case 'fecha':return fechaDicha(v,en);
  case 'monto':return colones(Number(v),en);
  case 'telefono':return v.replace(/^\+?506(?=\d{8}$)/,'').replace(/^(\d{4})(\d{4})$/,'$1-$2');
  default:return v;
 }
}
