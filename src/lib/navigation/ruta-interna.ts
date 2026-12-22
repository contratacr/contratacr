const ORIGEN_DE_PRUEBA = "https://interno.invalid";

/**
 * Una ruta INTERNA que vino en la dirección (`?redirect=`, `?next=`) y que se
 * puede seguir sin riesgo: empieza por «/», no es «//host» (que el navegador
 * lee como otro sitio) y no trae barras invertidas ni, en la ruta, caracteres
 * de control: el navegador borra tabulaciones y saltos de línea, así que
 * «/<tab>/sitio» termina siendo «//sitio». Los del texto que viaja después del
 * «?» (un borrador de mensaje con renglones) no cambian el destino. Devuelve
 * `null` si no cumple, para que quien la use caiga en su destino por defecto.
 */
export function rutaInternaSegura(valor: string | null | undefined): string | null {
  if (!valor) return null;
  let ruta = valor;
  try { ruta = decodeURIComponent(valor); } catch { ruta = valor; }
  if (!ruta.startsWith("/") || ruta.startsWith("//") || ruta.includes("\\") || /^\/[^/]*:/.test(ruta)) return null;
  const camino = ruta.split(/[?#]/, 1)[0]!;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(camino)) return null;
  // Última palabra: la que diría el navegador al seguirla.
  try { if (new URL(ruta, ORIGEN_DE_PRUEBA).origin !== ORIGEN_DE_PRUEBA) return null; } catch { return null; }
  return ruta;
}
