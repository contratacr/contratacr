/**
 * A BABY, A PET AND THE FUMIGATION (26-Dec-2026, round 54). «I have a newborn», with pest control on screen, went to the paediatricians, and «how long
 * do we stay out?» was «noted». Only what the EPA (pesticide safety tips) and Health Canada say: out of the treated area while it is applied and until
 * the time on the label has passed (round 91: «until it is dry» was less than that), air the house. No product is named and no hour is given. Pure.
 */
type L='es'|'en';type Par=Record<L,string>;
const fold=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const DE_FUMIGAR=/fumig|control de plagas|pest control|exterminat/i;
/** Wild animals: they are not a pest to be sprayed. */
const DE_MONTE=/\b(?:culebras?|serpientes?|viboras?|terciopelo|snakes?|vipers?|iguanas?|garrobos?|cocodrilos?|crocodiles?|murcielagos?|bats?|mapaches?|pizotes?|zorr[oa]s?|raccoons?|coatis?|opossums?|monos?|congos?|monkeys?)\b/;
export const deMonte=(dichos:readonly string[]):boolean=>dichos.some(x=>DE_MONTE.test(fold(x)));
const GENTE=/\b(?:beb[ea]s?|bebit\w*|recien nacid\w*|nin[oa]s?|hij[oa]s?|chiquit\w*|embarazad\w*|baby|babies|newborn|infant|toddlers?|kids?|child\w*|(?:my|our|a|the|her|his) son|daughter|pregnant)\b/,MASCOTA=/\b(?:perr\w*|gat[oa]s?|gatit\w*|mascotas?|cachorr\w*|pajar\w*|pericos?|loras?|peces|pecera|acuario|tortugas?|conejos?|dogs?|pupp\w*|cats?|kittens?|pets?|birds?|parrots?|fish|aquarium|rabbits?)\b/;
const CUANTO=/\b(?:cuant[oa]s? (?:\w+ )?(?:tiempo|rato|horas?|dias?)|cuanto (?:hay|tengo|tenemos|debemos|debo|dura)|a que hora|cuando (?:podemos|puedo|se puede|podria\w*)|how (?:long|soon|many hours)|when can (?:we|i)|what time)\b.*\b(?:afuera|fuera|volv\w*|vuelv\w*|entrar|regres\w*|salir\w*|adentro|out|back|return|stay|leave|inside|enter|wait|esperar)\b/;
const SALIR=/\b(?:hay que|tengo que|tenemos que|debemos|debo|ocupo|do (?:we|i) (?:have|need) to|should (?:we|i)|must (?:we|i)) (?:\w+ )?(?:sal\w*|irnos|ir\w*|desocup\w*|leave|get out|go out|stay out|sac\w*|take)\b|\b(?:puedo|podemos|can (?:i|we)) (?:quedar\w*|estar|stay|be)\b.*\b(?:adentro|casa|aqui|inside|home|house|here)\b/;
const COSAS=/\b(?:comida|alimentos|platos|trastes|juguetes|cuna|ropa|cocina|food|dishes|toys|crib|clothes|kitchen)\b/,PELIGRO=/\b(?:peligros\w*|segur[oa]|malo|dan[oa]\w*|toxic\w*|veneno\w*|intoxic\w*|hace mal|afect\w*|riesgo|safe|danger\w*|harm\w*|bad for|poison\w*|risk)\b/;
const T={
 quien:{es:'Mientras fumigan y hasta que se cumpla el plazo que indique quien fumiga, que QUIEN no esté en las partes tratadas. El plazo está en la etiqueta del producto. Antes de volver, ventile la casa y limpie lo que más tocan. Dígaselo a quien fumigue antes de que llegue.',en:'While they spray and until the time given by whoever does it has passed, keep QUIEN out of the treated areas. That time is on the label of the product. Before you go back in, air the house and clean what gets touched most. Tell whoever does it before they come.'},
 cuanto:{es:'Depende del producto: el tiempo está en la etiqueta, y quien fumigue se lo tiene que decir. Si no queda claro, pregúnteselo antes de entrar, y ventile la casa antes de volver.',en:'It depends on the product: the time is on the label, and whoever does it has to tell you. If it is not clear, ask them before you go in, and air the house before going back.'},
 tambien:{es:'Lo mismo con QUIEN: fuera de ahí hasta que se cumpla el plazo y esté ventilado. Saque también sus juguetes, camas y platos, y avísele a quien fumigue.',en:'The same goes for QUIEN: out of there until that time has passed and it is aired. Take out their toys, beds and bowls too, and tell whoever does the work.'},
 cosas:{es:'Antes de que lleguen, guarde o tape la comida y saque los juguetes y los platos de las mascotas de lo que van a fumigar. Pregúnteles qué más hay que mover o lavar después: depende del producto.',en:'Before they come, put away or cover the food and take toys and pet bowls out of the area to be treated. Ask them what else has to be moved or washed afterwards: it depends on the product.'},
 salir:{es:'Sí, salgan de las partes donde vayan a aplicar el producto, también las mascotas, hasta que se cumpla el plazo que indique quien fumiga y esté ventilado. Pregunte antes si hay que desocupar toda la casa: depende del producto.',en:'Yes, everyone leaves the areas where the product is applied, pets too, until the time given by whoever does it has passed and it is aired. Ask beforehand whether the whole house has to be empty: it depends on the product.'},
} satisfies Record<string,Par>;
/** What is said of it with pest control on screen. null = it is another thing. */
/** «Is vinegar safe on granite»: of a cleaning product or a surface, not of the spraying (round 123). */
const DE_OTRA_COSA=/\b(?:vinegar|vinagre|bleach|cloro|baking soda|bicarbonato|detergente?s?|soap|jabon|granit\w*|granite|marble|marmol|quartz|cuarzo|wood|madera|counter\w*|stainless|acero)\b/;
export function trasFumigar(text:string,o:{que:string;antes:readonly string[];dichos:readonly string[];l:L}):string|null{
 if(!DE_FUMIGAR.test(o.que))return null;
 /* A snake in the yard is not sprayed, whatever list is on screen. */if(deMonte(o.antes)&&!o.antes.some(x=>DE_FUMIGAR.test(x)))return null;
 const t=fold(text),n=t.split(' ').length;if(!t||n>18||/\b(?:cuanto (?:cobr\w*|cuesta|sale|vale)|how much|precio|price|busco|pediatr\w*|veterinari\w*|looking for|vomit\w*|convuls\w*|se tomo|swallow\w*)\b/.test(t)||DE_OTRA_COSA.test(t))return null;
 if(CUANTO.test(t))return T.cuanto[o.l];
 if(COSAS.test(t)&&(/[?¿]/.test(text)||/\b(?:que|como|what|do|should|hay)\b/.test(t)))return T.cosas[o.l];
 if(SALIR.test(t))return T.salir[o.l];
 const de=(x:string)=>[GENTE.test(x)?{es:/\bembarazad|pregnant/.test(x)?'la persona embarazada':/\b(?:beb|recien|baby|babies|newborn|infant)/.test(x)?'el bebé':'los niños',en:/\bembarazad|pregnant/.test(x)?'the pregnant person':/\b(?:beb|recien|baby|babies|newborn|infant)/.test(x)?'the baby':'the children'}[o.l]:'',MASCOTA.test(x)?{es:'las mascotas',en:'the pets'}[o.l]:''].filter(Boolean);
 let quien=de(t);if(!quien.length&&PELIGRO.test(t))quien=de(o.antes.slice(-3).map(fold).join(' ')).concat();
 if(!quien.length)return PELIGRO.test(t)&&n<=9&&(/[?¿]/.test(text)||/^(?:(?:y|and|pero|but) )?(?:es|sera|son|hace|is|are|does|will|que tan|how)\b/.test(t))?T.quien[o.l].replace('QUIEN',{es:'nadie',en:'everyone'}[o.l]).replace('que nadie no esté','que nadie esté'):null;
 // Said a moment ago for the baby: only what is new.
 if(o.dichos.slice(-3).some(d=>/partes tratadas|treated areas/.test(d)))return T.tambien[o.l].replace('QUIEN',quien.join({es:' y ',en:' and '}[o.l]));
 const texto=T.quien[o.l].replace('QUIEN',quien.join({es:' y ',en:' and '}[o.l]));
 return quien.length>1||/^(?:los|las) /.test(quien[0]!)?texto.replace(' no esté en',' no estén en'):texto;
}
/** The first message already says it: with the list, one sentence. */
export const alFumigar=(text:string,que:string,l:L):string=>{const t=fold(text);return DE_FUMIGAR.test(que)&&(GENTE.test(t)||MASCOTA.test(t))?{es:'Cuente que hay niños o mascotas: no deben estar en las partes tratadas hasta que se cumpla el plazo que indique quien fumiga.',en:'Tell them there are children or pets: they must stay out of the treated areas until the time given by whoever does it has passed.'}[l]:'';};
