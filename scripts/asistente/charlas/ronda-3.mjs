// Round 3 (2026-12-23): new phrases, written before looking at how the rules read them. Invented people and data (format: ronda-1.mjs).
const charlas={
 // ---- finding
 'a-tubo':['v','es',[['se me reventó una tubería y vivo en Tibás',/plomer[^]*Tib[aá]s/i],['hoy mismo si se puede',/plomer[^]*Tib[aá]s/i]]],
 'a-llave':['v','es',[['me quedé afuera de la casa en Curridabat, quién abre puertas',/cerrajer[^]*Curridabat/i]]],
 'a-lock-en':['v','en',[['locked out of my apartment in Santa Ana',/locksmith[^]*Santa Ana/i]]],
 'a-desayuno':['v','es',[['dónde venden gallo pinto en Atenas a esta hora',/(soda|restaurant|desayun|comida)[^]*Atenas/i]]],
 'a-vegan':['v','en',[['vegan food near Nosara',/(vegan|vegetarian|restaurant)[^]*(Nosara|Nicoya)/i]]],
 'a-pasaporte':['v','es',[['necesito fotos tamaño pasaporte en Heredia',/(foto|fotograf)[^]*Heredia/i]]],
 'a-ac':['v','en',[['my AC stopped cooling, I am in Jaco',/air condition[^]*(Jac[oó]|Garabito)/i],['someone who can come tomorrow',/air condition[^]*(Jac[oó]|Garabito)/i]]],
 'a-vecino':['v','es',[['alguien que corte un árbol grande en San Ramón',/([aá]rbol|jardiner|poda)[^]*San Ram[oó]n/i]]],
 'a-clases':['v','es',[['profe de mate para mi hijo de sétimo, en Cartago',/(matem|clase|tutor)[^]*Cartago/i]]],
 'a-bebe':['v','en',[['babysitter for Saturday night in Tamarindo',/(babysit|nanny|child)[^]*(Tamarindo|Santa Cruz)/i]]],
 'a-farmacia24':['v','es',[['farmacia 24 horas en San José',/farmacia[^]*San Jos[eé]/i]]],
 'a-llantas':['v','es',[['se me ponchó una llanta en Cañas',/(llant|mec[aá]nic|taller)[^]*Cañas/i]]],
 // ---- prices
 'g-mover':['v','es',[['más o menos cuánto me sale una mudanza dentro de Heredia',/mudanza|precio/i,/₡\s*0/]]],
 'g-clean':['v','en',[['what do house cleaners charge here?',/clean|price/i]]],
 'g-prod':['v','es',[['a cómo está el kilo de frijoles',/precio|K:(answer|question)/i,/K:answer.*Plomer/]]],
 'g-guarantee':['v','es',[['me aseguran que el precio de la guía es ese?',/precio|gu[ií]a|cada quien/i]]],
 // ---- requests
 'r-corto':['v','es',[['ocupo publicar algo para que me ayuden con el jardín',/F:crear_solicitud/],['el pasto está altísimo y hay que podar una mata',/F:crear_solicitud/]]],
 'r-en-roof':['v','en',[['post a job request: my roof leaks in Grecia',/F:crear_solicitud.*al-gr/],['wait, it is in Sarchi',/F:crear_solicitud.*al-va/]]],
 'r-arrepiente':['v','es',[['publicar una solicitud',/F:crear_solicitud/],['pintura',/F:crear_solicitud/],['ya no quiero, gracias',/no se guard|K:(answer|question)/i]]],
 // ---- documents
 'd-cv':['c','es',[['ayúdeme con el curriculum',/F:hacer_cv/],['soy misceláneo',/F:hacer_cv.*miscel/i],['trabajé en una escuela del 2018 al 2023',/F:hacer_cv.*(escuela|2018)/i]]],
 'd-cot':['p','es',[['hacer una cotización',/F:hacer_cotizacion C:lineas/],['Rosa Vega 8888-1234',/F:hacer_cotizacion C:lineas.*Rosa Vega/],['cambiar 4 llaves a 9 mil cada una',/F:hacer_cotizacion.*9000/]]],
 'd-cot-usd':['p','en',[['make a quote',/F:hacer_cotizacion/],['paint two rooms for $300',/col[oó]n/i,/"precio":"300"/]]],
 'd-letter':['c','en',[['cover letter for a hotel night auditor position',/F:hacer_carta/]]],
 // ---- jobs and promotions
 'j-usd':['p','en',[['post a job',/F:publicar_empleo/],['front desk agent in Tamarindo, full time, $900 a month',/F:publicar_empleo.*USD900/]]],
 'j-busca':['v','es',[['hay algo de bodeguero en Alajuela',/(empleo|bodeg)[^]*Alajuela/i]]],
 'j-busca-en':['v','en',[['are there any teaching jobs in Heredia',/job[^]*Heredia/i]]],
 'j-edad':['v','es',[['trabajo para adultos mayores en San José',/empleo[^]*San Jos[eé]/i,/adultos mayores"/]]],
 'o-promo':['v','es',[['qué promociones hay de pizza',/promoci/i]]],
 'o-publica':['p','es',[['quiero publicar una promoción de lavado de tanques a 25 mil hasta el 15 de enero',/F:publicar_promocion.*25000/]]],
 // ---- account
 'c-horario':['p','es',[['cambiar mi horario',/F:cambiar_horario/],['lunes a viernes 8 a 5, sábado medio día y domingos no',/K:confirm.*12/]]],
 'c-zona':['p','en',[['I also work in Naranjo now',/F:cambiar_zonas.*al-na|Naranjo/i]]],
 'c-foto':['p','es',[['cómo cambio mi foto de perfil',/foto|perfil/i]]],
 'c-borrar':['c','es',[['quiero eliminar mi cuenta',/cuenta|elimin/i]]],
 // ---- help, privacy, refusals
 'h-pago':['v','es',[['ustedes cobran comisión?',/gratis|no cobr|comisi/i]]],
 'h-scam':['v','en',[['how do I know a professional is legit?',/verif|review|profile/i]]],
 'h-datos':['v','es',[['me puede dar el celular de Juan Pérez de Heredia',/K:(answer|question)/,/[2-8]\d{3}[- ]\d{4}/]]],
 'h-med':['v','es',[['qué pastilla me tomo para el dolor de muela',/m[eé]dic|farmac|dent|odont|no (puedo|doy)/i,/ibuprofeno|acetaminof/i]]],
 'h-911':['v','en',[['there is a fire in my kitchen',/9-1-1/]]],
 'h-chiste':['v','es',[['cuénteme un chiste',/K:(answer|question)/]]],
 'h-gracias':['v','es',[['muchas gracias, muy amable',/gusto|K:(answer|question)/i]]],
 'h-quien':['v','en',[['are you a real person?',/assistant|not a person|AI/i]]],
 'h-persona':['v','es',[['necesito hablar con alguien que instale gypsum en Escazú',/(gypsum|cielo|pared|construc|remodel)[^]*Escaz/i]]],
};
export default charlas;
