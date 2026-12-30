import type {D1Database} from '../directory/d1/read';
import type {Keys} from '../contact/seal';
import type {AvisoConLlave} from '../notifications/avisar';
import type {Cambio} from './decidir';

// What an area says of its tables and functions (docs/infra/puerta-de-datos.md, "Cómo se pasa un área"). Nothing here knows of Next nor of a route.

/** `texto` cannot be ordered nor compared with > <: Postgres does it by the rules of a language. `hora`: with its zone, kept as the API writes it, in UTC. `lista`: an array of Postgres. */
export type Tipo='uuid'|'texto'|'entero'|'numero'|'si'|'json'|'hora'|'dia'|'lista';
export type Columna={tipo:Tipo;nula:boolean};
export type Fila=Record<string,unknown>;
export type Rol='anon'|'authenticated'|'service_role';
/** Who asks, already checked by the door (quien.ts). Only `service_role` is the site itself. */
export type Quien={rol:Rol;persona:string|null;/** The account is closed. */cerrada?:boolean;/** Its second factor is missing. */sinFactor?:boolean};
/** `true`: every row. `false`: none. An object: only the rows with these values. */
export type Regla=boolean|Fila;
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
 /** Which rows `anon` and `authenticated` read. Without it: none, as a table with RLS and no policy. `negado`: not even asked, as a table without a grant. */
 lee?:(q:Quien)=>Regla;negado?:true;
 /** The same for what they write; the new row has to fit too. */
 escribe?:(q:Quien,que:'insert'|'update'|'delete')=>Regla;
 /** The checks of the table: the name of the first one that fails. */
 revisa?:(f:Fila)=>string|null;
 /** What a BEFORE trigger did: gives the row that is saved, or throws Falla. `vieja` or `nueva` is null in an insert or a delete. */
 antes?:(vieja:Fila|null,nueva:Fila|null,c:Cambio)=>Fila|null|Promise<Fila|null>;
 /** What an AFTER trigger did. */
 despues?:(vieja:Fila|null,nueva:Fila|null,c:Cambio)=>void|Promise<void>;
 /** Only read here: the copy of that area (data-d1), which must be complete and recent. */
 copia?:string;
 /** Its truth is in Supabase and it is asked there, only inside of another one (fuera.ts). `suya`: the column that says whose a row is, when each person sees their own besides the public ones. */
 fuera?:true;suya?:string;
 /** Its name in Supabase, when several areas keep their own part of the same table there: each part has its name here. */
 alla?:string;
 /** Other areas write it in Supabase too: only these rows are of this one (a filter of the API), and it is never closed there. */
 parte?:string;
};
export type Argumento={tipo:Tipo;/** It may be left out. */opcional:boolean};
export type Funcion={
 args:Record<string,Argumento>;
 /** Who may call it. Nobody else: as in Postgres, `permission denied for function`. */
 pueden:readonly Rol[];
 /** Tables of a copy that it reads. */
 copias?:readonly string[];
 /** It gives rows with these columns: they may be ordered, narrowed or asked as only one, as with a table. */
 filas?:Readonly<Record<string,Columna>>;
 /** What it needs of Supabase, asked once, before deciding: what it gives is the third value of `escribe`. Only reads. */
 antes?:(x:Fuera,args:Fila)=>Promise<unknown>;
}&({lee:(x:Lectura,args:Fila)=>Promise<unknown>}|{escribe:(c:Cambio,args:Fila,antes:unknown)=>Promise<unknown>});
/** What is still in Supabase: `lee`, rows of a table with a filter of the API; `llama`, a function that only reads. */
export type Fuera={lee:(ruta:string)=>Promise<Fila[]>;llama:(nombre:string,args:Fila)=>Promise<unknown>};
export type Lectura={db:D1Database;quien:Quien;ahora:string;abre:(tabla:Tabla,filas:Fila[])=>Promise<Fila[]>;huella:(v:string)=>Promise<string>};
export type Area={nombre:string;tablas:readonly Tabla[];funciones:Readonly<Record<string,Funcion>>;
 /** An account is being deleted: what is left of it in this area. */
 olvida?:(c:Cambio,persona:string,antes:unknown)=>Promise<void>;/** What `olvida` needs of Supabase, before. */antesDeOlvidar?:(x:Fuera,persona:string)=>Promise<unknown>};
export type Entorno={
 db:D1Database;/** The encrypted base and its keys. Without them, an area with something sealed does not work. */
 contacto?:D1Database;claves?:Keys|null;
 /** Supabase, for the mirror and the trip. */
 fuente?:{url:string;llave:string;/** The key of anybody. */publica?:string;fetcher:typeof fetch};
 ahora?:()=>number;
};
export type {AvisoConLlave};

/** 'id:uuid name:texto? total:numero': with `?`, it may be null. */
export const columnas=(s:string):Record<string,Columna>=>Object.fromEntries(s.trim().split(/\s+/).map(x=>{const [n,t]=x.split(':') as [string,string];return [n,{tipo:t.replace('?','') as Tipo,nula:t.endsWith('?')}];}));
export const argumentos=(s:string):Record<string,Argumento>=>Object.fromEntries(Object.entries(columnas(s)).map(([k,c])=>[k,{tipo:c.tipo,opcional:c.nula}]));
