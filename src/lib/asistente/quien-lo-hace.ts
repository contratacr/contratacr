/**
 * «SOMEBODY WHO DOES THAT», WITHOUT SAYING WHAT (26-Dec-2026, round 61). «Hay alguien que lo entrene», «quien pone esos cables en heredia», «busqueme uno
 * en santa ana», «find me one in escazu»: the trade is the one they were talking about, and the message only asks for the list of it, maybe in a place.
 * They were read as a question for the professional, or the category of a loose word was looked for. Pure and with no imports; the place comes already out.
 */
const ANTES='(?:(?:y|e|and|pero|but|entonces|so|bueno|ok|okay|ahora|now|si|yes|mejor|please|porfa|por favor|gracias|thanks) )*';
const LO='(?:(?:me|nos|se|le|les) )?(?:l[oa]s?|le|les)';
/** Who pays, answers, decides or has already used it is a question about the job, not somebody to look for. */
const NO_ES_HACER='(?!(?:pag|ayud|respond|decid|dic|dig|firm|garantiz|verific|recib|recomiend|us|prob|contrat|ve\\b|es\\b|son\\b|fue|era|esta|vi|vend|compr|quier|tien|teng|sab|sep|conoc|conozc|necesit|ocup|pid|deb|debe|lleg|trajo|hizo|rompi|toc)\\w*)';
const ALGUIEN='(?:hay|habra|tienen?|conocen?|saben? de|existe|esta) (?:a )?(?:alguien|quien|algun[oa]|un[oa])';
const DAME='(?:busque(?:me|nos)?|buscame|consiga(?:me|nos)?|muestre(?:me|nos)?|recomiende(?:me|nos)?|enseñeme|ensename|encuentre(?:me|nos)?|(?:quiero|ocupo|necesito|busco)(?: a)?|(?:me |nos )?(?:puede|podria) (?:buscar(?:me)?|recomendar(?:me)?|conseguir(?:me)?))';
const GIVE='(?:(?:can|could|would) you )?(?:find|get|show|recommend|look for|i need|i want|im looking for)(?: me| us)?';
const EN_VERBO='(?!(?:help|helps|pay|pays|sign|signs|decide|decides|use|used|own|owns|said|says|know|knows|broke|did|want|wants|need|needs|buy|buys|sell|sells|answer|answers|see|sees|read|reads|is|are|was|were|has|have|gets|get)\\b)[a-z]+';
const COSA='(?: (?:a |con |for |to |with )?(?:es[aeo]s?|est[aeo]s?|aquell[oa]s?|eso|esto|it|that|those|this|these|them|him|her)(?: [a-z]+)?)';
const RESTO='(?: (?:ahi|alli|aqui|por aqui|there|here|for me|for us|por favor|please|porfa|hoy|manana|ya|bien|a domicilio|en (?:la|mi) casa|at home))*';
const PIDE=new RegExp(`^${ANTES}(?:${[
 `(?:${ALGUIEN}|alguien|quien(?:es)?) (?:(?:que|q|quien) )?(?:(?:me|nos) )?(?:pued[ae]n?|podria) (?:[a-z]+(?:arl|erl|irl)[oae]s?)`,
 `(?:${ALGUIEN}|alguien) (?:que|q|quien) ${LO} ${NO_ES_HACER}[a-z]+`,
 `(?:hay )?quien(?:es)? ${LO} ${NO_ES_HACER}[a-z]+`,
 `(?:${ALGUIEN}|alguien|quien(?:es)?) (?:(?:que|q|quien) )?(?:(?:me|nos) )?${NO_ES_HACER}[a-z]+${COSA}`,
 `${DAME} (?:a )?(?:un[oa]s?|alguien|algun[oa]s?|quien)(?: (?:que|q) (?:${LO} )?${NO_ES_HACER}[a-z]+${COSA}?)?(?: buen[oa]s?)?`,
 `${GIVE} (?:a good |a |some)?(?:one|ones|someone|somebody|anyone|some)(?: (?:who|that|to) (?:can |could |does )?${EN_VERBO}${COSA})?(?: good)?`,
 `(?:(?:is|are) there |do you (?:have|know) )?(?:someone|somebody|anyone|anybody|who|any one)(?: (?:who|that))? (?:(?:can|could|does|would) )?${EN_VERBO}${COSA}`,
].join('|')})${RESTO}$`);
/** `t`: folded and with the place out («quien me lo pone en»). */
export const pideQuienLoHaga=(t:string):boolean=>PIDE.test(t.replace(/ (?:en|in|de|por|near|around|cerca de)$/,'').trim());
