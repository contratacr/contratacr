/**
 * THE INSTITUTIONS THAT THE ASSISTANT MAY NAME (27-Dec-2026, round 92). A model sent people to a court that does not exist here. A name of an institution stays
 * only if it is one of these, which the texts of the site already use, or if the person said it. Which one takes each case is not checked: whoever reads it is told to
 * confirm it. The Defensoría de los Habitantes was looked up in its own site, dhr.go.cr.
 */
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const SIGLAS=new Set('MEIC SENASA MINAE SINAC CCSS INS MTSS CFIA INAMU PANI ARESEP COSEVI MOPT OIJ ICE AYA CNFL INA MEP PRODHAB CNE'.split(' '));
const NOMBRES=/^(?:ministerio de (?:hacienda|salud|trabajo|educacion|economia)|ministry of (?:finance|health|labou?r|education|economy)|registro nacional|national registry|servicio nacional de salud animal|national animal health service|direccion general de migracion|instituto nacional de (?:seguros|aprendizaje)|caja costarricense|cuerpo de bomberos|colegio de (?:abogados|ingenieros)|casas? de justicia|defensoria de los habitantes|consejo de seguridad vial|municipalidad)/;
/** Written like the name of an office: a word of government and a name with a capital letter. */
const OFICINA=/\b(?:Juzgado|Tribunal|Ministerio|Instituto|Direcci[oó]n General|Defensor[ií]a|Registro|Servicio|Comisi[oó]n|Superintendencia|Procuradur[ií]a|Fiscal[ií]a|Contralor[ií]a|Colegio|Casas?|Cuerpo|Caja|Consejo|Ministry|Institute|Registry|Commission|Court|Bureau|Department)(?: (?:Nacional|General|National))?(?: (?:de|del|de la|de los|de las|of|for|the|y|and|al|a la|para la))* \p{Lu}[\p{L}]+(?: (?:de |del |y |and |of |al )?\p{Lu}[\p{L}]+)*|\b(?:Costa Rica|National|Consumer|Small|Labou?r|Tax|Immigration|Civil|Peace)(?: \p{Lu}\p{L}+)* (?:Agency|Office|Authority|Court|Ministry|Department|Bureau|Board|Commission)\b/gu;
const SIGLA=/(?<=\b(?:el|la|al|del|en|the|to|with|at|by|from|contact|call) |\()\p{Lu}{3,8}\b/gu,NO_ES=new Set('PDF URL IVA USB LED PVC GPS SUV GLP RTV VAT CEO DIY LPG ATM SMS SINPE WIFI ADN QR'.split(' '));
/** The offices named in `x` that are not of the list and that they did not say. */
export function institucionesDeMas(x:string,dichos:string):string[]{
 const suyo=llano(dichos),mal:string[]=[];
 for(const m of x.matchAll(OFICINA)){const n=llano(m[0]);if(!NOMBRES.test(n)&&!suyo.includes(n))mal.push(m[0]);}
 for(const m of x.matchAll(SIGLA))if(!SIGLAS.has(llano(m[0]).toUpperCase())&&!NO_ES.has(m[0])&&!suyo.includes(llano(m[0])))mal.push(m[0]);
 return [...new Set(mal)];
}
