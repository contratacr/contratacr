/**
 * The same text is read by many rules in one answer. This keeps the result of the last ones, only for functions that depend on
 * nothing but their arguments. Bounded, in memory: it only saves time.
 */
function memoria<R>(maximo:number){
 // Two halves: when one is full the older one goes, so what is being used is not lost all at once.
 let nueva=new Map<string,R>(),vieja=new Map<string,R>();
 const guarda=(k:string,r:R)=>{if(nueva.size>=maximo){vieja=nueva;nueva=new Map();}nueva.set(k,r);};
 return {
  lee:(k:string):R|undefined=>{let r=nueva.get(k);if(r===undefined&&(r=vieja.get(k))!==undefined)guarda(k,r);return r;},
  guarda,
  vacia:()=>{nueva=new Map();vieja=new Map();},
 };
}
export function unaVezPorTexto<R extends string|number|boolean|null>(leer:(text:string)=>R,maximo=60):(text:string)=>R{
 const m=memoria<R>(maximo);
 return text=>{let r=m.lee(text);if(r===undefined)m.guarda(text,r=leer(text));return r;};
}
/** The same for what is a list or a set: whoever asks only reads it, never changes it. */
export function unaVezLeido<R extends object>(leer:(text:string)=>R,maximo=60):(text:string)=>Readonly<R>{
 const m=memoria<R>(maximo);
 return text=>{let r=m.lee(text);if(r===undefined)m.guarda(text,r=leer(text));return r;};
}
/**
 * The same for any arguments that are plain data (texts, numbers, lists of them: no functions, sets or maps). Whoever asks only
 * reads the result. `de`: what else it depends on, like the catalogue; when that is another one, everything is read again.
 */
export function unaVezConTodo<A extends readonly unknown[],R>(leer:(...a:A)=>R,maximo=40,de?:()=>unknown):(...a:A)=>R{
 const m=memoria<{r:R}>(maximo);let con:unknown;
 return (...a)=>{
  if(de){const hoy=de();if(hoy!==con){m.vacia();con=hoy;}}
  const k=a.length===1&&typeof a[0]==='string'&&a[0][0]!=='['?a[0]:JSON.stringify(a);
  let x=m.lee(k);if(x===undefined)m.guarda(k,x={r:leer(...a)});return x.r;
 };
}
