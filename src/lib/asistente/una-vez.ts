/**
 * The same text is read by many rules in one answer. This keeps the result of the last texts, only for functions that depend on
 * nothing but their arguments and return a plain value. Bounded, in memory: it only saves time.
 */
export function unaVezPorTexto<R extends string|number|boolean|null>(leer:(text:string)=>R,maximo=60):(text:string)=>R{
 const vistos=new Map<string,R>();
 return text=>{
  let r=vistos.get(text);
  if(r===undefined){r=leer(text);if(vistos.size>=maximo)vistos.clear();vistos.set(text,r);}
  return r;
 };
}
