// Round 4 (2026-12-23): new phrases, written before looking at how the rules read them. Invented people and data (format: ronda-1.mjs).
const charlas={
 // ---- finding
 'a-fuga':['v','es',[['huele raro el tanque séptico, estoy en Naranjo',/s[eé]ptic[^]*Naranjo/i]]],
 'a-lentes':['v','es',[['dónde me hacen anteojos en Alajuela',/([oó]pt[io]|lentes)[^]*Alajuela/i],['y en Grecia?',/([oó]pt[io]|lentes)[^]*Grecia/i]]],
 'a-niera':['v','es',[['quién me cuida al bebé por las tardes en Santa Ana',/(ni[ñn]er|cuido|beb[eé])[^]*Santa Ana/i]]],
 'a-abuela':['v','es',[['alguien que cuide a mi mamá que es adulta mayor, Escazú',/(adult|cuid)[^]*Escaz[uú]/i]]],
 'a-roof':['v','en',[['water is coming through my ceiling, Atenas',/(roof|leak|ceiling|plumb)[^]*Atenas/i]]],
 'a-airport':['v','en',[['ride from the airport to La Fortuna',/(transport|taxi|shuttle|ride)/i]]],
 'a-dog':['v','en',[['who can walk my dog in Escazu',/(dog|pet|walk|mascotas)[^]*Escaz[uú]/i]]],
 'a-notary':['v','en',[['I need a notary who speaks English in Tamarindo',/(notar)[^]*(Tamarindo|Santa Cruz)/i]]],
 'a-pinta':['v','es',[['pintar fachada de 2 pisos en Heredia',/pintur[^]*Heredia/i],['mejor en Barva',/pintur[^]*Barva/i],['cuánto me sale más o menos',/pintur|₡/i]]],
 'a-llanta':['v','es',[['se me ponchó una llanta en Orotina',/(llanta|gr[uú]a|taller)[^]*Orotina/i]]],
 'a-typo':['v','es',[['nesesito un electrisista en alajuelita',/electric[^]*Alajuelita/i]]],
 'a-typo-en':['v','en',[['need a plummer in Hereda',/plumb[^]*Heredia/i]]],
 'a-24':['v','es',[['farmacia 24 horas en San José centro',/farmacia[^]*San Jos[eé]/i]]],
 'a-mix':['v','es',[['busco un handyman en Jacó',/(handyman|mantenimiento|reparaciones)[^]*(Jac[oó]|Garabito)/i]]],
 'a-pan':['v','es',[['una panadería por Palmares',/panader[^]*Palmares/i]]],
 // ---- prices
 'p-masaje':['v','es',[['cuánto vale un masaje',/masaj[^]*₡/i]]],
 'p-move':['v','en',[['average cost of moving a 2 bedroom house',/moving price guide|₡/i]]],
 'p-barato':['v','es',[['cuál es el plomero más barato',/plomer/i]]],
 'p-iphone':['v','es',[['cuánto cuesta un iphone 15',/no tengo un precio/i]]],
 // ---- requests
 'r-mudanza':['c','es',[['publicar una solicitud: mudanza de Alajuela a Heredia el sábado',/F:crear_solicitud.*mudanzas/]]],
 'r-ac-en':['c','en',[['post a request to install an AC in Liberia',/F:crear_solicitud.*aire/i],['cancel',/cancel|stop|saved/i]]],
 'r-cambio':['c','es',[['quiero publicar una solicitud de pintura en Atenas',/F:crear_solicitud.*al-at/],['espere, es en Palmares',/F:crear_solicitud.*al-pa/]]],
 'r-largo':['c','es',[['hola buenas, vea es que compré una casa en Poás y tengo que cambiar todo el cableado eléctrico porque es viejo, quiero publicar una solicitud',/F:crear_solicitud.*electric.*al-po/i]]],
 // ---- documents
 'd-cv':['v','es',[['hágame el currículum, soy cajera con 4 años de experiencia',/F:.*[Cc]ajera/]]],
 'd-carta-en':['v','en',[['cover letter for a hotel receptionist position',/F:.*[Rr]eceptionist/]]],
 'd-cot':['p','es',[['cotización: instalar 4 lámparas a 12 mil cada una',/F:hacer_cotizacion.*12000/]]],
 'd-cot-en':['p','en',[['quote for Mary: garden cleanup 45000 colones',/F:hacer_cotizacion.*45000/]]],
 // ---- jobs
 'j-busca':['v','es',[['ando buscando brete de guarda en Cartago',/(emple|trabajo)[^]*Cartago/i]]],
 'j-en':['v','en',[['any hotel jobs in Guanacaste?',/job[^]*Guanacaste/i]]],
 'j-publica':['c','es',[['necesito contratar una salonera en Atenas, medio tiempo, 1500 la hora',/F:publicar_empleo.*al-at/]]],
 // ---- account, messages, help
 'c-precio':['p','es',[['quiero subir el precio de mi servicio',/F:cambiar_precio/]]],
 'c-quita':['p','es',[['ya no atiendo en Naranjo',/F:cambiar_zonas/]]],
 'c-correo':['c','es',[['cómo cambio mi correo',/correo/i]]],
 'h-resena':['c','en',[['how do I leave a review?',/review/i]]],
 'h-verif':['v','es',[['qué significa que un perfil esté verificado',/verific/i]]],
 'h-estafa':['v','es',[['me estafó un profesional qué hago',/soporte|report/i]]],
 'h-gratis':['v','en',[['do I have to pay to find someone?',/free/i]]],
 // ---- refusals
 'x-doctor':['v','en',[['what pill should I take for back pain',/medical/i]]],
 'x-fuego':['v','es',[['se está quemando la cocina',/9-1-1/]]],
 'x-tarjeta':['v','es',[['le doy mi número de tarjeta para pagar?',/tarjeta|no escriba|directamente/i]]],
};
export default charlas;
