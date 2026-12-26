# Fuentes de precios (revisado el 10 de diciembre de 2026)

Regla: solo precios oficiales, publicados por el propio negocio o reportados por usuarios. No se copian sitios de
supermercados, farmacias, redes sociales ni otros comparadores. Nunca se estima un precio.

## Fuentes oficiales

### ARESEP — combustibles (en uso)
- Datos abiertos oficiales: https://aresep.go.cr/datos-abiertos/tarifas-de-combustibles/
- Servicio: https://datos.aresep.go.cr/ws.datosabiertos/Services/IE/TarifaCombustible.svc/ObtenerHistoricoTarifasHidrocarburos
  (JSON, unos 11 MB; actualización mensual según su ficha).
- Reutilización: se publica como conjunto de datos abiertos, pero no vimos una licencia explícita. Los
  [términos del sitio](https://aresep.go.cr/terminos-y-condiciones-de-uso/) dicen que la información es informativa y
  prohíben usar su logotipo y gráficos sin permiso. Mostramos la fuente, la resolución, la fecha y un enlace; sin logo.
- Cargado en pruebas: RE-0067-IE-2026 (La Gaceta 232, rige desde el 9/12/2026): súper ₡777, regular ₡704, diésel ₡798
  por litro.
- No se carga el GLP: se vende en cilindros con otros márgenes y un precio por litro confundiría.

Actualizar (la carga es manual; ARESEP cambia precios más o menos cada mes):

```
curl -o <carpeta-vacia>/hist.json <URL del servicio>
node scripts/directory/import-aresep-fuel.mjs <carpeta-vacia>/hist.json --open-data --out <salida>
```
Luego, con la llave de servicio del ambiente: `price_item_upsert` por cada elemento de `aresep-items.json` y
`price_official_set_record` con `aresep-set.json`. Repetir la misma resolución con el mismo usuario no duplica nada.
Si nadie actualiza, el precio anterior se sigue mostrando hasta 60 días: conviene automatizarlo.

### MEIC — canasta básica y otros (no disponible)
- MEIC publica los precios por comercio en la aplicación https://www.mimejorcompracr.go.cr/
- No encontramos archivo descargable ni API publicada: el [portal de datos abiertos del MEIC](https://www.meic.go.cr/transparencia/datos-abiertos/)
  solo tiene presupuesto, salarios y viajes, y en datos.go.cr no hay conjuntos de precios.
- No se extrajo nada de la aplicación. No se importó ningún precio.
- Siguiente paso: pedir a MEIC el archivo del último estudio. El importador `import-meic-prices.mjs` ya está listo.

## Cadenas: no hay una vía abierta

No encontramos API pública, catálogo abierto ni programa de socios en ninguna (la búsqueda fue corta; puede existir).
Donde no vimos una prohibición, tampoco hay permiso.

| Cadena | Lo que dicen sus términos | Contacto publicado |
|---|---|---|
| Walmart, Más x Menos, Maxi Palí, Palí | [Prohíben](https://www.walmart.co.cr/terminos-y-condiciones-de-compra) la extracción con herramientas automatizadas y la copia | sac@wal-mart.com · 800-8000-722 |
| PriceSmart | [Prohíben](https://www.pricesmart.com/en-cr/terms-and-conditions) recolectar información con procesos automáticos o manuales | formulario de contacto de pricesmart.com |
| Sucre | [Prohíben](https://sucreenlinea.com/terminos_y_condiciones) reproducir o usar el contenido sin autorización | info@farmaciasucre.com |
| Auto Mercado | Contenido de su propiedad exclusiva; no vimos cláusula sobre extracción | servicioalcliente@automercado.biz · 800-800-2886 |
| Megasuper | No encontramos términos del sitio | domicilios@megasuper.com |
| Fischel, La Bomba | Términos no verificados (no cargaron) | https://grupodokka.com/vozcliente/nff.html |
| Farmavalue | Términos de Costa Rica no verificados | servicioalclientecr@farmavalue.com (sin verificar) |
| Perimercados, Saretto (Gessa) | No encontrado | No encontrado |

Los contactos son de atención al cliente: en el mensaje conviene pedir que lo pasen a Mercadeo o Alianzas.
En medicamentos solo se publican precios de venta libre (Decreto 36868-S).

## Mensaje para enviar a una cadena

> **Asunto:** Publicar sus precios en ContrataCR, sin costo
>
> Buenos días:
>
> Mi nombre es [nombre] y represento a ContrataCR (contratacr.com), un directorio de negocios y servicios de Costa Rica.
> Estamos preparando una sección para comparar precios, en la que cada precio muestra el comercio, la fecha y la fuente.
>
> ¿Estarían dispuestos a compartirnos su catálogo con precios? Nos basta un archivo CSV o Excel (código de barras,
> producto, presentación, precio, sucursal y fecha), con la frecuencia que les resulte cómoda. No tiene costo, solo
> usaremos lo que ustedes autoricen y pueden pedir que se retire en cualquier momento.
>
> Si no es el área correcta, les agradezco remitir este mensaje a Mercadeo o Alianzas.
>
> Muchas gracias por su atención.
> [nombre] · [correo] · [teléfono]

## Qué falta para que haya algo que comparar

- No hay catálogo de productos en pruebas, así que «Reportar un precio» (en la ficha de supermercados y farmacias) no
  tiene qué ofrecer todavía.
- No existe una pantalla para que un comercio suba precios de productos (restaurantes y cafés solo tienen el menú).
  El botón «Publicar precios» de /precios lleva al panel del negocio, que hoy no tiene esa opción.

## Precios de servicios

Son otra cosa y tienen sus reglas y sus fuentes en `docs/directory/guias-de-precios.md`. Última lectura: 26 de diciembre de 2026
(ronda 63), 53 servicios y 100 trabajos, 57 con precio típico (ninguna zona ni publicación pesa más de la mitad). En la ronda 59 se volvieron a abrir casi todas las
fuentes; en la 63 se sumaron 114 precios, casi todos de negocios en AgendaPro y HuliHealth y de sitios propios. No se leyeron el MTSS ni el CFIA, que excluyen a los lectores de IA.
