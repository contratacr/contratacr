// LOCAL PRO ONLY (2026-11-27, owner «aplica tus recomendaciones», research ~/dl/research/filtros-negocios.md): the extra
// filters of each place section (migration 546, dir_search_candidates) and the rules that decide which chips show.
// Only filters that have data: no express/domicilio, SINPE, terraza, parqueo, wifi, pet friendly, accesibilidad,
// hotel stars or fuel price (ARESEP regulates it). Values are written by scripts/directory/osm-filter-attributes.mjs.
export const EXTRA_FILTER_KEYS=['cuisine','soda','reservations','brand','atm','public'] as const;
export type ExtraFilterKey=typeof EXTRA_FILTER_KEYS[number];

/** Section → extra filter keys it accepts (same lists as the `allowed` arrays of dir_search_candidates, 546). */
export const SECTION_EXTRA_FILTERS:Partial<Record<string,readonly ExtraFilterKey[]>>={
 restaurantes:['cuisine','soda','reservations'],
 bancos:['brand','atm'],
 gasolineras:['brand'],
 supermercados:['brand'],
 salud:['public'],
 educacion:['public'],
};
export const sectionExtraFilters=(section:string):readonly ExtraFilterKey[]=>SECTION_EXTRA_FILTERS[section]??[];

/** Labels of the cuisine slugs stored in attributes.cuisines (CUISINE_MAP of the script). Unknown slugs are not offered. */
export const CUISINE_LABELS:Record<string,{es:string;en:string}>={
 pizza:{es:'Pizza',en:'Pizza'},pollo:{es:'Pollo',en:'Chicken'},'comida-tipica':{es:'Comida típica',en:'Costa Rican food'},
 hamburguesas:{es:'Hamburguesas',en:'Burgers'},mariscos:{es:'Mariscos',en:'Seafood'},mexicana:{es:'Mexicana',en:'Mexican'},
 china:{es:'China',en:'Chinese'},italiana:{es:'Italiana',en:'Italian'},sandwiches:{es:'Sándwiches',en:'Sandwiches'},
 japonesa:{es:'Japonesa y sushi',en:'Japanese and sushi'},carnes:{es:'Carnes y parrilla',en:'Steak and grill'},asiatica:{es:'Asiática',en:'Asian'},
 postres:{es:'Postres',en:'Desserts'},internacional:{es:'Internacional',en:'International'},americana:{es:'Americana',en:'American'},
 caribena:{es:'Caribeña',en:'Caribbean'},'comida-rapida':{es:'Comida rápida',en:'Fast food'},india:{es:'India',en:'Indian'},
 mediterranea:{es:'Mediterránea',en:'Mediterranean'},peruana:{es:'Peruana',en:'Peruvian'},desayunos:{es:'Desayunos',en:'Breakfast'},
 argentina:{es:'Argentina',en:'Argentinian'},francesa:{es:'Francesa',en:'French'},espanola:{es:'Española',en:'Spanish'},
 arabe:{es:'Árabe',en:'Middle Eastern'},colombiana:{es:'Colombiana',en:'Colombian'},venezolana:{es:'Venezolana',en:'Venezuelan'},
 vegetariana:{es:'Vegetariana',en:'Vegetarian'},
};

/** Display label of a stored cuisine slug (QA 2026-11-28: the raw slug «italiana» showed in lowercase on the place page):
 * the localized CUISINE_LABELS entry, else the slug with dashes as spaces and its first letter capitalized. */
export function cuisineLabel(slug:string,en:boolean):string{
 const key=slug.trim().toLowerCase(),known=CUISINE_LABELS[key];
 if(known)return en?known.en:known.es;
 const plain=key.replace(/[-_]+/g,' ');return plain.charAt(0).toLocaleUpperCase(en?'en-US':'es-CR')+plain.slice(1);
}
/** Labels of a place's cuisines, duplicates dropped. */
export const cuisineLabels=(slugs:string[],en:boolean)=>[...new Set(slugs.map(s=>cuisineLabel(s,en)))];

/** dir_section_filter_stats (546): places, places with hours and the value lists of one section. */
export type SectionFilterStats={total:number;withHours:number;cuisines:{value:string;count:number}[];
 brands:{value:string;label:string;count:number}[];soda:number;atm:number;public:number;reservations:number;
 /** Places with attributes.priceLevel (602); absent in an older cached answer. */priceLevel?:number};

/** Values offered in a list need at least this many places (fewer would mostly lead to empty or one-result pages). */
export const MIN_VALUE_PLACES=5;
/** «Abierto ahora» where hours are known for at least 20 places of the section (the 30 % share is no longer required). */
export const OPEN_NOW_MIN_SHARE=0.3;
export const OPEN_NOW_MIN_PLACES=20;
// Owner 2026-12-09 («no veo abierto ahora en restaurantes, revisa todos»): the share rule hid it in big sections where most
// places have no hours yet; now any section with at least OPEN_NOW_MIN_PLACES places with known hours offers it (Yelp).
export const openNowUseful=(s:SectionFilterStats|null)=>!!s&&s.withHours>=OPEN_NOW_MIN_PLACES;

/** Sections where «Para llevar» means something (food and drink). Owner 2026-12-09: never on a veterinary. */
export const TAKEOUT_SECTIONS:ReadonlySet<string>=new Set(['restaurantes','cafes','pulperias','supermercados','mercados-y-carnicerias']);

/** An option is worth offering when some result has it and choosing it changes the list (owner 2026-12-22: the filters follow
 * the results). `base` = the results without that option's own filter. */
export const narrows=(count:number,base:number)=>count>0&&count<base;
