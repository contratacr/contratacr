import type {Rol} from './tipos';

/** A "no" with the words, the code and the status that PostgREST gives. */
export class Falla extends Error{
 constructor(readonly code:string,message:string,readonly mas:{hint?:string|null;details?:string|null;status?:number}={}){super(message);}
}
/** The engine does not know how to answer this. Never an empty answer nor a guess: an error that is seen, and a line in the log. */
export class NoSabe extends Falla{constructor(que:string){super('DATOS1',`The data engine does not answer this yet: ${que}`,{status:501});}}
/** The area is somewhere else, or on its way. */
export class Detenida extends Falla{constructor(que='This area is moving. Try again in a few seconds.'){super('DATOS2',que,{status:503});}}

/** A rule needs an answer of Supabase (`sabe` of a table): it is asked, and the request begins again. Before anything is saved. */
export class Falta extends Error{constructor(readonly tabla:unknown){super('datos: a rule without what it has to know');}}

/** What the log may say of an error: never something that somebody wrote, which the messages of JavaScript and of SQLite may quote. */
export const razon=(x:unknown):string=>x instanceof Falla?x.message.slice(0,200):x instanceof Error?/^datos: /.test(x.message)?x.message.slice(0,200):`${x.name}${/(?:constraint failed|no such \w+): [\w., ]+|D1_ERROR(?=: (?!.*(?:constraint|no such)))/.exec(x.message)?.[0]?.replace(/^/,' ')??''}`:'failed';

/** The table of PostgREST for the codes of Postgres. */
export function estadoDe(e:Falla,rol:Rol):number{
 if(e.mas.status)return e.mas.status;const c=e.code,pt=/^PT(\d{3})$/.exec(c);if(pt)return +pt[1]!;
 if(c==='42501')return rol==='anon'?401:403;
 if(c==='23503'||c==='23505')return 409;if(c==='25006')return 405;if(c==='42883'||c==='42P01')return 404;if(c==='P0001'||c==='53400')return c==='P0001'?400:500;
 if(/^(08|53)/.test(c))return 503;if(/^(28|0L|0P)/.test(c))return 403;
 if(/^(09|21|25|2D|38|39|3B|40|54|55|57|58|F0|HV|P0|XX)/.test(c)||c==='42P17')return 500;
 return 400;
}
