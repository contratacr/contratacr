import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
/**
 * OF THE HOUSE, WITH NO MODEL (round 124): what is left of a salary after the expenses they told (it was read as a quote for a client, and the expenses were
 * added to the salary), cooked food in the fridge, what a fraction is for a child, and the note for the school of a child who was sick. Pure.
 */
type L='es'|'en';
const llano=unaVezPorTexto((x:string)=>plegado(x).replace(/['’´`"¿?¡!]/g,'').replace(/\s+/g,' ').trim(),200);

// ---- Cooked food in the fridge: 3 to 4 days, and in within 2 hours (what the USDA says of leftovers, from a web search of 30-Dec-2026 that cites it: its page could not be opened)
const SOBRAS={es:'La comida ya cocinada, como el arroz, dura de 3 a 4 días en la refri, si la guardó tapada antes de 2 horas de cocinada. Al calentarla, que quede bien caliente toda. Si pasó más tiempo afuera, o huele o se ve mal, bótela.',en:'Cooked food, rice included, keeps 3 to 4 days in the fridge if it went in, covered, within 2 hours of cooking. When you reheat it, make sure all of it is hot. If it sat out longer, or it smells or looks off, throw it out.'};
const CONGELAR={es:'Sí. Enfríela pronto, guárdela en porciones en un recipiente bien cerrado y póngale la fecha. Descongélela en la refri o en el microondas, no afuera, y caliéntela bien antes de comerla.',en:'Yes. Cool it quickly, pack it in portions in a tightly closed container and write the date on it. Thaw it in the fridge or the microwave, not on the counter, and heat it well before eating.'};
const COMIDA=/\b(?:arroz|frijoles|comida|sobras|pollo|carne|sopa|pasta|gallo pinto|rice|beans|food|leftovers?|chicken|meat|soup)\b/;
// ---- A fraction, for a child
const FRACCION={es:'Una fracción es una parte de algo que se dividió en partes iguales. Por ejemplo: si parte una pizza en 4 pedazos iguales y se come 1, se comió 1/4. El número de abajo (4) dice en cuántas partes iguales se dividió; el de arriba (1), cuántas se tomaron. Ayuda partir una fruta o una tortilla de verdad y contar los pedazos.',en:'A fraction is a part of something that was divided into equal parts. For example: if you cut a pizza into 4 equal slices and eat 1, you ate 1/4. The bottom number (4) says how many equal parts there are; the top one (1), how many you took. It helps to cut a real fruit or tortilla and count the pieces.'};
const FRACCION_2={es:'Otro ejemplo: una barra de chocolate de 8 cuadritos iguales. Si se come 3, se comió 3/8 y quedan 5/8. Y si se come 4 de los 8, se comió la mitad: 4/8 es lo mismo que 1/2.',en:'Another example: a chocolate bar with 8 equal squares. If you eat 3, you ate 3/8 and 5/8 are left. And if you eat 4 of the 8, you ate half: 4/8 is the same as 1/2.'};
const FRACCION_3={es:'Uno más: un cartón trae 12 huevos. Si usa 6, usó 6/12, que es la mitad: 1/2. Si usa 3, usó 3/12, que es un cuarto: 1/4.',en:'One more: a carton holds 12 eggs. If you use 6, you used 6/12, which is half: 1/2. If you use 3, you used 3/12, which is a quarter: 1/4.'};
// ---- What to ask when the interview ends: it was answered with what to ask a plumber
const ENTREVISTA={es:'Tres que sirven casi siempre:\n1. ¿Cómo es un día normal en el puesto y quién sería mi jefe?\n2. ¿Qué esperan de la persona en los primeros meses?\n3. ¿Cuál es el siguiente paso y cuándo avisan?\nTambién puede preguntar por el horario y los días libres. El salario, si no lo han mencionado, pregúntelo al final y con calma.',en:'Three that almost always help:\n1. What does a normal day in the job look like, and who would I report to?\n2. What do you expect from the person in the first months?\n3. What is the next step, and when will you let me know?\nYou can also ask about the schedule and the days off. If the pay has not come up, ask about it last, calmly.'};
/** «1/3 + 1/4»: the steps with the result. The model said to look at the book. */
const mcd=(a:number,b:number):number=>b?mcd(b,a%b):a;
export function sumaDeFracciones(texto:string,l:L):string|null{
 const xs=[...texto.matchAll(/(?<![\d/.,])(\d{1,2})\/(\d{1,2})\s*(\+|-|−|mas|más|menos|plus|minus|y|and)\s*(\d{1,2})\/(\d{1,2})(?![\d/]|\s*(?:\+|-|mas\b|más\b|plus\b)\s*\d)/gi)];if(xs.length!==1||texto.length>160||(texto.match(/\d+/g)??[]).length!==4)return null;
 const [,a0,b0,op,c0,d0]=xs[0]!,a=+a0!,b=+b0!,c=+c0!,d=+d0!,t=llano(texto),resta=/^(?:-|−|menos|minus)$/i.test(op!)||/^(?:y|and)$/i.test(op!)&&/\b(?:rest\w*|subtract\w*)\b/.test(t);
 /* «1/2 y 3/4 de pulgada»: two sizes, not a sum. A date has its bar too: «1/2 - 3/4» with nothing about a sum. */
 if(!b||!d||!a||!c||/^(?:y|and)$/i.test(op!)&&!/\b(?:sum\w*|rest\w*|add\w*|subtract\w*)\b/.test(t)||op==='-'&&!/\b(?:rest\w*|fracc\w*|fraction\w*|subtract\w*|cuanto|how much)\b/.test(t)||/\b(?:pulgad\w*|inch\w*|varillas?|tubos?|tornillos?|brocas?|pipes?|rebars?|llaves?|plywood|clavos?|pesan?|weigh\w*)\b/.test(t))return null;
 const m=b*d/mcd(b,d),x=a*m/b,y=c*m/d,r=resta?x-y:x+y;if(r<=0)return null;
 const g=mcd(r,m),n=r/g,q=m/g,s=resta?'−':'+',es=l==='es',final=q===1?`${n}`:n>q?`${n}/${q}${es?', o sea':', that is'} ${Math.floor(n/q)} ${es?'y':'and'} ${n%q}/${q}`:`${n}/${q}`,F=(p:number,z:number,k:number)=>k===1?`${p}/${z}`:`${p}/${z} = ${p*k}/${m}`;
 const pasos=b===d?[es?`Las dos tienen el mismo número abajo (${b}): se ${resta?'restan':'suman'} solo los de arriba.`:`Both have the same number at the bottom (${b}): only the top ones are ${resta?'subtracted':'added'}.`]:es?[`1. Busque un número que sirva para ${b} y para ${d}: el ${m}.`,`2. Pase las dos fracciones a ese número: ${F(a,b,m/b)} y ${F(c,d,m/d)}.`,`3. ${resta?'Reste':'Sume'} solo los de arriba: el ${m} no se ${resta?'resta':'suma'}.`]:[`1. Find a number that works for ${b} and for ${d}: ${m}.`,`2. Change both fractions to that number: ${F(a,b,m/b)} and ${F(c,d,m/d)}.`,`3. ${resta?'Subtract':'Add'} only the top ones: the ${m} is not ${resta?'subtracted':'added'}.`];
 return [`${a}/${b} ${s} ${c}/${d} = ${final}.`,...pasos,`${x}/${m} ${s} ${y}/${m} = ${r}/${m}${g>1?` = ${final}`:''}.`].join('\n');
}
const OTRO_EJEMPLO=/^(?:(?:deme|digame|me da|give me|y|and) )*(?:otro|un|another|one more|an) (?:ejemplo|example)(?: mas)?(?: (?:porfa|por favor|please))?$/;
export function deLaCasa(texto:string,ultima:string,l:L):string|null{
 const suma=sumaDeFracciones(texto,l);if(suma)return suma;
 if(texto.length>120)return null;const t=llano(texto);
 if(COMIDA.test(t)&&/\b(?:refri\w*|nevera|fridge|refrigerator)\b/.test(t)&&/\b(?:cuanto (?:tiempo |rato )?(?:dura|aguanta|puede|se puede)|cuantos dias|how (?:long|many days))\b/.test(t)&&/\b(?:cocid\w*|cocinad\w*|hech\w*|sobras?|sobro|cooked|leftovers?|made)\b/.test(t)&&!/\b(?:crud\w*|raw|bebe|baby)\b/.test(t))return SOBRAS[l];
 if(ultima===SOBRAS[l]&&/^(?:(?:y|and) )?(?:(?:l[oa]s? |se )?(?:puedo|puede|puedo) (?:l[oa]s? )?congelar(?:l[oa]s?)?|(?:can|could) (?:i|you) freeze (?:it|them|that|rice)|(?:y )?(?:congelad[oa]|frozen))$/.test(t))return CONGELAR[l];
 if(/\b(?:que (?:es|son)|what (?:is|are)|explic\w*|explain\w*|entienda|understand)\b/.test(t)&&/\b(?:una fraccion|las fracciones|fracciones|a fraction|fractions)\b/.test(t)&&!/\b(?:sumar|restar|multiplicar|dividir|add|subtract|multiply|divide|\d)\b/.test(t)&&t.split(' ').length<=18)return FRACCION[l];
 if(ultima===FRACCION[l]){if(OTRO_EJEMPLO.test(t))return FRACCION_2[l];if(/^(?:(?:ella|el|she|he|la nina|el nino) )?(?:tiene|is|es de) \d{1,2}(?: (?:anos|years old))?$/.test(t))return FRACCION_2[l];}
 if(ultima===FRACCION_2[l]&&OTRO_EJEMPLO.test(t))return FRACCION_3[l];
 if(/* «What questions for the interview», of who is hiring a nanny: another list. */(/\b(?:entrevista (?:de|para (?:un |el )?) ?(?:trabajo|empleo|brete|puesto)|job interview)\b/.test(t)||/\b(?:entrevista|interview)\b/.test(t)&&/\b(?:(?:should|can|could|do) i ask|(?:puedo|debo) preguntar)\b/.test(t))&&/\b(?:(?:que|cuales|what)\b.{0,25}\b(?:pregunt\w*|ask|questions)|questions to ask)\b/.test(t)&&!/\b(?:me (?:pregunt\w*|van)|they (?:ask|will)|will they|contest\w*|respond\w*|answer|mean|entrevistar (?:a|al)|to interview|candidat\w*|ninera|nanny|emplead\w*)\b/.test(t))return ENTREVISTA[l];
 return null;
}

// ---- The note for the school
const FALTO=/\b(?:constancia|justificacion|nota|carta)\b.{0,30}\b(?:que |porque )?mi (hij[oa]) no (?:fue|pudo ir|asistio|va a ir|llego) a (?:la escuela|clases|el cole(?:gio)?|el kinder|la guarderia)(?: (el .{3,30}?|ayer|hoy))? (?:por|porque (?:tenia|estaba con)) ([a-z ]{3,30})$/;
const LUGAR=/a (la escuela|clases|el cole(?:gio)?|el kinder|la guarder[ií]a)/i,DIA='(?:lunes|martes|miercoles|jueves|viernes)';
/** «Se llama Mateo Prueba, faltó lunes y martes»: what is told after it goes in. null = it is not that, or something in it was not read. */
export function notaEscolar(dichos:readonly string[],l:L):string|null{
 if(l!=='es')return null;const xs=dichos.slice(-5),i=xs.findLastIndex(x=>FALTO.test(llano(x).replace(/\.$/,'')));if(i<0)return null;
 const [,hijo,cuando0,motivo]=FALTO.exec(llano(xs[i]!).replace(/\.$/,''))!;let nombre='',dias=cuando0&&/^el /.test(cuando0)?cuando0:'',maestra='',firma='';
 for(const x of xs.slice(i+1))for(const p of x.split(/[,.;\n]+/).map(y=>y.trim()).filter(Boolean)){
  const t=llano(p),n=/^(?:(?:[eé]l|ella|mi hij[oa]) )?se llama (\p{L}+(?: \p{L}+){0,3})$/iu.exec(p),d=new RegExp(`^(?:falto |no fue |fue )?(?:(?:el|los) )?(${DIA}(?:(?:,| y| e) (?:el )?${DIA})*)$`).exec(t),m=/^(?:la maestra|el maestro|la profe\w*|el profe\w*) (?:es|se llama) (.{3,40})$/i.exec(p),f=/^(?:yo )?(?:me llamo|soy|firma) (\p{L}+(?: \p{L}+){1,3})$/iu.exec(p);
  if(n)nombre=n[1]!;else if(d)dias=`el ${d[1]!.replace('miercoles','miércoles').replace(/ y (?!el )/g,' y el ')}`;else if(m)maestra=m[1]!;else if(f)firma=f[1]!;else return null;
 }
 const escribe=(y:string)=>y.replace(/(^|\s)\p{Ll}/gu,c=>c.toUpperCase()),faltan=[!nombre&&`el nombre de su ${hijo}`,!dias&&'los días que faltó',!firma&&'su nombre'].filter(Boolean) as string[];
 return [`Puede copiar este texto. Lleva solo lo que me contó${faltan.length?'; cambie lo que va entre corchetes':''}:`,`${maestra?`Para ${maestra}:\n`:''}Hago constar que mi ${hijo} ${nombre?escribe(nombre):`[nombre de su ${hijo}]`} no asistió a ${LUGAR.exec(xs[i]!)![1]!.toLowerCase()} ${dias||'[días que faltó]'} por ${motivo!.trim()}.`,`Firma: ______________________\n${firma?escribe(firma):'[su nombre]'}`,...(faltan.length?[`Falta: ${faltan.join(', ').replace(/, ([^,]*)$/,' y $1')}. Si me lo escribe, lo agrego.`]:[])].join('\n');
}

// ---- «Son 35 personas», «fueron 8 horas, no 6»: over the line that had the old amount
const PALABRA='personas?|people|guests|invitados|horas?|hours?|platos?|plates?|metros?|meters?|visitas?|visits?|dias?|days?|sesiones|sessions?|clases|classes',CORRIGE=new RegExp(`^(?:(?:no|perdon|sorry|ah|digo|actually|mejor|al final|y|ya|en realidad|ahora|now|wait|espere)[ ,]+)*(?:son|(?:que |pero )?sean|que son|fueron|eran|seran|van a ser|its|it was|there are|they are|make it|it is) (?:solo |only )?(\\d{1,4}(?:[.,]\\d)?) (${PALABRA})(?:[ ,]+(?:y )?(?:no|not) \\d{1,4}(?: (?:${PALABRA}))?)?$`);
export function conCantidadCorregida(dichos:readonly string[]):string[]{
 let xs=[...dichos];
 for(let i=1;i<xs.length;i++){
  const m=CORRIGE.exec(llano(xs[i]!).replace(/[.!]+$/,''));if(!m)continue;const raiz=m[2]!.replace(/s$/,''),de=new RegExp(`(?<![\\d.,])\\d{1,4}(?= ${raiz==='people'?'people':`${raiz}s?`}\\b)`,'gi'),js=xs.flatMap((x,j)=>j<i&&(x.match(de)??[]).length===1&&(x.match(/\d+/g)??[]).length>=2?[j]:[]);
  if(js.length!==1||xs.slice(0,i).some((x,j)=>j!==js[0]&&x.match(de)))continue;
  xs[js[0]!]=xs[js[0]!]!.replace(de,m[1]!);xs=xs.filter((_,k)=>k!==i);i--;
 }
 return xs;
}
