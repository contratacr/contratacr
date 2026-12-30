/**
 * SHORT THINGS THAT NEED NO MODEL (round 123): a sum that goes on from the one just given («¿y si le quito eso?», «divídalo entre 3»), the difference
 * between a debit and a credit card, and how long an egg is boiled. They were «I do not have that verified», or a list. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`"¿?¡!]/g,'').replace(/\s+/g,' ').trim();
const num=(x:string,l:L)=>Number(l==='es'?x.replace(/\./g,'').replace(',','.'):x.replace(/,/g,'')),suyo=(x:string)=>Number(x.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'));
const cifra=(v:number,l:L)=>{const [e,d]=(Math.round(v*100)/100).toFixed(2).split('.') as [string,string];return `${e.replace(/\B(?=(\d{3})+$)/g,l==='es'?'.':',')}${d==='00'?'':`${l==='es'?',':'.'}${d}`}`;};
const N='\\d[\\d.,]*\\d|\\d',PCT=new RegExp(`^(?:El |The )?\\d+(?:[.,]\\d+)? ?% (?:de|of) ([₡$]?)(${N}) (?:es|is) [₡$]?(${N})\\.`),SEGUIDA=new RegExp(`^[₡$]?(?:${N}) [−×÷+] [₡$]?(?:${N}) = ([₡$]?)(${N})\\.?$`);
const MENOS=/^(?:(?:y|and|ok|entonces|so|now|ahora) )*(?:(?:si|if|what if) )?(?:(?:i|we) )?(?:(?:se )?(?:le |les |lo |la )?(?:quito|quita|quitamos|resto|resta|restamos|rebajo|descuento)(?: (?:eso|esos?|ese monto))?|(?:take|subtract|remove|deduct) (?:that|it)(?: (?:off|away|out))?)(?: (?:from it|del total|al total|a eso|from the total))?(?:,? (?:cuanto (?:me |le )?(?:queda|da|sale|es)|how much is left|whats left|what do i get))?$/;
const SIGUE=new RegExp(`^(?:(?:y|and|ok|entonces|so|now|ahora|si|if) )*(?:(?:lo |la |i |we )?(divid\\w*|parta\\w*|reparta\\w*|split|divide|multipli\\w*|times|sume\\w*|agregue\\w*|add|plus|mas|quite\\w*|reste\\w*|subtract|minus|menos)(?:lo|la|le)? ?(?:(?:it|that|eso|esto|le|lo) )?(?:entre|en|por|by|between|a|con|with|into)? ?)([₡$]?)(${N})( ?mil)?(?: (?:personas?|people|partes|parts|ways|amigos|friends|de nosotros|of us))?$`);
export function sumaSeguida(texto:string,ultima:string,l:L):string|null{
 if(texto.length>70)return null;const t=llano(texto),p=PCT.exec(ultima),s=p?null:SEGUIDA.exec(ultima.trim());if(!p&&!s)return null;const m=(p??s)![1]!;
 if(p&&MENOS.test(t)){const a=num(p[2]!,l),b=num(p[3]!,l);return `${m}${cifra(a,l)} − ${m}${cifra(b,l)} = ${m}${cifra(a-b,l)}.`;}
 const x=SIGUE.exec(t);if(!x||p)return null;const a=num(s![2]!,l),b=suyo(x[3]!)*(x[4]?1000:1),v=x[1]!,op=/^(?:divid|part|repart|split)/.test(v)?'÷':/^(?:multipli|times)/.test(v)?'×':/^(?:sum|agreg|add|plus|mas)/.test(v)?'+':'−';
 if(!Number.isFinite(a)||!(b>0))return null;const r=op==='÷'?a/b:op==='×'?a*b:op==='+'?a+b:a-b;
 return `${m}${cifra(a,l)} ${op} ${op==='÷'||op==='×'?'':m}${cifra(b,l)} = ${m}${cifra(r,l)}.`;
}
const TARJETAS={es:'Con la tarjeta de débito paga con la plata que ya tiene en su cuenta: se rebaja de una vez. Con la de crédito, el banco le presta y usted lo paga después; si no paga todo a tiempo, le cobran intereses. Las condiciones de cada tarjeta las da su banco.',en:'With a debit card you pay with money you already have in your account: it comes out right away. With a credit card the bank lends you the money and you pay it back later; if you do not pay it all on time, you are charged interest. Your bank gives you the terms of each card.'};
const EN_LINEA={es:'Por lo general, la de crédito: si algo sale mal, puede reclamarle al banco el cobro antes de pagarlo. Con la de débito la plata ya salió de su cuenta. Si usa la de débito, que sea en sitios conocidos y active los avisos de compras de su banco.',en:'Usually the credit card: if something goes wrong, you can dispute the charge with the bank before you pay it. With a debit card the money has already left your account. If you use the debit card, buy on sites you know and turn on the purchase alerts of your bank.'};
const HUEVO={es:'Para un huevo duro, de 10 a 12 minutos desde que el agua hierve; si lo quiere con la yema suave, de 6 a 7. Después páselo a agua fría: se detiene la cocción y se pela más fácil. Si es grande o viene muy frío de la refri, déjele un minuto más.',en:'For a hard-boiled egg, 10 to 12 minutes from when the water boils; for a soft yolk, 6 to 7. Then move it to cold water: it stops cooking and peels more easily. If it is large or very cold from the fridge, give it one more minute.'};
export function loSabido(texto:string,ultima:string,l:L):string|null{
 if(texto.length>120)return null;const t=llano(texto);
 if(/\b(?:diferencia|difference|distinto|different)\b/.test(t)&&/\b(?:debito|debit)\b/.test(t)&&/\b(?:credito|credit)\b/.test(t))return TARJETAS[l];
 if(ultima===TARJETAS[l]&&/^(?:(?:y|and|so|ok|entonces) )*(?:cual|which)\b.*\b(?:mejor|better|best|conviene|segura|safer|should)\b/.test(t)&&/\b(?:online|internet|en linea|web)\b/.test(t))return EN_LINEA[l];
 if(/\b(?:huevos?|eggs?)\b/.test(t)&&/\b(?:cuanto|cuantos|how (?:long|many minutes))\b/.test(t)&&/\b(?:herv\w*|hierv\w*|coc\w*|cuec\w*|sancoch\w*|duros?|boil\w*|hard)\b/.test(t)&&!/\b(?:cuest\w*|vale\w*|cost|price|precio|comer|eat|calorias|proteina|dura(?:n)?|last|keep)\b/.test(t))return HUEVO[l];
 return null;
}
