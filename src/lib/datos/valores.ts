import {Falla,NoSabe} from './errores';
import type {Columna,Tipo} from './tipos';

// Values as Postgres takes them and as the API writes them.

const NOMBRE:Record<Tipo,string>={uuid:'uuid',texto:'text',corto:'smallint',entero:'integer',grande:'bigint',numero:'numeric',si:'boolean',json:'json',hora:'timestamp with time zone',dia:'date',reloj:'time',lista:'text[]'};
const mal=(t:Tipo,v:unknown):never=>{throw new Falla(t==='hora'||t==='dia'||t==='reloj'?'22007':'22P02',t==='json'?'invalid input syntax for type json':`invalid input syntax for type ${NOMBRE[t]}: "${String(v)}"`);};
const UUID=/^\{?([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})\}?$/i;

/** A time in UTC with its microseconds, as the API writes it: text that sorts as time. */
export function hora(v:unknown):string{
 if(v instanceof Date)return deMs(v.getTime());
 const m=typeof v==='string'?/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?\s*(Z|[+-]\d\d(?::?\d\d)?)?)?$/i.exec(v.trim()):null;if(!m)return mal('hora',v);
 const [,y,mo,d,h='0',mi='0',s='0',f='',z='Z']=m,micros=Math.round(Number(`0.${f||0}`)*1e6),zone=/^z$/i.test(z)?0:(z[0]==='-'?-1:1)*(Number(z.slice(1,3))*60+Number(z.slice(3).replace(':','')||0));
 const dia=new Date(Date.UTC(+y!,+mo!-1,+d!));if(y==='0000'||dia.getUTCFullYear()!==+y!||dia.getUTCMonth()!==+mo!-1||dia.getUTCDate()!==+d!||+h>24||(h==='24'&&(+mi||+s||Number(f)))||+mi>59||+s>60)throw new Falla('22008',`date/time field value out of range: "${String(v)}"`);
 if(Math.abs(zone)>=960||Number(z.slice(3).replace(':','')||0)>59)throw new Falla('22009',`time zone displacement out of range: "${String(v)}"`);
 const ms=Date.UTC(+y!,+mo!-1,+d!,+h,+mi-zone,+s)+Math.floor(micros/1e6)*1000;if(ms<DESDE||ms>HASTA)throw new Falla('22008',`date/time field value out of range: "${String(v)}"`);
 return conMicros(ms,micros%1e6);
}
/** Years 1 to 9999: outside of them the API writes other things (BC, five digits), that text does not order. */
const DESDE=Date.parse('0001-01-01T00:00:00Z'),HASTA=Date.parse('9999-12-31T23:59:59Z');
const conMicros=(ms:number,micros:number)=>`${new Date(ms).toISOString().slice(0,19)}${micros?`.${String(micros).padStart(6,'0').replace(/0+$/,'')}`:''}+00:00`;
export const deMs=(ms:number)=>conMicros(Math.floor(ms/1000)*1000,(ms-Math.floor(ms/1000)*1000)*1000);
const dia=(v:unknown):string=>{const m=typeof v==='string'?/^(\d{4}-\d\d-\d\d)(?:[T ].*)?$/.exec(v.trim()):null;if(!m)return mal('dia',v);hora(m[1]);return m[1]!;};

/** A time of the day, to the second. */
function reloj(v:unknown):string{
 const m=typeof v==='string'?/^(\d\d?):(\d\d)(?::(\d\d))?$/.exec(v.trim()):null;if(!m)return mal('reloj',v);
 const h=+m[1]!,mi=+m[2]!,s=+(m[3]??0);if(h>24||mi>59||s>59||(h===24&&(mi||s)))throw new Falla('22008',`date/time field value out of range: "${String(v)}"`);
 return `${String(h).padStart(2,'0')}:${m[2]}:${m[3]??'00'}`;
}

/** An array of Postgres written as text: {a,"b c",NULL}. */
export function listaDe(v:string):(string|null)[]{
 const s=v.trim();if(!/^\{[\s\S]*\}$/.test(s))throw new Falla('22P02',`malformed array literal: "${v}"`,{details:'Array value must start with "{" or dimension information.'});
 const out:(string|null)[]=[];let i=1;if(s.slice(1,-1).trim()==='')return out;
 for(;;){
  let one='',quoted=false;while(s[i]===' ')i++;
  if(s[i]==='"'){quoted=true;i++;while(i<s.length&&s[i]!=='"'){if(s[i]==='\\')i++;one+=s[i++]??'';}i++;while(s[i]===' ')i++;}
  else while(i<s.length&&s[i]!==','&&s[i]!=='}'){if(s[i]==='{')throw new NoSabe('an array inside another');if(s[i]==='\\')i++;one+=s[i++]??'';}
  out.push(!quoted&&/^null$/i.test(one.trim())?null:quoted?one:one.trim());
  if(s[i]===',') {i++;continue;}
  if(s[i]==='}'&&i===s.length-1)return out;
  throw new Falla('22P02',`malformed array literal: "${v}"`);
 }
}

/** Postgres does not keep half of a character nor the character zero: neither in a text nor inside of a JSON. */
function cabeTexto(s:string,json=false):string{
 if(!s.isWellFormed())throw new Falla(json?'22P02':'22021',json?'invalid input syntax for type json':'invalid byte sequence for encoding "UTF8"');
 if(s.includes('\0'))throw new Falla(json?'22P05':'22021',json?'unsupported Unicode escape sequence':'invalid byte sequence for encoding "UTF8": 0x00',json?{details:`${String.fromCharCode(92)}u0000 cannot be converted to text.`}:{});
 return s;
}
/** The body of a request. Half of a character is refused before anything looks at it, as the API does. */
export function leeCuerpo(s:string|null,vacio:string):unknown{
 try{return JSON.parse(s||vacio,(k,v:unknown)=>{if(!k.isWellFormed()||(typeof v==='string'&&!v.isWellFormed()))throw new SyntaxError();return v;});}
 catch{throw new Falla('PGRST102','Empty or invalid json',{status:400});}
}
/** The same, everywhere inside. */
export function cabeJson<T>(v:T):T{
 if(typeof v==='string')cabeTexto(v,true);else if(typeof v==='number'&&!Number.isFinite(v))throw new Falla('22P02','invalid input syntax for type json');
 else if(Array.isArray(v))v.forEach(cabeJson);else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){cabeTexto(k,true);cabeJson(x);}
 return v;
}
const ENTEROS:Partial<Record<Tipo,number>>={corto:32_768,entero:2_147_483_648,grande:Number.MAX_SAFE_INTEGER};
/** The value of a column: also what it measures. */
export function valorDe(c:Columna,v:unknown,texto=false):unknown{
 const x=valor(c.tipo,v,texto);if(!c.medida||x===null)return x;const [n,d=0]=c.medida;
 if(c.tipo==='texto'){const s=[...x as string];if(s.length<=n)return x;if(s.slice(n).every(y=>y===' '))return s.slice(0,n).join('');throw new Falla('22001',`value too long for type character varying(${n})`);}
 if(c.tipo==='numero'){const y=redondea(x as number,d);if(Math.abs(y)>=10**(n-d))throw new Falla('22003','numeric field overflow',{details:`A field with precision ${n}, scale ${d} must round to an absolute value less than ${n===d?'1':`10^${n-d}`}.`});return y;}
 return x;
}
/** Half away from zero, over the digits that are written: as numeric. */
function redondea(x:number,d:number):number{const [m,e='0']=String(Math.abs(x)).split('e') as [string,string?];return Math.sign(x)*Number(`${Math.round(Number(`${m}e${+e+d}`))}e-${d}`);}

/** The value that is kept in the row (as JavaScript sees it). `texto`: it came in the address, where everything is text. */
export function valor(t:Tipo,v:unknown,texto=false):unknown{
 if(v===null||v===undefined)return null;
 switch(t){
  case 'uuid':{const m=typeof v==='string'?UUID.exec(v.trim()):null;return m?m.slice(1).join('-').toLowerCase():mal(t,v);}
  case 'texto':return cabeTexto(typeof v==='object'?JSON.stringify(v):String(v),!texto);
  case 'corto':case 'entero':case 'grande':{const n=typeof v==='number'?v:typeof v==='string'&&/^\s*[+-]?\d+\s*$/.test(v)?Number(v):NaN,top=ENTEROS[t]!;if(!Number.isInteger(n))return mal(t,v);if(n>=top||n<-top)throw new Falla('22003',`value "${String(v)}" is out of range for type ${NOMBRE[t]}`);return n+0;}
  case 'numero':{const n=typeof v==='number'?v:typeof v==='string'&&/^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(v)?Number(v):NaN;return Number.isFinite(n)?n:mal(t,v);}
  case 'si':{if(typeof v==='boolean')return v;const s=String(v).trim().toLowerCase();return /^(t|tr|tru|true|y|ye|yes|on|1)$/.test(s)?true:/^(f|fa|fal|fals|false|n|no|of|off|0)$/.test(s)?false:mal(t,v);}
  case 'hora':return hora(v);
  case 'dia':return dia(v);
  case 'reloj':return reloj(v);
  case 'json':{if(!texto)return cabeJson(v);let x:unknown;try{x=JSON.parse(String(v));}catch{return mal(t,v);}return cabeJson(x);}
  case 'lista':return (Array.isArray(v)?v.map(x=>x===null?null:String(x)):listaDe(String(v))).map(x=>x===null?null:cabeTexto(x,!texto));
 }
}
/** From the row to what SQLite keeps, and back. */
export const guarda=(t:Tipo,v:unknown):string|number|null=>v===null||v===undefined?null:t==='json'||t==='lista'?JSON.stringify(v):t==='si'?(v?1:0):v as string|number;
export const saca=(t:Tipo,v:unknown):unknown=>v===null||v===undefined?null:t==='si'?v===1||v===true:t==='json'||t==='lista'?JSON.parse(v as string):v;
// The database orders text by its own language rules (en_US), as in data-d1/read.ts.
const letras=new Intl.Collator('en-US',{ignorePunctuation:true});
const binario=(a:unknown,b:unknown)=>(a as string)<(b as string)?-1:(a as string)>(b as string)?1:0;
export const compara=(t:Tipo,a:unknown,b:unknown):number=>(t==='texto'?letras.compare(a as string,b as string):0)||binario(a,b);
export const intentaUuid=(v:unknown):string|null=>{const m=typeof v==='string'?UUID.exec(v.trim()):null;return m?m.slice(1).join('-').toLowerCase():null;};
/** Two JSON are the same as in Postgres (jsonb): the order of the names does not count. */
export const canonica=(v:unknown):string=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,(x as Record<string,unknown>)[k]])):x);
