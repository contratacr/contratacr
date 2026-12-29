/**
 * A PAPER KEEPS WHAT IT IS FOR, AND AN ANSWER ENDS (28-Dec-2026, round 100). Four causes, whatever the paper is:
 * - what was told after asking for a letter is its reason, and got advice about the job instead of the letter;
 * - the check took out the sentence that asks for something, and the letter asked for nothing;
 * - «[your name], reachable at [your phone].» in the body: how to find somebody goes under the signature, and finished it was «reachable.»;
 * - a blank for the reason inside a statement, which only says what was told; and advice nobody checked under a paper.
 * And what led to a line that the page took out («If you want someone to check on it,») goes with it. Nothing is added here. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');

/** Something that happened to them, of their job, their money or their home. */
const LE_PASO=/\b(?:rebaj\w*|baj(?:o|aron|e)|reduj\w*|recort\w*|(?<!\b(?:mas|muy|poco|algo|lo|bien) )cort(?:o|aron)|despid\w*|despedi\w*|sin (?:trabajo|empleo|brete)|jornada|salario|sueldo|horas|incapacita\w*|enferm\w*|operaron|accident\w*|naci\w*|murio|fallecio|cut|lost|laid off|fired|hours|shifts?|wages?|salary|sick|surgery|born|passed away)\b/;
/** With a paper on screen: the reason of it, and not a question. */
export const esElMotivo=(ultimo:string,hayPapel:boolean):boolean=>hayPapel&&!/[?¿]/.test(ultimo)&&ultimo.trim().split(/\s+/).length>=2&&LE_PASO.test(llano(ultimo))&&!/\b(?:que hago|puedo|pueden|es legal|what (?:do|can|should) i|can they|is it legal)\b/.test(llano(ultimo));
export const REGLA_MOTIVO:Record<L,string>={
 es:'- Lo último que contó es la razón por la que pide lo que pide en el texto, no una consulta ni algo privado: escriba otra vez el texto completo con esa razón adentro, dicha en primera persona, sin opinar si sirve. No dé consejos laborales ni legales, tampoco debajo del texto.',
 en:'- The last thing they told is the reason why they ask for what the text asks, not a question or something private: write the whole text again with that reason inside, in the first person, without judging whether it is a good one. Give no advice about work or law, not under the text either.'};

/** The paper came back without that reason. */
export const sinElMotivo=(papel:string,ultimo:string):boolean=>{const p=llano(papel),ws=(llano(ultimo).match(/[a-z0-9ñ]{4,}/g)??[]).filter(w=>!/^(?:porque|tengo|estoy|para|desde|that|have|because|been|they|from|with)$/.test(w));return ws.length>0&&!ws.some(w=>new RegExp(`\\b${w.slice(0,4)}`).test(p));};

/** A sentence that asks: without it the letter is for nothing. */
const PIDE=/\b(?:pid[oa]\w*|pedir\w*|pedimos|solicit(?:o|ar|amos|arles?)|quisiera (?:pedir|solicitar|saber)|agradeceria que|necesito|(?:to|i|we|would like to) (?:\w+ )?(?:ask|request)|asking|requesting|i need|could you|would you|podria\w*)\b/;
export const pideAlgo=(x:string):boolean=>PIDE.test(llano(x));
/** Of the sentences that would go, the only one that asks for what they want. */
export const laQuePide=(texto:string,fuera:readonly string[]):string|null=>{
 const q=fuera.filter(pideAlgo);if(!q.length)return null;let resto=texto;for(const x of fuera)resto=resto.replace(x,' ');return pideAlgo(resto)?null:q[0]!;};

const DATO=String.raw`(?:\[[^\]]*\]|\+?\d[\d -]{6,}\d|[^\s\[\],]+@[^\s\[\],]+[^\s\[\],.])`;
const UBICAR=new RegExp(String.raw`,? ?(?:(?:and|y) )?(?:(?:who can be |can be |you can )?reach(?:able|ed)? (?:me )?(?:at|by|on)|localizable (?:al|en(?: el)?)|(?:con|with) (?:tel[eé]fono|phone)) (${DATO})(?:(?:,| and| or| y| o)+(?: (?:at|al|en|correo|by email at))* (${DATO}))?`,'iu');
/** The phone in the body goes under the name that signs. A blank for it is there only once. */
export function sinUbicarse(t:string):string{
 const m=UBICAR.exec(t);if(!m)return t;const antes=t.slice(0,m.index),linea=antes.slice(Math.max(antes.lastIndexOf('\n'),antes.search(/[.!?] [^.!?]*$/)+1)+1);
 /* «You can reach me at 8800 1122.», a sentence of its own, is well said. */if(/\b(?:you can|pueden?)\s*$/i.test(linea)||!linea.trim())return t;
 const datos=[m[1],m[2]].filter((x):x is string=>!!x);let x=antes+t.slice(m.index+m[0].length);
 /* «[Your name].», «I am Nora Finn.»: the signature says it. */x=x.replace(/(^|\n|[.!?] )(?:(?:I am|My name is|Soy|Me llamo|Mi nombre es) )?(?:\[(?:your name|su nombre)[^\]]*\]|\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){1,3})\.[ ]*/iu,(todo,a:string,i:number)=>i<=m.index?a:todo);
 const faltan=datos.filter(d=>!x.includes(d)&&!(/^\[/.test(d)&&new RegExp(`\\[[^\\]]*${/mail|correo/i.test(d)?'(?:mail|correo)':'(?:phone|tel)'}`,'i').test(x)));
 if(faltan.length){const rs=x.split('\n'),i=rs.findLastIndex((r,j)=>/^(?:sincerely|regards|best regards|kind regards|thank you|atentamente|saludos|cordialmente)[, ]*$/i.test(r.trim())&&!!rs.slice(j+1).find(z=>z.trim())),k=i<0?-1:rs.findIndex((r,j)=>j>i&&!!r.trim());if(k<0)return t;rs.splice(k+1,0,...faltan);x=rs.join('\n');}
 return x.replace(/\n{3,}/g,'\n\n');
}
/** «[Your availability] I would be glad to talk.»: a blank with no sentence. */
export const sinHuecoSuelto=(t:string):string=>t.replace(/^\[(?!(?:su |your )?(?:nombre|name|fecha|date|lugar|place|ciudad|city|tel|phone|correo|e-?mail))[^\]]{3,60}\] (?=\p{Lu})/gimu,(x,i:number)=>/^\p{Lu}/u.test(t.slice(i+x.length))?'':x);
/** «…, so I have experience with cash», of who sold tickets: a conclusion, and not something they told. */
export const sinConclusion=(t:string,suyo:readonly string[]):string=>/\bexperienc/.test(llano(suyo.join(' ')))?t:t.replace(/,? (?:so|which means|por lo que|as[ií] que|de modo que) (?:I (?:have|bring)|(?:ya )?(?:tengo|cuento con)) (?:\p{L}+ ){0,3}experienc\p{L}+[^.\n]*(?=\.)/giu,'');
/** «You can reach me at [your phone] or [your email].», finished: nobody gave them. Nor their number of member, nor since when. */
export const sinContactoVacio=(t:string):string=>t.replace(/, (?:(?:asociad|soci|client|afiliad)\p{L}+|cuenta|pr[eé]stamo|member|customer|account|loan)?,? ?(?:n[uú]mero|number|no\.) \[[^\]]*\](?=[,.])/giu,'').replace(/(^|\n|[.!?] )(?:Desde|Since) \[[^\]]*\],? (\p{L})/gu,(_,a:string,b:string)=>a+b.toUpperCase()).split('\n').map(r=>{if(!/\[/.test(r))return r;const xs=r.split(/(?<=[.!?])\s+(?=\p{Lu})/u);return xs.filter(x=>!(/\b(?:contact\w*|llam\w*|comunic\w*|escrib\w*|reach|call|localiz\w*)\b/.test(llano(x))&&/\[/.test(x)&&!/\d{4}|@/.test(x)&&[...x.matchAll(/\[([^\]]*)\]/g)].every(m=>/\b(?:telefono|celular|correo|phone|e-?mail|number|numero)\b/.test(llano(m[1]!))))).join(' ');}).join('\n').replace(/\n{3,}/g,'\n\n');

const MOTIVO=/,? (?:para (?:que |el |la )?|por |debido a |porque |mientras |con el fin de |so that |because |while |for |in order to |due to )(?:(?![,.;\n]| que se extiende)[^[\]])*\[[^\]]*\b(?:motivo|raz[oó]n|reason|purpose|finalidad|prop[oó]sito|uso)\b[^\]]*\]/giu;
/** «…, para que lo use mientras [motivo]», in a statement: what it is for is theirs to say, and they did not. */
export const sinMotivoVacio=(t:string):string=>t.replace(MOTIVO,'').replace(/ +([.,;])/g,'$1');
const NO_COMPROBADO=/\b(?:multas?|ministerio|ministry|no se (?:puede|permite)|marchamo|abogad\w*|lawyer|leyes|ley|law|legal|illegal|(?:puede servir|conviene|debe|deberia|necesita) (?:\w+ )?llevar|should (?:also )?(?:carry|bring)|lleve (?:tambien|copia))\b/;
/** What the assistant adds under a paper about offices, fines or what to carry: nobody asked and nobody checked it. Its question stays. */
export function sinConsejoAlPie(t:string,papel:string,preguntan:boolean):string{
 if(preguntan)return t;const bloques=t.split(/\n{2,}/),n=bloques.length;if(n<2)return t;
 const u=bloques[n-1]!;if(!papel.trim()||/\n/.test(u)||/^["“[]/.test(u.trim())||/\b(?:hago constar|declaro|solicit\w*|atentamente|sincerely)\b/.test(llano(u)))return t;
 const xs=u.split(/(?<=[.!?])\s+(?=[¿¡]?\p{Lu}|¿)/u),y=xs.filter(x=>/\?\s*$/.test(x)||!NO_COMPROBADO.test(llano(x)));
 return y.length===xs.length?t:[...bloques.slice(0,-1),y.join(' ')].filter(x=>x.trim()).join('\n\n');
}

/** Words that nothing ends with. */
const CUELGA=/(?:[,;:]|(?:^|\s)(?:y|e|o|de|del|para|con|en|a|al|que|si|por|el|la|los|las|un|una|su|and|or|of|to|for|with|in|at|the|an|your|if|that))$/i,ABRE=/^(?:if|when|for|si|cuando|para)\b/i;
/** The last sentence was cut, or led to a line that the page took out: it goes. `cortada`: the model ran out of room. */
export function sinFraseCortada(t:string,cortada=false):string{
 const x=t.trimEnd(),rs=x.split('\n'),r=rs.at(-1)??'';if(!r.trim()||/[.!?…"”»)\]]$/.test(r))return t;
 const xs=r.split(/(?<=[.!?…])\s+/),u=xs.at(-1)!,solo=xs.length===1;
 if(!(cortada||CUELGA.test(u)||!solo&&ABRE.test(u)&&!/\d/.test(u)))return t;
 /* The whole answer is that one sentence: there is nothing before to stay. */const queda=[...rs.slice(0,-1),xs.slice(0,-1).join(' ')].join('\n').trimEnd();return queda.trim().length>=20?queda:t;
}
