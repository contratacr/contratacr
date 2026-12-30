/**
 * «¿Por qué no puedo?», «why can't I use dollars?» with a promotion open, and «¿cobran?» with a job: they ended in a list of people (ronda 134).
 * The form stays as it is. Rules only, pure.
 */
type L='es'|'en';
const PRECIO={es:'La promoción lleva un precio real en colones, de ₡100 en adelante: no se publica gratis, "a convenir" ni en dólares, porque así quien la ve sabe cuánto es. Si algo va de regalo, cuéntelo en la descripción.',en:'A promotion needs a real price in colones, ₡100 or more: it cannot be free, "to be agreed" or in dollars, so whoever sees it knows what it costs. If something comes free with it, say so in the description.'};
const EMPLEO={es:'No, publicar un empleo en ContrataCR es gratis.',en:'No, posting a job on ContrataCR is free.'};
export function dudaAlPublicar(flujo:string|undefined,texto:string,l:L):string|null{
 const t=texto.normalize('NFD').replace(/[̀-ͯ'’]/g,'').toLowerCase().replace(/[¿?!¡.,]+/g,' ').replace(/\s+/g,' ').trim();if(t.length>80)return null;
 if(flujo==='publicar_promocion'&&(/^(?:y |pero |and |but )?(?:por ?que no(?: se puede)?|why not|why cant i)\b/.test(t)&&!/\b(?:foto|photo|servicio|service)/.test(t)||/\b(?:por ?que|why)\b.*\b(?:dolar\w*|dollars?|gratis|free|convenir|precio|price|100)\b/.test(t)))return PRECIO[l];
 if(flujo==='publicar_empleo'&&/^(?:y |and )?(?:(?:me )?cobran(?: algo| por (?:esto|publicar\w*))?|(?:tiene|tiene algun) costo|cuanto (?:cuesta|vale|cobran)(?: publicar\w*| esto)?|es gratis|is it free|does it cost(?: anything| money)?|how much (?:is it|does it cost)(?: to post)?|do you charge)$/.test(t))return EMPLEO[l];
 return null;
}
