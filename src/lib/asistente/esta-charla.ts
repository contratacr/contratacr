import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * WHAT ONLY SOME CHATS NEED (28-Dec-2026, round 99). Four things failed for one same cause: the model had no rule for that chat, and the list of phrases of the
 * code did not have the next one. The rule goes with the request only in the chats it is for, so the others do not pay for it:
 * - whether the paper is finished is said by the model, with a mark ([[final]]), and the code does the rest: «that one stays», «we are good here»;
 * - money that came in for a job: what was spent comes off before it is shared, and an answer that divides the whole of it is wrong;
 * - the Christmas bonus and severance: no formula or amount, the Ministry of Labor works it out;
 * - a recommendation is a letter, not a review of the site.
 * Also what a paper states with no greeting («hago constar», «I declare»), and blanks that already say something. Pure.
 */
type L='es'|'en';type Turno={role:'user'|'assistant';content:string};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');

/** «[[final]]», alone: the model read that they are done with the paper. */
export const MARCA_FINAL=/\[\[\s*final\s*\]\]\s*/gi;
const SOLO_NOMBRE=/^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){0,3}[.]?$/u;
/** The last message can be the one that closes it: short, no figures, no question, and not a name alone. */
export const puedeCerrar=(x:string):boolean=>x.trim().split(/\s+/).length<=12&&!/[\d?¿@]/.test(x)&&!SOLO_NOMBRE.test(x.trim());
/** «Understood, it stays as it is», with no paper: it understood that they are done, and did not give it. */
export const loDaPorCerrado=(t:string):boolean=>t.length<=240&&!/\?/.test(t)&&/\b(?:ready|all set|stays?|as it is|as is|done|final|send it|good to go|list[oa]s?|queda|quedo|asi|tal como|tal cual|envie(?:la|lo|sela)|mande(?:la|lo)|cerrad[oa]|terminad[oa])\b/.test(llano(t));

/* Not «we got»: with people who work, what comes in is for all of them. */
const ENTRO=/\b(?:gan(?:e|o|amos|aron)|cobr(?:e|o|amos|aron)|(?:me|nos) (?:pag|dieron)\w*|vend(?:i|io|imos|ieron)|sac(?:amos|aron)|hicimos|recib(?:i|imos)|earned|made|got|(?:were|was|got) paid|paid us|sold|charged|took in|catered)\b/;
const GASTO=/\b(?:gast\w*|spen[dt]\w*|cost(?:o|aron|aba|s)?|compr(?:e|o|amos|aron)|bought|inverti\w*|materiales?|materials?|supplies|gasolina|gas|ingredientes?|ingredients|expenses?|(?:hay|tenemos|tengo) que (?:sacar|rebajar|quitar|pagar)|pag(?:ue|amos) (?:por )?(?:el|la|los|las)|paid (?:for|it)|fueron)\b/;
const VARIOS=/\b(?:entre (?:los |las )?(?:\d+|dos|tres|cuatro|cinco|seis|todos)|somos|de nosotros|nosotr[oa]s|nos (?:toca|pag\w*|dieron)|cada (?:un[oa]|quien)|(?:two|three|four|five|six|\d+) of us|we (?:are|were)|(?:my|mi) (?:\w+ )?(?:friend|brother|sister|partner|cousin|amig[oa]|herman[oa]|soci[oa]|prim[oa])|split|repart\w*|divid\w*|each|half a share)\b/;
const DE_TERCERO=/\b(?:quote|cotiz\w*|estimate|for a client|para un[oa]? client[ea])\b/;
/** «24 horas», «15 metros»: no money. */const NO_ES_PLATA=/\b\d+(?:[.,]\d+)? ?(?:horas?|h|d[ií]as?|semanas?|mes(?:es)?|a[nñ]os?|metros?|m2?|personas?|hours?|hrs?|days?|weeks?|months?|years?|feet|ft|meters?|people|%|por ciento|percent)(?!\p{L})/giu;
const cifras=(x:string):number[]=>numerosDichos(x.replace(NO_ES_PLATA,' ')).flatMap(n=>n.valores).filter(v=>v>12);
/** What came in and what was spent, of a job shared between several. null = it is not that. */
export function deUnTrabajo(suyo:readonly string[]):{entro:number;gastos:number[]}|null{
 const xs=suyo.map(llano),todo=xs.join(' . ');if(DE_TERCERO.test(todo)||!VARIOS.test(todo))return null;
 const i=xs.findIndex(x=>ENTRO.test(x)&&cifras(x).length>0);if(i<0)return null;
 const entro=Math.max(...cifras(suyo[i]!)),miles=entro>=10000,gastos=suyo.flatMap((x,j)=>j<i||!GASTO.test(xs[j]!)?[]:cifras(x).filter(v=>v!==entro)).map(v=>miles&&v<1000?v*1000:v).filter(v=>v<entro);
 return gastos.length?{entro,gastos}:null;
}
/** The operations that divide all of what came in, or add to it what was spent. */
export function sinRestarGastos(ops:readonly string[],suyo:readonly string[]):string|null{
 const d=deUnTrabajo(suyo);if(!d)return null;
 return ops.find(op=>{const t=op.replace(/\s+/g,''),ns=(t.match(/\d+(?:\.\d+)?/g)??[]).map(Number);return ns.includes(d.entro)&&!t.includes('-')&&(t.includes('/')||t.includes('+')&&d.gastos.some(g=>ns.includes(g)));})??null;
}

const DE_LEY=/\b(?:aguinaldo|cesantia|preaviso|liquidacion|prestaciones|christmas bonus|severance|notice pay|thirteenth month)\b/;
/** «It is the average of the year: 720 over 12»: a rule of law and an amount that nobody checked. `nuevas`: the figures that the code worked out. */
export const montosDeLey=(ps:readonly string[],suyo:readonly string[],nuevas:readonly string[]):string[]=>!DE_LEY.test(llano(suyo.join(' . ')))?[]:ps.filter(x=>nuevas.some(n=>x.includes(n))||/\b(?:promedio|doceav\w*|entre (?:12|doce)|dividid\w* (?:entre|por)|average|twelfth|divided by|por cada (?:mes|ano)|for each (?:month|year)|un mes de salario|one month of (?:pay|salary))\b/.test(llano(x)));

const RECOMIENDA=/\b(?:recomendacion|recommendation|reference|referencia)(?: letter)? (?:para|for|de|of)\b/;
const CONSTANCIA=/\b(?:constancia|comprobante de que|declaracion jurada|proof (?:that|of)|statement (?:that|saying|of)|(?:letter|note) (?:saying|stating|confirming) that)\b/;
const PARA_EL_MODELO:Record<'final'|'trabajo'|'ley'|'recomienda'|'constancia',Record<L,string>>={
 final:{es:'- Con lo último que dijo la persona, decida si ya terminó con el texto: lo aprueba, lo quiere así, dice que no hay más que agregar o que lo va a usar, con cualquier palabra y sin pedir ningún cambio ni dar un dato. Solo en ese caso empiece con [[final]] y escriba debajo el texto completo, con todo lo que contó, sin los huecos que no llenó, sin preguntas ni comentarios.',en:'- From the last thing they said, decide whether they are done with the text: they approve it, want it that way, say there is nothing to add or that they will use it, in any words, asking for no change and giving no fact. Only then start with [[final]] and write the whole text under it, with everything they told, without the blanks they left aside, and with no questions or comments.'},
 trabajo:{es:'- Es plata que entró por un trabajo de varios: es ingreso, no gasto. Primero reste todo lo que gastaron y reparta solo lo que queda. De 800000 con 200000 de gastos, entre 2 y un ayudante a la mitad: cada parte {{(800000-200000)/2.5}} y la media {{(800000-200000)/2.5/2}}, [[suma: 2*((800000-200000)/2.5)+(800000-200000)/2.5/2 = 800000-200000]]. A quien puso los gastos se le devuelven aparte de su parte; dígalo solo si la persona dijo quién los puso.',en:'- This is money that came in for a job of several people: income, not a cost. First take off everything they spent and share only what is left. Of 800 with 200 spent, between 2 and a helper on half: each share {{(800-200)/2.5}} and the half one {{(800-200)/2.5/2}}, [[suma: 2*((800-200)/2.5)+(800-200)/2.5/2 = 800-200]]. Whoever paid the expenses gets them back on top of their share; say so only if they told who paid.'},
 ley:{es:'- Aguinaldo, cesantía, preaviso o liquidación: no dé fórmula, meses ni monto, aunque le den el salario, ni diga que le corresponde o que no por los meses que lleva. Diga que se paga, qué datos juntar (salarios recibidos y fecha de entrada) y que cuánto es lo calcula el Ministerio de Trabajo.',en:'- Christmas bonus, severance or notice pay: give no formula, months or amount, even if they tell the salary, and do not say it is owed or not because of the months worked. Say that it is paid, what to have at hand (salaries received and the starting date) and that the Ministry of Labor works out how much.'},
 recomienda:{es:'- Una recomendación o referencia para alguien es una carta para quien lo vaya a contratar o recibir, no una reseña del sitio: escríbala ya, con "A quien corresponda:", con lo que contó y huecos solo para el nombre de la persona recomendada, el tiempo y quien firma. Sin huecos para el motivo ni para cómo trabaja: si no lo contó, no va. Que busque trabajo no es una razón para recomendarla.',en:'- A recommendation or reference for somebody is a letter for whoever will hire or take them, not a review on the site: write it now, with "To whom it may concern:", what they told, and blanks only for the name of the person recommended, the time and whoever signs. No blanks for the reason or for how they work: if they did not tell it, leave it out. Looking for work is not a reason to recommend them.'},
 constancia:{es:'- Una constancia es un texto corto que firma quien le escribe a usted, aunque hable de otra persona ("mi vecina me cuida al perro": firma el dueño del perro): escríbala ya, en una sola versión, con lo que contó y huecos para nombres, cédulas, dirección y fecha. Si todavía falta el nombre de la persona de quien habla, un nombre suelto es el de ella, no el de quien firma. Solo afirma lo que dijo: nada de pagos al día, montos, uso, conducta, salario ni contrato, tampoco como hueco. No diga qué pide la oficina ni qué más llevar.',en:'- A statement or proof is a short text signed by whoever is writing to you, even if it is about somebody else ("my neighbor walks my dog": the owner of the dog signs): write it now, in one version, with what they told and blanks for names, ID numbers, address and date. While the name of the person it is about is missing, a name alone is theirs, not the one who signs. It only states what they said: nothing about payments, amounts, use, behavior, salary or contracts, not as a blank either. Do not say what the office asks for or what else to bring.'}};
/** The lines that go with this chat, and only with it. */
export function reglasDeEstaCharla(charla:readonly Turno[],hayPapel:boolean,l:L):string{
 const suyo=charla.filter(c=>c.role==='user').map(c=>c.content),t=llano(suyo.join(' . ')),xs=[...(hayPapel&&puedeCerrar(suyo.at(-1)??'')?['final'] as const:[]),...(deUnTrabajo(suyo)?['trabajo'] as const:[]),...(DE_LEY.test(t)?['ley'] as const:[]),...(RECOMIENDA.test(t)?['recomienda'] as const:[]),...(CONSTANCIA.test(t)?['constancia'] as const:[])];
 const plata=deUnTrabajo(suyo);
 return xs.length?`\n\n${l==='es'?'Para esta charla':'For this chat'}\n${xs.map(x=>PARA_EL_MODELO[x][l]).join('\n')}${plata?l==='es'?` En esta charla parece que lo que queda para repartir es {{${plata.entro}-${plata.gastos.join('-')}}}; compruébelo con lo que dijo y escriba toda cifra nueva como operación entre llaves, también cada parte.`:` In this chat it seems that what is left to share is {{${plata.entro}-${plata.gastos.join('-')}}}; check it against what they said and write every new figure as an operation in braces, each share too.`:''}`:'';
}

/** «Hago constar», «I declare»: a paper that states something, and has no greeting to be known by. */
const CONSTA=/\b(?:hago constar|hace constar|hacemos constar|dejo constancia|certifico|doy fe|declaro|(?:i|we) (?:hereby )?(?:confirm|certify|declare|state)|this is to (?:certify|confirm)|i, [^,]{2,60},(?: [^,]{2,60},){0,2} (?:hereby )?(?:confirm|certify|declare|state))\b/;
const TITULO=/^\W*(?:constancia|declaracion|certificacion|autorizacion|statement|declaration|certification|proof|letter of)\b[^.]{0,60}$/,FIRMA=/\[|\b(?:firma|atentamente|signed|signature|sincerely|cedula|telefono|phone|id)\b/;
/** That paper, from its title to its signature: what the assistant says around it is not of the paper. */
export function loQueConsta(t:string):string|null{
 const rs=t.split('\n'),i=rs.findIndex(r=>CONSTA.test(llano(r)));if(i<0)return null;
 let a=i;for(let j=i-1;j>=0&&j>=i-5;j--)if(TITULO.test(llano(rs[j]!).trim()))a=j;
 let b=i;rs.forEach((r,j)=>{if(j>i&&FIRMA.test(llano(r))&&!/[?]\s*$/.test(r)&&r.trim().split(/\s+/).length<=30)b=j;});
 /* The name under it, with no label. */if(rs[b+1]?.trim()&&rs[b+1]!.trim().split(/\s+/).length<=5&&!/[.?:]\s*$/.test(rs[b+1]!))b++;
 return rs.slice(a,b+1).join('\n').trim();
}
/** «…y que a la fecha está al día con el pago»: in a paper it is a promise, and only true if they told it. The clause goes and the sentence stays. */
const PAGA=/\b(?:al dia|pag[aoue]\w*|puntual\w*|debe\w*|deuda\w*|cumpl\w*|up to date|pays?|paid|paying|owes?|behind|current|on time|debts?|good standing|en regla|problem\w*|quej\w*|issues?|complain\w*|vigente|licen\w*|permisos?)\b/;
const PROMETE=/,? (?:(?:y|and|e) )?(?:que |that )?(?:(?:a la fecha|hasta (?:la fecha|hoy|ahora)|actualmente|to date|as of today|currently),? )?(?:(?:me |se |he |she |they )?(?:encuentr[oa]|est(?:a|á|oy|an|án)|mantien\w+|ha(?:n)? (?:estado|cumplido)|he cumplido|is|are|am|has been|have been|ha pagado|have paid|has paid)[^.,;\n]{0,30}?(?:al d[ií]a|en regla|up to date|in good standing|current (?:on|with))|(?:sin|without|with no|no (?:hay|tiene|tengo)|has no) (?:\p{L}+ )?(?:deudas?|atrasos?|pendientes|morosidad|quejas?|debts?|arrears|complaints?|late payments?))[^.,;\n]*/giu;
export const sinPromesas=(t:string,suyo:readonly string[]):string=>PAGA.test(llano(suyo.join(' . ')))?t:t.replace(PROMETE,'').replace(/ +([.,;])/g,'$1');

/** «[y no por ningún problema conmigo]», «[Costa Rica]», «[Si quiere agregar algo más]»: a blank asks for a fact. One that already states something, or that
 * only offers to add more, is not one. */
export function sinHuecosRaros(t:string):string{
 return t.split('\n').map(r=>{
  if(!/\[/.test(r))return r;if(/^\W*\[(?:si (?:quiere|desea|gusta)|if you (?:want|like|wish)|(?:puede|you can|you may) (?:agregar|add)|opcional|optional)\b[^\]]*\]\W*$/i.test(r))return '\u0000';
  return r.replace(/[ ,]*\[(?:y|e|o|pero|and|or|but|porque|because) [^\]]*\]/gi,'').replace(/\[Costa Rica\]/g,/\b(?:date|place|dear|the)\b/i.test(t)&&!/\b(?:fecha|que|para)\b/i.test(t)?'[place]':'[lugar]');
 }).filter(r=>r!=='\u0000').join('\n').replace(/\n{3,}/g,'\n\n');
}
/** «Before that I was a teller for 3», after «9 years»: the unit is the one they were talking in. */
export const conUnidadDeAntes=(suyo:readonly string[]):string[]=>{let u='';return suyo.map(x=>{
 const y=u?x.replace(/(?<=\b(?:for|por|durante|otros|another|hice|did) )(\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten)(?=\s*(?:[.,;]|$))/iu,(n:string)=>/\b(?:before|antes|then|luego|despues|after)\b/.test(llano(x))?`${n} ${u}`:n):x;
 const m=/\b(?:\d{1,2}|\p{L}+) (años|years|meses|months)(?!\p{L})(?! (?:old|de edad))/iu.exec(x);if(m)u=m[1]!.toLowerCase();return y;});};
