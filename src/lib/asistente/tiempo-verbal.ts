/**
 * PAST STAYS PAST (27-Dec-2026, round 71). «Tambien cuide a mi abuela» became «Cuido a mi abuela»: every word was theirs and the fact was not, because
 * the check looked at words and not at when. A verb in the first person is compared with the same verb in what they said, in the clause that is most like
 * the sentence. When only the tense changed it is put back; if it cannot be put back, the sentence does not hold. Pure.
 */
type Tiempo='antes'|'ahora';
const marca=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'');
const A='(?<!\\p{L})',Z='(?!\\p{L})';
type Raro={ahora:string;antes:string;/** How each one is written. */pone:Record<Tiempo,string>};
/** Verbs that change their root. «Tengo» and «I have» go with anything («tengo 3 años de experiencia»), so they are not here. */
const RAROS_ES:readonly Raro[]=[
 {ahora:'soy',antes:'fui|era',pone:{ahora:'soy',antes:'fui'}},
 {ahora:'hago',antes:'hice|hacia',pone:{ahora:'hago',antes:'hice'}},
 {ahora:'conduzco',antes:'conduje|conducia',pone:{ahora:'conduzco',antes:'conduje'}},
 {ahora:'atiendo',antes:'atendi|atendia',pone:{ahora:'atiendo',antes:'atendí'}},
 {ahora:'juego',antes:'jugue|jugaba',pone:{ahora:'juego',antes:'jugué'}},
 {ahora:'sirvo',antes:'servi|servia',pone:{ahora:'sirvo',antes:'serví'}},
];
const RAROS_EN:readonly Raro[]=([['take','took'],['teach','taught'],['drive','drove'],['sell','sold'],['run','ran'],['make','made'],['write','wrote'],['keep','kept'],['lead','led'],['build','built'],['speak','spoke'],['do','did'],['go','went']] as const).map(([a,b])=>({ahora:a,antes:b,pone:{ahora:a,antes:b}}));
/** «Mi trabajo», «busco trabajo», «el cuido de niños»: a thing, not what they do. */
const NOMBRE=/(?:^|\s)(?:mi|mis|su|un|una|el|la|los|del|de|al|a|este|ese|otro|otra|primer|ultimo|mucho|poco|busco|buscar|buscando|conseguir|tener|tengo|tuve|con|en|por|para|sin|como|cada|algun|ningun)\s*$/;
/** Somebody else does it: «ella trabajo conmigo». */
const DE_OTRO=/(?:^|\s)(?:ella|el|ellos|ellas|le|les|se|nos|he|she|they|we|it)\s*$/;
const palabras=(x:string)=>new Set(marca(x).split(/[^a-z0-9]+/).filter(w=>w.length>3||/^\d+$/.test(w)).map(w=>w.slice(0,5)));
const trozosDe=(dichos:readonly string[])=>dichos.flatMap(d=>marca(d).split(/[.;,\n]+|\b(?:y (?=ahora)|and (?=now)|pero|but|luego|despues|then)\b/)).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
/** What a clause says of a verb: the word in the past, and whether it is there in the present. */
type Hay={antes:string|null;ahora:boolean};
const YA_NO=/^(?:ya no|no longer|dont|do not) /;
/** When they said it: the clauses most like the sentence decide, and if they disagree nothing is touched. */
function cuando(oracion:string,trozos:readonly string[],hay:(t:string)=>Hay):{t:Tiempo;dicha:string;en:string[]}|null{
 const con=trozos.filter(t=>{const h=hay(t);return h.antes!==null||h.ahora;});if(!con.length)return null;
 const p=palabras(oracion),n=con.map(x=>[...palabras(x)].filter(w=>p.has(w)).length),m=Math.max(...n),en=con.filter((_,i)=>n[i]===m),hs=en.map(hay),/* «Ya no cuido niños», after «ahora cuido niños»: it is over. */ya=con.map(hay).findLast(h=>h.antes!==null&&YA_NO.test(h.antes))?.antes??null,antes=ya??hs.find(h=>h.antes!==null)?.antes??null,ahora=!ya&&hs.some(h=>h.ahora);
 return antes!==null&&ahora?null:antes!==null?{t:'antes',dicha:antes,en}:{t:'ahora',dicha:'',en};
}
const cambia=(x:string,i:number,vieja:string,nueva:string)=>`${x.slice(0,i)}${/^\p{Lu}/u.test(vieja)?nueva.charAt(0).toUpperCase()+nueva.slice(1):nueva}${x.slice(i+vieja.length)}`;
/** The same length as the text it comes from, so that a place in one is a place in the other. */
const igualDeLargo=(x:string)=>[...x].map(c=>marca(c)||c).join('');
/** Two sentences in common besides the verb: «era cocinera en un hotel» and «soy cocinera en un hotel». */
const comparten=(x:string,en:readonly string[])=>{const p=palabras(x);return en.some(t=>[...palabras(t)].some(w=>p.has(w)));};
/** cuid-é, cuid-aba, vend-í, vend-ía; and «estaba cuidando». */
function deRaiz(r:string):(t:string)=>Hay{
 const s=/c$/.test(r)?`(?:${r}|${r.slice(0,-1)}qu)`:/g$/.test(r)?`${r}(?:u)?`:/z$/.test(r)?`(?:${r}|${r.slice(0,-1)}c)`:r;
 const antes=new RegExp(`${A}(?:${s}(?:e|aba|i|ia)|(?:estaba|estuve|andaba|anduve) ${r}(?:ando|iendo)|ya no (?:\\p{L}+ ){0,2}${r}(?:o|ando|iendo))${Z}`,'gu'),ahora=new RegExp(`${A}(?<!ya no |ya no estoy |ya no trabajo )(?:${r}o|(?:estoy|sigo|ando) ${r}(?:ando|iendo))${Z}`,'gu');
 const suyos=(t:string,re:RegExp,nombre:boolean)=>[...t.matchAll(re)].filter(m=>!DE_OTRO.test(t.slice(0,m.index))&&!(nombre&&NOMBRE.test(t.slice(0,m.index))));
 return t=>({antes:suyos(t,antes,false)[0]?.[0]??null,ahora:suyos(t,ahora,true).length>0});
}
const enPasado=(r:string,dicha:string)=>/aba$/.test(dicha)?`${r}aba`:/ia$/.test(dicha)?`${r}ía`:/ando$/.test(dicha)?`${r}aba`:/iendo$/.test(dicha)?`${r}ía`:/o$/.test(dicha)?`${r}${/^(?:vend|com|corr|escrib|aprend|viv|recib|barr|cos|conoc|sub|reparti?|cumpl)$/.test(marca(r))?'ía':'aba'}`:/i$/.test(dicha)?`${r}í`:`${r.replace(/c$/,'qu').replace(/g$/,'gu').replace(/z$/,'c')}é`;
function espanol(oracion:string,trozos:readonly string[]):string{
 let x=oracion;
 for(const v of RAROS_ES){
  const m=new RegExp(`${A}(?:${v.ahora}|${v.antes})${Z}`,'u').exec(igualDeLargo(x));if(!m)continue;
  const es=(t:Tiempo)=>new RegExp(`${A}(?:${v[t]})${Z}`,'u'),esta:Tiempo=es('ahora').test(m[0])?'ahora':'antes',c=cuando(x,trozos,t=>({antes:es('antes').exec(t)?.[0]??null,ahora:es('ahora').test(t)}));
  if(c&&c.t!==esta&&(v.ahora!=='soy'||comparten(x,c.en)))x=cambia(x,m.index,x.slice(m.index,m.index+m[0].length),v.pone[c.t]);
 }
 for(const m of [...x.matchAll(/(?<!\p{L})(\p{L}{3,}?)(o|é|í|aba|ía)(?!\p{L})/gu)].filter(m=>/* «Mi mamá trabajaba»: only «yo» is of the person. */!/^(?:aba|ía)$/.test(m[2]!)||!x.slice(0,m.index).trim()||/\byo $/i.test(x.slice(0,m.index))).reverse()){
  const previo=marca(x.slice(0,m.index)),ahora=m[2]==='o';if(DE_OTRO.test(previo)||ahora&&NOMBRE.test(previo))continue;
  const r=ahora?marca(m[1]!):m[2]==='é'?marca(m[1]!).replace(/qu$/,'c').replace(/gu$/,'g'):marca(m[1]!),c=cuando(x,trozos,deRaiz(r));
  if(c&&(c.t==='ahora')!==ahora)x=cambia(x,m.index,m[0],ahora?enPasado(m[1]!.toLowerCase(),c.dicha):`${r}o`);
 }
 return x;
}
/** «My work», «looking for work»: a thing. */
const COSA=/\b(?:my|the|a|for|of|at|some|any|to|need|find|used to|did|didnt|dont|do not|longer) $/;
function ingles(oracion:string,trozos:readonly string[]):string|null{
 let x=oracion;
 {const m=/(?<!\p{L})I(?:['’]m| am| was)(?!\p{L})/u.exec(x);if(m){const ahora=!/was/.test(m[0]),c=cuando(x,trozos,t=>({antes:/(?:^| )(?:i )?was(?: |$)/.test(t)&&!DE_OTRO.test(t.split(/\bwas\b/)[0]!)?'was':null,ahora:/\b(?:im|i am|am)\b/.test(t)}));if(c&&(c.t==='ahora')!==ahora&&comparten(x,c.en))x=cambia(x,m.index,m[0],ahora?'I was':'I am');}}
 for(const m of [...x.matchAll(/(?<=(?<!\p{L})I )(?!used\b|have\b|had\b|am\b|was\b|can\b|will\b|would\b)(\p{L}{2,})(?!\p{L})/gu)].reverse()){
  const w=m[1]!.toLowerCase(),raro=RAROS_EN.find(v=>v.ahora===w||v.antes===w),ed=raro?raro.antes===w:/ed$/.test(w),r=w.replace(/ied$/,'y').replace(/(?:([b-df-hj-km-np-rtv-z])\1ed|ed|e)$/,'$1').replace(/y$/,'(?:y|i)');if(!raro&&r.length<3)continue;
  const base=raro?raro.ahora:`${r}e?`,ing=`${raro?raro.ahora.replace(/e$/,''):r}[a-z]?ing`,antes=new RegExp(`${A}(?:${raro?raro.antes:`${r}[a-z]?ed`}|used to ${base}|(?:was|were) ${ing}|no longer (?:${base}|${ing})|(?:dont|do not) (?:\\p{L}+ ){0,2}(?:${base}|${ing})(?= .*\\bany ?more\\b| any ?more))${Z}`,'u'),ahora=new RegExp(`${A}(?:${base}|${raro?raro.ahora:r}e?s|(?:im|i am|am|still) ${ing})${Z}`,'gu');
  const c=cuando(x,trozos,t=>({antes:antes.exec(t)?.[0]??null,ahora:[...t.matchAll(ahora)].some(y=>!COSA.test(t.slice(0,y.index)))}));
  if(!c||(c.t==='antes')===ed)continue;
  /* The present of a verb in -ed cannot always be told («used», «planned»). */const nueva=raro?raro.pone[c.t]:c.t==='antes'?/ed$/.test(c.dicha)&&!/ /.test(c.dicha)?c.dicha:/[^aeiou]y$/.test(w)?w.replace(/y$/,'ied'):`${w.replace(/e$/,'')}ed`:[...c.en.join(' . ').matchAll(new RegExp(`${A}${base}${Z}`,'gu'))][0]?.[0];
  if(!nueva)return null;
  x=cambia(x,m.index,m[0],nueva);
 }
 return x;
}
/** The sentence with its verbs when they said them, or null when one says another time and cannot be put right. */
export const enSuTiempo=(oracion:string,dichos:readonly string[],l:'es'|'en'):string|null=>l==='es'?espanol(oracion,trozosDe(dichos)):ingles(oracion,trozosDe(dichos));
