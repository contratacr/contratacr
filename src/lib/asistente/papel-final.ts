import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';

/**
 * WHAT A PAPER IS LEFT LIKE (28-Dec-2026, round 95). Four things came out wrong whatever the paper was: a time turned into an age («cuidó a mis gemelas
 * 2 años», «mis gemelas de 2 años»); the town of an old job written as where they live; a sentence cut in half by the check («Cualquier cosa que necesite
 * antes de esa hora.»); and papers that were finished with blanks nobody was going to fill, their headings and their dates. Nothing is added here. Pure.
 */
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
const EN_LETRAS=['','un','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez'],EN_INGLES=['','one','two','three','four','five','six','seven','eight','nine','ten'];
const numero=(w:string):number=>{const x=llano(w),i=EN_LETRAS.indexOf(x),j=EN_INGLES.indexOf(x);return /^\d+$/.test(x)?Number(x):x==='una'?1:i>0?i:j;};
const formas=(n:number)=>`(?:${[n,EN_LETRAS[n],EN_INGLES[n],n===1?'una':''].filter(Boolean).join('|')})`;
const GENTE='(?:gemel[oa]s|mellizos|nin[oa]s?|hij[oa]s?|bebes?|chiquit[oa]s?|nen[ea]s?|muchach[oa]s?|senor[ae]?s?|mam[ai]|pap[ai]|abuel[oa]s?|perr[oa]s?|gat[oa]s?|varones|twins|boys?|girls?|kids?|child|children|sons?|daughters?|baby|dogs?|cats?)';
/** «Mis gemelas de 2 años», when what they said is that it lasted 2 years: it says how long again. */
export function sinEdadInventada(t:string,suyo:readonly string[]):string{
 const dicho=llano(suyo.join(' . ')),nunca=(n:number)=>new RegExp(`\\b${formas(n)} (?:anos|anitos|years|yrs)\\b`).test(dicho)&&!new RegExp(`\\b(?:de|tiene|tienen|tenia|tenian|tengo|cumpl\\w+|con|edad|aged?|turn\\w*|is|are|was|were) ${formas(n)}\\b|\\b${formas(n)} (?:years?|yrs?|yr)[ -]olds?\\b|\\b${formas(n)} ?yo\\b`).test(dicho);
 let x=t.replace(/(\p{L}+) de (\d{1,2}|\p{L}+) años(?! de )/giu,(todo,quien:string,k:string)=>{const n=numero(k);return n>0&&new RegExp(`^${GENTE}$`).test(llano(quien))&&nunca(n)?`${quien} durante ${k} años`:todo;});
 x=x.replace(/(\d{1,2}|\p{L}+)[- ]years?[- ]old (\p{L}+)/giu,(todo,k:string,quien:string)=>{const n=numero(k);return n>0&&new RegExp(`^${GENTE}$`).test(llano(quien))&&nunca(n)?`${quien} for ${k} years`:todo;});
 return x.replace(/\b(durante|for) (\S+ (?:años|years)) (?:durante|for) \[[^\]]*\]/giu,'$1 $2');
}

const CONTACTO=/\b(?:tel(?:efono)?|celular|correo|phone|e-?mail|whatsapp)\b|\d{4}[ -]?\d{4}|@/;
/** «[Phone] · [Email] · Nosara», of who taught one summer there: the town of a job is not where they live. */
export function sinCasaInventada(t:string,suyo:readonly string[]):string{
 const dicho=llano(suyo.join(' . '));
 return t.split('\n').map(r=>{
  if(!/ [·|] /.test(r)||!CONTACTO.test(llano(r)))return r;const xs=r.split(/ [·|] /),queda=xs.filter(x=>{
   if(/\[|\d|@/.test(x)||x.trim().split(/\s+/).length>6)return true;const z=(lugarEnFrase(x)??lugarEnFrase(`en ${x.trim()}`))?.frase;if(!z)return true;const lugar=llano(z).replace(/^(?:en|in|de|from) /,'').replace(/[^a-z0-9ñ ]/g,'').trim();
   return new RegExp(`\\b(?:viv\\w+|resid\\w+|soy de|somos de|estoy|mi casa|direccion|i live|living|lives|im|i am|my (?:house|home|address)|based|from|located)\\b[^.]{0,25}\\b${lugar}\\b`).test(dicho);});
  return queda.length===xs.length?r:queda.join(' · ');}).join('\n');
}

/** Half a sentence: what follows «cualquier cosa que necesite» or «if you need anything» went out. */
const COJA_ES=/^(?:Cualquier (?:cosa|duda|consulta|pregunta)|Si (?:tiene|necesita|ocupa|hay|desea|quiere)|Para (?:cualquier|mas|m[aá]s))\b/i,COJA_EN=/^(?:If you (?:have|need|want)|Anything|Any (?:questions?|doubts?)|For any)\b/i;
const SIGUE_ES=/\b(?:me|puede\w*|llam\w*|escrib\w*|avis\w*|qued\w*|estoy|estare|gusto|contact\w*|comuni\w*|dude|ordenes|disposicion|aqui)\b/,SIGUE_EN=/\b(?:let|please|call|feel|contact|i|ill|im|reach|text|just|write|tell|happy|glad|here)\b/;
const coja=(x:string)=>{const y=x.trim().replace(/["”]$/,'');if(!/[.]$/.test(y)||/[,:;[]/.test(y)||y.split(/\s+/).length>14)return false;const t=llano(y);return COJA_ES.test(y)&&!SIGUE_ES.test(t)||COJA_EN.test(y)&&!SIGUE_EN.test(t);};
export const sinCojas=(t:string):string=>t.split('\n').map(r=>{const xs=r.split(/(?<=[.!?])\s+(?=["“¿¡]?\p{Lu})/u);if(!xs.some(coja))return r;const cierra=/["”]$/.test(r),y=xs.filter(x=>!coja(x)).join(' ').trim();return y&&cierra&&!/["”]$/.test(y)?`${y}"`:y;}).join('\n');

const SEPARA=String.raw`(?:\s*(?:[·|—–,:]|-(?= )|\b(?:alrededor de|en|at|in|de|desde|from|por|for|para|como|as|con|with|on|to|hasta|until|offering|including|ofreciendo|incluyendo|incluye|includes)\b))*\s*`;
/** A blank and what only leads to it. It goes if the sentence can do without: at its end, or before «y», «como», «en»; «[número] años» stays. */
const CON_SU_ENLACE=new RegExp(`${SEPARA}\\[([^\\][]*)\\](?=\\s*(?:$|["”]|[.,;:·|—–)]|(?:y|e|and|como|as|en|in|at|con|with|por|for|desde|from|donde|where)\\b))`,'giu');
/** The paper that is finished, with no more blanks than the ones that count. `sobra`: whether that one can go. */
export function sinHuecosDeMas(t:string,sobra:(hueco:string,renglon:string)=>boolean,cv:boolean,suyo:readonly string[]=[]):string{
 const dicho=new Set(llano(suyo.join(' ')).match(/[a-z0-9ñ]{5,}/g)??[]),antes=t.split('\n'),despues=antes.map(r=>{
  if(!/\[/.test(r))return r;let toco=false,fuera=0;
  const y=r.replace(/\[([^\][]*)\] (?:a|al|to|-|–|—|hasta|until) \[([^\][]*)\]/g,(todo,a:string,b:string)=>sobra(a,r)&&sobra(b,r)?`[${a}]`:todo).split(/(?<=[.!?])\s+(?=["“¿¡[]?\p{Lu}|\[)/u).map(s=>{
   fuera=0;const n=s.replace(CON_SU_ENLACE,(todo,h:string)=>sobra(h,r)?(fuera++,''):todo);if(n===s)return s;toco=true;
   /* «Skilled in [tasks].», «Les pido [qué deben hacer].»: nothing is left of it. */const limpia=n.replace(/^\s*(?:[·|—–,:;-]|(?:y|e|and)\b)\s*/i,'').replace(/\s+([.,;:])/g,'$1').replace(/([,;:])(?=[.])/g,'').replace(/[ \t]{2,}/g,' ')/* «Año y medio y.»: the link that led to it. */.replace(/(?:,|\s(?:y|e|and|o|or|con|with|que|para|for))+(?=\s*[.]?\s*$)/i,'').trim();
   /* «Mis tareas han incluido.», «Ubicación:»: it only announced the blank. */if(/(?:\b(?:han|he|has|have|had) )(?:incluid|included)\w*[.]?$/i.test(limpia)||/^[^:[]{2,30}:\s*\[[^\]]*\][.]?$/.test(s.trim())&&!/\[/.test(limpia)&&!(limpia.match(/[\p{L}\d]{5,}/gu)??[]).some(w=>dicho.has(llano(w))))return '';
   const quedan=(limpia.replace(/\[[^\]]*\]/g,'x').match(/[\p{L}\d]+/gu)??[]).length;return /* «Inglés: [nivel]», «[fechas], 5 años»: they said it. */!/\d/.test(limpia.replace(/\[[^\]]*\]/g,' '))&&!(limpia.replace(/\[[^\]]*\]/g,' ').match(/[\p{L}\d]{5,}/gu)??[]).some(w=>dicho.has(llano(w)))&&quedan<=(/[.!]["”]?$/.test(s)?3+2*(fuera-1):0)&&!/\[/.test(limpia)?'':limpia.replace(/^\p{Ll}/u,c=>c.toUpperCase());}).filter(Boolean).join(' ');
  return toco?y.trim()||null:r;});
 /* Two jobs that were told apart only by their blanks are one line. */if(cv)despues.forEach((r,i)=>{if(r&&r!==antes[i]&&despues.slice(0,i).some(x=>x&&llano(x)===llano(r)))despues[i]=null;});
 /* A heading with nothing under it any more. */const titulo=(x:string|null|undefined):x is string=>!!x&&/^[\p{L} ]{3,40}:?$/u.test(x.trim())&&x.trim().split(/\s+/).length<=4;
 antes.forEach((r,i)=>{const ws=llano(r).match(/[a-z0-9ñ]{5,}/g)??[];/* Their name or their trade is no heading. */if(!titulo(r)||!despues[i]||!antes[i+1]?.trim()||ws.length>0&&ws.every(w=>dicho.has(w)))return;let j=i+1,queda=false;while(j<antes.length&&antes[j]!.trim()){if(despues[j]!==null)queda=true;j++;}if(!queda)despues[i]=null;});
 return despues.filter((x):x is string=>x!==null).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
/** A resume in one paragraph that says a thing twice: «… and massage therapist. … Massage therapist.» */
export const sinRepetir=(t:string):string=>t.split('\n').filter(x=>x.trim()).length>5?t:t.split('\n').map(r=>{const xs=r.split(/(?<=[.])\s+/);return xs.length<3?r:xs.filter((x,i)=>{const w=llano(x).match(/[a-z0-9ñ]{3,}/g)??[],p=new Set(llano(xs.slice(0,i).join(' ')).match(/[a-z0-9ñ]{3,}/g)??[]);return !(i>0&&w.length>0&&w.length<=4&&!/\[/.test(x)&&w.every(y=>p.has(y)));}).join(' ');}).join('\n');
/** The letter written twice, once before its greeting. */
export function sinCopiaAntes(t:string):string{
 const i=t.search(/(?:^|\n)(?:Estimad|A quien|Dear|To whom)/i);if(i<120)return t;const de=llano(t.slice(0,i)).match(/[a-z0-9ñ]{4,}/g)??[],en=new Set(llano(t.slice(i)).match(/[a-z0-9ñ]{4,}/g)??[]);
 return de.length>=15&&de.filter(w=>en.has(w)).length/de.length>=0.75?t.slice(i).trim():t;
}
/** «Mañana a las 9:00 a.m.», when they said «a las 9». */
export const sinMeridiano=(t:string,suyo:readonly string[]):string=>/\b(?:[ap]\.? ?m\b|de la (?:manana|tarde|noche)|in the (?:morning|evening|afternoon)|mediodia|noon)/.test(llano(suyo.join(' . ')))?t:t.replace(/(\d{1,2})(?::00)? ?[ap]\. ?m\.(?=(\s*[?!,;"”]| \p{Ll}))|(\d{1,2})(?::00)? ?[ap]\.? ?m\b/giu,(_,a:string|undefined,__:string,b:string|undefined)=>a??b!).replace(/(\d{1,2})(?::00)? ?[ap]\. ?m\./giu,'$1.');
/** «It is common, but protect yourself»: the custom goes, and what follows stays. */
export const sinEntrada=(t:string,mala:(x:string)=>boolean):string=>t.replace(/(^|\n|[.!?] )([^.!?\n,;]{4,60})[,;]? (?:but|pero) (\p{L})/gu,(todo,a:string,b:string,c:string)=>mala(b)?a+c.toUpperCase():todo);
const PREGUNTA_IDIOMA=/^¿?(?:do you want|would you like|lo quiere|la quiere|quiere que).{0,40}\b(?:english or (?:in )?spanish|ingles o (?:en )?espanol|espanol o (?:en )?ingles)\b/;
/** The question of the answer before, that they left aside, is not asked again; nor in which language, when it is already written in theirs. */
export function sinRepreguntar(t:string,antes:string):string{
 const xs=t.split('\n'),i=xs.findLastIndex(x=>x.trim());if(i<1)return t;const ps=xs[i]!.split(/(?<=[.!?])\s+/),q=ps.at(-1)!;if(!/\?\s*$/.test(q)||/["”]/.test(q))return t;
 const k=llano(q).replace(/[^a-z0-9ñ ]/g,'').trim(),ya=antes.split(/\n|(?<=[.!?])\s+/).some(x=>/\?\s*$/.test(x)&&llano(x).replace(/[^a-z0-9ñ ]/g,'').trim()===k);
 if(!ya&&!PREGUNTA_IDIOMA.test(llano(q)))return t;return [...xs.slice(0,i),ps.slice(0,-1).join(' ')].join('\n').trim();
}
/** «Trabajé en dos restaurantes», and the paper says «en restaurantes»: how many there were. */
export function cuantosPerdidos(suyo:readonly string[],papel:string):string[]{
 const p=llano(papel);return [...new Set(suyo.flatMap(x=>{const t=llano(x);return /\b(?:trabaj\w*|labor\w*|work\w*|estuve)\b/.test(t)?[...t.matchAll(/\b(dos|tres|cuatro|cinco|two|three|four|five) (?!anos|anitos|meses|semanas|dias|horas|years|months|weeks|days|hours|veces|times)([a-z]{4,}s)\b/g)].filter(m=>!new RegExp(`\\b${formas(numero(m[1]!))}\\b`).test(p)).map(m=>`${m[1]} ${m[2]}`):[];}))];
}

/** How many people put money in, as they said it. null = they did not say it, or it changed. */
export function cuantosPonen(suyo:readonly string[]):number|null{
 const t=llano(suyo.join(' . ')),N='(\\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten)',k=(x:string)=>numero(x);
 if(/\b(?:parejas?|couples?|famil\w+|matrimonios?|no pag\w*|no pone\w*|gratis|invitad\w*|doesnt pay|dont pay|wont pay|not paying|free|birthday|se (?:suma|agrega|baja|sale)\w*|ya no v\w+|viene otr\w+|one more|joins? us|dropped|drops|cancel\w*|cant (?:come|make)|mejor|perdon|digo|sorry|i mean|actually)\b/.test(t))return null;
 const juntos=[...t.matchAll(new RegExp(`\\b${N} (?:adultos?|adults?|grandes)\\b[^.]{0,12}\\b(?:y|and|mas|plus|,) ${N} (?:nin\\w+|chiquit\\w+|kids?|children|menores)\\b`,'g'))].map(m=>k(m[1]!)+k(m[2]!));
 const solos=[...t.matchAll(new RegExp(`\\b(?:somos|we are|entre|there (?:are|were)) ${N}\\b(?! (?:adult|grand|partes|cuotas|pagos|meses|days|dias))|\\b${N} (?:of us|people|persons|personas|friends|amig[oa]s|companer[oa]s|roommates|prim[oa]s|herman[oa]s|coworkers)\\b`,'g'))].map(m=>k(m[1]??m[2]!));
 const xs=[...new Set(juntos.length?juntos:solos)];return xs.length===1&&xs[0]!>1?xs[0]!:null;
}
/** «100+3*(440/4)+2*(440/4/2)»: 1, 3 and 2 people. null = it cannot be told. */
export function cuantosSuman(op:string):number|null{
 const t=op.replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/\s+/g,'');let hondo=0,desde=0;const xs:string[]=[];
 for(let i=0;i<t.length;i++){const c=t[i];if(c==='(')hondo++;else if(c===')')hondo--;else if((c==='+'||c==='-')&&!hondo&&i){if(c==='-')return null;xs.push(t.slice(desde,i));desde=i+1;}}xs.push(t.slice(desde));
 let n=0;for(const x of xs){const a=/^(\d{1,2})\*(?:\(|\d)/.exec(x)?.[1]??/[)\d]\*(\d{1,2})$/.exec(x)?.[1];if(a){n+=Number(a);continue;}if(/\*/.test(x.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g,'')))return null;n+=1;}
 return n;
}
