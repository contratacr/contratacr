/**
 * EL FILTRO DE FECHA, SOLO CON VOLUMEN.
 *
 * Los tableros ya vienen ordenados por lo más reciente, así que filtrar por
 * fecha no ACOTA: solo QUITA. Con nueve promociones, cinco empleos y cero
 * proyectos —lo que hay hoy en producción— elegir «última semana» deja el
 * tablero vacío y parece que no hay nada. Vuelve solo cuando haya de sobra, sin
 * que nadie tenga que acordarse de encenderlo.
 *
 * Los demás filtros NO se deciden por volumen sino por si ayudan a escoger:
 * «Modalidad» o «Tipo de empleo» sirven con cinco vacantes; «Tipo de promoción»
 * no servía con ninguna cantidad, porque era vocabulario de quien publica.
 */
const USAR_FECHA_DESDE = 30;

/** ¿Y el de fecha, que solo quita sobre una lista ya ordenada por reciente? */
export function conFiltroDeFecha(total: number) {
  return total >= USAR_FECHA_DESDE;
}

/**
 * CON EL DIRECTORIO ENCENDIDO (test), los filtros viven en una sola hoja y cada grupo sale SOLO SI PARTE LOS RESULTADOS
 * (dueño, 10-dic-2026): al menos dos opciones con publicaciones y ninguna con el 85 % o más. Un filtro puesto siempre
 * se ve, para poder quitarlo. En ese camino, Modalidad y Tipo de empleo también pasan por esta regla.
 */
const OPCION_DOMINANTE = 0.85;

export function grupoParte(conteos: Record<string, number> | undefined, total: number) {
  const conResultados = Object.values(conteos ?? {}).filter((n) => n > 0);
  return conResultados.length >= 2 && total > 0 && Math.max(...conResultados) / total < OPCION_DOMINANTE;
}

/** Solicitudes: con menos de esto no hay botón de filtros, alcanza con leer la lista y buscar. */
export const SOLICITUDES_FILTROS_DESDE = 10;
