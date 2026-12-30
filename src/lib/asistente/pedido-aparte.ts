import {certezaDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
/**
 * A WHOLE REQUEST FOR SOMETHING ELSE, WITH A PAPER OR A SUM ON SCREEN (round 125). «Busco una ferretería en Cartago», after a letter to quit, came back
 * with the letter and «I did not put in this last thing». It leaves the paper when it asks for somebody or some place that is known, and nothing in it
 * speaks of the paper or of a job of theirs. «Agréguele que busco otro trabajo» and «el motivo es que me mudo a Cartago» are still of the letter. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[¿?¡!.,;:]+/g,' ').replace(/\s+/g,' ').trim();
const CORTESIA='(?:(?:hola|buenas|hi|hello|hey|y|and|ok|okay|mae|oiga|ahora|now|tambien|also|bueno|gracias|muchas|thanks|listo|perfecto|aparte|ademas|por cierto|by the way|otra cosa|one more thing) )*';
const BUSCA=new RegExp(`^${CORTESIA}(?:(?:yo )?(?:(?:estoy|ando) )?(?:busco|buscamos|buscando)|donde (?:hay|encuentro|consigo|puedo encontrar)|(?:me )?(?:recomiend[ea]\\w*|busque(?:me)?|consiga(?:me)?|muestre(?:me)?)|(?:i ?a?m |we are |were )?looking for|(?:can you )?find me|show me|where (?:can i (?:find|get)|is there))\\b ?`);
const NECESITA=new RegExp(`^${CORTESIA}(?:(?:yo )?(?:ocupo|ocupamos|necesito|necesitamos|me urge)|(?:i|we) (?:also |now )?need)\\b ?(?!\\w+(?:ar|er|ir)\\b)(?=\\w)`);
/** «Y un fontanero en Desamparados»: with no verb, only with its place. */const SIN_PEDIR=new RegExp(`^${CORTESIA}(?:un|una|an?) (?=\\w)`);
const DEL_PAPEL=/\b(?:trabajo|trabajos|trabajar|empleo|brete|puesto|job|jobs|work|position|carta|texto|mensaje|curriculum|cv|resume|letter|message|text|cotizacion|proforma|quote|factura|invoice|recibo|receipt|constancia|contrato|contract|motivo|razon|reason|porque|because|mas|another|extra|adicional|otr[oa]s?)\b/;
/** `carta`: a letter or a message is on screen, where «necesito un plomero» alone may be what it says. */
export function pedidoAparte(texto:string,l:L,carta=false):boolean{
 const t=llano(texto);if(t.length>140||DEL_PAPEL.test(t)||/\d/.test(t))return false;
 const busca=BUSCA.exec(t),lugar=lugarEnFrase(texto),pide=busca??NECESITA.exec(t)??(lugar?SIN_PEDIR.exec(t):null);if(!pide)return false;
 const que=(lugar?` ${t} `.replace(` ${lugar.frase} `,' ').trim():t).slice(pide[0].length).replace(/ (?:en|in|cerca de|near)$/,'').trim();
 return !!que&&(!!busca||!!lugar||!carta)&&(certezaDe(que,l)==='segura'||certezaDe(texto,l)==='segura');
}
