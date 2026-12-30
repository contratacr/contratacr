/**
 * A SECOND JOB DOES NOT TAKE THE PLACE AND THE YEARS OF THE FIRST (round 122). «Cocinero 3 años en un restaurante» and then «también hice
 * bartending»: no text says «cook and bartender with 3 years at a beach restaurant». The second one goes out of that line and stays in their words. Pure.
 */
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** «También he hecho fletes», with no place and no time of its own. */
const TAMBIEN=/^\W*(?:(?:y|and|ah|oh) )?(?:tambien|i also|also)\b/,CON_LO_SUYO=/\d|\b(?:en|in|at|para|for|anos?|years?|mes(?:es)?|months?)\b/;
const RELLENO=/^(?:tambien|also|and|hice|hago|trabaje|trabajado|fui|soy|cuide|cuidado|worked|work|done|did|some|have|been|como|the|una?|unos|unas|de|he|i)$/;
export function sinOficioPrestado(texto:string,dichos:readonly string[]):string{
 const i=dichos.findIndex(d=>/\d+ ?(?:anos|years|mes|months)/.test(llano(d)));if(i<0)return texto;
 let y=texto;
 for(const d of dichos.slice(i+1)){
  const t=llano(d);/* One thing only: «sé usar Excel y manejo caja» is a list of what they know. */if(!TAMBIEN.test(t)||CON_LO_SUYO.test(t)||t.length>45||/ (?:y|and) |,/.test(t.replace(TAMBIEN,'')))continue;
  const raices=(t.match(/[a-z]{4,}/g)??[]).filter(w=>!RELLENO.test(w)).map(w=>w.slice(0,5));if(!raices.length||raices.some(r=>llano(dichos[i]!).includes(r)))continue;
  /* Only where what is left still reads: «cook and bartender with…», «…, [», the end of a line; never «…, and some tutoring experience». */
  const unido=new RegExp(`(?<![,;\\s])\\s+(?:and|y|e)\\s+(?:also\\s+)?(?:${raices.join('|')})\\p{L}*(?: de \\p{L}+)?(?=\\s+(?:with|con)\\b|\\s*,\\s*\\[|\\s*—|\\s*$)`,'giu');
  let quito=false;
  y=y.split('\n').map(linea=>{const k=llano(linea),sano=k.replace(unido,'');/* Only in a line that has the years or a blank of that job. */if(sano===k||!/\d+ (?:anos|years)|\[|—/.test(k))return linea;quito=true;return linea.replace(unido,'');}).join('\n');
  const suya=d.trim().replace(/[.!]+$/,'');
  /* In their words, once, after the line it came out of. */if(quito&&!llano(y).includes(llano(suya))){const xs=y.split('\n'),n=xs.findIndex(x=>/\d+ (?:años|anos|years)/i.test(x));xs.splice(n<0?xs.length:n+1,0,`${suya.charAt(0).toUpperCase()}${suya.slice(1)}.`);y=xs.join('\n');}
 }
 return y;
}
