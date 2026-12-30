import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
/**
 * THE INSTITUTIONS THAT THE ASSISTANT MAY NAME (27-Dec-2026, round 92). A model sent people to a court that does not exist here. A name of an institution stays
 * only if it is one of these, which the texts of the site already use, or if the person said it. Since round 94 it also has to be the one for what they are telling
 * (a painter who left stains is not of the Defensoría, which is for public institutions); whoever reads it is still told to confirm it. The Defensoría de los Habitantes was looked up in its own site, dhr.go.cr.
 */
const llano=unaVezPorTexto((x:string)=>plegado(x).replace(/\s+/g,' ').trim(),200);
const SIGLAS=new Set('MEIC SENASA MINAE SINAC CCSS INS MTSS CFIA INAMU PANI ARESEP COSEVI MOPT OIJ ICE AYA CNFL INA MEP PRODHAB CNE'.split(' '));
const NOMBRES=/^(?:ministerio de (?:hacienda|salud|trabajo|educacion|economia)|ministry of (?:finance|health|labou?r|education|economy)|registro nacional|national registry|servicio nacional de salud animal|national animal health service|direccion general de migracion|instituto nacional de (?:seguros|aprendizaje)|caja costarricense|cuerpo de bomberos|colegio de (?:abogados|ingenieros)|casas? de justicia|defensoria de los habitantes|consejo de seguridad vial|municipalidad)/;
/** Written like the name of an office: a word of government and a name with a capital letter. */
const OFICINA=/\b(?:Juzgado|Tribunal|Ministerio|Instituto|Direcci[oó]n General|Defensor[ií]a|Registro|Servicio|Comisi[oó]n|Superintendencia|Procuradur[ií]a|Fiscal[ií]a|Contralor[ií]a|Colegio|Casas?|Cuerpo|Caja|Consejo|Defensa|Consultorio|Ministry|Institute|Registry|Commission|Court|Bureau|Department)(?: (?:Nacional|General|National))?(?: (?:de|del|de la|de los|de las|of|for|the|y|and|al|a la|para la))* \p{Lu}[\p{L}]+(?: (?:de |del |y |and |of |al )?\p{Lu}[\p{L}]+)*|\b(?:Costa Rica|National|Consumer|Small|Labou?r|Tax|Immigration|Civil|Peace)(?: \p{Lu}\p{L}+)* (?:Agency|Office|Authority|Court|Ministry|Department|Bureau|Board|Commission)\b/gu;
const SIGLA=/(?<=\b(?:el|la|al|del|en|the|to|with|at|by|from|contact|call) |\()\p{Lu}{3,8}\b/gu,NO_ES=new Set('PDF URL IVA USB LED PVC GPS SUV GLP RTV VAT CEO DIY LPG ATM SMS SINPE WIFI ADN QR'.split(' '));
/** The offices named in `x` that are not of the list and that they did not say. */
export function institucionesDeMas(x:string,dichos:string):string[]{
 const suyo=llano(dichos),mal:string[]=[];
 for(const m of x.matchAll(OFICINA)){const n=llano(m[0]);if(!NOMBRES.test(n)&&!suyo.includes(n))mal.push(m[0]);}
 for(const m of x.matchAll(SIGLA))if(!SIGLAS.has(llano(m[0]).toUpperCase())&&!NO_ES.has(m[0])&&!suyo.includes(llano(m[0])))mal.push(m[0]);
 return [...new Set(mal)];
}

/** What each one is for, as the texts of the site already say it. One that is not here is not checked by its subject. */
const PARA:readonly {es:RegExp;caso:RegExp;/** Of these it is another one. */no?:RegExp;/** What that sentence sends them there for, and is of another one. */frase?:RegExp;/** Unless they also told this. */salvo?:RegExp}[]=[
 {es:/defensoria de los habitantes|\bombudsman\b/,caso:/\b(?:muni\w*|caja|ccss|ebais|clinica|hospital\w*|aya|ice|cnfl|esph|jasec|gobierno|government|ministeri\w*|ministry|institucion\w* publica\w*|public (?:institution|service|school)s?|escuela|colegio|registro|migracion|acueducto|asada|recib\w* de (?:la )?(?:luz|agua)|basura|garbage|calle|road|acera)\b/},
 {es:/colegio de abogados|\bbar association\b/,caso:/\b(?:abogad\w*|notari\w*|licenciad\w*|lawyers?|attorneys?|notary)\b/},
 {es:/colegio (?:federado )?de ingenieros|\bcfia\b/,caso:/\b(?:ingenier\w*|arquitect\w*|constru\w*|obra|planos?|remodel\w*|contratista|rancho|casa|muro|techo|engineer\w*|architect\w*|contractor|builder|build\w*|plans|deck|roof|wall)\b/},
 {es:/ministerio de trabajo|ministry of labou?r|\bmtss\b/,caso:/\b(?:echaron|corrieron|no volviera|rebaj\w*|cesantia|preaviso|laid off|let go|severance|pay|docked|trabaj\w*|bret\w*|emple\w*|patron\w*|jef[ea]\w*|salari\w*|sueldo|vacaciones|aguinaldo|despid\w*|despedid\w*|renunci\w*|liquidacion|planilla|quincena|asegur\w*|work\w*|job|boss|employ\w*|fired|wages?|salary|manager|insur\w*|paycheck|hir\w*|helper|maid|nanny|gardener|cleaner|cleaning)\b/,/* «Hice un trabajo en 340 mil»: of who works on their own. */no:/^(?!.*\b(?:patron\w*|jef[ea]\w*|salari\w*|sueldo|vacaciones|aguinaldo|despid\w*|quincena|boss|employer|fired|wages?|salary|paycheck|overtime)\b).*\b(?:hice un trabajo|le hice|un trabajo (?:en|de|por)|client\w*|customers?|contratista|contractor)\b/,frase:/\b(?:tax\w*|impuestos?|social (?:charges|security)|cargas sociales)\b/},
 {es:/ministerio de economia|ministry of economy|\bmeic\b/,caso:/./,no:/\b(?:basura|garbage|muni(?:cipalidad)?|municipality|ebais|caja|ccss|patron\w*|mi jef[ea]|salari\w*|sueldo|vacaciones|aguinaldo|despid\w*|despedid\w*|quincena|my boss|fired|wages?|salary|paycheck|employer)\b/,frase:/\b(?:tax\w*|impuestos?|social (?:charges|security)|cargas sociales|permits?|permisos?|food|alimentos)\b/},
 {es:/\bsenasa\b|salud animal|animal health/,caso:/\b(?:animal\w*|perr\w*|gat[oa]s?|mascota\w*|cachorr\w*|gallin\w*|vacas?|caball\w*|cerd\w*|finca|dogs?|cats?|pets?|pupp\w*|chickens?|cows?|horses?|pigs?|farm|veterinar\w*|vets?)\b/},
 /* Barking and crowing: the Ministry of Health, and SENASA for how the animal is kept. The municipality was given as sure with nothing behind it (round 96). */{es:/\bmunicip\w+/,caso:/./,no:/\b(?:perr\w*|gall[oa]s?|gallin\w*|animal\w*|mascotas?|dogs?|roosters?|chickens?|pets?)\b/,salvo:/\b(?:muni\w*|calle|patente|permisos?|basura|street|permits?|garbage|condomini\w*)\b/},
 {es:/\bpani\b/,caso:/\b(?:nin[oa]s?|hij[oa]s?|menor\w*|bebe\w*|chiquit\w*|child\w*|kids?|son|daughter|baby|minor)\b/},
 {es:/\bcosevi\b|seguridad vial/,caso:/\b(?:licencia|multa|transito|carro|moto|choque|manej\w*|placas?|licen[sc]e|ticket|traffic|car|driv\w*|crash|plates?)\b/}];
/** The offices of the list that this sentence names and that are not for what they are telling. One that they named is theirs. */
export function institucionesQueNoTocan(x:string,dichos:string):string[]{
 const suyo=llano(dichos),t=llano(x);return PARA.flatMap(p=>{const m=p.es.exec(t);return m&&!p.es.test(suyo)&&(!p.caso.test(suyo)||p.no?.test(suyo)&&!p.salvo?.test(suyo)||p.frase?.test(t))?[m[0]]:[];});
}
