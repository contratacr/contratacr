// Lo que dice el texto de una vacante, con reglas. Aparte de leer-imagen.ts: el asistente lo usa en el servidor, y ese archivo
// trae el lector de imágenes (tesseract.js), que solo corre en el navegador.

/** El puesto suele ser la primera línea con letras y de largo razonable. */
export function puestoProbable(texto: string): string {
  const linea = texto.split("\n").map((l) => l.trim()).find((l) => /\p{L}{3,}/u.test(l) && l.length <= 80 && !/^(se busca|buscamos|we are hiring|hiring|vacante|empleo|oferta)[:!]?$/i.test(l));
  return (linea ?? "").replace(/^(se busca|buscamos|vacante|puesto|we are hiring|hiring)[:\s-]+/i, "").trim().slice(0, 120);
}

/** «Empresa: Hotel Atenas» / «Company: …», si la vacante lo dice. */
export function empresaProbable(texto: string): string {
  return (texto.match(/^(?:empresa|compa[nñ][ií]a|company|employer)\s*:\s*(.+)$/im)?.[1] ?? "").trim().slice(0, 120);
}
