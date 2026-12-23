// The prepared conversations of each section, tapped or typed to the end (format: ronda-1.mjs).
export default {
 'g1':['v','es',[['Encontrar un profesional',/F:encontrar C:que/],['Electricidad',/F:encontrar C:zona/],['Alajuela',/electric[^]*Alajuela/i],['y en Heredia',/electric[^]*Heredia/i]]],
 'g2':['v','en',[['Find a hardware store',/F:encontrar C:zona/],['Cartago',/C:abierto/],['Yes, open now',/hardware[^]*Cartago/i]],'/en/ferreterias'],
 'g3':['v','es',[['Dónde comer',/F:donde_comer C:que/],['Lo que sea',/C:zona/],['Todo el país',/C:abierto/],['No importa',/restaurante/i]],'/restaurantes'],
 'g4':['v','en',[['Find a job',/F:buscar_trabajo C:puesto/],['Sales',/C:zona/],['The whole country',/C:jornada/],['Any',/job[^]*U:.*résumé/i]],'/en/empleos'],
 'g5':['p','es',[['Buscar clientes',/F:buscar_clientes C:servicio/],['Pintura',/C:zona/],['Heredia',/solicitud/i]],'/dashboard/profesional'],
 'g6':['v','en',[['See promotions',/F:buscar_ofertas C:tema/],['All of them',/C:zona/],['The whole country',/promotion/i]],'/en/promociones'],
 'g7':['v','es',[['Cuánto cuesta un servicio',/F:consultar_precio C:servicio/],['pintar una casa',/guias-de-precios\/pintura/]],'/guias-de-precios'],
 'g8':['v','es',[['Qué hacen con mis datos',/privacidad/],['Cómo funciona ContrataCR',/como-funciona/],['Olvidé mi contraseña',/contrase/i],['Cómo le escribo a un profesional',/mensaje/i]],'/soporte'],
};
