import {unaVezLeido} from '@/lib/asistente/una-vez';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
/** Money as it is said here: «dos tucanes» are 10 000, «cinco tejas» 500, «un rojo» 1000, «twenty grand». */
const leerJerga=unaVezLeido((x:string):{y:string;tomados:string[]}=>{const tomados:string[]=[],y=x
 .replace(/\b(daughters?|my|her|mi|su|la|fiesta de) quince(?:s|anera)?\b(?! (?:mil|colones|dias|dolares|horas|metros|tejas?|rojos?|tucanes|personas|cada))/g,'$1 fiesta').replace(/\bthou\b/g,'thousand').replace(/\brojitos\b/g,'rojos').replace(/(\d) ?mil ?(\d{3})(?!\d)/g,'$1$2').replace(/\b(\d{1,2}) hundred(?: (?:and|n|&) (\d{1,2}))? (?:thousand|k|mil)\b/g,(_,a:string,b?:string)=>String((Number(a)*100+Number(b??0))*1000)).replace(/\b(\d{1,3}) (?:mil|thousand) (\d) hundred\b/g,(_,a:string,b:string)=>String(Number(a)*1000+Number(b)*100))
 .replace(/\b(\d{1,3}) (quinientos|doscientos|trescientos|cuatrocientos|seiscientos|setecientos|ochocientos|novecientos)\b/g,(_,a:string,b:string)=>String(Number(a)*1000+numerosDichos(b)[0]!.valores[0]!))
 // «7 rojos y 5 tejas».
 .replace(/\b(\d+|[a-z]+) (?:rojos?|mil) y (\d|[a-z]+) tejas?\b/g,(m,a:string,b:string)=>{const x=numerosDichos(a)[0]?.valores[0],y=numerosDichos(b)[0]?.valores[0];return x&&y&&y<10?String(x*1000+y*100):m;})
 .replace(/(?<!\d)(\d{1,3})((?: \d{3})+)(?![ ]?\d)/g,(_,a:string,b:string)=>a+b.replace(/ /g,''))
 .replace(/\b(\d+|un) mill[oó]n(?:es)? (\d{3})(?![\d.,]*\d| ?mil)/g,(_,a:string,b:string)=>String((a==='un'?1:Number(a))*1e6+Number(b)*1000)).replace(/\b(\d+) point (\d+)\b/g,'$1.$2').replace(/\bmil y (un[oa]?|[a-z]+|\d) tejas?\b/g,(m,a:string)=>{const n=/^un/.test(a)?1:numerosDichos(a)[0]?.valores[0];return n&&n<10?`mil ${n}00`:m;})
 .replace(/\b([a-z]+|\d+) (tucan(?:es|cito)?|tejas?)( y medi[oa])?\b(?! (?:a|de|para|en) )/g,(m,a:string,b:string,c?:string)=>{const n=/^un[oa]?$/.test(a)?1:numerosDichos(a)[0]?.valores[0];if(!n)return m;const v=(n+(c?0.5:0))*(/^tuc/.test(b)?5000:100);tomados.push(`${m}=${v}`);return `₡${v}`;})
 .replace(/\bun(?:os)? (?:rojo|rojito|mil)\b/g,'1000 colones').replace(/\bmedio rojo\b/g,'500 colones').replace(/\bmil pesos\b/g,'mil').replace(/\b(\d+) melon(?:es)? y medio\b/g,(_,a:string)=>String((+a+.5)*1e6)).replace(/\brojitos\b/g,'rojos')
 .replace(/\b([a-z]+|\d+) rojos?\b/g,(m,a:string)=>/^\d+$/.test(a)||numerosDichos(a).length?`${a} mil`:m)
 .replace(/\b(\d{1,2}) (?:and a half|y medi[oa]) (?=(?:hours?|hrs?|days?|weeks?|months?|horas?|dias?|semanas?|metros?|meters?|yards?)\b)/g,'$1.5 ').replace(/\b(\d{1,2}) (horas?|dias?|semanas?|metros?|kilos?|hours?|days?|weeks?) (?:y medi[oa]|and a half)\b/g,'$1.5 $2') .replace(/\ba grand and a half\b/g,'1500').replace(/((?:\b[a-z]+[ -]){0,2}(?:\b[a-z]+|\d+)) (?:and a half (?:thousand|grand|k)|(?:thousand|grand) and a half)\b/g,(m,a:string)=>{const n=numerosDichos(a).at(-1);return n&&n.end===a.length?`${a.slice(0,n.index)}${(n.valores[0]!+0.5)*1000}`:m;}).replace(/\ba grand\b/g,'1 thousand').replace(/\bgrand\b/g,'thousand').replace(/\ba thousand\b/g,'one thousand')
 .replace(/(\d)\s*(?:mil|k)\b/g,'$1 mil').replace(/(\d)([a-z])/g,'$1 $2');return {y,tomados};},100);
/** What goes to a model, written in colones so that no zero is lost: «15 rojos», «2 rojos y medio», «2 melones y medio», and «tejas» when they are money (roof tiles stay). */
const PLATA=/(?<![\d.,])(\d+) (tejas(?=$|[,.;?!]| y\b| (?:m[aá]s|menos|plus) \d+ (?:rojos|tejas|mil)\b| de adelanto\b)|(?<=\b(?:pag[oó]|pagaron|dio|dieron|dar|cobr[eéoó]) \d+ )tejas\b|rojos y medio\b(?! (?:d[ií]a|hora|mes|año|kilo|metro))|rojos\b(?! y med)|mel[oó]n(?:es)? y medio)/gi;
export const enColones=(x:string):string=>x.replace(PLATA,(_,n:string,w:string)=>`₡${(+n+(/medio$/i.test(w)?.5:0))*(/^t/i.test(w)?100:/^m/i.test(w)?1e6:1000)}`);
/** `tomados`: here goes what each word was read as. */
export const conJerga=(x:string,tomados:string[]):string=>{const r=leerJerga(x);tomados.push(...r.tomados);return r.y;};
