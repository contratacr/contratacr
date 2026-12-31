import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
/**
 * SHORT THINGS THAT NEED NO MODEL (round 123): a sum that goes on from the one just given («¿y si le quito eso?», «divídalo entre 3»), the difference
 * between a debit and a credit card, and how long an egg is boiled. They were «I do not have that verified», or a list. Pure.
 */
type L='es'|'en';
const llano=unaVezPorTexto((x:string)=>plegado(x).replace(/['’´`"¿?¡!]/g,'').replace(/\s+/g,' ').trim(),200);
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
