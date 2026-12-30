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
/** «Se los tienen que pagar; si no.» */const COLA=/[;,] (?:(?:y|and|o|or) )?(?:si no|if not|otherwise)(?=[.]\s|[.]?$)/gi;
/** «Quedé sin trabajo, por lo.», «a solicitud de la, en…»: what led to something that went out. */
const SUELTA=/(?:[,;]? (?:por lo(?: que| cual| tanto)?|de modo que|de manera que|as[ií] que|lo que|para que|so that|which|so))(?=\s*[.](?:\s|$|["”]))|(?<=\p{L})(?: (?:del?|al?|la|el|los|las|una?|en|por|para|con|seg[uú]n|y|the|an|and))+(?=\s*[.,;](?:\s|$|["”]))/gu;
/** «El hueco [dónde está] afecta.»: whom it affects went out, and it is left to fill in. */
const SIN_A_QUIEN=/(\][^.!?\n[\]]*?)\b(?:(afecta|perjudica)(?: a)?|(affects))(?=\.(?:\s|$))/g;
export const sinCojas=(t:string):string=>t.replace(COLA,'').replace(SUELTA,'').replace(SIN_A_QUIEN,(_,antes:string,es?:string,en?:string)=>es?`${antes}${es} a [indique a quiénes]`:`${antes}${en} [say who]`).split('\n').map(r=>{const xs=r.split(/(?<=[.!?])\s+(?=["“¿¡]?\p{Lu})/u);if(!xs.some(coja))return r;const cierra=/["”]$/.test(r),y=xs.filter(x=>!coja(x)).join(' ').trim();return y&&cierra&&!/["”]$/.test(y)?`${y}"`:y;}).join('\n');

const SEPARA=String.raw`(?:\s*(?:[·|—–,:]|-(?= )|\b(?:alrededor de|en|at|in|de|desde|from|por|for|para|durante|during|como|as|con|with|on|to|hasta|until|offering|including|ofreciendo|incluyendo|incluye|includes)\b))*\s*`;
/** A blank and what only leads to it. It goes if the sentence can do without: at its end, or before «y», «como», «en»; «[número] años» stays. */
const CON_SU_ENLACE=new RegExp(`${SEPARA}\\[([^\\][]*)\\](?=\\s*(?:$|["”]|[.,;:·|—–)]|(?:y|e|and|como|as|en|in|at|con|with|por|for|desde|from|donde|where)\\b))`,'giu');
/** The paper that is finished, with no more blanks than the ones that count. `sobra`: whether that one can go. */
export function sinHuecosDeMas(t0:string,sobra:(hueco:string,renglon:string)=>boolean,cv:boolean,suyo:readonly string[]=[]):string{
 /* «[nombre del banco]», of who said «en un banco»: the place they told is only in the blank, and it stays. */const contado=llano(suyo.join(' ')),t=!cv?t0:t0.split('\n').map(r=>r.replace(/\[(?:el )?(?:nombre (?:del?|de la|de el)|name of (?:the )?) ?(\p{L}{4,})[^\]]*\]|\[(\p{L}{4,}) name\]/giu,(todo,a:string|undefined,b:string|undefined)=>{const w=(a??b)!;return sobra(todo.slice(1,-1),r)&&new RegExp(`\\b${llano(w)}\\b`).test(contado)&&!new RegExp(`\\b${llano(w)}\\b`).test(llano(r.replace(/\[[^\]]*\]/g,' ')))?w:todo;})
  /* «Guarda con [tiempo total] de experiencia», finished: nobody gave it. */.replace(/,? (?:con|with) \[([^\]]*)\](?: (?:a[nñ]os|years))? (?:de|of) (?:experiencia|experience)(?!\p{L})/giu,(todo,h:string)=>sobra(h,r)?'':todo)).join('\n');
 const dicho=new Set(llano(suyo.join(' ')).replace(/\bcole\b/g,'colegio').match(/[a-z0-9ñ]{5,}/g)??[]),antes=t.split('\n'),despues=antes.map(r=>{
  if(!/\[/.test(r))return r;let toco=false,fuera=0;
  const y=r.replace(/\[([^\][]*)\] (?:a|al|to|-|–|—|hasta|until) \[([^\][]*)\]/g,(todo,a:string,b:string)=>sobra(a,r)&&sobra(b,r)?`[${a}]`:todo).split(/(?<=[.!?])\s+(?=["“¿¡[]?\p{Lu}|\[)/u).map(s=>{
   /* «Mi mamá está [cómoda] con ella.»: without the blank it says nothing, unless they told the rest. */const es=/(?:^|\s)(?:est[aá]n?|es|son|era|fue|ha sido|han sido|is|are|was|were|has been|have been) \[([^\][]*)\]/i.exec(s);if(es&&sobra(es[1]!,r)&&!/\d/.test(s)&&!(s.slice(es.index+es[0].length).replace(/\[[^\]]*\]/g,' ').match(/[\p{L}\d]{5,}/gu)??[]).some(w=>dicho.has(llano(w)))){toco=true;return /^["“]/.test(s)?'"':/["”]$/.test(s)?'"':'';}
   fuera=0;const n=s.replace(CON_SU_ENLACE,(todo,h:string)=>sobra(h,r)?(fuera++,''):todo);if(n===s)return s;toco=true;
   /* «Skilled in [tasks].», «Les pido [qué deben hacer].»: nothing is left of it. */const limpia=n.replace(/^\s*(?:[·|—–,:;-]|(?:y|e|and)\b)\s*/i,'').replace(/\s+([.,;:])/g,'$1').replace(/(?:^|(?<=[:;.,]))\s*(?:Tareas|Tasks|Funciones|Duties):?(?=\s*[.]?\s*$)/i,'').replace(/[:;,](?=\s*[.]?\s*$)/,'').replace(/([,;:])(?=[.])/g,'').replace(/[ \t]{2,}/g,' ')/* «Año y medio y.»: the link that led to it. */.replace(/(?:,|\s(?:y|e|and|o|or|con|with|que|para|for))+(?=\s*[.]?\s*$)/i,'').trim();
   /* «Mis tareas han incluido.», «Ubicación:»: it only announced the blank. *//* «Colegio, [nombre]. Terminé en [año].» */if(cv&&/^(?:termin[eé]|complet[eé]|conclu[ií]|finished|completed)[.]?$/i.test(limpia))return /^[A-Z]?(?:finished|completed)/i.test(limpia)?'Finished.':'Estudios terminados.';if(/(?:\b(?:han|he|has|have|had) )(?:incluid|included)\w*[.]?$/i.test(limpia)||/^[^:[]{2,30}:\s*\[[^\]]*\][.]?$/.test(s.trim())&&!/\[/.test(limpia)&&!(limpia.match(/[\p{L}\d]{5,}/gu)??[]).some(w=>dicho.has(llano(w))))return '';
   const quedan=(limpia.replace(/\[[^\]]*\]/g,'x').match(/[\p{L}\d]+/gu)??[]).length;return /* «Inglés: [nivel]», «[fechas], 5 años»: they said it. */!/\d/.test(limpia.replace(/\[[^\]]*\]/g,' '))&&!(limpia.replace(/\[[^\]]*\]/g,' ').match(/[\p{L}\d]{5,}/gu)??[]).some(w=>dicho.has(llano(w)))&&quedan<=(/[.!]["”]?$/.test(s)?3+2*(fuera-1):0)&&!/\[/.test(limpia)?'':limpia.replace(/^\p{Ll}/u,c=>c.toUpperCase());}).filter(Boolean).join(' ');
  return toco?y.trim()||null:r;});
 /* Two jobs that were told apart only by their blanks are one line. */if(cv)despues.forEach((r,i)=>{if(r&&r!==antes[i]&&despues.slice(0,i).some(x=>x&&llano(x)===llano(r)))despues[i]=null;});
 /* A heading with nothing under it any more. */const titulo=(x:string|null|undefined):x is string=>!!x&&/^[\p{L} ]{3,40}:?$/u.test(x.trim())&&x.trim().split(/\s+/).length<=4;
 antes.forEach((r,i)=>{const ws=llano(r).match(/[a-z0-9ñ]{5,}/g)??[];/* Their name or their trade is no heading. */if(!titulo(r)||!despues[i]||!antes[i+1]?.trim()||/* «Dana Cole», of short words. */contado.includes(llano(r).replace(/:$/,'').trim())||ws.length>0&&ws.every(w=>dicho.has(w)))return;let j=i+1,queda=false;while(j<antes.length&&antes[j]!.trim()){if(despues[j]!==null)queda=true;j++;}if(!queda)despues[i]=null;});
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
export const sinMeridiano=(t:string,suyo:readonly string[]):string=>/\b(?:[ap]\.? ?m\b|de la (?:manana|tarde|noche)|in the (?:morning|evening|afternoon)|mediodia|noon|noches?|nights?|madrugada|temprano|early|late)\b/.test(llano(suyo.join(' . ')))?t:t.replace(/(\d{1,2})(?::00)? ?[ap]\. ?m\.(?=(\s*[?!,;"”]| \p{Ll}))|(\d{1,2})(?::00)? ?[ap]\.? ?m\b/giu,(_,a:string|undefined,__:string,b:string|undefined)=>a??b!).replace(/(\d{1,2})(?::00)? ?[ap]\. ?m\./giu,'$1.')
 /* «Hasta las 11 de la noche», of «hasta las 11». */.replace(/((?:\blas?|\bat|\buntil|\bfrom|\bto|\btill) \d{1,2}(?::\d\d)?) (?:de la (?:ma[nñ]ana|tarde|noche|madrugada)|in the (?:morning|afternoon|evening)|at night)(?!\p{L})/giu,'$1');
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
/** «Quedo atento», of who nobody said is a man. */
export const sinAtento=(t:string,suyo:readonly string[]):string=>/\batent[oa]s?\b/.test(llano(suyo.join(' ')))?t:t.replace(/\b(quedo|quedamos|estar[eé]|estaremos) (?:muy )?atent[oa](s?)(?!\p{L})( al? )?/giu,(_,v:string,s:string,a:string|undefined)=>`${v} pendiente${s}${a?a.trim()==='al'?' del ':' de ':''}`);
/** «A fin de mes, el [último día del mes]», «el viernes [fecha]»: the day was told, and the blank asks for it again. */
export const sinFechaDoble=(t:string):string=>t.replace(/\b(a fin(?:es)? de(?: este)? mes|(?:at )?the end of the month|(?:el|este|on|this) (?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|ma[nñ]ana|tomorrow)(?:,? (?:el|on))? ?,? ?\[(?:[^\]]*\b(?:fecha|d[ií]a|date|day)\b[^\]]*)\]/giu,'$1');
const ESMERO='(?:cuidado|esmero|constancia|dedicaci[oó]n|compromiso|entusiasmo|cari[nñ]o|paciencia|responsabilidad|puntualidad|care|dedication|patience|commitment|enthusiasm)';
/** «A encargarse de la poda, con cuidado y constancia»: praise that hangs from a fact. If they said any of it, it is theirs. */
export const sinEsmero=(t:string,suyo:readonly string[]):string=>new RegExp(`\\b(?:con|with) (?:\\w+ )?${ESMERO}`,'i').test(suyo.join(' . '))?t:t.replace(new RegExp(`,? (?:(?:y|and) (?:trabaj[oó]|trabaja|works?|worked) )?(?:siempre |always )?(?:con|with) (?:much[oa] |gran |great )?${ESMERO}(?:(?:,|,? (?:y|and)) ${ESMERO})*(?=\\s*(?:[.,;]|$))`,'giu'),'');
const SOLO_NOMBRE=/^\p{Lu}[\p{Ll}]+(?: \p{Lu}[\p{Ll}]+){1,3}$/u,SALUDO=/^((?:Estimad[oa](?:\(a\))?|Señor(?:a|\(a\))?|Dear|Hola|Hi),? (?:(?:don|doña|señora?|Mr\.|Ms\.) )?)(.+?)([,:])\s*$/mu,FIRMA=/\[(?:su |your |mi |my )?(?:nombre(?: completo)?|(?:full )?name)\](?=[^\n]*(?:\n[^\n]*){0,3}$)/iu;
const A_QUIEN=/(?:a qui[eé]n|c[oó]mo se llama (?:el|la|su)|who is it for|name of (?:the|your))[^?]*\?\s*$/i;
/** A name alone, after «who is it for» was never asked, is of whoever writes: it came out as the person the letter is for, with the signature still blank. */
export function firmaSuya(t:string,suyo:readonly string[],antes:string):string{
 const s=SALUDO.exec(t);if(!s)return t;
 /* «Dear Dr. Finch», of who signs «Laura Finch»: the greeting took the name of the signature. */const de=(llano(s[2]!).match(/[a-zñ]{3,}/g)??[]).filter(w=>!/^(?:doctor|doctora|dra|mrs|don|dona|senor|senora)$/.test(w)),firma=suyo.find(x=>SOLO_NOMBRE.test(x.trim())&&de.length>0&&de.every(w=>llano(x).split(/\s+/).includes(w)));
 if(firma&&!A_QUIEN.test(antes)&&llano(t.slice(s.index+s[0].length)).includes(llano(firma.trim()))&&!suyo.some(x=>x!==firma&&de.some(w=>new RegExp(`\\b${w}\\b`).test(llano(x))))){const previo=SALUDO.exec(antes)?.[0].trim(),en=/^(?:Dear|Hi)/.test(s[0]);return `${t.slice(0,s.index)}${previo&&!de.some(w=>llano(previo).includes(w))?previo:en?'Dear [name]:':'Estimado(a) [nombre]:'}${t.slice(s.index+s[0].length)}`;}
 if(!FIRMA.test(t.slice(s.index+s[0].length)))return t;const n=suyo.find(x=>SOLO_NOMBRE.test(x.trim())&&llano(x.trim())===llano(s[2]!));
 if(!n||A_QUIEN.test(antes))return t;
 const previo=SALUDO.exec(antes)?.[0].trim(),en=/^(?:Dear|Hi)/.test(s[0]),saludo=previo&&!llano(previo).includes(llano(n.trim()))?previo:en?'Dear [name]:':'Estimado(a) [nombre]:',resto=t.slice(s.index+s[0].length).replace(FIRMA,()=>n.trim());
 return t.slice(0,s.index)+saludo+resto;
}
const NUMEROS='(\\d{1,2}|una?|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)';
/** «5 años en un condominio y 1 en un banco»: each time goes with its place, and the paper left the second one without it. */
export function conSuTiempo(papel:string,suyo:readonly string[]):string{
 const rs=papel.split('\n');
 for(const x of suyo){const t=llano(x),m=new RegExp(`\\b${NUMEROS} (anos?|years?|meses|mes|months?) (?:en|at|in) (?:un|una|el|la|a|an|the) ([a-z]{4,})\\b[^.]{0,40}?\\b(?:y|and) ${NUMEROS}(?: (?:anos?|years?|meses|mes|months?))? (?:en|at|in) (?:un|una|el|la|a|an|the) ([a-z]{4,})\\b`).exec(t);if(!m)continue;
  for(const [k,lugar] of [[m[1]!,m[3]!],[m[4]!,m[5]!]] as const){
   const n=numero(k),mes=/^m/.test(m[2]!),en=/^(?:y|month)/.test(m[2]!),dice=en?`${n} ${mes?'month':'year'}${n===1?'':'s'}`:`${n} ${mes?n===1?'mes':'meses':n===1?'año':'años'}`,suyoYa=new RegExp(`\\b${formas(n)} (?:anos?|years?|mes(?:es)?|months?)\\b`);
   const i=rs.findIndex(r=>new RegExp(`\\b${lugar}\\b`).test(llano(r))&&/[—–|,\[]/.test(r)&&!/[.]\s*$/.test(r)&&!/^[-•]/.test(r.trim())&&r.split(/\s+/).length<=14);if(i<0||suyoYa.test(llano(rs[i]!))||suyoYa.test(llano(rs[i+1]??'')))continue;
   /* The row of its dates, still blank, or a new one. */if(/\[/.test(rs[i+1]??'')&&/^[\s,–—-]*(?:(?:de|a|al|to|from|hasta|until|desde)[\s,–—-]*)*$/.test(rs[i+1]!.replace(/\[[^\]]*\]/g,' '))&&/fecha|tiempo|mes|a[nñ]o|date|time|month|year/i.test(rs[i+1]!))rs[i+1]=dice;else if(!/\d/.test((rs[i+1]??'').replace(/\[[^\]]*\]/g,'')))rs.splice(i+1,0,dice);
  }
 }
 return rs.join('\n');
}
/** Under the last job, they were read as of that one alone. */export const ENTRE_TODOS=/^(Tareas|Tasks) (?:entre los trabajos|across the jobs):/m,deTodos=(r:string):string=>r.replace(/^\s*(?:[-•] )?(tareas|tasks|funciones|duties)[^:]*:/i,(_,w:string)=>/tasks|duties/i.test(w)?'Tasks across the jobs:':'Tareas entre los trabajos:');
/** The same tasks under two jobs, of who told them once for both: they are said once, after the last one. */
export function tareasUnaVez(papel:string):string{
 const rs=papel.split('\n'),clave=(r:string)=>/^\s*(?:[-•] )?(?:tareas|tasks|funciones|duties)[^:]{0,30}: *(?!\[)\S/i.test(r)?llano(r).replace(/^[^:]*:/,'').replace(/[^a-z0-9ñ ]/g,'').trim():'';
 const repetidas=new Set(rs.map(clave).filter((k,i,xs)=>k&&xs.indexOf(k)!==i));
 if(!repetidas.size)return papel;/* Apart, so that it is not read as of the last job alone. */const ultima=(r:string,i:number)=>rs.findLastIndex(x=>clave(x)===clave(r))===i;
 return rs.filter((r,i)=>!repetidas.has(clave(r))||ultima(r,i)).map(r=>repetidas.has(clave(r))?`\n${deTodos(r)}`:r).join('\n').replace(/\n{3,}/g,'\n\n');
}
/** What the model was told, copied into the answer («Al final, una pregunta corta: ¿…?»), and what it says of itself inside a blank («[If you want, I can add…]»). */
export const sinInstruccion=(t:string):string=>t.replace(/^(?:(?:al final|at the end),? ?)?(?:una pregunta corta|(?:one|a) short question):\s*(\S)/gimu,(_,c:string)=>c==='¿'?c:c.toUpperCase()).replace(/^¿\p{Ll}/gmu,x=>x.toUpperCase()).split('\n').filter(r=>!/^\s*\[[^\]]*\b(?:I can|I['’]ll|I will|puedo|le (?:agrego|completo)|lo completo)\b[^\]]*\]\s*$/i.test(r)).join('\n').replace(/\n{3,}/g,'\n\n').trim();
const TAREAS=/^\s*(?:[-•] )?(?:tareas|tasks|funciones|duties)[^:]{0,30}: *(.+)$/i,COMUN=new Set('para como desde hasta sobre todo todos todas tambien cada with from that them their also'.split(' '));
const raices=(x:string)=>(llano(x).match(/[a-z0-9ñ]{4,}/g)??[]).filter(w=>!COMUN.has(w)).map(w=>w.slice(0,4));
/** «Cargaba cajas, planchaba y entregaba pedidos», of who told two jobs and not which was of which: shared out between them it is a guess, so it is said once. */
export function tareasJuntas(papel:string,charla:readonly {role:string;content:string}[]):string{
 const rs=papel.split('\n'),filas=rs.map((r,i)=>({i,dice:TAREAS.exec(r)?.[1]??''})).filter(x=>x.dice&&!/\[/.test(x.dice));if(filas.length<2||new Set(filas.map(f=>llano(f.dice))).size<2)return papel;
 /* Said in one message that names no place, and that does not answer about one. */const lugares=filas.flatMap((f,k)=>raices(rs.slice(k?filas[k-1]!.i+1:0,f.i).filter(r=>/[—–|,]/.test(r)||/^\p{Lu}[\p{L} ]+$/u.test(r)).join(' ').replace(/\[[^\]]*\]/g,' ')));
 /* «Fui mensajero y después cocinero»: each job is what they did, and it tells whose the task is. */const donde=llano(charla.filter(c=>c.role==='user').map(c=>c.content).join(' . ')),sitio=(w:string)=>new RegExp(`\\b(?:en|at|in|y|and) (?:una?|el|la|a|an|the) (?:[a-zñ]+ )?${w}`).test(donde);
 const encabezados=filas.map((f,k)=>raices(rs.slice(k?filas[k-1]!.i+1:0,f.i).filter(r=>/[—–|]/.test(r)||/^\p{Lu}[\p{L} ]+$/u.test(r)).join(' ').replace(/\[[^\]]*\]/g,' ')));if(!encabezados.every(ws=>ws.some(sitio)))return papel;
 const j=charla.findIndex(c=>c.role==='user'&&filas.every(f=>{const de=new Set(raices(c.content)),ws=raices(f.dice);return ws.length>0&&ws.every(w=>de.has(w));}));if(j<0)return papel;
 const suyo=raices(charla[j]!.content),deTareas=new Set(filas.flatMap(f=>raices(f.dice))),nombra=lugares.some(w=>suyo.includes(w)&&!deTareas.has(w))||/\b(?:en (?:el|la|los|las|un|una) (?:primer|segund|otr)|ambos|los dos|las dos|both|first|second|other)\w*\b/.test(llano(charla[j]!.content));
 const luego=charla.slice(j+1).some(c=>c.role==='user'&&raices(c.content).some(w=>deTareas.has(w)));if(nombra||luego)return papel;
 const en=/tasks|duties/i.test(rs[filas[0]!.i]!),xs=filas.map(f=>f.dice.trim().replace(/[.]$/,'')),una=xs.join(', ').replace(/ (?:y|e|and) (?=[^,]*,)/g,', ');
 const fuera=new Set(filas.slice(0,-1).map(f=>f.i)),junta=/ (?:y|e|and) [^,]*$/.test(una)?una:una.replace(/, ([^,]*)$/,(_,z:string)=>` ${en?'and':/^h?i/i.test(z)?'e':'y'} ${z}`);
 return rs.map((r,i)=>i===filas.at(-1)!.i?`\n${deTodos(`${en?'Tasks':'Tareas'}: ${junta}.`)}`:r).filter((_,i)=>!fuera.has(i)).join('\n').replace(/\n{3,}/g,'\n\n');
}

const DOS_OFICIOS=/\b(?:fui|era|soy|he sido|(?:he )?trabaj(?:e|ado|aba) (?:de|como)|estuve (?:de|como)|i was|ive been|i have been|(?:i )?worked as|working as)((?: (?:an?|una?|de|como))?(?: [a-zñ]{3,}){1,3}?),? (?:y|and|luego|then)((?: (?:an?|una?|de|como|tambien|despues|luego|also|then))*(?: [a-zñ]{3,}){1,3}?)(?=\s*(?:[.,;]|$|\b(?:en|in|at|por|for|durante)\b))/;
/** «Fui pintor y vigilante», and then the tasks of both in one message: all of them under the second one is a guess. They go once, after both, and say so. */
export function tareasDeVarios(papel:string,charla:readonly {role:string;content:string}[]):string{
 const suyos=charla.map((c,i)=>({c,i})).filter(x=>x.c.role==='user'),dos=suyos.map(x=>DOS_OFICIOS.exec(llano(x.c.content))).find(Boolean);if(!dos)return papel;
 const nombre=(x:string)=>(x.match(/[a-zñ]{3,}/g)??[]).filter(w=>!/^(?:como|tambien|despues|luego|also|then|una|the)$/.test(w)),A=nombre(dos[1]!),B=nombre(dos[2]!);if(!A.length||!B.length)return papel;
 const es=(t:string,ws:readonly string[])=>ws.every(w=>new RegExp(`\\b${w.replace(/(?:es|s)$/,'')}`).test(llano(t))),rs=papel.split('\n'),fila=(ws:readonly string[],otro:readonly string[])=>rs.findIndex(r=>es(r,ws)&&!es(r,otro)&&!TAREAS.test(r)&&r.trim().split(/\s+/).length<=16),a=fila(A,B),b=fila(B,A);if(a<0||b<0)return papel;
 const filas=rs.map((r,i)=>({i,dice:TAREAS.exec(r)?.[1]??''})).filter(x=>x.dice),llenas=filas.filter(f=>!/^\s*\[/.test(f.dice));if(llenas.length!==1||ENTRE_TODOS.test(rs[llenas[0]!.i]!))return papel;
 const f=llenas[0]!,ws=raices(f.dice);if(f.i<Math.min(a,b)||f.dice.split(/[,;]| (?:y|e|and) /).filter(x=>x.trim()).length<2)return papel;
 /* Told in one message that names neither of the two, and that does not answer about one. *//* «Cooked for the children», of who said «for the kids»: most of the words. */const m=suyos.find(({c})=>{const de=new Set(raices(c.content));return ws.length>0&&ws.filter(w=>de.has(w)).length>=Math.max(1,ws.length*0.7);});if(!m)return papel;
 const pregunta=(charla[m.i-1]?.role==='assistant'?charla[m.i-1]!.content:'').split(/\n|(?<=[.!?])\s+/).findLast(x=>/\?\s*$/.test(x))??'';if([A,B].some(xs=>[m===suyos[0]?'':llano(m.c.content),llano(pregunta)].some(t=>xs.every(w=>new RegExp(`\\b${w}\\b`).test(t)))))return papel;
 const ultima=Math.max(a,b,...filas.map(x=>x.i)),fuera=new Set(filas.map(x=>x.i));let hasta=ultima;while(rs[hasta+1]?.trim()&&hasta+1<=ultima+1&&/\[|\d/.test(rs[hasta+1]!)&&!fuera.has(hasta+1))hasta++;
 return rs.flatMap((r,i)=>[...(fuera.has(i)?[]:[r]),...(i===hasta?['',deTodos(rs[f.i]!)]:[])]).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
/** «The rest on delivery», «el saldo al terminar», in a quote where they only said how much goes now: when the rest is paid is theirs to say. */
export const sinCuandoSePaga=(t:string,suyo:readonly string[]):string=>/\b(?:entreg\w*|termin\w*|finaliz\w*|deliver\w*|complet\w*|finish\w*|done|when|cuando|after|despues|al final|at the end)\b/.test(llano(suyo.join(' . ')))?t:t.replace(/\b((?:the )?(?:rest|balance|remainder|remaining (?:amount|balance|half)|other half|el (?:resto|saldo)|la otra mitad|lo que falta)(?: \(?[₡$]?\d[\d.,]*\)?)?),? (?:(?:on|upon|at|after) (?:delivery|completion|finishing|the end)|when (?:the (?:job|work) is|it is) (?:done|finished)|(?:contra|a la|en la) entrega|al (?:entregar|terminar|finalizar)(?: (?:el trabajo|la obra))?)(?!\p{L})/giu,'$1');
