import {sinComillas as llano} from '@/lib/asistente/plegar';
/**
 * WHAT THEY TOLD STAYS, AND WHAT NOBODY ASKED FOR GOES (28-Dec-2026, round 97). «2 años de niñera y 1 de cajera» lost the year of the second job, because
 * «1 año» was read as something nobody said; «a bit of French» came out as «French»; «45 en pintura», of 180 mil, was not 45 mil; a finished letter kept
 * blanks for a phone or an ID that were never asked; and «cada cuánto» got a time from memory, written in words. Pure.
 */
type L='es'|'en';
const N='(?:\\d{1,2}|una?|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)';

/** «2 años de niñera y 1 de cajera»: the 1 is a year too, and it is written so. */
const OTRO_TIEMPO=new RegExp(`(?<!\\p{L})(${N}) (años?|years?|meses|mes|months?)((?:(?!\\d)[^.;]){0,60}?(?:,? (?:y|and|luego|then)|,) )(${N})(?= (?:de|en|como|con|as|at|in|with|for)(?!\\p{L}))(?! (?:de|of) (?:ell[oa]s|them))`,'iu');
export const conSuUnidad=(x:string):string=>x.replace(OTRO_TIEMPO,(_,a:string,u:string,medio:string,b:string)=>{const uno=/^(?:1|una?|one)$/i.test(b),w=/^a/i.test(u)?uno?'año':'años':/^y/i.test(u)?uno?'year':'years':/^mo/i.test(u)?uno?'month':'months':uno?'mes':'meses';return `${a} ${u}${medio}${b} ${w}`;});

/** «45 en pintura», of who speaks of 180 mil: 45 000. The bare numbers they said that can only be thousands. Never with dollars. */
export function sueltosEnMiles(suyo:readonly string[],mayor:number):number[]{
 const t=llano(suyo.join(' . '));if(mayor<10000||!/\b(?:mil|rojos?)\b/.test(t)||/\$|\b(?:dolar\w*|dollars?|usd|bucks)\b/.test(t))return [];
 return [...new Set([...t.matchAll(/(?<![\d.,:/-])(\d{1,3})(?![\d.,:/-]*\d)(?! ?(?:%|mil\b|k\b|por ?ciento|percent|anos?\b|mes(?:es)?\b|dias?\b|semanas?\b|horas?\b|minutos?\b|metros?\b|m2?\b|kilos?\b|litros?\b|personas?\b))/g)].map(m=>Number(m[1])).filter(v=>v>0&&v*1000<mayor))];
}
/** «180000-45»: a bare number next to thousands, added or taken away as if it were colones. Multiplying («3*12000») is how many. */
export function restaSinMiles(op:string,sueltos:readonly number[]):number|null{
 const t=op.replace(/−|–/g,'-').replace(/\s+/g,'');if(!sueltos.length||/[()/]/.test(t)||!/\d{5}/.test(t))return null;
 for(const x of t.split(/[+-]/))if(/^\d{1,3}$/.test(x)&&sueltos.includes(Number(x)))return Number(x);
 return null;
}

const IDIOMA:readonly [string,string][]=[['ingles','inglés'],['frances','francés'],['aleman','alemán'],['italiano','italiano'],['portugues','portugués'],['espanol','español'],['mandarin','mandarín'],['english','English'],['spanish','Spanish'],['french','French'],['german','German'],['italian','Italian'],['portuguese','Portuguese'],['chinese','Chinese']];
/** «A bit of French» is not «French»: how much they speak goes with the language. */
export function conSuNivel(t:string,suyo:readonly string[]):string{
 const dicho=llano(suyo.join(' . '));let x=t;
 for(const [clave,nombre] of IDIOMA){
  if(!new RegExp(`\\b(?:un poco|un poquito|algo|a (?:little )?bit|a little|some) (?:de |of )?(?:\\w+ y |\\w+ and )?${clave}\\b|\\b${clave} (?:basico|un poco|a (?:little )?bit|a little)\\b|\\bbasic ${clave}\\b`).test(dicho))continue;
  const en=/^\p{Lu}/u.test(nombre);
  x=x.split('\n').map(r=>r.replace(new RegExp(`(?<!\\p{L})${nombre}(?!\\p{L})`,'giu'),(todo,i:number)=>/\b(?:poco|poquito|algo|basic\w*|bit|little|some|elemental|beginner|learning|curso|clases|classes|lessons)\b/.test(llano(r.slice(Math.max(0,i-26),i)+' '+r.slice(i+todo.length,i+todo.length+16)))?todo:`${todo} (${en?'a bit':new RegExp(`${clave} basico`).test(dicho)?'básico':'un poco'})`)).join('\n');
 }
 return x;
}
/** «Terminé en [año]», of who said «terminé el cole este año». */
export function conSuAno(t:string,suyo:readonly string[]):string{
 const m=/\b(?:termin\w*|saq\w*|gradu\w*|complet\w*|finish\w*)\b[^.]{0,40}\b(este ano|el ano pasado|this year|last year)\b/.exec(llano(suyo.join(' . ')));if(!m)return t;
 const dice=m[1]!.replace(/ano/g,'año');return t.replace(/\b(?:en |in )?\[(?:el )?(?:año|year)[^\]]*\]/giu,dice);
}
const FILA=(r:string)=>r.trim()!==''&&r.trim().split(/\s+/).length<=14&&!/[.:]\s*$/.test(r)&&!/^\s*[-•]/.test(r)&&!/^\s*(?:tareas|tasks|funciones|duties)\b/i.test(r);
const TITULO_EXP=/^(?:experiencia|experience|work experience|experiencia laboral|work history)(?: \p{L}+)?:?$/iu;
/** «I was a barista for 2 years», and the line of that job says no time: it goes there. Only with one job that it can be. */
export function tiempoDeSuTrabajo(papel:string,suyo:readonly string[]):string{
 const rs=papel.split('\n'),de=rs.findIndex(r=>TITULO_EXP.test(r.trim()));
 const filas=rs.map((r,i)=>({r,i})).filter(({r,i})=>i>de&&FILA(r)&&i>0&&(!rs[i-1]!.trim()||i===de+1)&&(de>=0||/ [—–|] /.test(r)));if(!filas.length)return papel;
 const pone:{i:number;dice:string}[]=[];
 for(const x of suyo.map(conSuUnidad)){
  if(/\b(?:total|entre (?:las|los)|en cada|each|altogether|in all|todo)\b/.test(llano(x)))continue;
  for(const c of x.split(/[,;.]| (?:y|and|luego|then|antes|before) (?=\d|(?:despu[eé]s|depues|luego|then)\b|\p{L}+ (?:años?|years?|mes|month))/iu)){
   const ms=[...c.matchAll(new RegExp(`(?<!\\p{L})(${N}) (años?|years?|meses|mes|months?)(?!\\p{L})(?! (?:old|de edad))`,'giu'))];if(ms.length!==1||/\b(?:tengo|tiene|hace|ago|im|i am)\b/.test(llano(c)))continue;
   const ws=(llano(c).match(/[a-zñ]{5,}/g)??[]).filter(w=>!/^(?:trabaj|worked|working|durante|years|anos|meses|months|experien|noche|nights?|madrugada)/.test(w)).map(w=>w.slice(0,5));
   const van=filas.filter(({r})=>{const y=(llano(r.replace(/\[[^\]]*\]/g,' ')).match(/[a-zñ]{5,}/g)??[]).map(w=>w.slice(0,5));return ws.some(w=>y.includes(w));});
   if(van.length!==1)continue;const {i,r}=van[0]!,T=/\d|\b(?:años?|years?|mes(?:es)?|months?)\b/i;if(T.test(r)||T.test(rs[i+1]??''))continue;pone.push({i,dice:ms[0]![0]});
  }
 }
 for(const {i,dice} of pone.sort((a,b)=>b.i-a.i)){
  if(pone.filter(p=>p.i===i).length>1)continue;
  if(/^\s*\[[^\]]*(?:fecha|tiempo|date|time)[^\]]*\]\s*$/i.test(rs[i+1]??''))rs[i+1]=dice;else if(/\[[^\]]*(?:fecha|tiempo|date|time)[^\]]*\]/i.test(rs[i]!))rs[i]=rs[i]!.replace(/\[[^\]]*(?:fecha|tiempo|date|time)[^\]]*\]/i,dice);else rs[i]=`${rs[i]!.trimEnd()}, ${dice}`;
 }
 return rs.join('\n');
}

/** «Fueron 2 años y no era cajera: miscelánea al principio y después cajera» (round 140): one time said over two jobs is the total, and of neither. */
export function tiempoDeLosDos(papel:string,suyo:readonly string[]):string{
 const m=suyo.map(llano).map(x=>new RegExp(`(?<![a-z0-9])(${N}) (anos?|years?)\\b(?!.*\\b${N} (?:anos?|years?)\\b).*\\b(?:al principio|primero|at first|first)\\b.*\\b(?:despues|luego|then)\\b`).exec(x)).findLast(Boolean);if(!m)return papel;
 const rs=papel.split('\n'),de=rs.findIndex(r=>TITULO_EXP.test(r.trim()));if(de<0)return papel;
 const fin=rs.findIndex((r,i)=>i>de&&/^(?:educaci[oó]n|estudios|formaci[oó]n|habilidades|idiomas|cursos|referencias|education|skills|languages|courses|references)\b/i.test(r.trim())),hasta=fin<0?rs.length:fin,T=/(?:\d{1,2}|un|one) (?:años?|years?)|\[(?:tiempo|fechas?|time|dates?)\]/i;
 const cuerpo=rs.slice(de+1,hasta).filter(r=>!new RegExp(`^\\s*(?:${T.source})(?: en total| in total)?\\s*$`,'i').test(r)).map(r=>r.replace(new RegExp(`(?:,| [—–|·]) *(?:${T.source})(?=\\s*$)|\\s*\\((?:${T.source})\\)`,'i'),''));
 if(cuerpo.filter(r=>FILA(r)).length<2)return papel;
 const en=m[2]!.startsWith('y'),dice=`${m[1]} ${en?m[2]:m[2]!.replace('anos','años').replace(/^ano$/,'año')} ${en?'in total':'en total'}`;
 return [...rs.slice(0,de+1),dice,'',...cuerpo.slice(cuerpo.findIndex(r=>r.trim())),...rs.slice(hasta)].join('\n');
}

/** A short message to send now, and not a letter: it goes with no blanks, but for what it cannot do without. */
export const esMensaje=(suyo:readonly string[]):boolean=>{const t=llano(suyo[0]??'');return /\b(?:mensaj\w*|recado|whatsapp|avis(?:el[ea]s?|ar)|avisele\w*|dig(?:al|asel)\w*|escrib(?:al|asel)\w*|text (?:to )?(?:my|the|him|her|them)|text to|tell my|message)\b/.test(t)&&!/\b(?:cartas?|letter|curriculum|resume|cv|constancia|cotizaci\w*|quote|como (?:le|les|se))\b/.test(t);};
export const sobraEnMensaje=(h:string):boolean=>!/\b(?:hij[oa]|nin[oa]|child|son|daughter|kid|paciente|monto|cuanto|amount|direccion|address|numero|number|precio|price|producto|product|motivo|razon|reason|que|what)\b/.test(llano(h));
/** The letter is finished: what they never gave and it can go without. Their name stays, and who it is for when it is a person. */
const FIRMA_=/^(?:(?:su|mi|your|my) )?(?:nombre(?: completo)?|(?:full )?name|firma|signature|nombre y firma|name and signature)$/;
export const sobraAlFinal=(h:string,dicho:string):boolean=>{const x=llano(h).trim();if(FIRMA_.test(x))return false;if(/\b(?:monto|amount|precio|price)\b/.test(x))return false;
 /* The day somebody leaves is what the letter says. */if(/\b(?:fecha|dia|date|day)\b/.test(x)&&/\b(?:ultim\w*|last|salida|entrega|leave|move)\b/.test(x)&&/\b(?:renunci\w*|resign\w*|me voy|dejo|leaving|mov\w*|desocup\w*)\b/.test(dicho))return false;
 return !/\b(?:hij[oa]|nin[oa]|child|son|daughter|empleado|inquilin\w*|tenant|employee)\b/.test(x);};
const PARA_ES='jef[ea]|director(?:a)?|profesor(?:a)?|maestr[oa]|dueñ[oa]|cliente|clienta|vecin[oa]|arrendador(?:a)?|caser[oa]|patron[ao]?|encargad[oa]|gerente',PARA_EN='landlord|landlady|boss|manager|teacher|principal|neighbor|client|customer|owner|employer';
/** «Estimada [nombre de su jefa]:», already finished: «Estimada jefa:». */
export const saludoSinHueco=(t:string,l:L):string=>t.replace(/^(\s*["“]?)(Estimad[oa](?:\(a\)|\/a)?s?|Dear|Hola|Hello|Hi),? (?:(señora?|Mr\.|Ms\.|don|doña) )?\[([^\]]*)\]([,:.]?)/imu,(_,q:string,s:string,trato:string|undefined,h:string,p:string)=>{
 const a=new RegExp(`(?<!\\p{L})(${PARA_ES})(?!\\p{L})`,'iu').exec(h)?.[1],b=new RegExp(`\\b(${PARA_EN})\\b`,'i').exec(h)?.[1],fin=p||':';
 if(/^(?:Hola|Hello|Hi)$/i.test(s))return `${q}${s}${p||','}`;
 if(l==='en'||/^Dear$/i.test(s))return b?`${q}Dear ${b.toLowerCase()}${fin}`:/\b(?:school|bank|company|office|team|gym|association|hoa)\b/i.test(h)?`${q}To whom it may concern${fin}`:`${q}Hello${fin}`;
 if(/^señora?$/i.test(trato??''))return `${q}${s} ${trato!.toLowerCase()}${fin}`;
 return a?`${q}${/(?:a|dora|sora)$/i.test(a)?'Estimada':'Estimado'} ${a.toLowerCase()}${fin}`:`${q}Estimados señores${fin}`;})
 /* «Señores», of a bank with no name, over «Estimados señores». */.replace(/^Señor(?:es|as?)?[ \t]*\n+(?=Estimad)/imu,'');
/** Before a blank that goes: «a partir de [fecha]», «con cédula [número]». */
export const sinSuEntrada=(t:string,sobra:(h:string)=>boolean):string=>t.replace(/,? (?:porque|ya que|debido a(?: que)?|because|due to)(?: \p{L}+){0,4} \[([^\]]*)\](?=\s*(?:[.,;)]|$))/gimu,(todo,h:string)=>sobra(h)?'':todo).replace(/,? (?:en (?:tareas|labores|funciones) (?:como|de)|(?:with|in) (?:tasks|duties) (?:such as|like)|a partir (?:de|del)|desde (?:el )?|con (?:c[eé]dula|tel[eé]fono|n[uú]mero)(?: (?:de )?\p{L}+)?|al (?:tel[eé]fono|correo|n[uú]mero)|starting(?: on| from)?|as of|effective|at|on) ?(?:el |la |los )?\[([^\]]*)\](?=\s*(?:[.,;)]|$))/gimu,(todo,h:string)=>sobra(h)?'':todo);

const VECES=`(?:una vez|dos veces|tres veces|once|twice|(?:three|four|two|\\d+) times|${N} veces) (?:al|a la|por|cada|a|an|per|every|each) (?:dia|semana|mes|ano|day|week|month|year)`;
const PLAZO=new RegExp(`\\b(?:(?:cada|every) (?:(?:${N}|poc[oa]s|vari[oa]s|few|couple(?: of)?|other|medio|half|quince|fifteen|doce|twelve|dieciocho|\\d+)(?:(?: (?:o|a|or|to|y|-) |-)(?:${N}|\\d+))? )?(?:dias?|semanas?|mes(?:es)?|anos?|days?|weeks?|months?|years?|horas|hours)|${VECES}|anualmente|mensualmente|semanalmente|semestral\\w*|trimestral\\w*|yearly|annually|monthly|quarterly|weekly|at least once (?:a|every) \\w+)\\b`,'g');
const PREGUNTA_CADA=/\b(?:cada cuanto|cuantas veces|con (?:que|cuanta) frecuencia|how often|how many times)\b/;
/** The sentences that give how often from memory, also in words. What they said themselves, or a time told as somebody else's to say, is not that. */
export function frecuenciasDeMemoria(oraciones:readonly string[],suyo:readonly string[]):string[]{
 const dicho=llano(suyo.join(' . '));if(!PREGUNTA_CADA.test(dicho))return [];
 return oraciones.filter(x=>[...llano(x).matchAll(PLAZO)].some(m=>!dicho.includes(m[0])));
}

const MUEBLE=/\b(?:mueble\w*|mesas?|sillas?|sillon(?:es)?|sofas?|camas?|roperos?|closets?|escritorios?|gaveter\w*|comedor|armarios?|furniture|tables?|chairs?|couch|beds?|dressers?|desks?|cabinets?|wardrobe|nightstand)\b/,DANO=/\b(?:ray(?:o|a|ad[oa]s?|on(?:es)?|aron)|rasgu\w*|golpead\w*|golpe|quebrad\w*|quebr[oa]\w*|rot[oa]s?|romp\w*|rajad\w*|roz\w*|mancha\w*|dana?d[oa]s?|dano|desarm\w*|astill\w*|scratch\w*|tear|tore|torn|dent\w*|crack\w*|broke\w*|damag\w*|stain\w*|chipped)\b/;
/** What happened to a piece of furniture: a shop that sells them is not the answer. */
export const danoDeMueble=(suyo:readonly string[]):boolean=>{const t=llano(suyo.join(' . '));return MUEBLE.test(t)&&DANO.test(t)&&!/\b(?:comprar(?:me)? (?:otr|un)\w*|quiero (?:otr[oa]|comprar)|buy (?:a|an)(?:other| new)|new one)\b/.test(t);};
export const quienLoRepara=(suyo:readonly string[]):'tapiceria'|'carpinteria'=>/\b(?:sillon\w*|sofas?|cuero|tela|couch|leather|fabric|tapiz\w*|upholster\w*)\b/.test(llano(suyo.join(' . ')))?'tapiceria':'carpinteria';
const SU_NOMBRE=/^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){1,3}(?=$|[\s,]+[\d+(]|, ?\S+@)/u,HUECO_NOMBRE=/\[(?:su |your |mi |my )?(?:nombre(?: completo)?|(?:full )?name)\]/i;
/** «My name is Daniel Sample», «me llamo ana mora y vivo en Grecia» (round 124): the final resume came out with [Your name]. */
const ME_LLAMO=/\b(?:me llamo|mi nombre es|my name is|my name's)\s+(\p{L}{2,}(?: \p{L}{2,}){0,3}?)(?=\s*(?:$|[,.;\n])|\s+(?:y|and|vivo|soy|tengo|from|i|i'm|im|live)\s)/iu;
/** Their name goes on top, once: it came out as a reference, or again at the end like the signature of a letter. */
export function conSuNombre(papel:string,suyo:readonly string[],antes:string):string{
 const nombre=suyo.map(x=>SU_NOMBRE.exec(x.trim())?.[0]).find(Boolean)??suyo.map(x=>ME_LLAMO.exec(x)?.[1]?.replace(/(^|\s)\p{Ll}/gu,c=>c.toUpperCase())).find(Boolean);if(!nombre)return papel;
 const pidioReferencia=/(?:referenc|reference)[^?\n]*\?\s*$/i.test(antes)||/\b(?:referencias?|references?)\b/.test(llano(suyo.join(' . ')));let rs=papel.split('\n');
 /* «Bodeguero» over the name: the name goes first. */const uno=rs.findIndex(r=>r.trim()),dos=rs.findIndex((r,i)=>i>uno&&r.trim());if(dos>0&&!/^(?:curr[ií]culum|curriculum vitae|hoja de vida|resume|cv)\b/i.test(rs[uno]!.trim())&&rs[uno]!.trim().split(/\s+/).length<=5&&!/[[\d]/.test(rs[uno]!)&&(llano(rs[dos]!).trim()===llano(nombre)||HUECO_NOMBRE.test(rs[dos]!)&&/^\s*\[[^\]]*\]\s*$/.test(rs[dos]!)))[rs[uno],rs[dos]]=[rs[dos]!,rs[uno]!];
 const arriba=rs.findIndex(r=>r.trim()&&!/^(?:curr[ií]culum(?: vitae)?|hoja de vida|resume|cv)$/i.test(r.trim())),hueco=HUECO_NOMBRE.test(rs[arriba]??'');
 if(hueco&&!pidioReferencia){
  rs=rs.filter((r,i)=>i===arriba||!llano(r).trim().startsWith(llano(nombre))).map((r,i)=>i===arriba?r.replace(HUECO_NOMBRE,()=>nombre):r);
  rs=rs.filter((r,i)=>!/^\s*(?:referencias|references):?\s*$/i.test(r)||!!rs.slice(i+1).find(y=>y.trim())&&!!rs[i+1]?.trim());
 }
 if(llano(rs[arriba]??'').trim()===llano(nombre)){const fin=rs.findLastIndex(r=>r.trim());if(fin>arriba+1&&llano(rs[fin]!).trim()===llano(nombre))rs.splice(fin,1);}
 return rs.join('\n').replace(/\n{3,}/g,'\n\n').trimEnd();
}
/** «María [apellidos]», on top of the resume of who has not said her name yet: a name alone on its line that nobody said is a blank. */
export function sinNombreAjeno(t:string,suyo:readonly string[],esNombre:(x:string)=>boolean,l:L):string{
 const dicho=llano(suyo.join(' . ')),en=l==='en',hueco=en?'[Your name]':'[Su nombre]';
 return t.split('\n').map(r=>{const m=/^\s*(\p{Lu}\p{Ll}+)(?: (?:\p{Lu}\p{Ll}+|\[[^\]]*\])){1,4}\s*$/u.exec(r);return m&&esNombre(llano(m[1]!))&&!new RegExp(`\\b${llano(m[1]!)}\\b`).test(dicho)?hueco:r;}).join('\n');
}
/** «Buenas tardes, [nombre del dueño].», «… por la moto. [hora aproximada] Gracias.», in a message to send now. */
export const sinHuecoDeMensaje=(t:string):string=>t.replace(/((?:^|[\n"“])\s*(?:Hola|Buen[oa]s(?: (?:d[ií]as|tardes|noches))?|Buen d[ií]a|Hi|Hello|Hey|Good (?:morning|afternoon|evening))),? \[([^\]]*)\]/giu,(todo,a:string,h:string)=>sobraEnMensaje(h)?a:todo).replace(/(?<=[.!?] )\[([^\]]*)\][.]? (?=[\p{Lu}¿¡])/gu,(todo,h:string)=>sobraEnMensaje(h)?'':todo);
/** The date and the bank over the greeting of a finished letter, still blank. */
export function sinMembrete(t:string,carta:string,sobra:(h:string)=>boolean):string{
 const i=t.indexOf(carta);if(i<0)return t;const antes=t.slice(0,i).split('\n').filter(r=>!/^\s*Señor(?:es|as?)?\s*$/i.test(r)&&!(/\[/.test(r)&&/^[\s,.·|—–-]*$/.test(r.replace(/\[[^\]]*\]/g,''))&&[...r.matchAll(/\[([^\]]*)\]/g)].every(m=>sobra(m[1]!))));
 return `${antes.join('\n').replace(/\n{3,}/g,'\n\n').trimStart()}${t.slice(i)}`.replace(/^\s*Señor(?:es|as?)?[ \t]*\n+(?=Estimad)/u,'');
}

// ---- A paper for charging, as they said it (round 125).
const FACTURA_DE=/\b(?:factura|invoice)\b(?: electr[oó]nica)? (?:para|a nombre de|a|for|to) (?:(?:un|una|el|la|a|an|the|my|mi) )?(?:(?:cliente|client|customer),? )?([^,.:;\n\d]{3,60}?)(?=\s*(?:$|[,.:;\n]|\d| (?:por|for|de) \d))/iu;
/** «Factura para Ferretería El Tornillo»: that is who pays, and it came out on top, as who issues it. Only with a name, not with «mi cliente» or «6 horas». */
export function aQuienSeFactura(suyo:readonly string[]):string|null{
 const de=suyo.map(x=>FACTURA_DE.exec(x)?.[1]?.trim()).findLast(Boolean);return de&&/^\p{Lu}/u.test(de)&&de.split(/\s+/).length<=7?de:null;
}
const OBRA_PUESTA=/^([\s•*–-]*(?:\d+[.)] )?)(?:colocaci[oó]n|instalaci[oó]n|suministro|compra|venta|installation|installing|supply|laying) (?:de |of )(?:la |el |los |las |the )?(\p{L})(?=[^\n]*\d)/gimu,LA_DIJO=/\b(?:coloc|instal|pon(?:er|go|iendo|emos)|puesta|pegar|suminist|compr|vend|venta|supply|supplies|lay|buy|sell|put)/;
/** The client is not the issuer; «14 metros de cerámica» is not «colocación de cerámica» if nobody said so; and a deposit taken from a price «plus VAT» says that it lacks it. */
export function cobroComoSeDijo(t:string,suyo:readonly string[],antes:string,l:L):string{
 const es=l==='es',dicho=llano(suyo.join(' . ')),quien=aQuienSeFactura(suyo);let r=t;
 if(quien){
  const rs=r.split('\n'),igual=(x:string)=>llano(x).replace(/[*#_.:]/g,'').trim(),i=rs.findIndex(x=>igual(x)===igual(quien));
  if(i>=0){const c=rs.findIndex(x=>/^[\s*]*(?:cliente|client|customer|bill to)\s*:/i.test(x)),en=/^\s*[*#]*\s*invoice/im.test(r),suya=en?'[Your name or business]':'[Su nombre o el de su negocio]';
   if(!/^[\s*]*(?:cliente|client|customer|bill to|para|a nombre de|for)\s*:?\s*$/i.test(rs.slice(0,i).findLast(x=>x.trim())??'')){rs[i]=suya;if(c>=0)rs[c]=rs[c]!.replace(/:\s*(?:\[[^\]]*\]|(?=$))/,()=>`: ${quien}`);else rs.splice(i+1,0,`${en?'Client':'Cliente'}: ${quien}`);r=rs.join('\n');}
  }
 }
 if(!LA_DIJO.test(dicho)&&/\b(?:cotizaci|cotice|proforma|presupuesto|factura|quote|estimate|invoice)/.test(dicho))r=r.replace(OBRA_PUESTA,(_,a:string,b:string)=>`${a}${b.toUpperCase()}`);
 if(/\b(?:m[aá]s|plus) (?:el )?(?:IVA|VAT|tax)\b/i.test(antes)&&/\b(?:adelanto|anticipo|deposit|mitad|half)\b/i.test(r)&&r.length<200&&/\d/.test(r)&&!/\b(?:IVA|VAT|tax|impuesto)\b/i.test(r))r+=es?' Eso es sin el IVA.':' That is without the VAT.';
 return r;
}
