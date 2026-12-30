/**
 * The same text is read by many rules in one answer. This keeps the result of the last texts, only for functions that depend on
 * nothing but their arguments and return a plain value. Bounded, in memory: it only saves time.
 */
/** The same for what is a list or a set: whoever asks only reads it, never changes it. */
export function unaVezLeido<R extends object>(leer:(text:string)=>R,maximo=60):(text:string)=>Readonly<R>{
 const vistos=new Map<string,R>();
 return text=>{let r=vistos.get(text);if(!r){r=leer(text);if(vistos.size>=maximo)vistos.clear();vistos.set(text,r);}return r;};
}
export function unaVezPorTexto<R extends string|number|boolean|null>(leer:(text:string)=>R,maximo=60):(text:string)=>R{
 const vistos=new Map<string,R>();
 return text=>{
  let r=vistos.get(text);
  if(r===undefined){r=leer(text);if(vistos.size>=maximo)vistos.clear();vistos.set(text,r);}
  return r;
 };
}
