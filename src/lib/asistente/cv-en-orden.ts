/**
 * A RESUME OF THE MODEL, PUT IN ORDER (round 123). A second job told in passing («and some tutoring on the side») does not hang from the place and the
 * years of the first; what they can use («manejo Excel») goes under skills and not as a job; and the blank for the name is only at the top. Pure.
 */
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
/** «Aparte de eso algo de costura», «plus a little house painting», «ive done a bit of babysitting too»: a job with nothing of its own. */
const APARTE=/^(?:(?:y|and|ah|oh|ok) )*(?:tambien|aparte(?: de eso)?|ademas(?: de eso)?|also|plus|(?:some|a (?:bit|little)|algo de|un poco de|a veces|(?:hice|he hecho|hago) (?:algo|un poco) de)\b|(?:i|ive|i have) (?:also |done |did |some )+)/;
const CON_LO_SUYO=/\d|\b(?:in|at|for|en|para|durante|desde|since|anos?|years?|mes(?:es)?|months?)\b|,| (?:y|and) \S/,SABE=/\b(?:se |manejo|uso|use|drive|speak|hablo|know|licencia|licen[sc]e|curso|course|excel|word|ingles|english)\b/;
const RELLENO=/^(?:tambien|aparte|ademas|also|plus|some|little|algo|poco|veces|hice|hecho|hago|have|done|side|been|worked|work|trabaje|trabajado|part|time|ratos|cosas|experience|experiencia|stuff|with|como|used)$/;
const PASO='(?:also|some|a|an|bit|little|of|part-time|occasional|experience|in|with|doing|algo|de|un|una|poco|también|experiencia|en|haciendo|trabajos?)',COLA='(?:experience|on|the|side|too|work|as|well|también|a|veces|aparte|jobs?)';
export function sinColgar(texto:string,dichos:readonly string[]):string{
 let y=texto;
 for(const d of dichos){
  const t=llano(d).replace(/[.!]+$/,'');if(t.length>60||!APARTE.test(t)||CON_LO_SUYO.test(t.replace(/^(?:(?:y|and) )?/,''))||SABE.test(t))continue;
  const ws=(t.match(/[a-z]{4,}/g)??[]).filter(w=>!RELLENO.test(w)).map(w=>w.slice(0,5));if(!ws.length||ws.length>3||dichos.some(o=>o!==d&&ws.some(w=>llano(o).includes(w))))continue;
  /* Vowels with or without their accent: «jardineria», «jardinería». */const raiz=ws.map(w=>w.replace(/[aeioun]/g,c=>({a:'[aá]',e:'[eé]',i:'[ií]',o:'[oó]',u:'[uú]',n:'[nñ]'} as Record<string,string>)[c]!)).join('|');
  const cuelga=new RegExp(`(?:,\\s*|\\s+)(?:and|with|plus|as well as|y|e|con|además de|más)\\s+((?:${PASO}\\s+){0,5}(?:[\\p{L}]+\\s+)?(?:${raiz})\\p{L}*(?:\\s+${COLA}){0,4})(?=\\s*(?:\\.|$))`,'iu');
  y=y.split('\n').map(linea=>linea.split(/(?<=\.)\s+/).map(s=>{
   const m=cuelga.exec(s);if(!m)return s;const antes=s.slice(0,m.index);
   /* Only after the years, a blank or the place of the other one. */if(!/\d+ (?:años|years?|meses|months)|\[|\b(?:19|20)\d\d\b/i.test(antes)||antes.trim().split(/\s+/).length<3)return s;
   const suya=m[1]!.trim();return `${antes.trimEnd()}. ${suya.charAt(0).toUpperCase()}${suya.slice(1)}${s.slice(m.index+m[0].length)||'.'}`;
  }).join(' ')).join('\n');
 }
 return y;
}
const TITULO=/^\s*(?:perfil|profile|resumen|summary|experiencia(?: laboral)?|(?:work )?experience|estudios|educaci[oó]n|formaci[oó]n(?: acad[eé]mica)?|education|studies|(?:conocimientos y )?habilidades(?: e idiomas)?|conocimientos|destrezas|skills(?: and languages)?|idiomas|languages|referencias|references)\s*:?\s*$/i;
const EXPERIENCIA=/^\s*(?:experiencia(?: laboral)?|(?:work )?experience)\s*:?\s*$/i,HABILIDADES=/^\s*(?:(?:conocimientos y )?habilidades(?: e idiomas)?|conocimientos|destrezas|skills(?: and languages)?)\s*:?\s*$/i,ESTUDIOS=/^\s*(?:estudios|educaci[oó]n|formaci[oó]n(?: acad[eé]mica)?|education|studies)\s*:/i;
/** What they can use or drive, told as such. */
const MANEJA=/^\W*(?:(?:y|and|also|tambien|ah|ademas|plus) )*(?:manejo|uso|se (?:usar|manejar|utilizar)|domino|i can (?:use|drive|operate)|can (?:use|drive|operate)|i know(?: how to use)?|i use|know) (?!de\b)(?:(?:el|la|a|the) )?([a-z][a-z0-9 ,]{2,50})$/;
/** Only a line that says just that: with a time or a place it is a job. */
const SOLO_ESO=/^\W*(?:manejo(?: de)?|uso(?: de)?|s[eé] (?:usar|manejar|utilizar)|domino|dominio de|(?:i )?can (?:use|drive|operate)|i know|use of|knowledge of|conocimientos? (?:de|en))\b[^\d—[\]]{2,60}$/i;
export function habilidadesEnSuLugar(texto:string,dichos:readonly string[]):string{
 const cosas=dichos.flatMap(d=>MANEJA.exec(llano(d).replace(/[.!]+$/,''))?.[1]?.match(/[a-z]{4,}/g)??[]);if(!cosas.length)return texto;
 const ls=texto.split('\n'),i=ls.findIndex(x=>EXPERIENCIA.test(x));if(i<0)return texto;
 let fin=ls.findIndex((x,n)=>n>i&&(TITULO.test(x)||HABILIDADES.test(x)||ESTUDIOS.test(x)||/^\s*[¿]|\?\s*$/.test(x)));if(fin<0)fin=ls.length;
 const van=ls.slice(i+1,fin).filter(x=>SOLO_ESO.test(x.trim())&&cosas.some(c=>llano(x).includes(c)));if(!van.length||van.length===ls.slice(i+1,fin).filter(x=>x.trim()).length)return texto;
 const resto=ls.filter((x,n)=>!(n>i&&n<fin&&van.includes(x))),limpias=van.map(x=>x.replace(/^\W+/,'').trim()),h=resto.findIndex(x=>HABILIDADES.test(x));
 if(h>=0)resto.splice(h+1,0,...limpias);
 else{let e=resto.findIndex((x,n)=>n>i&&(TITULO.test(x)||ESTUDIOS.test(x)||/^\s*[¿]|\?\s*$/.test(x)));if(e<0)e=resto.length;resto.splice(e,0,...(resto[e-1]?.trim()?['']:[]),/\b(?:Experience|EXPERIENCE)\b/i.test(ls[i]!)?'Skills':'Habilidades',...limpias,'');}
 return resto.join('\n').replace(/\n{3,}/g,'\n\n').trimEnd();
}
/** «[Su nombre]» at the top and again at the foot: a resume is not signed. */
export function sinFirmaEnCv(texto:string):string{
 const ls=texto.split('\n'),i=ls.findIndex(x=>x.trim());if(i<0||!ls.some(x=>EXPERIENCIA.test(x)))return texto;const n=ls[i]!.trim();
 if(!/^\[(?:su|your) (?:nombre|name)[^\]]*\]$/i.test(n)&&!/^\p{Lu}\p{L}+(?: \p{Lu}\p{L}+){1,3}$/u.test(n))return texto;
 return ls.filter((x,k)=>k===i||x.trim()!==n).join('\n').replace(/\n{3,}/g,'\n\n').trimEnd();
}
/** All of it, only where there is a paper of this kind. */
export const cvEnOrden=(texto:string,dichos:readonly string[]):string=>texto.length<60||!/experien|perfil|profile/i.test(texto)?texto:sinFirmaEnCv(habilidadesEnSuLugar(sinColgar(texto,dichos),dichos));
