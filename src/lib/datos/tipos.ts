import type {D1Database,D1Statement} from '../directory/d1/read';
import type {Keys} from '../contact/seal';
import type {AvisoConLlave} from '../notifications/avisar';
import type {Cambio} from './decidir';

// What an area says of its tables and functions (docs/infra/puerta-de-datos.md, "Cómo se pasa un área"). Nothing here knows of Next nor of a route.

/** `corto`, `entero` and `grande`: smallint, integer and bigint; what does not fit is refused, because the mirror could not take it to Postgres. `texto` cannot be ordered nor compared with > <: Postgres does it by the rules of a language. `hora`: with its zone, kept as the API writes it, in UTC. `lista`: an array of Postgres. `reloj`: a time of the day without a zone, kept as the API writes it, 'HH:MM:SS'. */
export type Tipo='uuid'|'texto'|'corto'|'entero'|'grande'|'numero'|'si'|'json'|'hora'|'dia'|'reloj'|'lista';
/** `medida`: varchar(80) is texto(80); numeric(3,2) is numero(3,2). */
export type Columna={tipo:Tipo;nula:boolean;medida?:readonly [number,number?]};
export type Fila=Record<string,unknown>;
export type Rol='anon'|'authenticated'|'service_role';
/** Who asks, already checked by the door (quien.ts). Only `service_role` is the site itself. */
export type Quien={/** The answers of `sabe`, in this request. */sabe?:Map<Tabla,Fila>;rol:Rol;persona:string|null;/** The account is closed. */cerrada?:boolean;/** Its second factor is missing. */sinFactor?:boolean};
/** Which rows. `true`: every one. `false`: none. `{owner_id:x}`: the ones with these values (a null matches nobody). And together: `$y`, all of them; `$o`, any; `$no`, the opposite;
 * `$es`, a column compared; `$hay`, there is a row in another table whose columns (`une`: theirs to ours) are the same and that `y` allows, among the ones that who asks sees there; `libre`: among all, as a function `security definer`.
 * One with `$` goes alone: to put it next to columns, `$y`. */
export type Regla=boolean|Fila|{$y:Regla[]}|{$o:Regla[]}|{$no:Regla}|{$es:[columna:string,signo:'nula'|'llena'|'='|'<>'|'<'|'<='|'>'|'>='|'en',valor?:unknown]}|{$hay:{tabla:string;une:Readonly<Record<string,string>>;y?:Regla;libre?:true}};
/** `true`: every column. A list: only those. Absent: none. */
export type Permisos={select?:true|readonly string[];insert?:true|readonly string[];update?:true|readonly string[];delete?:true};
export type Relacion={/** How the site names it in an embed. */tabla:string;aqui:string;alla:string;/** One row, or a list. */uno:boolean;/** The name of the foreign key, for `tabla!llave`. With it and `uno`, the other row must exist. */llave?:string;/** In a list: what happens to it when this row is deleted (cascade, no action, set null). Without it, this row is not deleted. */alBorrar?:'borra'|'impide'|'suelta'};
export type Tabla={
 nombre:string;/** Its name in D1. */en:string;columnas:Record<string,Columna>;clave:readonly string[];/** The name of its primary key, when it is not `<nombre>_pkey`. */pk?:string;
 /** Other unique columns, with the name of their constraint in Postgres. */
 unicas?:Readonly<Record<string,readonly string[]>>;
 /** What it is worth when nothing is said. */
 pone?:Readonly<Record<string,(x:{ahora:string;fila:Fila})=>unknown>>;
 /** The database gives it: a number that grows. */
 auto?:string;
 /** With `parte`, its numbers begin after this one: Supabase goes on giving its own to the other parts of the table. */
 desde?:number;
 /** Worked out from the row; never written by anybody. */
 generadas?:Readonly<Record<string,(f:Fila)=>unknown>>;
 /** Contact details and links with a code: they are kept in the encrypted base. */
 selladas?:readonly string[];
 /** Of those, the ones that may be looked for by their exact value. Only random codes: a phone is guessed from its mark. */
 huellas?:readonly string[];
 relaciones?:readonly Relacion[];
 /** Rows of another area that name one of these by its id and let go of it when it is deleted (on delete set null), once their area is saved here. Not a relation: nothing embeds it, and while that area is not
  * registered or is in Supabase nothing is asked of it (there Postgres does it). */
 cuelgan?:readonly {tabla:string;columna:string}[];
 /** What each one may touch, column by column, as the GRANT of the migrations. `anon` and `authenticated`: what is not said is refused. The site: everything, unless it is said. The comparator checks it against Postgres. */
 permisos?:Partial<Record<Rol,Permisos>>;
 /** Which rows `anon` and `authenticated` read, as the policies. Without it: none. */
 lee?:(q:Quien,s:Fila)=>Regla;
 /** What those rules need to know of what is still in Supabase (which is my public profile, what moderation took down): asked in each decision, never for the site, and never kept. It is `s` above
  * and below (misFichas and retirados, fuera.ts). */
 sabe?:(x:Fuera,q:Quien)=>Promise<Fila>;
 /** The same for what they write; the new row has to fit too. */
 escribe?:(q:Quien,que:'insert'|'update'|'delete',s:Fila)=>Regla;
 /** The checks of the table: the name of the first one that fails. */
 revisa?:(f:Fila)=>string|null;
 /** What a BEFORE trigger did: gives the row that is saved, or throws Falla. `vieja` or `nueva` is null in an insert or a delete. */
 antes?:(vieja:Fila|null,nueva:Fila|null,c:Cambio)=>Fila|null|Promise<Fila|null>;
 /** What an AFTER trigger did. */
 despues?:(vieja:Fila|null,nueva:Fila|null,c:Cambio)=>void|Promise<void>;
 /** A total that a change of these rows leaves in another table. It is written at the end of the same step, so it sees all of it. `claves`: the rows of `en` to send to Supabase. */
 total?:(cambios:readonly (readonly [vieja:Fila|null,nueva:Fila|null])[],c:Cambio)=>{en:string;claves:Fila[];sql:string;valores:unknown[]}|null;
 /** What is worked out again when the table arrives from Supabase, in the step that leaves its area here. */
 llega?:(db:D1Database,now:number)=>D1Statement[];
 /** Only read here: the copy of that area (data-d1), which must be complete and recent. */
 copia?:string;
 /** Its truth is in Supabase and it is asked there, only inside of another one (fuera.ts). `suya`: the column that says whose a row is, when each person sees their own besides the public ones. */
 fuera?:true;suya?:string;
 /** Its name in Supabase, when several areas keep their own part of the same table there: each part has its name here. */
 alla?:string;
 /** Other areas write it in Supabase too: only these rows are of this one (a filter of the API; the same as `parte` of datos_tablas), and it is never closed there. */
 parte?:string;
};
export type Argumento={tipo:Tipo;/** It may be left out. */opcional:boolean};
export type Funcion={
 args:Record<string,Argumento>;
 /** Who may call it. Nobody else: as in Postgres, `permission denied for function`. */
 pueden:readonly Rol[];
 /** Tables of a copy that it reads. */
 copias?:readonly string[];
 /** `returns void`: it answers with nothing (204), as the API does. */
 nada?:boolean;
 /** It gives rows with these columns: they may be ordered, narrowed or asked as only one, as with a table. */
 filas?:Readonly<Record<string,Columna>>;
 /** What it needs of Supabase, asked each time it is decided (or read): what it gives is the third value of `escribe` or `lee`. Only reads. */
 antes?:(x:Fuera,args:Fila)=>Promise<unknown>;
}&({/** With `antes`, what it gave is the third value. */lee:(x:Lectura,args:Fila,antes?:unknown)=>Promise<unknown>}|{escribe:(c:Cambio,args:Fila,antes:unknown)=>Promise<unknown>});
/** What is still in Supabase: `lee`, rows of a table with a filter of the API; `llama`, a function that only reads. */
export type Fuera={lee:(ruta:string)=>Promise<Fila[]>;llama:(nombre:string,args:Fila)=>Promise<unknown>;/** Only with `negocios` here: then nothing of a place nor of who manages it is asked of Supabase. */negocios?:Negocios};
/** The places and who manages them, from their own tables (negocios/aqui.ts). */
export type Negocios={lugares:(por:'id'|'slug',valores:readonly string[])=>Promise<Fila[]>;/** The places that a person manages now; with `lugar`, only that one. */manejados:(persona:string,lugar?:string)=>Promise<string[]>;/** The claims that say which drafts are of an account that is being erased. */borradores:(persona:string)=>Promise<{place_id:string;claimant_id:string}[]>};
export type Lectura={fuera:Fuera;/** The table of a name, for a statement written by hand: the one of its area when it is here, the copy while it is not. */en:(n:string)=>string;/** The arguments that were given: one that is left out is null, and its default is of the function. */dados:ReadonlySet<string>;db:D1Database;quien:Quien;ahora:string;abre:(tabla:Tabla,filas:Fila[])=>Promise<Fila[]>;huella:(v:string)=>Promise<string>};
export type Area={nombre:string;tablas:readonly Tabla[];funciones:Readonly<Record<string,Funcion>>;
 /** An account is being deleted: what is left of it in this area. */
 olvida?:(c:Cambio,persona:string,antes:unknown)=>Promise<void>;/** A second step of `olvida`, once every area did the first. */olvidaAlFinal?:(c:Cambio,persona:string)=>Promise<void>;/** What `olvida` needs of Supabase, before. */antesDeOlvidar?:(x:Fuera,persona:string)=>Promise<unknown>};
export type Entorno={
 db:D1Database;/** The encrypted base and its keys. Without them, an area with something sealed does not work. */
 contacto?:D1Database;claves?:Keys|null;
 /** Supabase, for the mirror and the trip. */
 fuente?:{url:string;llave:string;/** The key of anybody. */publica?:string;fetcher:typeof fetch};
 ahora?:()=>number;/** The questions of this request to Supabase. */ajeno?:Fuera;
};
export type {AvisoConLlave};

/** 'id:uuid name:texto(80)? total:numero(10,2)': with `?`, it may be null. */
export const columnas=(s:string):Record<string,Columna>=>Object.fromEntries(s.trim().split(/\s+/).map(x=>{const m=/^(\w+):([a-z]+)(?:\((\d+)(?:,(\d+))?\))?(\?)?$/.exec(x);if(!m)throw new Error(`datos: the column ${x}`);return [m[1]!,{tipo:m[2] as Tipo,nula:!!m[5],...m[3]?{medida:[+m[3],...m[4]?[+m[4]]:[]] as [number,number?]}:{}}];}));
export const argumentos=(s:string):Record<string,Argumento>=>Object.fromEntries(Object.entries(columnas(s)).map(([k,c])=>[k,{tipo:c.tipo,opcional:c.nula}]));
