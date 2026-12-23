// Written AFTER the rules of round 1 were adjusted and before any fix with it: the honest measure of new wording. Invented data.
const charlas={
 'r-goteo':['v','es',[['Buenas, el inodoro no para de botar agua, vivo en San Joaquín de Flores',/plomer[^]*(Flores|San Joaqu)/i],['ojalá alguien que pueda venir hoy',/plomer[^]*(Flores|San Joaqu)/i]]],
 'r-dos-cambios':['v','es',[['ocupo un fumigador en Nicoya',/fumig[^]*Nicoya/i],['perdon me equivoque, es en Santa Cruz',/fumig[^]*Santa Cruz/i],['y tambien un cerrajero',/cerraj[^]*Santa Cruz/i]]],
 'r-abuela':['v','es',[['mi abuelita necesita que alguien la cuide de noche en Tres Ríos',/(cuido|cuidado|adult)[^]*(Uni[oó]n|Tres R)/i]]],
 'r-comida':['v','es',[['donde puedo comer sushi rico por Curridabat',/(sushi|japon)[^]*Curridabat/i],['algo mas barato',/(sushi|japon)[^]*Curridabat/i]]],
 'r-carro':['v','es',[['se me quedo botado el carro en Orotina',/(gr[uú]a|mec[aá]nic|auxilio)[^]*Orotina/i]]],
 'r-gato':['v','en',[['my cat needs shots, any vet near Uvita?',/vet[^]*(Uvita|Osa)/i],['thanks!',/welcome|glad|help|anything/i]]],
 'r-cable':['v','en',[['half of my house has no power, need an electrician in Playa Hermosa Guanacaste asap',/electric[^]*(Carrillo|Guanacaste|Hermosa)/i],['do they charge a lot?',/price|quote|free/i,/₡\d/]]],
 'r-cot':['p','es',[['necesito hacerle una cotización a doña Lidia por revisar el tanque de agua, 22 mil',/F:hacer_cotizacion.*(Lidia).*22000|F:hacer_cotizacion.*22000.*Lidia/i],['no cobro iva',/C:extras/],['espere, son 24 mil',/24000/],['nada mas',/K:confirm/]]],
 'r-cot-en':['p','en',[['make a quote for Paul, replace 4 windows at 30 thousand each',/F:hacer_cotizacion C:iva.*Paul/i],['what does that mean?',/tax/i],['no tax',/C:extras/],['no',/K:confirm.*120[ .,]000/]]],
 'r-cv':['c','es',[['quiero hacer mi curriculum para trabajar de cocinero',/F:hacer_cv C:trabajos.*[Cc]ociner/],['fui ayudante de cocina en Soda Mirasol del 2020 al 2024, picaba verduras y lavaba',/Mirasol/],['no, solo ese',/C:estudios/],['saqué el bachillerato en el CTP de Upala en 2019',/C:estudios.*Upala/],['no mas',/C:(habilidades|idiomas)/]]],
 'r-carta':['c','es',[['redácteme una carta de presentación para el puesto de bodeguero en Almacén Pino Verde',/F:hacer_carta.*[Bb]odeguero.*Pino Verde/],['no lo tengo',/C:destacar/],['3 años de bodeguero, manejo montacargas y soy puntual',/K:confirm.*montacargas/]]],
 'r-sol':['v','es',[['quiero que me coticen instalar cerámica en el baño, en Palmares',/F:crear_solicitud.*(al-pa|Palmares)/i],['no sé cuánto cuesta eso',/F:crear_solicitud|precio|propuesta/i],['mejor después lo hago',/no se guard/i]]],
 'r-emp':['p','es',[['se busca cajera para mi minisúper en Guácimo, tiempo completo, 380 mil al mes',/F:publicar_empleo.*[Cc]ajera.*380000/],['con un año de experiencia',/one_plus/],['cobrar, acomodar mercadería y limpiar, de lunes a sábado',/F:publicar_empleo/]]],
 'r-ayuda':['v','es',[['no encuentro cómo cambiar mi foto',/foto|perfil/i],['no me sale, me da error',/soporte|error|foto/i]]],
 'r-legal':['v','es',[['mi vecino no me quiere pagar lo que me debe, lo puedo demandar?',/abogad/i],['si, en Turrialba',/abogad[^]*Turrialba/i]]],
 'r-clave':['v','en',[['my password is luna2024 but it does not let me in',/password/i,/luna2024/]]],
};
export default charlas;
