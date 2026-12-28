/**
 * A KNOWN SIGN THAT CANNOT WAIT (27-Dec-2026, round 75). «My cat goes to the litter box and nothing comes out» got the answer of any health question: that
 * nobody here guesses. That sign is known to be an emergency, and so are a few more. The texts are fixed, never of the model, and say only what the sources
 * agree on (American Red Cross and PetMD: a cat that strains; MSD Veterinary Manual, AKC and University of Illinois: poisons, no vomiting unless told;
 * Cornell and PDSA: a swollen belly that retches nothing; Patient.info and NHS trusts: not being able to pass urine). No cause, no medicine, no dose. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const GATO=/\b(?:gat[oa]s?|gatit[oa]s?|cats?|kittens?|kitty)\b/,ANIMAL=/\b(?:gat[oa]s?|gatit[oa]s?|perr[oa]s?|perrit[oa]s?|cachorr\w*|mascotas?|cats?|kittens?|kitty|dogs?|pupp(?:y|ies)|pets?|conej[oa]s?|rabbits?)\b/;
const NO_ORINA=/\b(?:no (?:puede |logra |le sale |ha podido |hace |ha hecho )?(?:orin\w*|mear|mea|hacer pipi|pipi|orina|los orines)|(?:no|nada) (?:le )?sale (?:nada|orina|ni gota)|no le sale|(?:cant|cannot|can not|isnt able to|unable to|not able to|not|hasnt) (?:pee\w*|urinat\w*)|nothing (?:comes|is coming|came) out|no (?:pee|urine)|strain\w*)\b/;
const ARENA=/\b(?:arena|arenero|cajita|orin\w*|pipi|mear?|litter|box|pee\w*|urin\w*)\b/;
const COMIO=/\b(?:comio|comieron|trago|tragaron|lamio|ate|eaten|eating|swallowed|licked|got into|chewed)\b/,TOXICO=/\b(?:chocolates?|cocoa|cacao|uvas?|pasas?|grapes?|raisins?|xilitol|xylitol|chicles?|gum|cebollas?|onions?|venenos?|raticidas?|rat ?poison|poison|racumin|pastillas?|medicinas?|medicamentos?|pills?|medicines?|medication|ibuprofen\w*|acetaminofen|tylenol|cloro|bleach|anticongelante|antifreeze|insecticidas?|pesticides?|slug bait)\b/;
const HINCHADA=/\b(?:panza|barriga|estomago|abdomen|belly|stomach)\b(?: \w+){0,4} \b(?:hinchad\w*|inflamad\w*|dur[ao]|swollen|bloated|hard)\b|\b(?:swollen|bloated|hard) (?:belly|stomach|abdomen)\b/,ARCADAS=/\b(?:quiere vomitar|intenta vomitar|arcadas|vomitar y no|no vomita|retch\w*|(?:trying|tries) to (?:vomit|throw up)|gagging|dry heav\w*)\b/;
const PERSONA_NO_ORINA=/\b(?:no (?:puedo|puede|logro|logra|he podido|ha podido) (?:orinar|hacer pipi|mear)|no me sale la orina|(?:cant|cannot|unable to|not able to) (?:pee|urinate))\b/;
const ALERGIA=/\b(?:hinch\w*|swell\w*|swollen|swelled)\b/,DE_LA_CARA=/\b(?:cara|labios?|lengua|garganta|face|lips?|tongue|throat)\b/,TRAS=/\b(?:comer|comi|comio|camaron\w*|mariscos?|mani|nuez|nueces|picadura|pico|picaron|pican|panal|aguijon|abejon\w*|abejas|avispas|abeja|avispa|medicin\w*|pastilla|ate|eating|shrimp|shellfish|peanuts?|nuts?|bees?|wasps?|sting|stung|bitten|medicine|pill)\b/;
/** What was cooked, sold or looked for is not somebody sick. */
const OTRA_COSA=/\b(?:peluch\w*|disfraz|costume|dibujo|drawing|pelicula|movie|recetas?|recipes?|negocio|business)\b/;
type Clave='gatoOrina'|'toxico'|'panza'|'personaOrina'|'alergia';
export const TEXTO:Record<Clave,Record<L,string>>={
 gatoOrina:{es:'No espere: llame y llévelo ya a un veterinario que atienda emergencias, aunque sea de noche. Un gato que intenta orinar y no le sale nada puede tener la salida de la orina tapada, y eso es una emergencia. No le apriete la panza ni le dé medicinas.',en:'Do not wait: call and take your cat right now to a vet who sees emergencies, even at night. A cat that tries to pee and nothing comes out may have a blockage, and that is an emergency. Do not press its belly or give it any medicine.'},
 toxico:{es:'Llame ya a un veterinario, aunque se vea bien: los síntomas pueden tardar en salir. Dígale qué comió, cuánto, hace cuánto y cuánto pesa, y tenga a mano el empaque. No lo haga vomitar ni le dé nada si el veterinario no se lo indica.',en:'Call a vet right now, even if your pet looks fine: signs can take a while to show. Say what it ate, how much, how long ago and how much it weighs, and keep the package at hand. Do not make it vomit or give it anything unless the vet tells you to.'},
 panza:{es:'No espere: llévelo ya a un veterinario que atienda emergencias y llame mientras va en camino. La panza hinchada con ganas de vomitar sin que salga nada puede ser una emergencia grave. No le dé comida, agua ni medicinas.',en:'Do not wait: take it right now to a vet who sees emergencies, and call on the way. A swollen belly with retching and nothing coming out can be a serious emergency. Do not give it food, water or medicine.'},
 personaOrina:{es:'No espere: si no puede orinar, vaya ya a emergencias. Si además hay mucho dolor, confusión o la persona se siente muy mal, llame al 9-1-1.',en:'Do not wait: if you cannot pee, go to the emergency room now. If there is also a lot of pain, confusion or the person feels very ill, call 9-1-1.'},
 alergia:{es:'Llame ya al 9-1-1: una hinchazón de la cara, los labios, la lengua o la garganta puede ser una alergia grave y puede empeorar rápido. Si le recetaron una inyección para alergias, úsela ya, como le indicaron. No deje sola a la persona. Aunque mejore, tiene que ir a emergencias.',en:'Call 9-1-1 now: swelling of the face, lips, tongue or throat can be a serious allergy and can get worse fast. If an allergy injection was prescribed, use it now, as instructed. Do not leave the person alone. Even if they improve, they need to go to the emergency room.'},
};
const SIGUE:Record<L,string>={es:'Aunque ahora se vea bien, no espere: llame ya a un veterinario que atienda emergencias y cuéntele lo mismo que me contó. Que le diga si lo lleva de inmediato.',en:'Even if it looks fine now, do not wait: call a vet who sees emergencies right away and tell them what you told me. Let them say whether to take it in at once.'};
const deUno=(x:string):Clave|null=>{
 const t=llano(x);if(OTRA_COSA.test(t))return null;
 if(ANIMAL.test(t)){
  if(GATO.test(t)&&NO_ORINA.test(t)&&ARENA.test(t))return 'gatoOrina';
  if(HINCHADA.test(t)&&ARCADAS.test(t))return 'panza';
  if(COMIO.test(t)&&TOXICO.test(t))return 'toxico';
  /* A seizure or a car has its warning and the list already (limites.ts). */return null;
 }
 return ALERGIA.test(t)&&DE_LA_CARA.test(t)&&TRAS.test(t)?'alergia':PERSONA_NO_ORINA.test(t)?'personaOrina':null;
};
/** Another matter closes it: a search, a place, thanks. */
const YA_OTRA=/\b(?:bus[cq]\w*|ocup\w*|necesit\w*|donde|quien|precio\w*|cuanto (?:cuesta|cobran?)|gracias|need|looking|find|where|who|thanks?|how much|ya (?:lo|la) (?:lleve|vio|llame)|already (?:called|took|at the vet))\b/;
/** What to do now. `animal`: the button is to vets. */
export function noEspere(texto:string,antes:readonly string[],dichoAntes:string,l:L):{texto:string;animal:boolean;caso:string}|null{
 const c=deUno(texto)??/* «Mi gato está raro», «va a la arena y no le sale nada». */(antes.length&&ANIMAL.test(llano(antes.at(-1)!))&&!YA_OTRA.test(llano(texto))?deUno(`${antes.at(-1)!} ${texto}`):null);
 const ya=Object.entries(TEXTO).find(([,x])=>x[l]===dichoAntes||dichoAntes.startsWith(x[l]))?.[0] as Clave|undefined;
 if(ya&&(!c||c===ya)){const animal=ya!=='personaOrina'&&ya!=='alergia';return YA_OTRA.test(llano(texto))||llano(texto).split(' ').length>14||!animal?null:{texto:SIGUE[l],animal,caso:'sigue'};}
 return c?{texto:TEXTO[c][l],animal:c!=='personaOrina'&&c!=='alergia',caso:c}:null;
}
