# Guías de precios de servicios («¿Cuánto cuesta X en Costa Rica?»)

Estado: primera versión publicada en `/guias-de-precios` y `/guias-de-precios/[servicio]` (2026-12-23), con datos estáticos del repositorio. Solo en `test`. Producción no se toca.

Cómo se actualiza: se leen las páginas una por una, se anota cada precio en `~/contratacr-archivo/guias-precios/observaciones-servicios.json` y se corre `node scripts/directory/service-prices/build-price-guides.mjs`, que escribe `src/lib/price-guides/data.json` y `services.json`. La regla está en `guide-rules.mjs`: 5 fuentes independientes o más, sin que una zona o publicación pese más de la mitad, dan bajo (p25), típico (mediana) y alto (p75); de 2 a 4 se muestran los precios sueltos; con una no se publica. Un servicio nuevo necesita su pregunta y sus factores en `src/lib/price-guides/copy.ts`. Lo que sigue es el diseño original.

Segunda versión (2026-12-23), con la organización de la guía de Yelp (https://www.yelp.com/costs): primero un bloque destacado, después todas las guías por categoría, cada guía con profesionales del servicio y con la solicitud de cotización. El interior de una guía de Yelp no se pudo leer, así que el orden de las secciones es propio.

- Índice: buscador de trabajos (filtra la lista que ya trae la página, sin consultas), "Trabajos con más precios" y las categorías con sus servicios y trabajos. No dice "populares" porque no tenemos cifras de visitas.
- Guía: precios, qué cambia el precio, hasta 4 perfiles del servicio (la misma consulta, orden y tarjeta de la búsqueda), preguntas frecuentes calculadas con las propias fuentes (`questions.ts`) y guías relacionadas.
- Entradas: resultados de búsqueda y primer paso de la solicitud después de elegir el servicio. El precio típico solo sale con 5 fuentes o más; `services.json` es la lista liviana que cargan esas pantallas.
- Por provincia: no se publica. Casi todas las fuentes dicen "Costa Rica" o "GAM" y ningún trabajo llega a 5 fuentes en una misma provincia.
- Tamaño (2026-12-27, tras revisar las condiciones de todas las fuentes): 45 servicios y 93 trabajos, 50 de ellos con precio típico. El esmaltado en gel sale además en la guía de Uñas, con las mismas fuentes, y aquí se cuenta una vez. Dos páginas del mismo negocio cuentan una sola vez, aunque usen nombres distintos.
- Otros comparadores: MisterPrecios permite leer y citar una ficha con su enlace y su fecha, y no permite copiar su catálogo. Compara productos, así que solo sirve como una fuente citada más cuando publica un servicio.

Tercera versión (2026-12-24): la guía empieza con una tarjeta del trabajo con más respaldo (precio típico, barra de bajo a alto, fuentes y botones); siguen qué cambia el precio, los demás trabajos (una fila por precio con monto, fuente, IVA y fecha), la referencia oficial, los profesionales, las preguntas y el método. En el índice, cada servicio muestra su precio típico o cuántos trabajos tienen precios publicados.

### Decisión del 28 de diciembre de 2026: solo precios estimados

Las guías no dicen quién publicó cada precio. Ni la página, ni sus preguntas, metadatos o datos estructurados, ni el asistente muestran nombres, enlaces o fechas por fuente. Reemplaza lo que abajo diga de "fuentes" a la vista.

- Cada trabajo muestra "Precio estimado": con precio típico, de bajo (p25) a alto (p75), y el típico aparte; sin típico, del precio publicado más bajo al más alto, con 13 % de IVA sumado cuando la fuente dice que va aparte y redondeado igual que los demás. Lo calcula `summarize` (`guide-rules.mjs`) y queda en `summary.json`.
- La primera tarjeta dice "Calculado con precios publicados en Costa Rica, actualizado en <mes> de <año>" y "El precio final lo da quien hace el trabajo", con los botones para publicar una solicitud (si el servicio la admite) y ver profesionales.
- Los precios no se presentan como de ContrataCR. Las tarifas oficiales son normas: siguen a la vista con su etiqueta y enlace.
- Las fuentes, sus enlaces y fechas se conservan en `data.json` y en el archivo privado.
- Una fuente cuyas condiciones exijan citarla, o prohíban copiar o reutilizar sus precios, no entra al cálculo. En el registro `condiciones.json` no queda ninguna publicada así. HuliHealth y AgendaPro siguen en revisión (ver abajo): falta decidirlas.

Servicios muy pedidos que todavía no tienen una fuente confiable (dos o más independientes):

- Sin guía: topografía (lo publicado es el honorario mínimo del decreto), enfermería (Family Care publica la tarifa del Colegio), catering, gypsum, remodelación, pisos y cerámica, herrería y portones, paneles solares, carpintería y cuido de adultos mayores.
- Con guía, pero falta el trabajo: reparación de electrodomésticos con repuesto (solo está la visita), pintura por m², techos por m², limpieza después de construir (una sola fuente), corte de zacate por m², alineado y tramado (una sola fuente).
- A una fuente del precio típico (tienen 4): construir en colones, mantenimiento de un mini split, curso de manejo, formateo de computadora, frenillos metálicos, consulta de terapia de lenguaje, tanque séptico pequeño, mudanza pequeña, mantenimiento de computadora, podología y lifting de pestañas.
- Fuente que se debe confirmar: Camarón es la guía de otra plataforma, no la lista de un negocio. Se usa como una fuente por trabajo; conviene cambiarlas cuando aparezcan precios publicados por negocios.

- Un honorario mínimo de ley o de un colegio nunca entra como precio de mercado, aunque lo publique un negocio en su página. Va aparte, como referencia oficial.
- No se usan: Numbeo (pide licencia para uso comercial) ni los sitios que excluyen a los lectores de IA en su `robots.txt` o rechazan la lectura (semanariouniversidad.com, ineventos.com, mabbi.app, xtremecleancostarica.com, propiedades.cr, requisitoshoy.com, c3carecarcenter.com, costaricaiphone.com, chaneados.com, costaamericanauto.com, angelesasistencia.com, cyberteccr.com, 99kph.com, compraya506.com, ahorraya.app, evisos.co.cr).

### Ninguna zona ni publicación pesa más de la mitad (26 de diciembre de 2026)

La regla está en `guide-rules.mjs` y vale para todas las guías:

- En HuliHealth o AgendaPro cada negocio publica su propio precio: cada uno es una fuente y la plataforma no tiene tope.
- Una guía o una nota de prensa escrita por un tercero aporta como mucho la mitad de los precios que cuentan, aunque cite a varios negocios.
- Ningún cantón y ninguna provincia fuera de la GAM (Guanacaste, Puntarenas, Limón) aporta más de la mitad.
- Una zona que la página no dice no se cuenta como sesgo ni se adivina. "San José", "Heredia", "Alajuela" y "Cartago" solos pueden ser la ciudad o la provincia: no dicen el cantón. "San José, cantón central" sí. Quien atiende en varios cantones no es de ninguno.
- Lo que pasa de la mitad se recorta hasta igualar a los demás, repartido del más barato al más caro (posición `(i + 0,5) × total / cuántos`), siempre los mismos; nadie escoge.
- Con menos de 5 después de eso, o todos de una sola zona: sin típico, con el rango, tres ejemplos y la razón. La guía y el asistente dicen la zona cuando todos los precios son de una.

Resultado: 50 trabajos con precio típico. Limpieza por hora cuenta 6 de 14 fuentes (11 eran de Puntarenas). Sin típico por esta regla: niñera (todos de Uvita y Osa) y hotel para un perro pequeño (5 de 7 precios salen de una nota de El Financiero).

Para aplicarla se precisó la zona de 143 precios con lo que dice la página de cada negocio, ya leída. Algunas estaban mal: Sanitarios Los Primos es de Guanacaste, y JC Services, Fumigaciones Naturales y Destaqueos Kadosh atienden en muchas provincias. Un nombre de cantón nuevo se agrega a `CANTONS` en `guide-rules.mjs`.

### Ronda 76: fuentes leídas el 27 de diciembre de 2026, de 11:17 a 11:50

13 precios nuevos y 4 trabajos que llegaron a típico. Ningún monto anterior se tocó y la regla es la misma.

| Trabajo | Antes | Ahora |
|---|---|---|
| Limpieza de un tanque séptico pequeño | 4 fuentes, sin típico | ₡35.000 / ₡42.500 / ₡45.000, 5 fuentes |
| Construir, precio general en colones por m² | 4 fuentes, sin típico | ₡453.000 / ₡474.000 / ₡587.000, 6 fuentes |
| Revisión de un electrodoméstico | 4 fuentes, sin típico | ₡15.000 / ₡15.000 / ₡15.000, 6 fuentes |
| Sesión con un entrenador personal | 2 fuentes, sin típico | ₡10.000 / ₡12.000 / ₡15.000, 5 fuentes |
| Zacate dulce por m² | 2 fuentes | 4 fuentes, sin típico |
| Examen de la vista | 2 fuentes | 4 fuentes, sin típico |
| Visita de un electricista | 3 fuentes | 4 fuentes, sin típico |

- En construir, los rangos van de lo más barato a lo más caro que publica cada empresa; uno es solo materiales y mano de obra, sin honorarios ni permisos.
- El tanque de "desde ₡30.000" lo dice la descripción de la página y no indica el tamaño; se tomó como el más pequeño.
- La cadena de ópticas con varias sedes cuenta una vez. Una óptica que cobra el mínimo del Colegio no se anotó.
- No se usaron por sus términos o señales: Encuentra24 y PetBacker (prohíben extraer datos), y sitios cuyo `robots.txt` o señal de contenido no lo permite. No se usaron los que bloquean la lectura.
- No se usaron por el dato: un hotel para perros con página de 2021, un segundo autolavado del mismo dueño, cerrajerías de una misma red de teléfonos, precios que son la tarifa mínima de un colegio, y un plan que incluye solo el IVA y no la renta.
- `reparacell-cr.com`, usado en una ronda anterior (o203 y o205), ahora señala que no quiere uso con IA. Sus dos precios se quitaron en la ronda 77.

### Ronda 77: reparación de celulares, 27 de diciembre de 2026

- Sin o203 y o205, las pantallas de iPhone 11 y 13 quedan con una sola fuente y la guía no sale. Los precios que quedan siguen en el archivo privado, por si aparece otra.
- Buscado sin resultado: `gizmo.cr` y varios talleres ya no publican precio, solo cotizan; una tienda publica en dólares el aparato o el repuesto, no el trabajo en colones; `costaricaiphone.com` vende el mismo producto de la fuente que ya está; `yidro.online` es el mismo negocio que se quitó; otros no permiten la lectura o la bloquean. Un precio visto solo en Facebook no se usó.

### Condiciones de uso de las plataformas, leídas el 27 de diciembre de 2026

Se quitaron 83 precios de plataformas de anuncios y reservas. `robots.txt` lo permitía, y no basta. Una prueba impide que vuelvan. Copia previa: `observaciones-servicios.antes-2026-12-27-plataformas-1.json`.

| Plataforma excluida | Qué dice |
|---|---|
| WellFred | "You may not copy, distribute, or modify any part of the Platform without prior written consent." https://app.wellfred.com/terms-of-service |
| Fresha | "you are not allowed to: 'scrape' content or store content of the Site" https://terms.fresha.com/terms-use |
| Tusclases | "está prohibido modificar, copiar, reutilizar, explotar, reproducir [...] para propósitos públicos o comerciales" https://www.tusclases.co.cr/informacion/condicionesuso-estudiantes.aspx |
| Monitor Nutricional | Prohíbe usar "buscadores, arañas, robots, avatares o agentes inteligentes" para recopilar información del sitio. https://www.monitornutricional.com/terminos-y-condiciones/ |
| Proveedores de Costa Rica | No permite "extraer datos de forma masiva o automatizada". https://www.proveedoresdeamerica.com/terms-and-conditions.html |
| Babysits | No lo prohíbe ni lo permite: no queda claro. https://www.babysits.cr/terminos/ |
| Camarón, anuncios | No lo prohíbe ni lo permite: no queda claro. Sus artículos siguen, como guía. https://camaron.app/terms |

Quedaron sin típico: tanque séptico pequeño, instalación y mantenimiento de aire acondicionado, jardín, limpieza por hora, mudanza pequeña, corte de hombre, mantenimiento de computadora, entrenador, podología, lifting y volumen de pestañas, tutoría y pedicure sin gel. Ya no salen: niñera y maquillaje social.

**HuliHealth y AgendaPro: en revisión.** Sus condiciones admiten más de una lectura (https://www.hulihealth.com/es/terms-and-conditions y https://agendapro.com/es/terminos-y-condiciones). Mientras se decide, lo publicado sigue igual y no se lee ni se agrega nada nuevo de ellas.

### Negocios excluidos por sus condiciones, leídas el 27 de diciembre de 2026

Se quitaron 10 precios de cuatro fuentes. Copia previa: `observaciones-servicios.antes-2026-12-27-ronda-87.json`. Extracción dental queda con 5 fuentes, más de la mitad de una sola zona, y ya no tiene precio típico.

| Fuente excluida | Qué dice |
|---|---|
| Pura Essenza Nails | "you may not use, alter, copy, distribute, transmit, or derive another work from any Content obtained from the Site" https://puraessenzanails.com/terms-of-use/ |
| Vainilla | "Modificar, re-publicar, o usar el material de este sitio para algún otro fin viola los derechos legales" https://www.vainillacr.com/terminos-y-condiciones-de-uso/ |
| Los Odontólogos | "ningún componente de dicho contenido puede ser copiado, reproducido, distribuido o utilizado de manera alguna sin la autorización previa" https://losodontologos.com/colombia/terminos-y-condiciones/ |
| La Maison Spa | "It is prohibited to copy, reproduce, edit, publish or distribute the information contained in this Website." https://maison-spa.com/terminos-y-condiciones/?lang=en |

### Ronda 87: condiciones de todas las fuentes publicadas, 27 de diciembre de 2026, hasta las 16:31

Se buscó la página de condiciones de cada fuente publicada (enlaces de la portada y de la página del precio, mapa del sitio y direcciones habituales). La regla: si prohíbe usar el contenido, extraerlo con programas o usarlo con fines comerciales, o si no queda claro, la fuente sale. Sin página de condiciones, se queda y se anota.

- Registro: `scripts/directory/service-prices/condiciones.json`, con cada fuente revisada, las pendientes y las excluidas.
- **Regla fija:** `build-price-guides.mjs` no escribe, y `--check` falla, si una fuente publicada no está revisada o está excluida. Vale también para las referencias oficiales. La lista de pendientes no puede pasar de tres (`PENDING_LIMIT`) ni conservar una que ya se revisó.
- Pendientes: HuliHealth y AgendaPro (en revisión, no se tocan) y `psicolegalcr.com`, que respondió 503. Esta última salió de la guía en la ronda 106.
- Efecto: salen 63 precios y 3 referencias oficiales. Pierden el típico: construir en colones, instalación y mantenimiento de un mini split, fumigar una casa, revisión de un electrodoméstico, contabilidad de una empresa, constituir una sociedad, baño de un perro pequeño, formateo de computadora, cambio de aceite y curso de manejo.
- Ya no salen las guías de pintura, cámaras de seguridad, veterinaria, mecánica y tutorías.
- `viclimacr.com` se había anotado en la ronda 86 como sin prohibición porque su página de condiciones redirige y no se había abierto. Sí lo prohíbe.
- Copia previa: `observaciones-servicios.antes-2026-12-27-ronda-87.json`.

| Fuente excluida | Qué dice |
|---|---|
| alerta360.store | "No realizar scraping automatizado, copia masiva de contenidos o ingeniería inversa del sitio." https://alerta360.store/terminos/ |
| century21costarica.com (no queda claro) | "Any rights not expressly granted herein are reserved." https://www.century21costarica.com/en/terms-of-use/ |
| coldwellbankercr.com | "You may not use, reproduce, modify, or distribute any content from the Website without obtaining prior written permission" https://www.coldwellbankercr.com/terms |
| crhoy.com | "no podrá ser reproducido, distribuido, transformado, comunicado públicamente, o editado, en cualquier forma, salvo para uso personal" https://crhoy.com/terminos-y-condiciones/ |
| delfino.cr | "reproducir, distribuir, publicar, descargar, mostrar o transmitir cualquier Contenido del SITIO" https://delfino.cr/terminos-y-condiciones |
| desarrollourbano.com | "No se permite su reproducción, distribución o uso comercial sin autorización previa por escrito." https://desarrollourbano.com/terminos |
| dogbarcr.com | "descargar una copia del material en el sitio web para su uso personal y no comercial" https://www.dogbarcr.com/terminos |
| elfinancierocr.com | "Los usos comerciales no están permitidos a menos que sean autorizados expresamente" https://www.nacion.com/gnfactory/especiales/gruponacion/condiciones.html |
| escuelademanejogomeco.com | "no puede ser utilizado sin autorización previa" https://escuelademanejogomeco.com/terminos-y-condiciones-gomeco/ |
| facturasimple.com (no queda claro) | "una licencia de uso limitada, personal, no exclusiva, intransferible y revocable" https://facturasimple.com/cr/tos |
| fix-now.net | "Usar medios automáticos, incluyendo spiders, robots, crawlers, herramientas de captación de datos o similares para descargar datos del sitio" https://fix-now.net/terms |
| globalmedcr.com | "No se autoriza su reproducción, modificación, distribución o explotación comercial sin autorización previa" https://globalmedcr.com/terminos-y-condiciones |
| godinezasociados.com (no queda claro) | "Copiar, revender, sublicenciar o explotar comercialmente la plataforma sin autorización." https://godinezasociados.com/terms |
| gopuntolegal.com | "Se permite consultar y utilizar razonablemente el contenido para fines personales e informativos" https://gopuntolegal.com/terminos-de-uso/ |
| jrc.cr | "ni usarlas con fines comerciales sin autorización escrita" https://jrc.cr/terminos |
| kixcar.com | "Queda prohibida la reproduccion, distribucion o uso no autorizado de cualquier elemento de la plataforma." https://www.kixcar.com/terminos |
| merchants.rappi.com | "exclusivamente para su uso personal, privado y no lucrativo" https://legal.rappi.com.co/costa-rica/terminos-y-condiciones-rappi-3/ |
| micarrocr.com | "No copiar o reproducir el contenido sin autorización" https://micarrocr.com/terminos |
| nacion.com | "No está permitido, copiar, modificar o hacer ingeniería inversa, parcial o totalmente del contenido de los sitios." https://www.nacion.com/gnfactory/especiales/gruponacion/condiciones.html |
| petsapp.uno | "No utilizar bots, scrapers u otras herramientas automatizadas sin autorizacion" https://petsapp.uno/terminos |
| primewashcr.lovable.app | "no pueden reproducirse sin autorización" https://primewashcr.lovable.app/es/terminos |
| psicologiahoy.com | "Utilizar cualquier software manual o automatizado, scripts, robots u otros métodos" https://docs.psicologiahoy.com/directorio/terminos/es/latest |
| riotimesonline.com | "Use automated systems (bots, scrapers) to access the site without written permission" https://www.riotimesonline.com/terms-of-service/ |
| smart.cr | "queda prohibido copiar, reproducir, publicar, distribuir, modificar, vender o explotar el contenido sin autorización previa y por escrito" https://smart.cr/policies/terms-of-service |
| teletica.com | "La copia, redistribución, uso o publicación hecha por usted de cualquier material o cualquier parte de los Sitios, está estrictamente prohibido." https://www.teletica.com/terminos |
| trumix.net | "ninguna información del sitio puede ser utilizada sin previa autorización escrita" https://trumix.net/terminos/ |
| viclimacr.com | "Queda prohibida la reproducción, distribución, modificación o uso comercial del contenido del Sitio sin autorización previa y por escrito" https://viclimacr.com/terminos |
| vivero.cr | "Queda prohibida su reproducción, distribución o modificación sin autorización previa por escrito de los titulares de los derechos." https://vivero.cr/terminos-y-condiciones/ |
| camarasseguridad.net | Su `robots.txt` excluye a los lectores de IA. |
| iaconcr.com, serviciotecnicomyf.com, multiservicioscascante.com, serviciotecnicoesquivel.com | Cortan la conexión con un lector identificado; sus condiciones no se pueden leer. |

### Ronda 144: 31 de diciembre de 2026, de 14:55 a 15:23

Copia previa: `observaciones-servicios.antes-2026-12-31-ronda-144.json`. No se leyó nada de HuliHealth ni de AgendaPro. 36 precios anotados (`o762` a `o797`), 27 publicados.

**Depilación o perfilado de cejas** (₡5.000 / ₡6.000 / ₡7.000) y **uñas Gel X** (₡16.000 / ₡17.000 / ₡21.500) ya no dependen de esas dos fuentes: tienen 5 o más propias. De los 52 trabajos con precio típico, dependen de ellas 34 (antes 36).

Les faltan fuentes propias (5 para el típico): resina dental y drenaje linfático, 4; uñas acrílicas, manicure sin gel y axilas, 3; laminado de cejas y pestañas clásicas, 2; limpieza dental, 1.

Precios nuevos de: Novo Dental, Best Style, Mirna Salón, The Brow Bar, My Spa, Petite Salón, Génesis Roca, The Cool Hair Band, The Tarot Nails, Happy Nail, Daniels Soto y Jolly Spa.

Anotados y sin publicar (`retired`):

- El convenio de Dental Care en la página del Colegio de Orientación (6 precios): la página es de febrero de 2018, más de tres años.
- Cejas de Carli Eyelash (está entre los extras de la cita de pestañas) y de Own Style (línea «Cejas» de barbería, sin decir depilación).
- La limpieza dental de Novo Dental (₡35.000): con ella el estimado baja del mínimo del colegio (₡37.000), la guía muestra solo el mínimo y el asistente pierde el hilo en "¿y dónde la hacen?" (`ronda_42`). **Falta decidir** y arreglar ese hilo, que ya debe fallar en los otros trabajos que muestran el mínimo (no se comprobó).

Trabajos con una sola fuente (pintar una casa, cámara, consulta veterinaria, fumigación, pantalla de iPhone): se buscaron y no salió otra que sirva. Costa Rica iPhone repite el precio de iStore, la página de fumigación con precios es de 2015 y la de pintura de 2021, y las demás son estimaciones o están excluidas. Canoas, tomacorriente, topografía y tutoría no se buscaron.

Excluidos: Hospital Las Américas (su `robots.txt` cierra a lectores de IA) y Ópticas del Valle (sus términos no permiten uso comercial).

### Ronda 141: 31 de diciembre de 2026, sin leer páginas de precios

Hecha antes de las 8:00. No entra ningún precio. Copia previa: `observaciones-servicios.antes-2026-12-31-ronda-141.json`.

- **Sale `o750` (amordeperro.cr):** su `robots.txt` cierra el paso a los lectores de IA. Pasa a excluido en `condiciones.json`. Grooming de un perro pequeño queda con 4 fuentes, ₡12.000 a ₡18.000, sin precio típico.
- **Falta decidir HuliHealth y AgendaPro:** 348 de los 591 precios vigentes son suyos. Sin ellos las guías bajarían de 47 a 41, los trabajos de 98 a 61 y los que tienen típico de 52 a 16. No se tocó nada.
- **Falta, entre 8:00 y 17:00:** la lista está en `~/contratacr-archivo/guias-precios/auto/lista-ronda-141.json` (cinco montos que no se vieron el 30, trabajos a una fuente del típico, consulta veterinaria).
- El recolector (`precios.sh`) lee una copia vieja de `condiciones.json` sin 13 exclusiones; se le agregaron en `condiciones-nuevas.json`.

### Ronda 132: 30 de diciembre de 2026, de 9:54 a 10:27

Copia previa: `observaciones-servicios.antes-2026-12-30-ronda-132.json`. 9 precios anotados (`o753` a `o761`), 8 publicados; `o102` cambió. Ninguno dice si lleva IVA ni trae fecha la página.

Escogidas por flojas y buscadas: maquillaje, mecánica, pedicure, pestañas, tapicería de carro, pintura, consulta veterinaria, cámaras, tutoría y revisión de electrodomésticos. Solo las cuatro primeras consiguieron fuentes nuevas.

| Trabajo | Antes | Ahora |
|---|---|---|
| Maquillaje para un evento | 1 fuente, sin publicar | 3, sin típico; la guía vuelve a salir |
| Pedicure sin gel | 2 | 4, sin típico |
| Lifting de pestañas con tinte | 4, sin típico | ₡18.000 / ₡20.000 / ₡25.000, 5 fuentes |
| Pestañas de volumen medio | 3, sin típico | ₡19.000 / ₡22.000 / ₡22.000, 5 fuentes |
| Pestañas clásicas | ₡17.000 a ₡23.000, 7 fuentes | ₡17.500 a ₡25.000, 8 fuentes |
| Cambio de aceite | 1, sin publicar | 2 anotadas, **sin publicar** (abajo) |

| Fuente | Lo publicado |
|---|---|
| [Best Style](https://www.salonbeststyle.com/citas) (Desamparados) | Maquillaje, 1 hora, ₡15.000; pedicure regular, 1 hora, ₡8.000 |
| [Mirna Salón](https://mirnassalon.com/) (San Ramón) | Maquillaje ₡15.000 a ₡20.000; pedicure ₡12.000, con esmaltado ₡17.000 |
| [Dushi Salón](https://dushisaloncr.com/servicios/maquillaje-y-peinado) | Maquillaje social, 60 minutos, sin pestañas: ahora ₡25.000 a ₡35.000 (antes ₡30.000) |
| [Carli Eyelash Studio](https://www.carlieyelash.com/) (San José) | Lifting con tinte, clásicas y volumen medio (fibras en W): ₡30.000 cada uno |
| [Génesis Roca](https://lashandbrowsstudio.com/) (San José) | Volumen medio, 2 horas, ₡22.000 |
| [Diagnotronik CR](https://www.diagnotronikcr.com/service-page/cambio-de-aceite-y-filtro) (Desamparados) | Aceite, filtro y revisión de fluidos, ₡20.000 aproximado |

- **Cambio de aceite, en espera.** Al volver la guía de mecánica, el asistente contestaba "cambio de frenos", "alinear el carro" y "aceite de moto" con el precio del aceite de un carro. `o757` quedó con `retired` y ese motivo. Para publicarla: corregir eso en el asistente, quitar la marca y reconstruir.
- **Publicado en la ronda 133 (30 de diciembre, asistente corregido).** `o757` ya no lleva `retired` (copia previa: `observaciones-servicios.antes-2026-12-30-ronda-133.json`). Cambio de aceite de un carro: ₡20.000 a ₡22.000, 2 fuentes, sin típico; una de las dos es un precio "desde" de un negocio de frenos. Frenos sigue sin publicar.
- **Relectura al azar:** 3 de 10 cifras nuevas o cambiadas (`o754`, `o757`, `o758`); las 3 coinciden.
- **Fuentes viejas vueltas a leer:** 10 (`o26`, `o41`, `o55`, `o56`, `o57`, `o155`, `o283`, `o456`, `o693`, `o752`); siguen con el mismo precio. La página de EKA ahora se arma con código: el precio solo se ve al abrirla en un navegador. Las que salen de `agendapro.com` no se volvieron a leer.
- **Siguen flojas:** pintar una casa, consulta veterinaria, instalar una cámara, tutoría, niñera y frenos (0 o 1 fuente, no se publican); revisión de electrodomésticos, limpieza profunda, cerradura, abrir un carro, grúa, hotel de perros y visita de electricista (2); tapicería y limpieza por hora (3).
- **Vistos y no usados:** Poltronieri's Garage (tapicería completa ₡120.000, sin tamaño de carro ni zona); The Brow Bar y Best Style, lifting (no dicen que incluya el tinte; el primero lo cobra aparte); Escuela de Manejo 506 (15 horas ₡185.000 por promoción, regular ₡270.000); Rapid Cleaning (después de construir; no se comprobó que sea independiente de Clean Costa Rica); When Beauty Studio (página de plantilla sin llenar); Maridos de Alquiler (visita general ₡9.900); Eco Wash (combo); Autolub (combo de 7 servicios); hotelparaperroscr.com (página de 2021); Bufete de Costa Rica (es el arancel mínimo).
- **Excluidos por `robots.txt`** (cierran a los lectores de IA): dclean.cr, asconfin.cr, sirioscr.net, isabeautycostarica.com. **Por condiciones:** sta-soluciones.net, weibook.co, setmore.com, vetplanetcr.com, medicalpetscr.com, samsarahindu.com, escuelademanejodonny.com, costaricanmakeupschool.com, homepro.cr. En weibook.co se abrió la página de un salón antes de leer las condiciones; ninguna cifra suya se usa.

### Ronda 118: 29 de diciembre de 2026, de 14:05 a 14:13

Copia previa: `observaciones-servicios.antes-2026-12-29-ronda-118.json`. 14 precios anotados (`o739` a `o752`), 12 publicados. Ninguno dice si lleva IVA.

| Trabajo | Antes | Ahora |
|---|---|---|
| Grooming de un perro pequeño | 3 fuentes, sin típico | ₡14.000 / ₡14.000 / ₡15.000, 5 fuentes |
| Destaqueo de una tubería (precio inicial) | ₡27.500, 6 fuentes | ₡30.000, 7 fuentes |
| Cambio de un grifo | 3 fuentes | 4, sin típico |
| Reparación de una fuga | 2 | 3, sin típico |
| Detección de una fuga oculta | 2 | 3, sin típico |
| Fontanero por hora | no existía | 2, sin típico |
| Visita de diagnóstico de un electricista | sin publicar | 2, sin típico |
| Electricista por hora | 2 | 3, sin típico |
| Fumigación de una casa (precio inicial) | 3 | 4, sin típico |
| Sesión con un entrenador personal | 2 | 3, sin típico |

| Fuente | Fecha de la página | Lo publicado |
|---|---|---|
| [PuraObra, fontanería](https://puraobra.com/servicios/plomeria-fontaneria/cuanto-cuesta-plomero-costa-rica) (guía de otra plataforma, GAM, solo mano de obra) | no dice | Grifería y destape de fregadero o ducha ₡30.000 a ₡55.000; fuga visible ₡35.000 a ₡65.000; detección con geófono ₡85.000 a ₡175.000 |
| [PuraObra, electricidad](https://puraobra.com/servicios/electricidad) (guía, GAM, solo mano de obra) | 2026-09-30 | Visita ₡20.000 a ₡30.000; tomacorriente o apagador ₡5.000 a ₡9.000 por punto |
| [Santa Teresa Home Care](https://santateresahomecare.com/pricing) (Cóbano) | 2026-10 | Hora de electricista y de fontanero ₡16.000 a ₡20.500, mínimo de 2 horas por visita |
| [Camarón](https://camaron.app/blog/cuanto-cobra-un-plomero-en-costa-rica-en-2026) (guía de otra plataforma) | 2026-05-31 | Hora de fontanero ₡15.000 a ₡30.000 |
| [Fumiplag CR](https://fumiplagcr.com/blog/cuanto-cuesta-fumigacion-costa-rica/) | no dice | Insectos, desde ₡30.000 |
| [Grooming CR](https://groomingcr.com/precios-grooming-costa-rica/) (directorio) | 2026-11 | Hasta 10 kg, baño y corte ₡12.000 a ₡18.000 |
| [Amor de Perro](https://www.amordeperro.cr/) (Moravia) | no dice | Hasta 9 kg, ₡12.500 pelo corto y ₡15.000 pelo largo |
| [Zenit](https://zenitcr.com/) | no dice | Sesión de entrenamiento personal, precio regular ₡29.500 |
| [Metro Wireless](https://metrowirelesscr.com/tecnico-en-camaras-de-seguridad/) (GAM) | 2026-10-28 | Instalar una cámara ₡20.000 a ₡45.000 por punto, sin equipo |

- **Siguen sin fuente suficiente** (no se rellenan): instalación de una cámara y cambio de un tomacorriente (una fuente comparable cada uno), pintar una casa, limpieza de canoas, consulta veterinaria, cambio de aceite, frenos, maquillaje, topografía, tutoría, niñera, cucaracha alemana, pulgas y avispas.
- El precio por punto de PuraObra para un tomacorriente no se publica: no incluye la visita y el otro precio sí. De Santa Teresa no se usan los arreglos sueltos, porque el mínimo de 2 horas cuesta más que el monto inicial.
- **Excluidos por `robots.txt`** (cierran a los lectores de IA): elcontacr.com, shanisgcc.com, dabelleza.com, lubricentro78.com, intelec.co.cr, goldencisc.com, tecnoredcr.com. **Por condiciones:** petme.social, docapets.shop, crtramites.com. En estos tres, y en algunos que no se usaron, la portada o la página de precios se abrió antes de leer las condiciones; ninguna cifra suya se usa.
- `techoscr.com` agregó una señal: no permite entrenar modelos, pero sí que lo citen, y deja pasar a los lectores de IA. Sigue como fuente.
- No abrieron `robots.txt` y se dejaron: proclimascr.com, gruaseconomicascr.com, legalcentercr.com, fontanerossanjosecr.com.
- Mismo dueño que una fuente ya contada: cerrajeros-cr.net, cerrajeros24cr.com, gruas24cr.com, 800fumigar.com, sanitariosticos.com.
- Viejos, de otro país u otra moneda: manejofacilyrapido.com, vanidososcr.com, petsbaq.com, egutz.com, climaticocr.com, ortodonciadelacruz.com.

### Ronda 114: 29 de diciembre de 2026, de 9:55 a 10:05

Copia previa: `observaciones-servicios.antes-2026-12-29-ronda-114.json`. Todo se leyó en SINALEVI (sin `robots.txt`, responde 404).

- **Psicología 2027: no está en SINALEVI.** La de 2026 se publicó el 14 de enero de 2026 (la de 2025, el 11 de diciembre de 2024). No se copia la de 2026: desde el 1 de enero la guía queda sin referencia oficial hasta que salga. Volver a buscar a mediados de enero. La Gaceta y el sitio del colegio no se leen (`robots.txt` y condiciones).
- **Registro Nacional 2027:** las dos ya estaban desde la ronda 106.
- **Consulta veterinaria 2026 o 2027:** nada en SINALEVI y el sitio del colegio corta la lectura. Sigue sin referencia publicada.
- **Odontología, nueva:** [tarifas mínimas del Colegio de Cirujanos Dentistas](https://sinalevi.go.cr/ResultadosNormativa/Informacion?param1=103434&param2=143854&param3=1), La Gaceta 232 del 10 de diciembre de 2024, con fe de erratas en endodoncia (La Gaceta 19 de 2025). Ocho referencias en odontología y una en ortodoncia (consulta, ₡36.000). Cada trabajo se compara solo con el mínimo de su procedimiento (`official-minimum.mjs`).
- **Efecto:** el estimado empieza por debajo del mínimo en resina, consulta, blanqueamiento, cordal con cirugía, corona, nervio, extracción de una pieza y consulta de ortodoncia: ahí se ve solo el mínimo con su enlace. Limpieza y cordal sin cirugía conservan el estimado. La norma no dice si el monto lleva IVA.
- Salieron dos precios que son exactamente el mínimo de su procedimiento (`o263`, `o601`).

### Ronda 110: 29 de diciembre de 2026, sin leer páginas

Una referencia oficial deja de mostrarse al pasar su fecha `validTo` aunque no se reconstruyan los datos, y una con `validFrom` futuro dice desde cuándo regirá (y no tapa ningún estimado antes). La fecha es la de Costa Rica. Pendiente de leer: tarifa de psicología 2027 y de consulta veterinaria.

### Ronda 106: tarifas oficiales, 28 de diciembre de 2026, hasta las 9:54

Solo aranceles y tarifas de quien los fija. Copia previa: `observaciones-servicios.antes-2026-12-28-ronda-106.json`. Casi todo se leyó en SINALEVI, el buscador de normas de la Procuraduría (`sinalevi.go.cr`), que dice si la norma está en su última versión.

| Guía | Referencia oficial | Fuente y vigencia |
|---|---|---|
| Legal | Hora ₡90.750; divorcio por mutuo acuerdo ₡181.500; cédula de residencia ₡302.500; renovación migratoria ₡121.000 | Decreto 41457-JP, desde el 1/2/2019 |
| Notaría | Sociedad ₡181.500; cambio de estatutos y poder ₡90.750; testamento, matrimonio y convenio de divorcio ₡121.000; traspaso de vehículo ₡60.500; firma ₡18.150 | Decreto 41457-JP |
| Notaría | Certificación literal: ₡2.930 en 2026, ₡2.820 desde el 1/1/2027 | Registro Nacional, J342-2025 y J409-2026 |
| Avalúos | Certificado catastral: ₡8.500 en 2026 y en 2027 | Registro Nacional |
| Contabilidad | Hora de un contador público autorizado ₡22.695,71 | Decreto 42223-H, desde el 30/9/2021 |
| Psicología | Individual ₡28.620; pareja y familiar ₡39.220; idoneidad mental ₡63.600 | Acuerdo del colegio publicado en La Gaceta 8 del 14/1/2026, periodo 2026 |
| Nutrición | Consulta ₡24.450; en pareja ₡20.000 por persona; a domicilio ₡27.785, más IVA | Arancel del colegio, desde el 18/1/2023 |
| Fisioterapia | GAM ₡15.400; fuera ₡12.320; a domicilio ₡18.500 | Decreto 41691-S, desde el 29/5/2019 |
| Terapia de lenguaje | GAM ₡13.600; fuera ₡12.000 | Decreto 41691-S |
| Mecánica (sin guía, solo en el archivo privado) | Inspección técnica de un vehículo liviano, de ₡5.138 a ₡6.077; reinspección, de ₡4.012 a ₡4.745; moto, de ₡3.913 a ₡4.628 y de ₡3.333 a ₡3.942, más IVA | ARESEP RE-0131-IT-2026, desde el 29/10/2026 |

- Los decretos de 2022 que quitaban el carácter de mínimo a los aranceles de abogados, terapeutas y contadores públicos fueron anulados (2024 y 2025). Por eso rigen otra vez como mínimos.
- Formato: cada referencia oficial dice si es mínimo o tarifa (`kind`), qué incluye o deja fuera (`noteEs`, `noteEn`), cuándo se leyó y hasta cuándo rige (`validTo`). Al pasar esa fecha deja de publicarse en la siguiente construcción. Sigue fuera de los rangos y de `summary.json`.
- `psicolegalcr.com` salió de la guía: respondió 503 dos veces y sus condiciones no se pudieron leer. La observación `o95` queda en el archivo privado, marcada `retired`. La sesión de psicología pasa de 19 a 18 fuentes: ₡33.500 / ₡35.000 / ₡38.000 (antes ₡31.500 / ₡35.000 / ₡37.500).
- No se leen, por su `robots.txt`: `aresep.go.cr`, `imprentanacional.go.cr`, `educacionvial.go.cr`, `rree.go.cr`, `senasa.go.cr`. Por sus condiciones: `dekra.cr` y `psicologiacr.com`. En estos dos la página de tarifas se abrió en la misma tanda que las condiciones; sus cifras no se usaron. Lo publicado de psicología y de inspección sale de la norma en SINALEVI.
- Sin respuesta útil, sin insistir: `mopt.go.cr` y `csv.go.cr` (CAPTCHA), `medicos.cr` y `migracion.go.cr` (403), `colegioveterinarios.or.cr` y `colegiodentistas.org` (cortan la conexión), `bomberos.go.cr` (502), `ingagr.or.cr` (no responde).
- No se halló: tarifa vigente de taxi (en SINALEVI la última fijación encontrada es de 2017) ni de consulta veterinaria. La tarifa mínima de odontología 2022-2023 sigue vigente sin fecha de fin, pero sus cuadros son imágenes que dan 404.

Vencimientos hasta el 26 de febrero de 2027: psicología (cuatro tarifas) y las dos del Registro Nacional de 2026, el 31 de diciembre de 2026. Por cumplir tres años de publicadas: `o452` (música, 5 de febrero; esa clase tiene justo cinco fuentes y pierde su precio típico) y `o604` (frenillos metálicos, 13 de febrero). La referencia de consulta veterinaria es de 2025 y no se pudo confirmar para 2026; esa guía no está publicada.

### Ronda 102: 28 de diciembre de 2026, de 8:00 a 8:15

Ningún precio nuevo: lo encontrado no servía y no se forzó. Unas veinte búsquedas trajeron sobre todo sitios de México, Chile y España.

- `psicolegalcr.com`: su `robots.txt` abre, la portada responde 503, igual que el 27. No se insistió, así que sus condiciones siguen sin leer y sigue en pendientes. Es la única de las tres que se intentó hoy.
- Leídos, sin un precio para nuestros trabajos: `airebienfrio.wixsite.com`, `fontaneroscostarica.com`, `tanquessepticos.com` ("Consulte precio"), `crmovers.cr` (es Arpo Movers, que ya está), `cerrajeriaarrieta24horas.com`, `reparalocr.com`, `informatica506.com`, `crie.cr`.
- Con precio que no se puede usar: `fumigadoracr.com`, de ₡15.000 a ₡120.000, en una página de 2015; `cerrajeriasega24h.wixsite.com`, "desde ₡10.000", y `reparacioncomputadorascrc.com`, "desde los 16 mil colones", sin decir para qué trabajo.
- `familycarecr.com` publica cuidado de adultos por semana (₡175.000, 8 horas de lunes a domingo). Es la única fuente de ese trabajo y hacen falta dos para publicarlo.
- No se leyó `aglegal.com`: su `robots.txt` cierra el paso a uno de los lectores de IA.

### Ronda 86: páginas propias leídas el 27 de diciembre de 2026, hasta las 16:05

20 precios nuevos, sin tocar ninguno anterior. Solo páginas del propio negocio, con su `robots.txt` y sus condiciones (si las tienen) revisados antes de anotar el precio. Copia previa: `observaciones-servicios.antes-2026-12-27-ronda-86.json`.

| Trabajo | Antes | Ahora |
|---|---|---|
| Instalación de un mini split | 4 fuentes, sin típico | ₡95.000 / ₡95.000 / ₡113.000, 5 fuentes |
| Mantenimiento de un mini split | 4 fuentes, sin típico | ₡28.500 / ₡28.500 / ₡35.000, 5 fuentes |
| Corte de cabello de hombre | 3 fuentes, sin típico | ₡4.000 / ₡5.000 / ₡6.000, 5 fuentes |
| Mantenimiento de un jardín | 2 fuentes | 3 fuentes, sin típico |
| Masaje de una hora | 14 fuentes | 15 fuentes, típico ₡25.000 |
| Resina dental | 8 fuentes | 9 fuentes, típico ₡37.500 |
| Primera consulta de nutrición | 6 fuentes | 8 fuentes, típico ₡35.000 |
| Limpieza facial profunda | 9 fuentes | 12 fuentes, típico ₡24.000 |
| Esmaltado en gel | 21 fuentes | 25 fuentes, típico ₡11.000 |

- Si salen HuliHealth y AgendaPro, masaje, nutrición, limpieza facial y gel conservan precio típico. Resina queda con 4 fuentes y examen de la vista con 3.
- Sin otra fuente que sirva: tanque séptico, limpieza por hora, mudanza pequeña, mantenimiento de computadora y examen de la vista (casi todas las ópticas lo dan gratis).
- Santa Teresa Home Care: es de Cóbano; cobra un mínimo por visita de ₡32.000, así que un solo equipo puede salir a más que el monto por unidad.
- No usados por el dato: `domestihogarcr.com` (más de tres años), `adrianamobilemassagecostarica.com` (dice que hoy cobra más de lo normal), `tecnisistemascr.com` (mismo negocio que uno ya contado), promociones 2x1 y descuentos sin el precio.
- No usados por las condiciones o `robots.txt`: `opticasdelvalle.com`, `petitesaloncr.com`, `solemiocr.com`, `alohacr.com`, `academiajuliosbarbershop.com`, `fraitechcr.com`. No responden: `monsbarberstudio.com`, `solanosepticos.com`, `doctorlizano.com`, `etiqueteando.com`.
- Cuatro fuentes que ya estaban prohíben usar su contenido y se quitaron en la ronda 87 (abajo). Los montos de la tabla son de antes de quitarlas.

### Ronda 84: fuentes leídas el 27 de diciembre de 2026, hasta las 15:30

1 precio nuevo que queda; los 10 de niñera se quitaron después. Ningún monto anterior se tocó. Copia previa: `observaciones-servicios.antes-2026-12-27-ronda-84.json`.

| Trabajo | Antes | Ahora |
|---|---|---|
| Niñera por hora | 10 fuentes, todas de Uvita y Osa, sin típico | no sale |
| Mudanza de un apartamento o una casa pequeña | 2 fuentes, sin típico | 3 fuentes, sin típico |

- Niñera: los 10 anuncios de Babysits y los 10 de WellFred se quitaron el mismo día por las condiciones de esos sitios (arriba). El trabajo ya no sale.
- Mudanza: Mudanzas MyH, casa de una o dos habitaciones, ₡120.000 a ₡145.000. La página no dice de qué fecha es el precio.
- La tarifa de traducción de `fmp.cr` pasó de "no indica" a "más IVA", porque la página lo dice. El monto es el mismo.
- Buscado sin otra fuente que sirva: arreglo de fuga, zacate dulce, tapicería, consulta veterinaria, visita de electricista, abrir una puerta, frenillos metálicos y consulta de lenguaje.
- No usados por el dato: frenillos de `dranatimorales.com` (publica colocación y mensualidad; el total habría que calcularlo), un segundo ortodoncista de la misma dirección y precios que uno ya contado, `cerrajeros24cr.net` (misma red de teléfonos), `autolavadocronosplaza.com` (mismo dueño que otro), `mundomascotita.com` (repite la tarifa del Colegio), `manorapido.com` (montos "desde ₡30" que no son reales), fumigación general para trabajos de una sola plaga y electricistas "desde" que son instalación y no diagnóstico.
- No leídos, porque `robots.txt` o la señal no lo permite: `observador.cr`, `fogaus.com`, `laofertaylademanda.com`, `cerrajeriaglobal.com`, `infoguia.co.cr`, `evisos.co.cr`, `clinicasantamonicacr.com`. Bloquean o no responden: `draadrianagutierrez.com`, `pawradisecr.com`, `cerrajeriarapi2express.com`, `vetcrexpress.com`, `mudanzasarpo.com`.

### Ronda 80: fuentes leídas el 27 de diciembre de 2026, de 14:00 a 14:20

2 precios nuevos y 2 trabajos que llegaron a típico. Ningún monto anterior se tocó y la regla es la misma. Copia previa: `observaciones-servicios.antes-2026-12-27-ronda-80.json`.

| Trabajo | Antes | Ahora |
|---|---|---|
| Mantenimiento de un mini split | 4 fuentes, sin típico | ₡28.000 / ₡28.500 / ₡35.000, 5 fuentes |
| Examen de la vista | 4 fuentes, sin típico | ₡5.000 / ₡5.000 / ₡5.000, 5 fuentes |

- Mini split: Caribe Frío publica ₡35.000 para equipos de 12.000 a 24.000 BTU; los tamaños mayores no se anotaron.
- Examen de la vista: es la consulta de una optometrista en San José, con el mismo criterio de la que ya estaba en HuliHealth. Otras optometristas de esa plataforma son de una óptica ya contada o no dicen dónde atienden.
- **Celulares: sigue sin segunda fuente en colones y la guía no sale.** iShop, servicio autorizado de Apple, publica en dólares y con repuesto original; la regla no mezcla monedas. Samsung tiene una tabla para Costa Rica que se carga con un programa: no se leyeron sus montos y son de otros modelos.
- `todoresuelto.com` permite la lectura y enlaza de dónde sale cada precio. Sus medianas no se anotan. Corregido en la ronda 84: sus tablas son de Argentina, en pesos, y no sirven para Costa Rica. `multiservicios.cr`, que cita en varios oficios, respondió 502 cuatro veces: es la primera por volver a probar.
- No usados por el dato: anuncios "desde" que mezclan varios trabajos, fugas "fáciles", limpieza de sillones con vehículos, consulta veterinaria de fisioterapia y perfiles que ya no existen.

### Ronda 72: fuentes leídas el 27 de diciembre de 2026, de 9:20 a 9:45

80 precios nuevos: 9 trabajos nuevos en Médico especialista y 2 trabajos que llegaron a típico. Ningún monto anterior se tocó.

| Trabajo | Antes | Ahora |
|---|---|---|
| Consulta con urólogo | sin trabajo | ₡62.500 / ₡65.000 / ₡70.000, 19 fuentes |
| Consulta con otorrinolaringólogo | sin trabajo | ₡60.000 / ₡60.000 / ₡65.000, 8 fuentes |
| Consulta con ortopedista | sin trabajo | ₡58.500 / ₡60.000 / ₡62.500, 7 fuentes |
| Consulta con neurólogo | sin trabajo | ₡65.000 / ₡67.500 / ₡70.000, 6 fuentes |
| Consulta con gastroenterólogo | sin trabajo | ₡60.000 / ₡65.000 / ₡67.000, 9 fuentes |
| Consulta con endocrinólogo | sin trabajo | ₡60.000 / ₡65.000 / ₡68.000, 9 fuentes |
| Colonoscopia | sin trabajo | ₡194.000 / ₡195.000 / ₡202.000, 7 fuentes |
| Gastroscopia | sin trabajo | ₡88.500 / ₡96.000 / ₡98.000, 6 fuentes |
| Vasectomía | sin trabajo | ₡200.000 / ₡245.000 / ₡275.000, 9 fuentes |
| Uñas acrílicas, juego nuevo | 4 fuentes, sin típico | ₡15.000 / ₡15.500 / ₡17.000, 6 fuentes |
| Pestañas de volumen medio | 4 fuentes, sin típico | ₡19.000 / ₡22.000 / ₡23.000, 5 fuentes |

- Fuentes: HuliHealth (cada médico publica su precio) y AgendaPro. Los médicos de una misma clínica, con el mismo consultorio, cuentan una vez: cuatro de una clínica de otorrinos y dos de un centro de urología. De una clínica digestiva con tres médicos y los mismos montos se anotó uno.
- Las páginas no dicen si la colonoscopia, la gastroscopia o la vasectomía incluyen sedación, sala, biopsias o control. La guía lo pide como pregunta.
- "Volumen hawaiano" se tomó como volumen medio.
- No se usaron: neurocirujanos (otra especialidad), un segundo dentista del mismo consultorio, una cuota de frenillos que no es el tratamiento completo, y anuncios de WellFred en dólares, con varios servicios juntos o de una sola provincia.
- Sin cambio: frenillos y terapia de lenguaje siguen con 4. Sin precios de Costa Rica que se pudieran usar: veterinaria, cerrajería, tanque séptico, fugas, revisión de electrodomésticos, mini split, tapicería de carros, alineado, adultos mayores y paneles solares.

### Ronda 63: fuentes leídas el 26 de diciembre de 2026, de 15:56 a 16:12

114 precios nuevos en 12 servicios (97 sin repetir el esmaltado en gel, que sale en dos guías). Ninguno se quitó y ningún monto anterior se tocó. Tres columnas: bajo, típico y alto.

| Trabajo | Antes | Ahora |
|---|---|---|
| Sesión de terapia de pareja (trabajo nuevo) | sin trabajo | ₡41.500 / ₡45.000 / ₡45.000, 12 fuentes |
| Extensiones de pestañas clásicas (trabajo nuevo) | sin trabajo | ₡17.000 / ₡20.000 / ₡23.000, 7 fuentes |
| Extensión de uñas Gel X (trabajo nuevo) | sin trabajo | ₡16.500 / ₡16.500 / ₡19.000, 7 fuentes |
| Uñas acrílicas, juego nuevo (trabajo nuevo) | sin trabajo | 4 fuentes, sin típico |
| Drenaje linfático, 1 hora | 4 fuentes | ₡18.000 / ₡21.500 / ₡25.000, 6 fuentes |
| Tratamiento de nervio de una muela | 4 fuentes | ₡150.000, 5 fuentes |
| Constituir una sociedad | 4 fuentes | ₡330.000 / ₡345.000 / ₡397.000, 5 fuentes |
| Tutoría por hora | 4 fuentes | ₡9.500 / ₡10.000 / ₡11.000, 5 fuentes |
| Esmaltado de manos en gel | 5 fuentes, típico ₡13.000 | ₡9.100 / ₡11.500 / ₡13.000, 22 fuentes |
| Masaje relajante de una hora | 5 fuentes, típico ₡28.000 | ₡23.500 / ₡25.000 / ₡30.000, 15 fuentes |
| Sesión de fisioterapia | 6 fuentes, típico ₡26.000 | ₡25.000 / ₡28.000 / ₡30.000, 20 fuentes |
| Sesión individual de psicología | 5 fuentes, típico ₡35.000 | ₡32.500 / ₡35.000 / ₡37.500, 20 fuentes |
| Pestañas de volumen medio y consulta de lenguaje | 2 fuentes | 4 fuentes, sin típico |
| Mantenimiento de mini split y frenillos metálicos | 3 fuentes | 4 fuentes, sin típico |

- Lo más flojo: tutoría y constituir una sociedad llegan justo a 5, y en las dos hay guías o prensa. En tutoría entra un anuncio de Tusclases cuyo texto dice 10.000 colones por hora y cuya tarjeta muestra otro monto ($8000); se tomó el texto. Con cualquiera de los dos el típico queda entre ₡9.500 y ₡10.000.
- Visto y no usado: Clínica Soma en HuliHealth (es el mismo negocio que ya estaba); Autolavado Cronos Plaza (es Lavadítico); el combo de lavado y tapicería de Auto Detailing CR; sesiones de embarazo (Piccolini, OSO Hormiguero), porque el trabajo es una sesión personal, de pareja o familiar; masajes de 30, 40, 45 o 90 minutos; "Gel X largo" de Miranda's; Natalia Morales (da los frenillos por partes, sin total); Sonrisa Para Todos (no dice si es una muela); tutorías de WellFred sin duración; precios en dólares de pantallas de iPhone.
- No se leyeron: superprof, ineventos.com, observador.cr, consusalud.co.cr y consultoresjimenez.com (su robots.txt excluye a los lectores de IA o rechaza la lectura), top-free-ad.com, conape.go.cr, pawradisecr.com, psicologosencostarica.com, draadrianagutierrez.com y lamicqdental.com (el robots.txt no abrió, así que no se siguió).
- Cantones agregados a la regla: Coronado, Santa Bárbara, San Pablo, San Carlos (Ciudad Quesada), Upala y La Unión.
- Con 5 fuentes el bajo y el alto pueden dar el mismo monto (nervio de una muela): la guía y el asistente dicen que la mayoría publica ese monto o uno muy parecido, en vez de "entre ₡150.000 y ₡150.000".

### Ronda 59: fuentes leídas el 26 de diciembre de 2026, de 10:35 a 11:28

34 precios nuevos en 8 servicios. Lo que cambió ese día, antes de la regla de arriba:

| Trabajo | Antes | Ahora |
|---|---|---|
| Niñera por hora, zona de Uvita y Osa (servicio nuevo) | sin guía | ₡3.000 / ₡3.000 / ₡4.000, 10 fuentes |
| Mantenimiento básico de un jardín | 2 fuentes | ₡15.000 / ₡20.000 / ₡25.000, 5 fuentes |
| Mantenimiento de una computadora | 4 fuentes | ₡15.000 / ₡15.000 / ₡17.000, 6 fuentes |
| Formateo de una computadora | 5 fuentes | ₡15.000 / ₡17.500 / ₡20.000, 6 fuentes |
| Limpieza por hora | 8 fuentes, típico ₡4.300 | ₡3.000 / ₡3.700 / ₡5.000, 14 fuentes |
| Construir, acabados básicos, por m² | 7 fuentes, típico $1.000 | $805 / $990 / $1.040, 10 fuentes |
| Construir, acabados intermedios, por m² | 7 fuentes, típico $1.350 | $1.165 / $1.325 / $1.715, 10 fuentes |
| Construir, precio general en colones | 3 fuentes | 4 fuentes, sin típico |
| Fumigación de una casa | 5 fuentes, típico ₡40.000 | ₡35.500 / ₡39.000 / ₡40.000, 6 fuentes |
| Reparación de una fuga de agua | 3 fuentes | 4 fuentes, sin típico |
| Tanque séptico pequeño | 4 fuentes, dos del mismo dueño | 4 fuentes, sin típico |
| Destaqueo | 7 fuentes, dos del mismo dueño | 7 fuentes, típico ₡30.000 |
| Manicure sin gel | 6 fuentes | 7 fuentes, típico ₡12.000 |
| Constituir una sociedad | 5 fuentes, típico ₡345.000 | 4 fuentes, sin típico |

Fuentes que ya estaban (casi todas se volvieron a abrir):

- Sin cambio: 440 precios y el salario mínimo de trabajo doméstico. Quedan con fecha de lectura de hoy.
- Enlace muerto: crtramites.com (sociedad). El dominio está en venta; se quitó.
- Cambió el monto: Pura Essenza Nails, manicure en gel de ₡14.000 a ₡16.000 y pedicure de ₡15.000 a ₡16.000.
- Cambió la dirección: Fisiobox, con el mismo precio.
- Se quitó Tiffystudionails del pedicure sin gel: su precio incluye el semipermanente.
- tanquesbaraticos.com y tanqueseconomicos.com tienen el mismo teléfono: cuentan como una sola fuente.
- Sin comprobar hoy, con su fecha anterior: iaconcr.com (no conecta), istore.cr (respondió 429 y no se insistió), serviciotecnicomyf, multiservicioscascante y serviciotecnicoesquivel (excluyen a los lectores de IA).

Lo que hay que saber de estos precios:

- Niñera: los 10 anuncios son de una sola plataforma (WellFred) y de una sola zona: no hay precio típico y se dice la zona. No representan la GAM. Conviene sumar precios de otras zonas.
- Limpieza por hora: 11 de las 14 fuentes son anuncios de Puntarenas; por eso cuentan solo 3 de los de esa provincia.
- "Desde" es un precio inicial. En jardín, 3 de las 5 fuentes dicen "desde" y ninguna dice el tamaño.
- Los anuncios de WellFred y Camarón no tienen fecha de publicación: se muestra el día de la lectura.

Visto y no usado:

- Redes de un mismo dueño: cerrajeros-cr.net, cerrajeroscr.net, cerrajeros24cr.com y cerrajeroscr.com comparten teléfono. dontapias.com, techoscr.com, portonescr.com y herreriacr.com usan la misma plantilla con "rangos orientativos".
- No comparables: aire acondicionado que mezcla instalación y reparación, fontanería y electricidad "desde" sin decir el trabajo, tanque séptico sin decir el tamaño, corte de cabello y paseo de perros "desde", y catering (cada negocio incluye cosas distintas).
- Una sola fuente: remodelación de cocina y de baño, cuido de adultos mayores, paneles solares, alineado.
- Sociedad: FacturaSimple y El Financiero dan honorarios, no el costo total.
- No se leyeron, porque su `robots.txt` o su servidor no lo permite: adj-cr.com, mercadotop.cr, seguridadcetroncr.com, ticotek.com. Tampoco las que no respondieron su `robots.txt`: reparacionescostarica.com, reparacionesalasegura.com, lubricars.com, serviciotecnicorbj.com, servicioscr.com y tapiasrusticas.com.
- Sin precios publicados nuevos: electricista, pintura, mudanzas, revisión de electrodomésticos, cerrajería.

### Ronda 40: fuentes leídas el 25 de diciembre de 2026, de 13:50 a 14:00

Precio típico nuevo:

| Trabajo | Bajo / típico / alto | Fuentes |
|---|---|---|
| Consulta con dermatólogo | ₡59.000 / ₡65.000 / ₡67.000 | 6 |
| Consulta con ginecólogo | ₡60.000 / ₡60.000 / ₡62.000 | 6 |
| Consulta con oftalmólogo | ₡56.500 / ₡60.000 / ₡64.000 | 6 |
| Consulta con cardiólogo | ₡66.500 / ₡72.000 / ₡75.000 | 6 |
| Consulta con psiquiatra | ₡66.500 / ₡70.000 / ₡72.000 | 6 |
| Consulta con pediatra | ₡56.500 / ₡60.000 / ₡60.000 | 6 |
| Consulta con médico general, en consultorio | ₡28.000 / ₡30.000 / ₡30.000 | 7 |
| Consulta con ortodoncista | ₡27.500 / ₡35.000 / ₡35.000 | 6 |
| Consulta con dentista | ₡29.000 / ₡35.000 / ₡40.000 | 12 |
| Blanqueamiento dental con lámpara | ₡125.000 / ₡143.000 / ₡149.000 | 6 |
| Extracción de cordal con cirugía | ₡97.500 / ₡100.000 / ₡113.000 | 8 |
| Extracción de cordal sin cirugía | ₡40.000 / ₡50.000 / ₡62.500 | 7 |
| Corona dental de zirconio | ₡200.000 / ₡245.000 / ₡300.000 | 5 |
| Manicure sin esmaltado en gel | ₡10.500 / ₡12.000 / ₡13.500 | 6 |
| Pedicure sin esmaltado en gel | ₡9.000 / ₡12.000 / ₡14.000 | 11 |
| Depilación o perfilado de cejas | ₡5.000 / ₡6.000 / ₡7.000 | 14 |
| Laminado de cejas | ₡12.500 / ₡15.000 / ₡15.000 | 7 |
| Corte de cabello de mujer | ₡10.000 / ₡15.000 / ₡20.000 | 7 |
| Clases de música, una por semana | ₡42.000 / ₡45.000 / ₡72.500 | 5 (tenía 4) |

Con precios publicados y sin monto típico: tratamiento de nervio de una muela (4), drenaje linfático (4), frenillos metálicos (3), terapia del lenguaje (2). Con más respaldo: puerta cerrada (4), tutoría por hora (4), cambio de cerradura (3), detección de una fuga oculta (3).

- De dónde salen: el precio que cada profesional o negocio publica en su página de HuliHealth, AgendaPro o Fresha, y sitios propios. Cada uno cuenta una vez. Esas páginas no dicen desde cuándo rige el precio, así que se muestra el día de la lectura.
- Se concentran: los 7 tipos de consulta médica y la de ortodoncia dependen de una sola plataforma, y la mayoría es de la GAM. Conviene sumar precios publicados en sitios propios.
- La Universidad Nacional publica su mensualidad con la tabla de 2024; sale de la guía en febrero de 2027 si no hay una más nueva.
- No se mezcló: el nervio de una muela con el de otro diente, los frenillos con una cita de control, el corte de mujer que incluye blower, ni el manicure en gel con el regular.
- No se usó: castración de un gato (una sola fuente clara), keratina (cambia con el largo), paquete de 4 drenajes (el precio de una sesión suelta no se publica), mundomascotita.com (repite la tarifa mínima del Colegio), pasapet y Todo Resuelto (ya descartados), y anuncios de aire acondicionado en dólares o que mezclan reparación.
- Sin una quinta fuente: tanque séptico, revisión de electrodomésticos, tapicería de un carro y consulta veterinaria. Sin fuentes suficientes: gypsum, pisos, portón eléctrico, catering, paneles solares y zacate por m².

### Ronda 35: fuentes leídas el 25 de diciembre de 2026, de 10:33 a 11:17

Precio típico nuevo (5 fuentes):

| Trabajo | Bajo / típico / alto | Qué cambió |
|---|---|---|
| Curso de manejo, de 14 a 20 horas | ₡185.000 / ₡200.000 / ₡200.000 | Se amplió de 18-20 a 14-20 horas, lo que las escuelas venden para empezar de cero |
| Grooming de un perro pequeño | ₡14.000 / ₡15.000 / ₡15.500 | Una fuente nueva; el dato de Croquetos era solo de baño y ahora es de baño y corte |
| Lavado de un carro por dentro y por fuera | ₡8.500 / ₡12.000 / ₡14.000 | Una fuente nueva |
| Consulta de podología | ₡35.000 / ₡35.000 / ₡40.000 | Una fuente nueva |

Contabilidad, partida en dos: contabilidad mensual completa de una empresa (5 fuentes, ₡98.000 / ₡99.500 / ₡240.000) y solo las declaraciones de IVA y renta, sin estados financieros (3 fuentes). Las dos fuentes de ₡240.000 y ₡275.000 siguen siendo guías que no detallan qué incluye el mes.

Sin precio típico, con más respaldo: reparación de una fuga (3), cambio de grifería (3), visita de diagnóstico de un electricista (3). Nuevo: detección de una fuga oculta (2).

Correcciones:

- Examen de la vista: Óptica del Valle dice que sus ₡10.400 son el mínimo regulado por el Colegio, así que salió de los precios. Quedan dos ópticas, las dos en ₡5.000. Aparte, como referencia oficial, ₡5.200 (Teletica, enero de 2026). Los dos mínimos no coinciden y no se leyó la norma: una persona debe confirmarla. Zarah Carter, Jiménez y Visión lo ofrecen gratis; no es un precio y va como factor.
- Consulta veterinaria: entró una clínica de Uvita y salió la guía de la misma plataforma, que habla de esa zona. Sigue en 4. Como referencia oficial, la tarifa mínima recomendada: ₡21.000 más IVA, desde enero de 2025.
- Lavadítico y Autolavado Cronos Plaza son la misma empresa: cuentan una vez.
- 98 de los 296 precios guardados llevan esta fecha: son los nuevos y los que se abrieron de nuevo y todavía dicen el mismo monto. Los demás no se volvieron a leer y conservan su fecha del 23 o 24 de diciembre.

Vistos y no usados: Escuela Fácil y Rápido (la página habla de la pandemia), Academia Méndez (página de 2017), El Financiero sobre escuelas de manejo (enero de 2023) y La Nación sobre veterinarias (2018), por viejos; Superprof (tarifas de profesores, no de academias); Pasapet (da rangos distintos en sus propias páginas); Todo Resuelto (repite fuentes que ya están); los sitios ".click" de reparación con nombres de marcas; Electrotecnia C&C (su revisión es de generadores, no de la instalación de una casa).

No se leyeron:

- Excluyen a los lectores de IA en `robots.txt`: consultoresjimenez.com, servicioscontablescr.com, neoproc.com, tropicanaanimalhospital.com, mundomusicalcr.com.
- Responden 403: automoto.cr, serviciowebcr.com.
- Cortan la conexión con un lector identificado: serviciotecnicomyf.com, multiservicioscascante.com, serviciotecnicoesquivel.com, colegioveterinarios.or.cr. Los tres primeros ya eran fuentes de la revisión de electrodomésticos y quedan con la fecha del 24.
- No abrieron: faroconsultores.net, manejacr.com, jessmusiccr.com, lavacar3b.com, bubblescarwashcr.com, opticasvitra.com, reparaciondecomputadorascr.com.

### Revisión del 25 de diciembre de 2026

Se hizo a las 3:00, antes de la ronda 35 y sin leer páginas; las cuentas de esta sección son las de ese momento.

- Pocas fuentes: 44 de los 71 trabajos tienen de 2 a 4 fuentes y se muestran sin precio típico. Diez están a una fuente (la lista está arriba).
- Rango muy abierto: solo la contabilidad mensual (₡45.000 a ₡240.000). Mezcla planes "desde" para negocios pequeños con dos guías que hablan de empresas más grandes. La página ya avisa que varía mucho; se separó en dos trabajos en la ronda 35.
- Dependen de guías o anuncios y no de negocios: limpieza por hora (7 de 8), cambio de aceite (5 de 5), hotel para perros (5 de 7). Son las primeras que conviene reforzar.
- Fuentes más viejas: abril, mayo y agosto de 2024 (una de psicología, dos de plomería, una de limpieza facial). Salen solas a los tres años, desde abril de 2027.
- Examen de la vista: sigue pendiente comparar el precio de ₡5.000 con el mínimo regulado.

Candidatos vistos solo en el buscador. No son precios anotados: hay que abrir cada página, y comprobar la fecha y el `robots.txt`.

| Trabajo | Página | Qué decía el buscador |
|---|---|---|
| Consulta veterinaria (tiene 4) | [El Financiero](https://www.elfinancierocr.com/estilo-de-vida/el-auge-del-pet-health-en-costa-rica-familias/6UYBUOP5VZFJHIW2EJS5BDUUUU/story/) | Fisiovet, ₡30.000 |
| Curso de manejo (tiene 4) | [El Financiero](https://www.elfinancierocr.com/negocios/cuanto-cuesta-aprender-a-manejar-en-costa-rica/XCW45757BFCTPNADZIMDY5TV64/story) | Una escuela, ₡170.000 por ocho lecciones; sin fecha a la vista, puede ser vieja |
| Clases de música (tiene 4) | [TEC, Casa de la Ciudad](https://tec.ac.cr/sites/default/files/media/doc/artes_musicales-oferta_de_cursos_casa_de_la_ciudad.pdf) | Guitarra, 21.500 al mes; curso grupal, quizá no comparable |

Sin candidatos en el buscador: tanque séptico, grooming, tapicería y lavado de carro, podología, revisión de electrodomésticos, mantenimiento de computadora y de aire acondicionado, electricista, gypsum, pisos, pintura por m² y contabilidad.

### Diseño: montos propios de cotizaciones (sin construir)

Objetivo: que las cifras salgan de cotizaciones reales de ContrataCR, como en Yelp, sin que nadie pueda reconocer una cotización.

1. Qué se cuenta. Propuestas y cotizaciones enviadas con monto total en colones o dólares. Se excluyen borradores, montos "a convenir", cuentas de prueba, ofertas del dueño de la solicitud y las que se corrigieron (vale la última).
2. Cómo se sabe el trabajo. La respuesta guiada de la solicitud ("Destaqueo de cañería o inodoro") se une con el trabajo de la guía en una tabla corta escrita a mano. Sin esa respuesta, la cotización no entra: el servicio solo ("Plomería") mezcla trabajos distintos.
3. Mínimo para publicar, por trabajo: 10 cotizaciones, de 5 profesionales distintos y de 5 solicitudes distintas, en los últimos 12 meses. Cada profesional pesa una vez (su mediana). Con menos no se muestra ni se dice cuántas hay.
4. Qué se publica. Bajo (p25), típico (mediana) y alto (p75), redondeados, y la cantidad por tramos ("más de 10", "más de 25"). Nunca un monto suelto, un mínimo, un máximo, un cantón ni una fecha exacta.
5. Provincia: solo si esa provincia cumple el mismo mínimo por sí sola. Si solo una falta, tampoco se publica, porque se podría deducir restando.
6. Dónde se calcula. Una función del servidor, una vez por semana, escribe la tabla ya agregada. La lectura pública ve solo esa tabla; las cotizaciones siguen cerradas. Las cifras cambian como máximo una vez por semana para que una cotización nueva no se note.
7. Cómo se muestra. En una fila aparte, "Cotizaciones enviadas en ContrataCR", sin mezclarla con los precios publicados: una es lo que se cobró por un caso y la otra es un precio de lista.
8. Antes de construir: avisar en la política de privacidad que se usan montos agregados y anónimos, ofrecer al profesional no participar y revisar que haya suficientes cotizaciones. La vista `service_price_own_aggregates` (migración 774) es el punto de partida; hoy usa un mínimo de 5 aportantes.

El comparador de supermercados quedó detenido. Su código sigue en `scripts/directory/prices/` y no se borra.
Este proyecto reutiliza sus reglas de cortesía (`prices/lib.mjs`).

## 1. Referencia: cómo lo hacen Yelp, Thumbtack, Angi y Houzz

Copiamos patrones, nunca textos.

| Sitio | Qué muestra | De dónde salen los datos | Cómo invita a contratar | SEO |
|---|---|---|---|---|
| Yelp `/costs/{servicio}/{ciudad}` | Tres cifras: bajo, típico y alto. No dice la unidad. Sí dice el tamaño de la muestra (número de cotizaciones). Pone mes y año en el título. | Cotizaciones pedidas en Yelp y una nota de metodología | «Pida cotizaciones» varias veces en la página, con campo de ubicación y datos de confianza (tiempo de respuesta) | H1 con pregunta. Muchos enlaces internos: otras ciudades, servicios relacionados, estado. Sin migas de pan ni FAQ. |
| Thumbtack `/p/{servicio}-prices[-{ciudad}]` | Rango nacional y precio por hora. Desglose por variante (tamaño, tipo de limpieza). Factores que cambian el precio. | Datos propios, presentados como estimaciones, con fecha de actualización | Formulario de cotización | H1 con pregunta y páginas por ciudad |
| Angi/HomeAdvisor `/cost/{categoría}/` | Rango típico, promedio y subguías. Año en el título. Nota de que las zonas urbanas cuestan más. | Proyectos de sus usuarios | Formulario | Árbol de categorías y subguías |
| Houzz `/cost/{id}-cost-to-{acción}` | Promedio nacional, calculadora interactiva, factores y costos adicionales | Base de costos con rango p20–p80 y supuestos explícitos. No muestra fecha (se ve viejo). | «Pida cotizaciones» bajo la calculadora, con los datos ya llenos | Subtítulos (H2) en forma de pregunta |

Patrón que adoptamos:

- H1 en forma de pregunta.
- Rango bajo, típico y alto, siempre con su unidad.
- Tamaño de la muestra y fecha.
- Metodología breve.
- Factores que cambian el precio.
- Llamado a la acción arriba, en medio y al final, con servicio y lugar ya llenos.
- Enlaces internos a otros lugares y servicios relacionados.
- Datos estructurados FAQPage y BreadcrumbList. Ninguno de los cuatro sitios los usa, así que es una ventaja fácil.

## 2. Fuentes de precios en Costa Rica (por prioridad)

Reglas para todas las fuentes:

- Solo información pública (visto bueno del abogado).
- Solo de 08:00 a 17:00, hora de Costa Rica.
- Una petición a la vez, con pausa entre peticiones.
- Ante cualquier bloqueo o verificación humana, la fuente se detiene y no se rodea.
- Sin cuentas, sin cookies y con un nombre de lector genérico.
- MTSS y CFIA excluyen por nombre a los rastreadores de IA (ClaudeBot y otros). Cambiar el nombre del agente no resuelve esa exclusión: un agente de IA no lee esos sitios. Si se necesita su dato, una persona abre el documento y lo anota.

### 1. Datos propios (la mejor fuente a futuro)

- Qué incluye:
  - Precios publicados en los perfiles (`professionals.pricing` y `hourly_rate`).
  - Cotizaciones (`quotes.total`, unidas a `projects.category_id`).
  - Propuestas.
  - Presupuestos de solicitudes (`projects.budget_min/max`).
- Cobertura: todos los servicios. Confiabilidad alta, porque son precios reales. Se actualiza en cada corrida.
- Siempre agregados y anónimos. Se publica solo con 5 o más aportantes distintos, y jamás un precio individual.
- **Hoy casi no hay datos**:
  - test tiene 295 perfiles, 0 con `hourly_rate` y 3 con `pricing`, los 3 «a convenir».
  - Las solicitudes, cotizaciones y propuestas no se leen con la llave pública, y está bien que sea así.
  - Su agregado se calcula en el servidor con la vista `service_price_own_aggregates` (migración 774).
- Para que esta fuente crezca:
  - Pedir el precio «desde» al crear el perfil y en la propuesta estructurada.
  - Pedir el presupuesto en «Publique una solicitud».

### 2. Tarifas oficiales y pisos legales

Se muestran aparte, como «Referencia oficial», y nunca dentro del rango típico.

- **MTSS, lista de salarios mínimos por ocupación** (piloto):
  - URL: `mtss.go.cr/temas-laborales/salarios/lista_salarios_minimos_{año}.pdf`. Lista 2026: Decreto 45303-MTSS, rige desde el 1 de enero de 2026.
  - Ocupaciones: albañil, electricista, fontanero, pintor, jardinero, cerrajero, mecánico, técnico de aire acondicionado, mantenimiento de cómputo y trabajo doméstico.
  - Es un piso legal por día o por mes de un asalariado, no el precio de un servicio.
  - Se actualiza una vez al año: el aumento se aprueba en octubre o noviembre y rige desde el 1 de enero. Ya está aprobado el de 2027 (+1,70 % general), pero la lista 2027 todavía da 404.
- **CFIA, aranceles de consultoría para edificaciones, peritaje y avalúos, y topografía**:
  - PDFs estables en `cfia.or.cr`.
  - Fijan honorarios mínimos como porcentaje del costo de obra (unidad `pct_obra`).
  - Base legal: Decreto 18636-MOPT, reformado por el 43709-MOPT-MEIC (2022), que tiene una impugnación pendiente. Hay que confirmar si los mínimos son obligatorios o solo de referencia antes de publicarlos.
  - Se actualiza pocas veces. Siguiente fuente a automatizar: se extrae una vez y se vigila si el PDF cambia (hash).
- **Colegio de Abogados, arancel de honorarios** (Decreto 41457-JP y su reforma):
  - Porcentajes y mínimos por trámite.
  - La Sala Primera confirmó en 2025 que los mínimos siguen vigentes.
  - Hay que confirmar el texto en SCIJ.
- **Otros colegios** (Médicos, Psicólogos, Contadores, Veterinarios, Dentistas): tienen tarifas mínimas, pero algunas fueron anuladas o ya no son obligatorias. Hay que revisar cada una antes de usarla.
- **ARESEP**: taxi, autobús, revisión técnica, agua y electricidad. Son tarifas reguladas que cambian varias veces al año y tienen datos abiertos (ya se usan para combustibles en `import-aresep-fuel.mjs`). Sirven para guías de transporte.
- **MEIC**: casi solo bienes. Para servicios no aporta.

### 3. Listas de precios en sitios de negocios y publicaciones públicas

- Ejemplos: lavacar, barberías, veterinarias, fumigación, mudanzas.
- Confiabilidad media: son precios «desde» y cambian sin aviso. Se revisan cada trimestre.
- Revisar el `robots.txt` y los términos de cada sitio.
- Solo páginas públicas y sin iniciar sesión.

### 4. Clasificados

- Encuentra24: su `robots.txt` permite la sección de servicios, pero sus términos (leídos el 27 de diciembre de 2026) prohíben extraer datos. No se usa.
- Muchos anuncios no tienen precio o traen un precio simbólico (por ejemplo, ₡1), así que la confiabilidad es baja. Solo se usarían con filtros fuertes.
- Facebook Marketplace pide iniciar sesión: no se usa.

### 5. Noticias y prensa

- Fuentes: La Nación, El Financiero, CRHoy y Teletica.
- Sirven para el contexto (salarios mínimos, aumentos de tarifas). Casi no traen precios de mercado de oficios.
- Se citan a mano, como `evidence_url`, con confianza baja.

## 3. Plan MVP

### 3.1 Los 15 servicios

Las solicitudes no se pueden contar con la API pública. La lista combina dos señales:

- Los «Más pedidos» del selector de «Publique una solicitud» (`servicio-picker.tsx`).
- La cantidad de profesionales por categoría en test.

Lista:

1. electricidad
2. plomeria
3. limpieza
4. pintura
5. mecanica
6. jardineria
7. aire_acondicionado
8. construccion
9. remodelacion
10. cerrajeria
11. mudanzas
12. legal
13. contabilidad
14. fisioterapia
15. reparacion_computadoras

Hay que confirmarla con el conteo real de `projects` por categoría, con la llave de servicio, cuando se despache la migración.

### 3.2 Modelo de datos (migración 774, borrador)

- `service_price_observations`: tiene los campos `source`, `kind`, `service`, `variant`, `region`, `unit`, `low`, `high`, `typical`, `observed_on`, `valid_from`, `evidence_url`, `evidence_note`, `sample_size` y `confidence`.
  - `kind` puede ser `market`, `official_floor` u `official_tariff`.
  - `unit` puede ser `por_hora`, `por_dia`, `por_mes`, `por_visita`, `por_proyecto`, `por_m2`, `pct_obra` o `por_consulta`.
  - Clave única: (source, service, variant, region, unit, kind, observed_on).
  - RLS activo y sin políticas: la llave pública no la lee.
- `service_price_guides`, la vista pública:
  - Rango de mercado con p25 (bajo), mediana (típico) y p75 (alto) de los últimos 365 días.
  - **Solo aparece con 5 o más aportantes.**
  - Además, la referencia oficial vigente de cada variante, aparte.
- `service_price_own_aggregates`: agregado de presupuestos y cotizaciones propios. Solo la lee la llave de servicio y exige 5 o más aportantes.
- Límite conocido: la mediana de mercado pesa igual cada observación, no cada aportante. Cuando haya varias fuentes de mercado, conviene ponderar por `sample_size`.

### 3.3 Página (español, trato de usted, `docs/diseno/reglas.md`)

Rutas:

- `/costos/{servicio}`: nacional.
- `/costos/{servicio}/{provincia}`: solo cuando esa provincia tenga 5 o más aportantes.
- `/costos`: índice de guías.

Orden de la página:

1. Migas de pan (Costos › Servicio › Provincia).
2. H1 «¿Cuánto cuesta un electricista en Costa Rica?».
3. Bajo el H1, la línea «Actualizado en diciembre de 2026 · Basado en N precios».
4. Banda de precio con Bajo, Típico y Alto, en colones, cifras `tabular-nums` y la unidad siempre visible («por hora»). Sin degradados ni tarjeta dentro de tarjeta. Filas como «Mi panel».
5. Debajo, el botón principal «Publique una solicitud», con el servicio ya elegido (`?categoria=`), y el enlace «Vea profesionales de electricidad».
6. Bloque «Referencia oficial»: «Salario mínimo de un electricista (MTSS, Decreto 45303-MTSS): ₡13 991,86 por día». Con la nota: «Es el mínimo legal de un asalariado. El precio de un servicio incluye traslado, herramientas y cargas sociales».
7. «Qué cambia el precio»: urgencia, materiales, tamaño del trabajo, zona y horario.
8. Lista de profesionales de la categoría, con fotos reales.
9. «Cómo calculamos estos precios»: fuentes, mínimo de 5, sin precios individuales y fecha.
10. Preguntas frecuentes (FAQPage).
11. Enlaces: el mismo servicio en otras provincias y servicios relacionados.

Reglas de presentación:

- Si no hay rango publicable, no se inventa: se muestra solo la referencia oficial y «Aún reunimos precios de este servicio. Publique una solicitud y reciba propuestas con precio».
- Ningún texto se corta. Sin parpadeos: el servidor ya trae las cifras.

### 3.4 Frecuencia

| Fuente | Frecuencia |
|---|---|
| Datos propios | Diario (08:00–17:00), y la vista se calcula al leerla |
| MTSS | Mensual en diciembre y enero (cambio de año). El resto del año, trimestral. |
| CFIA y Colegios | Trimestral: se revisa si cambió el PDF (hash) |
| ARESEP | Semanal |
| Sitios de negocios y clasificados | Trimestral, por pilotos |

## 4. Recolector piloto

```
node scripts/directory/service-prices/collect-service-prices.mjs              # dry-run (red), escribe JSON
node scripts/directory/service-prices/collect-service-prices.mjs --fixtures   # sin red (fuera de horario, pruebas)
node scripts/directory/service-prices/collect-service-prices.mjs --write      # inserta en test (después de la 774)
node --test scripts/directory/service-prices.test.mjs
```

Funcionamiento:

- Fuentes: `mtss`, que lee el PDF con `pdfjs-dist` (ya era dependencia), y `perfiles`, que usa la llave pública y solo guarda agregados.
- Salida: `~/contratacr-archivo/guias-precios/observaciones-<fecha>-<hora>.json`.
- Variables: `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` de test. `--write` además necesita `SUPABASE_SERVICE_ROLE_KEY`.
- Seguridad del parser del MTSS: cada monto se compara con la tabla de su código (TOC, TOE…). Si no coincide, la fila se omite y se informa, para que un cambio de diseño del PDF nunca pegue el salario del vecino.

Primera corrida (2026-12-16, 15:42 CR, dry-run):

- MTSS 2027: 404. MTSS 2026: 13 observaciones, 0 omitidas.
- Perfiles: 125 perfiles de los 15 servicios, 0 con precio, 0 agregados.
