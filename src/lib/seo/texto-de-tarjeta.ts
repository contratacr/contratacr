/**
 * El texto de una imagen para compartir, repartido en líneas que de verdad caben. El dibujante no avisa cuando una
 * palabra se sale: la corta con el borde del cuadrado. Aquí se mide cada letra (anchos de Inter en negrita, redondeados
 * hacia arriba) y se busca el tamaño MÁS GRANDE en que el texto entra entero, con líneas parejas.
 */
function anchoDeLetra(c: string) {
  if (/[ijlI.,:;'|!¡íÍ]/.test(c)) return 0.31;
  if (c === " ") return 0.25;
  if (/[ftr()[\]\-/·"]/.test(c)) return 0.42;
  if (/[mw₡]/.test(c)) return 0.9;
  if (/[MW@%]/.test(c)) return 0.98;
  if (/[A-ZÁÉÍÓÚÑÜ&]/.test(c)) return 0.74;
  return 0.62;
}
// Una línea no debería terminar en "La", "de" o "the": se castiga como si fuera más ancha.
const COLGANTE = /\s(?:de|del|la|las|el|los|y|e|o|en|a|con|para|of|the|and|in|for|to)$/i;
export const anchoDeTexto = (texto: string, tamano: number) => [...texto].reduce((s, c) => s + anchoDeLetra(c), 0) * tamano * 0.975;

/** Las líneas que ocupa a ese tamaño, parejas (sin una palabra sola abajo), o null si alguna palabra no cabe. */
export function lineasEquilibradas(texto: string, tamano: number, ancho = 570): string[] | null {
  const palabras = texto.split(/\s+/).filter(Boolean);
  if (palabras.some((p) => anchoDeTexto(p, tamano) > ancho)) return null;
  let cuantas = 1, actual = "";
  for (const p of palabras) {
    const con = actual ? `${actual} ${p}` : p;
    if (actual && anchoDeTexto(con, tamano) > ancho) { cuantas++; actual = p; } else actual = con;
  }
  let mejor = [palabras.join(" ")], menor = Infinity;
  const probar = (desde: number, faltan: number, hechas: string[]) => {
    if (faltan === 1) {
      const todas = [...hechas, palabras.slice(desde).join(" ")];
      if (anchoDeTexto(todas.at(-1)!, tamano) > ancho) return;
      const largo = Math.max(...todas.map((l) => anchoDeTexto(l, tamano) * (COLGANTE.test(l) ? 1.6 : 1)));
      if (largo < menor) { menor = largo; mejor = todas; }
      return;
    }
    for (let corte = desde + 1; corte <= palabras.length - faltan + 1; corte++) {
      const linea = palabras.slice(desde, corte).join(" ");
      if (anchoDeTexto(linea, tamano) > ancho) break;
      probar(corte, faltan - 1, [...hechas, linea]);
    }
  };
  if (cuantas > 1) probar(0, cuantas, []);
  return mejor;
}

// Cuanto más líneas, más chica la letra: así el texto no le quita su lugar a la foto o al símbolo.
const TOPE_POR_LINEAS = [0, 104, 82, 64, 50];

/**
 * El tamaño más grande en que cabe entero. Una sola línea gana siempre que se lea bien en pequeño (72 o más). Si ni al
 * menor cabe, se quitan palabras del final y se marca con "…": solo pasa con títulos de más de unas 70 letras.
 */
export function acomodar(texto: string, { ancho, mayor, menor, lineas }: { ancho: number; mayor: number; menor: number; lineas: number }): { tamano: number; lineas: string[] } {
  let limpio = texto.replace(/\s+/gu, " ").trim().slice(0, 160) || "ContrataCR";
  for (;;) {
    let mejor: { tamano: number; lineas: string[] } | null = null;
    for (let tamano = mayor; tamano >= menor; tamano -= 2) {
      const reparto = lineasEquilibradas(limpio, tamano, ancho);
      if (!reparto || reparto.length > lineas || tamano > TOPE_POR_LINEAS[reparto.length]) continue;
      mejor ??= { tamano, lineas: reparto };
      if (reparto.length === 1 && tamano >= 72) return { tamano, lineas: reparto };
    }
    if (mejor) return mejor;
    const base = limpio.replace(/…$/, "").trim(), corte = base.lastIndexOf(" ");
    limpio = `${(corte > 0 ? base.slice(0, corte) : base.slice(0, -1)).replace(/[\s,.;:·\-(]+$/u, "")}…`;
  }
}
