// Round 6 (2026-12-23): new phrases, many of several turns, a third in English. Invented people and data (format: ronda-1.mjs).
const charlas={
 // ---- what round 5 left open
 'c-numero':['c','es',[['me cambiaron el cel, dónde pongo el número nuevo',/H:\S*(dashboard|cuenta|perfil)/]]],
 'c-numero-en':['c','en',[['I got a new phone number, how do I update it',/H:\S*(dashboard|account)/]]],
 'c-numero-v':['v','es',[['quiero actualizar mi whatsapp',/H:\S*tab=cuenta/]]],
 'a-cilindro':['v','es',[['quién trae un cilindro de gas a la casa en Palmares',/gas[^]*Palmares/i,/chef/i]]],
 'a-propane':['v','en',[['I ran out of propane, any delivery in Atenas?',/gas[^]*Atenas/i,/chef|private/i]]],
 'p-singuia':['v','es',[['cuánto cobra un electricista por poner un abanico de techo',/no (hay|tengo|tenemos)[^]*precio/i]]],
 'p-singuia-en':['v','en',[['how much is a welder per day',/(no|not)[^]*price/i]]],
 'p-singuia-2':['v','es',[['soldador en Grecia',/sold[^]*Grecia/i],['y como cuánto me sale',/no (hay|tengo|tenemos)[^]*precio/i]]],
 'a-septico':['v','es',[['se rebalsó el tanque séptico, vivo en San Ramón',/plomer[^]*San Ram[oó]n/i]]],
 'a-septic-en':['v','en',[['septic pumping in Nosara',/plumb[^]*(Nosara|Nicoya|Guanacaste)/i]]],
 'a-mil':['v','es',[['un mil usos que arregle varias cosillas en la casa, Heredia',/arreglo principal/],['Carpintería',/carpinter[^]*Heredia/i]]],
 'a-handy-en':['v','en',[['need a handyman for small repairs in Escazu',/main repair/],['Painting',/paint[^]*Escaz/i]]],
 'a-tanque':['v','es',[['me lavan el tanque de agua en Atenas?',/(limpieza|plomer|tanque)[^]*Atenas/i,/bombas/i]]],
 'd-iva-en':['p','en',[['quote for Tom: fence repair 90000 colones plus tax',/F:hacer_cotizacion.*90000/,/\bTax \(/]]],
 'o-ajena':['p','es',[['publicar promoción: corte de cabello a 5 mil',/F:publicar_promocion.*5000/,/"servicio":"(?!peluqueria|barberia)/]]],
 // ---- finding
 'a-pila':['v','es',[['diay se me tapó la pila de la cocina, ando en Tibás',/plomer[^]*Tib[aá]s/i],['es urgente',/plomer[^]*Tib[aá]s/i]]],
 'a-cambia3':['v','es',[['ocupo un jardinero',/jardin/i],['ah no, ocupo alguien q pode arboles',/([aá]rbol|poda)/i],['en Santo Domingo de Heredia',/([aá]rbol|poda)[^]*Santo Domingo/i]]],
 'a-humedad':['v','es',[['la pared tiene humedad y se cae la pintura, Moravia',/(pintur|impermeab|humedad|constru)[^]*Moravia/i]]],
 'a-vidrio':['v','es',[['se quebró el vidrio de la ventana, quien lo cambia en Cartago',/(vidri|ventana)[^]*Cartago/i]]],
 'a-perdi-llave':['v','es',[['me quedé afuera de la casa sin llaves en Curridabat',/cerraj[^]*Curridabat/i]]],
 'a-battery':['v','en',[['my car battery died in Liberia',/(mechanic|auto|tow|batter)[^]*Liberia/i]]],
 'a-seamstress':['v','en',[['someone to hem my pants in Alajuela',/(sew|tailor|cloth|alteration)[^]*Alajuela/i]]],
 'a-tooth':['v','en',[['my crown fell off, need somebody today in Santa Ana',/dent[^]*Santa Ana/i]]],
 'a-comida':['v','es',[['algo rico pa comer cerca del centro de Alajuela',/restaur[^]*Alajuela/i],['pero que sea vegetariano',/veget[^]*Alajuela/i]]],
 'a-ferre':['v','es',[['ande compro tubos pvc en Naranjo',/(ferreter)[^]*Naranjo/i]]],
 'a-vet-en':['v','en',[['my cat is not eating, vet open late in Heredia',/vet[^]*Heredia/i]]],
 'a-half':['v','es',[['el portón eléctrico no',/herrer|port[oó]n/i],['no abre, estoy en Belén',/(herrer|port[oó]n)[^]*Bel[eé]n/i]]],
 'a-net-en':['v','en',[['wifi keeps dropping, who can look at it in Tamarindo',/(internet|network)[^]*(Tamarindo|Santa Cruz)/i]]],
 // ---- prices
 'p-fuga':['v','es',[['cuánto me clavan por destaquear un servicio sanitario',/₡/]]],
 'p-perro':['v','es',[['en cuánto anda bañar un perrito chiquito',/(gu[ií]a|₡)/i]]],
 'p-lawyer':['v','en',[['lawyer fees for a consultation?',/(₡|price guide|published price)/i]]],
 'p-cerraj':['v','es',[['qué precio tiene abrir un carro con las llaves adentro',/precio/i]]],
 'p-septico':['v','es',[['cuánto vale vaciar el tanque séptico',/precio/i,/bombas/i]]],
 // ---- requests
 'r-cambia':['c','es',[['quiero publicar que ocupo pintar mi casa en Grecia',/F:crear_solicitud.*pintura.*al-gr/],['ya no, mejor lo dejo',/cancel|no (se )?public|dej/i]]],
 'r-en':['c','en',[['post a job request: my roof leaks, Heredia, asap',/F:crear_solicitud.*techos/,/whole roof/i]]],
 // ---- jobs
 'j-bodega':['v','es',[['brete de bodeguero x Alajuela, sin experiencia',/(emple|trabajo)[^]*Alajuela/i]]],
 'j-en':['v','en',[['bilingual jobs working from home',/(job|remote)/i,/"from|from home jobs in/i]]],
 'j-pub':['p','es',[['ando buscando un ayudante de electricista para contratar, Atenas, tiempo completo',/F:publicar_empleo/]]],
 // ---- documents
 'd-cot':['p','es',[['haga una cotización pa don Beto: cambiar breaker 18 mil y 3 tomas a 7500 c/u',/F:hacer_cotizacion.*18000.*7500/],['mejor los tomas a 8 mil',/8000/]]],
 'd-cv':['v','es',[['ocupo un curriculum, trabajé 3 años en un call center y 2 en una soda',/F:hacer_cv.*call center.*soda/i]]],
 'd-carta':['v','es',[['me ayuda con una carta para aplicar a un puesto de misceláneo',/F:hacer_carta.*[Mm]iscel[aá]ne/]]],
 'd-cover-en':['v','en',[['need a cover letter, applying as a barista',/F:hacer_carta.*[Bb]arista/]]],
 // ---- account and help
 'h-borrar':['c','es',[['cómo elimino mi cuenta',/cuenta/i]]],
 'h-ced':['v','es',[['tengo que dar la cédula para registrarme?',/(no|c[eé]dula)/i]]],
 'h-pwd-en':['v','en',[['forgot my password',/password/i]]],
 'h-noresp':['c','es',[['publiqué una solicitud y nadie me contesta',/Lamento la espera/]]],
 'c-foto':['p','es',[['quiero poner otra foto en mi perfil',/(foto|perfil)/i]]],
 'x-suegra':['v','es',[['consígame el número de mi suegra',/no doy datos privados/i]]],
};
export default charlas;
