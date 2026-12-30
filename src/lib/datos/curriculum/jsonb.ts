/** octet_length(x::text) of a jsonb: with a space after each comma and each colon. */
export function largoJsonb(v:unknown):number{
 const extra=(x:unknown):number=>Array.isArray(x)?Math.max(0,x.length-1)+x.reduce((n:number,y)=>n+extra(y),0)
  :x&&typeof x==='object'?Math.max(0,2*Object.keys(x).length-1)+Object.values(x).reduce((n:number,y)=>n+extra(y),0):0;
 return new TextEncoder().encode(JSON.stringify(v)).length+extra(v);
}
/** jsonb_typeof(x)='object'. */
export const esObjeto=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** char_length() of Postgres: letters, not halves of them. */
export const letras=(s:unknown):number=>[...String(s)].length;
