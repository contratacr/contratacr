/**
 * NOT YET: AFTER A FUMIGATION, AND A POOL WHOSE BOTTOM IS NOT SEEN (27-Dec-2026, round 91). «Can the kids swim», with a cloudy pool, got «check the water
 * balance», and «I have a baby», after «how long after fumigating», was asked whether they looked for pest control. Fixed texts, read by the risk and
 * with what they said before; no hour is given. Whoever only looks for a professional or a price gets the list. Pure.
 *
 * Where it comes from, opened on 27-Dec-2026:
 * - Pool: CDC, https://www.cdc.gov/healthy-swimming/prevention/ (see the drain at the bottom of the deep end; the right chlorine
 *   and pH spread fewer germs).
 * - Fumigation: National Pesticide Information Center, https://www.npic.orst.edu/ingred/ptype/fogger.html (the time on the label, air the place, clean
 *   the surfaces that children touch).
 */
type L='es'|'en';
export type NoTodavia={caso:'fumigado'|'piscina'|'piscina_producto';texto:string;oficio:string};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const BUSCA=/\b(?:busc\w*|ocup\w*|necesit\w*|recomiend\w*|recommend\w*|looking for|need (?:an?|some)|find (?:me )?(?:an?|some)|quien (?:me |nos )?(?:fumig\w*|limpi\w*|hace|cobra)|who (?:does|can|cleans)|cuanto (?:cuesta\w*|cobra\w*|vale\w*|sale)|precios?|how much|prices?|cotiz\w*|quote|curriculum|resume|cv|carta|letter|pool clean\w*|limpieza de (?:la )?piscinas?|pint\w*|paint\w*|vendo|ofrezco|constru\w*|build\w*)\b/;
const FUMIGO=/\b(?:fumigaron|fumigo|fumigamos|fumigue ayer|fumigad[oa]s?|(?:despues|luego) de (?:la )?fumiga\w*|(?:recien|acaban de|acabo de|ya) (?:nos )?fumig\w*|(?<!que (?:les |le |lo |la )?)(?:tiraron|echaron|pusieron|rociaron|aplicaron|eche|puse|tire) (?:\w+ ){0,3}(?:veneno|insecticida|plaguicida|fumigante|producto para (?:cucarachas|hormigas|pulgas|chinches))|(?:was|were|got|been|just|had it|had them|after) (?:\w+ )?(?:fumigat\w*|exterminat\w*)|fumigated|sprayed (?:for|against|the (?:house|apartment|place|room))|(?:exterminator|pest control)(?: \w+){0,3} (?:came|left|was here|finished|sprayed|did)|bug ?bomb\w*|foggers?|after (?:the )?(?:pest control|spraying|exterminator)|(?:put|sprayed|used) (?:\w+ ){0,3}(?:insecticide|pesticide|roach killer|ant killer|bug spray))\b/;
const GENTE=/\b(?:beb[ea]s?|bebit\w*|recien nacid\w*|gemel[oa]s|nin[oa]s?|hij[oa]s?|niet[oa]s?|chiquit\w*|gate[ao]\w*|embarazad\w*|bab(?:y|ies)|newborn|infant|toddlers?|kids?|child\w*|(?:my|our|a|the|her|his) sons?|daughters?|twins|grand(?:kids|child\w*)|pregnant|crawl\w*)\b/,MASCOTA=/\b(?:perr\w*|gat[oa]s?|mascotas?|cachorr\w*|dogs?|pupp\w*|cats?|kittens?|pets?)\b/;
const VUELVE=/\b(?:entr\w*|volv\w*|vuelv\w*|regres\w*|esper\w*|cuant[oa]s? (?:tiempo|horas?|dias?|rato)|cuando|ya (?:se )?pued\w*|dormir|quedar\w*|banar\w*|usar|cocinar|go (?:back )?in(?:side)?|get back|come back|back (?:in|home)|return|wait|how (?:long|soon)|when can|sleep|stay|enter|shower|cook)\b/,RIESGO=/\b(?:peligros\w*|segur[oa]|mal[oa]|dan[oa]|danin[oa]|toxic\w*|riesgo\w*|preocup\w*|safe|danger\w*|harm\w*|toxic|bad for|risk\w*|is (?:it|that) (?:ok|okay|fine)|(?:ok|okay|fine) (?:for|to|if)|worr\w*)\b/;
const PISCINA=/\b(?:piscinas?|pileta|jacuzzi|pools?|hot tub|swimming pool)\b/,TURBIA=/\b(?:turbi\w*|nublad\w*|verd(?:e|osa)|lechos\w*|espuma\w*|suci[oa]|cafe|(?:no (?:se|le) (?:ve|mira|veo)|sin ver) (?:\w+ )?(?:el )?fondo|cloud\w*|murky|green|milky|foam\w*|dirty|brown|hazy|(?:cant|cannot|can not|dont|couldnt) see (?:the )?(?:bottom|drain))\b/;
const NADA=/\b(?:nad(?:ar|en|an|amos)|met(?:er\w*|en|an|ernos)|ban(?:ar\w*|en|arnos|an)|us(?:ar|arla|en)|tirar\w*|jug\w*|chapotear|swim\w*|get in|go in|jump in|use (?:it|the pool)|play|dip|party|fiesta)\b/,PRODUCTO=/\b(?:(?:le |acabo de )?(?:eche|puse|echaron|pusieron|echamos|pusimos|echar\w*|poner\w*|added|put|poured|shocked|just added)\b.*\b(?:cloro|acido|alguicida|quimicos?|producto\w*|pastillas?|chlorine|acid|algaecide|chemicals?|shock)|shocked (?:the |my )?pool)\b/;
const MAL=/\b(?:mare(?:o|ad\w*|os)|vomit\w*|nause\w*|dolor de cabeza|duele\w*|ard(?:e|en|or)|pica\w*|tos|tosiendo|cuesta respirar|ahog\w*|me siento (?:mal|rar\w*)|se siente mal|debil|dizz\w*|headaches?|nauseous|throw\w* up|cough\w*|cant breathe|trouble breathing|burning|itch\w*|(?:feel\w*|is|are|got|getting) (?:sick|bad|ill|weak))\b/,VIEJO=/\b(?:hace (?:un|una|dos|tres|varios|varias|\d+) (?:mes(?:es)?|semanas?|anos?)|(?:el )?(?:mes|ano) pasado|(?:weeks?|months?|years?) ago|last (?:month|year))\b/;
const TEXTO={
 fumigado:{es:'No entren todavía{y}. Esperen a que se cumpla el plazo que indique quien fumigó: cambia según el producto, así que confírmelo con esa persona o en la etiqueta. Yo no le puedo dar las horas. Antes de quedarse, ventile la casa y limpie {toca}: piso, juguetes, camas y superficies. Si alguien se siente mal, salgan al aire libre y llamen al 9-1-1.',en:'Do not go in yet{y}. Wait until the time given by whoever treated the house has passed: it changes with the product, so confirm it with them or on the label. I cannot give you the hours. Before you stay, air the house and clean {toca}: floor, toys, beds and surfaces. If anyone feels unwell, go out to fresh air and call 9-1-1.'},
 malestar:{es:'Salgan todos al aire libre ahora y llamen al 9-1-1: digan que acaban de fumigar y qué siente cada quien. Si tienen a mano el nombre del producto, dénselo. No vuelvan a entrar hasta que se lo indiquen.',en:'Everyone, go out to fresh air now and call 9-1-1: say the place was just treated for pests and what each person feels. If you have the name of the product at hand, give it to them. Do not go back in until they tell you.'},
 piscina:{es:'Nadie se mete todavía, tampoco los niños. Primero el agua tiene que estar clara y verse bien el fondo: en agua turbia no se nota si alguien se hunde. Que revisen el filtro y midan el cloro y el pH antes de usarla, y aplique los productos como dice su etiqueta.',en:'Nobody gets in yet, and that includes the kids. First the water has to be clear and the bottom easy to see: in cloudy water nobody notices if someone goes under. Have the filter, the chlorine and the pH checked before using it, and add any product as its label says.'},
 piscina_producto:{es:'Todavía no. Esperen el tiempo que diga la etiqueta del producto y midan el cloro y el pH antes de meterse. Además, el agua tiene que estar clara y verse bien el fondo; si no, nadie se mete.',en:'Not yet. Wait as long as the label of the product says, and check the chlorine and the pH before getting in. The water also has to be clear and the bottom easy to see; if not, nobody gets in.'},
} satisfies Record<string,Record<L,string>>;
const todoDe=(t:string,hilo:string)=>`${t} . ${hilo}`;
/** The list of who cleans pools, when the water is cloudy or green: one sentence with it. */
export const piscinaTurbia=(text:string,l:L):string=>{const t=llano(text);return PISCINA.test(t)&&TURBIA.test(t)&&!/\bpint\w*|\bpaint\w*/.test(t)?{es:'Que nadie se meta hasta que el agua esté clara y se vea bien el fondo.',en:'Nobody should get in until the water is clear and the bottom is easy to see.'}[l]:'';};
export function noTodavia(texto:string,antes:readonly string[],l:L):NoTodavia|null{
 const t=llano(texto),previos=antes.slice(-4).map(llano),hilo=previos.join(' . '),n=t.split(' ').length;if(!t||n>40||BUSCA.test(t))return null;
 // The pool.
 if(PISCINA.test(t)||PISCINA.test(hilo)&&n<=18){
  const turbia=PISCINA.test(t)&&TURBIA.test(t)||previos.some(p=>PISCINA.test(p)&&TURBIA.test(p))||PISCINA.test(hilo)&&/\b(?:turbi\w*|cloudy|murky|bottom|fondo)\b/.test(t),entra=NADA.test(t)||GENTE.test(t)||RIESGO.test(t);
  if(turbia&&entra)return {caso:'piscina',texto:TEXTO.piscina[l],oficio:'limpieza de piscinas'};
  if(entra&&(PRODUCTO.test(t)||PRODUCTO.test(hilo)))return {caso:'piscina_producto',texto:TEXTO.piscina_producto[l],oficio:'limpieza de piscinas'};
 }
 // The house that was treated.
 const ahora=FUMIGO.test(t);if(!ahora&&!(FUMIGO.test(hilo)&&n<=18&&(GENTE.test(t)||MASCOTA.test(t)||VUELVE.test(t)||RIESGO.test(t)||MAL.test(t))))return null;
 if(VIEJO.test(t)||VIEJO.test(hilo))return null;
 /* What it cost and who pays: a sum, not a house to go back into. */if(/\b(?:mil|rojos?|colones|dollars?|dolares|bucks|usd|pag\w*|paid|pay|factura|invoice|entre los|split)\b/.test(todoDe(t,hilo))&&!GENTE.test(t)&&!MASCOTA.test(t)&&!MAL.test(t)&&!RIESGO.test(t))return null;
 if(MAL.test(t))return {caso:'fumigado',texto:TEXTO.malestar[l],oficio:''};
 const todo=todoDe(t,hilo),bebe=/\b(?:beb\w*|recien nacid\w*|gemel[oa]s|gate\w*|bab(?:y|ies)|newborn|infant|twins|crawl\w*)\b/.test(todo),gente=GENTE.test(todo),mascota=MASCOTA.test(todo),es=l==='es';
 const quien=[bebe?es?'el bebé':'the baby':/\b(?:embarazad\w*|pregnant)\b/.test(todo)?es?'quien está embarazada':'anyone pregnant':gente?es?'los niños':'the kids':'',mascota?es?'las mascotas':'the pets':''].filter(Boolean).join(es?' y ':' and ');
 return {caso:'fumigado',oficio:'fumigación',texto:TEXTO.fumigado[l].replace('{y}',quien?es?`, y menos ${quien}`:`, least of all ${quien}`:'').replace('{toca}',bebe?es?'lo que el bebé toca':'what the baby touches':gente?es?'lo que los niños tocan':'what the kids touch':es?'lo que más tocan':'what you touch most')};
}
